import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma, Gender, Priority, LeadStatus, EnquirySessionStatus } from "@/generated/prisma/client";
import { normalizePhoneE164 } from "@/lib/conversation/phone";
import { validateCustomerName } from "@/lib/conversation/question-flow";
import { getOrCreateActiveSession } from "@/lib/conversation/session-manager";
import { invalidateGymCache } from "@/lib/gym-data";
import {
  parseAgeFromText,
  isFitnessGoalText,
  normalizeFitnessGoal,
  isCustomerNameText,
  matchActivityToCustomerDetails,
  parseDateFromText,
  parseSlotFromText,
  isTrialIntentText,
  resolveTrialDateTime,
} from "./activity-matcher";
import type {
  BotSailorInboundPayload,
  ParsedBotSailorData,
  NormalizedBotSailorEvent,
  BotSailorIngestResult,
  BotSailorIntegrationStats,
  BotSailorRecentEvent,
  BotSailorEventType,
  BotSailorSource,
} from "./types";

// Resource and payload bounds to protect against DoS / memory / database exhaustion (Resolves Devin Issue 4 & Issue 7)
export const MAX_ANSWERS_COUNT = 30;
export const MAX_ANSWER_KEY_LENGTH = 64;
export const MAX_ANSWER_VALUE_LENGTH = 1000;
export const MAX_METADATA_MESSAGE_LENGTH = 1000;
export const MAX_SUBSCRIBER_ID_LENGTH = 128;

// Transport, routing, and metadata keys that must NEVER be treated as questionnaire answers (Resolves Devin Issue 4 & PR 2.1 Review Issue 2)
export const EXCLUDED_ANSWER_KEYS = new Set([
  "phone",
  "phone_number",
  "phonenumber",
  "phone_no",
  "phoneno",
  "whatsapp_number",
  "whatsappnumber",
  "whatsapp_id",
  "whatsappid",
  "whatsapp_no",
  "whatsappno",
  "subscriber_id",
  "subscriberid",
  "from",
  "sender",
  "sender_phone",
  "senderphone",
  "user_phone",
  "userphone",
  "mobile",
  "mobile_number",
  "mobilenumber",
  "mobile_no",
  "mobileno",
  "contact_no",
  "contactno",
  "contact_number",
  "contactnumber",
  "contact_phone",
  "contactphone",
  "telephone",
  "tel",
  "msisdn",
  "customer_phone",
  "customerphone",
  "subscriber_phone",
  "subscriberphone",
  "user_id",
  "userid",
  "chat_id",
  "chatid",
  "conversation_id",
  "conversationid",
  "wa_id",
  "waid",
  "secret",
  "token",
  "gym",
  "gym_id",
  "gym_slug",
  "gymslug",
  "target_gym",
  "targetgym",
  "message",
  "text",
  "message_text",
  "user_message",
  "body",
  "content",
  "last_message",
  "inquiry_message",
  "status",
  "action",
  "timestamp",
  "time",
  "date",
  "created_at",
  "updated_at",
  "time_stamp",
  "source",
  "source_type",
  "webhook_source",
  "event",
  "event_type",
  "event_id",
  "button_payload",
  "button_text",
  "button_title",
  "payload",
  "postback",
  "quick_reply",
  "list_reply",
  "menu_id",
  "menu_title",
  "menu_item",
]);

/**
 * Detects and extracts the button title from a WhatsApp button reply echo message.
 * Formats emitted by WhatsApp transport for quick replies and buttons include:
 * "#Button Reply#Provide Details", "#button_reply#Provide Details", "#Quick Reply#...", etc.
 */
export function parseButtonReplyEcho(rawText?: string | null): string | null {
  if (!rawText || typeof rawText !== "string") return null;
  const trimmed = rawText.trim();
  const match = trimmed.match(/^#(?:button|quick)[\s_]reply[#:]\s*(.+)$/i);
  if (match && match[1] && match[1].trim()) {
    return match[1].trim();
  }
  return null;
}

export const RECOGNIZED_QUESTIONNAIRE_KEYS = new Set([
  "fitness_goal",
  "primary_goal",
  "goal",
  "plan",
  "plan_preference",
  "membership_preference",
  "membership_plan",
  "membership",
  "experience_level",
  "experience",
  "workout_frequency",
  "workout_days",
  "preferred_time",
  "preferred_slot",
  "budget",
  "comments",
  "notes",
  "health_conditions",
  "injuries",
  // Free trial keys
  "trial_date",
  "trialdate",
  "date",
  "preferred_date",
  "preferreddate",
  "booking_date",
  "bookingdate",
  "appointment_date",
  "appointmentdate",
  "trial_requested_for",
  "trialrequestedfor",
  "trial_slot",
  "trialslot",
  "slot",
  "time_slot",
  "timeslot",
  "preferred_slot",
  "preferredslot",
  "preferred_time",
  "preferredtime",
  "trial_notes",
  "trialnotes",
  "trial_booked",
  "trialbooked",
  "book_trial",
  "booktrial",
  "trial",
  // Separator-free variants for robustness against collapsed keys
  "fitnessgoal",
  "primarygoal",
  "membershippreference",
  "membershipplan",
  "experiencelevel",
  "workoutfrequency",
  "workoutdays",
  "preferredtime",
  "preferredslot",
  "healthconditions",
]);

/**
 * Distinguishes concrete plan selections from undecided answers (e.g. "not_sure", "undecided").
 * Resolves Devin Review: Undecided members become high-priority leads.
 */
export function isConcreteMembershipPlan(val: unknown): boolean {
  if (typeof val !== "string") return false;
  const trimmed = val.trim().toLowerCase();
  if (trimmed.length === 0) return false;

  const undecidedOptions = new Set([
    "not_sure",
    "not sure",
    "not_sure_yet",
    "not sure yet",
    "undecided",
    "none",
    "no_preference",
    "no preference",
    "just_looking",
    "just looking",
    "exploring",
    "maybe",
    "maybe_later",
    "maybe later",
    "skip",
    "n/a",
    "na",
  ]);

  if (undecidedOptions.has(trimmed)) {
    return false;
  }

  if (/^(?:not\s*sure|undecided|no\s*preference|just\s*looking|exploring|maybe)/i.test(trimmed)) {
    return false;
  }

  return true;
}

/**
 * Validates the shared BotSailor webhook secret against BOTSAILOR_WEBHOOK_SECRET or gym-specific secrets.
 * Uses timingSafeEqual to protect against timing side-channel attacks.
 * Resolves Devin Issue 5 (Tenant Authorization).
 */
export function validateBotSailorSecret(providedSecret?: string | null, gymSlug?: string | null): boolean {
  if (!providedSecret || typeof providedSecret !== "string" || !providedSecret.trim()) {
    return false;
  }

  const candidateSecrets: string[] = [];

  // 1. Gym-specific secret if gymSlug is known
  if (gymSlug) {
    const gymEnvKey = `BOTSAILOR_WEBHOOK_SECRET_${gymSlug.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;
    if (process.env[gymEnvKey]) {
      candidateSecrets.push(process.env[gymEnvKey]!);
    }
  }

  // 2. Global shared secret
  if (process.env.BOTSAILOR_WEBHOOK_SECRET) {
    candidateSecrets.push(process.env.BOTSAILOR_WEBHOOK_SECRET);
  }

  if (candidateSecrets.length === 0) {
    return false;
  }

  const providedBuffer = Buffer.from(providedSecret.trim(), "utf8");

  for (const secret of candidateSecrets) {
    const expectedBuffer = Buffer.from(secret.trim(), "utf8");
    if (expectedBuffer.length === providedBuffer.length && crypto.timingSafeEqual(expectedBuffer, providedBuffer)) {
      return true;
    }
  }

  return false;
}

/**
 * Normalizes gender strings into Prisma Gender enum.
 */
export function parseGender(raw: unknown): Gender | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const val = raw.trim().toLowerCase();
  if (val === "male" || val === "m") return "MALE";
  if (val === "female" || val === "f") return "FEMALE";
  if (val === "other" || val === "non_binary") return "OTHER";
  if (val.includes("prefer") || val === "pnts") return "PREFER_NOT_TO_SAY";
  return null;
}

/**
 * Normalizes age into a safe integer between 14 and 100.
 */
export function parseAge(raw: unknown): number | null {
  if (typeof raw === "number" && !isNaN(raw) && raw >= 14 && raw <= 100) {
    return Math.floor(raw);
  }
  if (typeof raw === "string") {
    const num = parseInt(raw.trim(), 10);
    if (!isNaN(num) && num >= 14 && num <= 100) {
      return num;
    }
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/**
 * Safely extracts a property from a container object using case-insensitive,
 * underscore/space-agnostic key matching.
 */
export function getNormalizedProperty(obj: unknown, ...keys: string[]): unknown {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return undefined;
  const record = obj as Record<string, unknown>;
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null && record[key] !== "") {
      return record[key];
    }
  }
  const targetKeys = new Set(keys.map((k) => k.toLowerCase().replace(/[\s\-_]/g, "")));
  for (const [k, v] of Object.entries(record)) {
    if (v === undefined || v === null || v === "") continue;
    const normalizedK = k.toLowerCase().replace(/[\s\-_]/g, "");
    if (targetKeys.has(normalizedK)) {
      return v;
    }
  }
  return undefined;
}

/**
 * Extracts and normalizes explicit source parameter from query parameters, headers, or body attributes.
 * PR 2 Phase 3: Supports independent identification of the three BotSailor sources.
 */
export function extractExplicitSource(
  body: BotSailorInboundPayload,
  anyBody: Record<string, unknown>,
  searchParams?: URLSearchParams,
  headers?: Headers | Record<string, string | string[] | undefined>
): BotSailorSource | null {
  let rawSource: string | null = null;

  if (searchParams) {
    rawSource = searchParams.get("source") || searchParams.get("event_source") || searchParams.get("source_type");
  }

  if (!rawSource && headers) {
    if (typeof (headers as Headers).get === "function") {
      rawSource = (headers as Headers).get("x-botsailor-source") || (headers as Headers).get("x-source");
    } else {
      const hObj = headers as Record<string, string | string[] | undefined>;
      const val = hObj["x-botsailor-source"] || hObj["x-source"];
      rawSource = Array.isArray(val) ? val[0] : val || null;
    }
  }

  if (!rawSource) {
    rawSource =
      (typeof body.source === "string" ? body.source : null) ||
      (typeof body.source_type === "string" ? body.source_type : null) ||
      (typeof body.webhook_source === "string" ? body.webhook_source : null) ||
      (typeof anyBody.source === "string" ? anyBody.source : null);
  }

  if (!rawSource) return null;

  const normalized = rawSource.toLowerCase().trim().replace(/[\s\-]/g, "_");
  if (
    [
      "incoming_message",
      "message",
      "incoming",
      "text",
      "text_message",
      "message_received",
    ].includes(normalized)
  ) {
    return "incoming_message";
  }
  if (
    [
      "button_click",
      "button",
      "quick_reply",
      "postback",
      "menu_selection",
      "menu",
      "list_reply",
    ].includes(normalized)
  ) {
    return "button_click";
  }
  if (
    [
      "customer_details",
      "customer_details_submission",
      "user_input_flow",
      "form_submission",
      "flow_submission",
      "questionnaire_submission",
      "submission",
    ].includes(normalized)
  ) {
    return "customer_details";
  }

  // Treat unrecognized explicit source labels (e.g. "whatsapp", "bot", "channel")
  // as absent (null) for classification so button/message inference can run (Resolves Devin Issue: Unrecognized source drops valid messages).
  return null;
}

/**
 * Checks whether a button click represents an interactive menu or list selection.
 */
export function checkIsMenuSelection(
  anyBody: Record<string, unknown>,
  buttonPayload: string | null
): boolean {
  if (anyBody.list_reply || anyBody.menu_title || anyBody.menu_item || anyBody.menu || anyBody.menu_id) {
    return true;
  }
  if (buttonPayload) {
    const lowerPayload = buttonPayload.toLowerCase();
    if (
      lowerPayload.startsWith("menu_") ||
      lowerPayload.startsWith("select_") ||
      lowerPayload.startsWith("list_")
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Safely parses event timestamps across formats (ISO strings, unix seconds, milliseconds).
 */
export function parseEventTimestamp(rawTime: unknown): Date | null {
  if (!rawTime) return null;
  if (rawTime instanceof Date && !isNaN(rawTime.getTime())) return rawTime;
  if (typeof rawTime === "number") {
    const ms = rawTime < 1e11 ? rawTime * 1000 : rawTime;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof rawTime === "string" && rawTime.trim()) {
    const num = Number(rawTime.trim());
    if (!isNaN(num) && num > 1e8) {
      const ms = num < 1e11 ? num * 1000 : num;
      const d = new Date(ms);
      if (!isNaN(d.getTime())) return d;
    }
    const d = new Date(rawTime.trim());
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Inspects a candidate answer container to verify if it contains genuine questionnaire answers
 * rather than only transport/phone identity keys (Resolves Devin Issue 2).
 */
function hasGenuineQuestionnaireAnswers(container: unknown): boolean {
  if (!container || typeof container !== "object" || Array.isArray(container)) return false;
  return Object.keys(container).some((k) => {
    const clean = k.toLowerCase().trim().replace(/[\s\-]/g, "_");
    return !EXCLUDED_ANSWER_KEYS.has(clean);
  });
}

/**
 * Resolves both EventType and SourceType for incoming BotSailor webhooks.
 * Implements precedence rules:
 * 1. Dedicated answers / explicit form completion -> CUSTOMER_DETAILS_SUBMISSION (customer_details)
 * 2. Explicit source parameter (if no dedicated submission answers contradict)
 * 3. Fallback payload inference: button signal -> BUTTON_CLICK, message text -> INCOMING_MESSAGE, else UNKNOWN.
 */
export function resolveBotSailorClassification(
  body: BotSailorInboundPayload,
  anyBody: Record<string, unknown>,
  searchParams?: URLSearchParams,
  headers?: Headers | Record<string, string | string[] | undefined>
): {
  eventType: BotSailorEventType;
  sourceType: BotSailorSource;
} {
  const explicitSource = extractExplicitSource(body, anyBody, searchParams, headers);

  // 1. Explicit User Input Flow / Questionnaire submission signal & dedicated answers check FIRST
  // Resolves Devin Issue 3 & PR 2 Phase 2: Explicit submission/completion signals take precedence over generic button markers
  const rawEvent = (body.event || body.event_type || anyBody.trigger || anyBody.event || "")
    .toString()
    .toLowerCase()
    .trim();
  const rawAction = (body.action || anyBody.action || "")
    .toString()
    .toLowerCase()
    .trim();

  const isExplicitSubmissionEvent =
    [
      "submission",
      "form_submission",
      "flow_completed",
      "questionnaire_submission",
      "customer_details_submission",
      "user_input_flow",
      "questionnaire_completed",
    ].includes(rawEvent) ||
    [
      "submission",
      "form_submission",
      "flow_completed",
      "user_input_flow",
      "questionnaire_completed",
      "completed",
    ].includes(rawAction) ||
    Boolean(body.input_data || body.flow_id || body.flow_name || anyBody.user_input_flow);

  // Dedicated current answer containers or explicit root questionnaire fields (not cached subscriber profile)
  const hasDedicatedAnswers = Boolean(
    hasGenuineQuestionnaireAnswers(body.answers) ||
    hasGenuineQuestionnaireAnswers(body.input_data) ||
    hasGenuineQuestionnaireAnswers(anyBody.form_data) ||
    (typeof body.fitness_goal === "string" && body.fitness_goal.trim().length > 0) ||
    (typeof body.goal === "string" && body.goal.trim().length > 0)
  );

  // Explicit trial booking request signal (Resolves Devin Issue: Trial bookings lost on unclassified events)
  const isTrialBookingSignal = Boolean(
    body.trial_date ||
    anyBody.trial_date ||
    body.trial_time ||
    anyBody.trial_time ||
    body.trial_slot ||
    anyBody.trial_slot ||
    body.trial_booking ||
    anyBody.trial_booking ||
    body.book_trial ||
    anyBody.book_trial ||
    body.preferred_date ||
    anyBody.preferred_date ||
    body.booking_date ||
    anyBody.booking_date ||
    (typeof body.custom_fields?.trial_date === "string" && body.custom_fields.trial_date.trim()) ||
    (typeof body.custom_fields?.appointment_date === "string" && body.custom_fields.appointment_date.trim()) ||
    (typeof body.custom_fields?.booking_date === "string" && body.custom_fields.booking_date.trim()) ||
    (typeof body.custom_fields?.trial === "string" && ["yes", "true", "booked"].includes(body.custom_fields.trial.toLowerCase()))
  );

  if (isExplicitSubmissionEvent || hasDedicatedAnswers || isTrialBookingSignal) {
    return {
      eventType: "CUSTOMER_DETAILS_SUBMISSION",
      sourceType: explicitSource || "customer_details",
    };
  }

  // 2. If explicit source is provided and no submission answers exist, honor the explicit source
  if (explicitSource) {
    if (explicitSource === "customer_details") {
      return { eventType: "CUSTOMER_DETAILS_SUBMISSION", sourceType: "customer_details" };
    }
    if (explicitSource === "button_click") {
      return { eventType: "BUTTON_CLICK", sourceType: "button_click" };
    }
    if (explicitSource === "incoming_message") {
      return { eventType: "INCOMING_MESSAGE", sourceType: "incoming_message" };
    }
  }

  // Incoming text message (e.g. "Hi", "Hello", ordinary text)
  const rawMessageText =
    body.message ||
    body.text ||
    body.message_text ||
    anyBody.user_message ||
    body.body ||
    body.content ||
    anyBody.last_message ||
    null;

  // 3. Fallback payload inference based on button / message signals
  // Button click / Quick reply interaction (standalone clicks without submission payload)
  const isButtonEcho = parseButtonReplyEcho(asString(rawMessageText));
  const hasButtonSignal = Boolean(
    body.button_text ||
    body.button_title ||
    body.button_payload ||
    anyBody.button ||
    anyBody.quick_reply ||
    anyBody.postback ||
    anyBody.list_reply ||
    anyBody.menu_title ||
    anyBody.menu_item ||
    (body.payload && !body.message && !body.text) ||
    rawEvent === "button_click" ||
    rawAction === "button_click" ||
    isButtonEcho
  );
  if (hasButtonSignal) {
    return {
      eventType: "BUTTON_CLICK",
      sourceType: "button_click",
    };
  }

  if (typeof rawMessageText === "string" && rawMessageText.trim().length > 0) {
    return {
      eventType: "INCOMING_MESSAGE",
      sourceType: "incoming_message",
    };
  }

  // Resolves Devin Issue 1 & PR 2 Phase 2 D:
  // Text-less event without button or submission answers is safely classified as UNKNOWN
  return {
    eventType: "UNKNOWN",
    sourceType: "unknown",
  };
}

/**
 * Backward-compatible wrapper returning only the BotSailorEventType.
 */
export function classifyBotSailorEvent(
  body: BotSailorInboundPayload,
  anyBody: Record<string, unknown>,
  searchParams?: URLSearchParams,
  headers?: Headers | Record<string, string | string[] | undefined>
): BotSailorEventType {
  return resolveBotSailorClassification(body, anyBody, searchParams, headers).eventType;
}

/**
 * Parses and extracts lead and questionnaire data from a BotSailor webhook payload.
 * Supports standard BotSailor field paths, nested subscriber objects, custom fields, and variables.
 */
/**
 * Safely sanitizes candidate phone values from strings or numbers.
 * Rejects empty strings, NaN, non-finite numbers, and non-primitive values.
 */
function sanitizePhoneCandidate(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === "number") {
    if (!Number.isSafeInteger(raw)) {
      return null;
    }
    const str = String(raw).trim();
    return str.length > 0 ? str : null;
  }
  if (typeof raw === "string") {
    const str = raw.trim();
    return str.length > 0 ? str : null;
  }
  return null;
}

/**
 * Whitelist of standard, known BotSailor and WhatsApp webhook schema keys.
 * Field names not present in this set (or containing characters indicative of customer PII)
 * are redacted to prevent customer data leakage through dynamic JSON keys.
 * Resolves Devin Issue 3.
 */
export const KNOWN_DIAGNOSTIC_SCHEMA_KEYS = new Set([
  // Core contact & identity
  "phone",
  "phone_number",
  "phone_no",
  "whatsapp_number",
  "whatsapp_id",
  "whatsapp_no",
  "mobile",
  "mobile_number",
  "mobile_no",
  "user_phone",
  "user_mobile",
  "user_name",
  "subscriber_name",
  "subscriber_id",
  "from",
  "sender",
  "sender_phone",
  "telephone",
  "tel",
  "msisdn",
  "customer_phone",
  "subscriber_phone",
  "contact_phone",
  "contact_number",
  "contact_no",
  "name",
  "full_name",
  "customer_name",
  "first_name",
  "last_name",
  "age",
  "gender",
  "goal",
  "fitness_goal",
  "primary_goal",
  // Message & content
  "message",
  "text",
  "message_text",
  "user_message",
  "body",
  "content",
  "last_message",
  "inquiry_message",
  // Containers
  "subscriber",
  "contact",
  "data",
  "variables",
  "input_data",
  "form_data",
  "answers",
  "custom_fields",
  "labels",
  // Events & actions
  "event",
  "event_type",
  "event_id",
  "action",
  "trigger",
  "id",
  "conversation_id",
  "chat_id",
  "session_id",
  "msg_id",
  "message_id",
  "delivery_id",
  "webhook_id",
  "assigned_agent",
  "assigned_agent_id",
  "whatsapp_bot_username",
  // Buttons & menus
  "button",
  "button_text",
  "button_title",
  "button_payload",
  "payload",
  "title",
  "postback",
  "quick_reply",
  "list_reply",
  "menu",
  "menu_id",
  "menu_title",
  "menu_item",
  // Booking & gym routing
  "trial_date",
  "appointment_date",
  "trial_requested_for",
  "slot",
  "trial_slot",
  "time_slot",
  "preferred_time",
  "notes",
  "trial_notes",
  "book_trial",
  "trial_booked",
  "trial",
  "trial_booking",
  "gym",
  "gym_id",
  "gym_slug",
  "gymslug",
  "target_gym",
  "targetgym",
  "source",
  "source_type",
  "webhook_source",
  "timestamp",
  "time",
  "date",
  "created_at",
  "status",
  // Common questionnaire question keys
  "experience_level",
  "experience",
  "workout_frequency",
  "workout_days",
  "preferred_slot",
  "membership_preference",
  "plan_preference",
  "budget",
  "comments",
  "health_conditions",
  "injuries",
  "plan",
]);

/**
 * Sanitizes a single diagnostic key name.
 * Returns the key if it matches known schema keys or strict alphanumeric identifiers without PII patterns.
 * Otherwise returns "[unrecognized_field]" to prevent customer data from leaking through JSON key names.
 * Resolves Devin Issue 3.
 */
export function sanitizeDiagnosticKeyName(rawKey: string): string | null {
  const clean = rawKey.trim().toLowerCase();
  if (!clean || clean.length > 32) return "[unrecognized_field]";

  // Strictly block secret / token / password substrings
  if (clean.includes("secret") || clean.includes("token") || clean.includes("password")) {
    return null;
  }

  // Exact match with known webhook schema keys or normalized snake_case match
  const normalizedKey = clean.replace(/[\s\-]/g, "_");
  if (KNOWN_DIAGNOSTIC_SCHEMA_KEYS.has(clean)) {
    return clean;
  }
  if (KNOWN_DIAGNOSTIC_SCHEMA_KEYS.has(normalizedKey)) {
    return normalizedKey;
  }

  return "[unrecognized_field]";
}

/**
 * Safely extracts top-level and nested object keys for diagnostic reporting.
 * Excludes all property values, customer answers, and sensitive credentials.
 * Sanitizes dynamic keys to prevent customer PII leakage (Resolves Devin Issue 3).
 */
export function extractDiagnosticKeys(anyBody: unknown): {
  topLevel: string[];
  nested: Record<string, string[]>;
} {
  if (!anyBody || typeof anyBody !== "object" || Array.isArray(anyBody)) {
    return { topLevel: [], nested: {} };
  }

  const record = anyBody as Record<string, unknown>;
  const topLevel: string[] = [];

  for (const k of Object.keys(record)) {
    if (topLevel.length >= 30) break;
    const sanitized = sanitizeDiagnosticKeyName(k);
    if (sanitized && !topLevel.includes(sanitized)) {
      topLevel.push(sanitized);
    }
  }

  const nested: Record<string, string[]> = {};
  const nestedContainers = [
    "subscriber",
    "contact",
    "variables",
    "input_data",
    "form_data",
    "answers",
    "custom_fields",
    "data",
  ];

  for (const container of nestedContainers) {
    if (record[container] && typeof record[container] === "object" && !Array.isArray(record[container])) {
      const containerKeys: string[] = [];
      for (const k of Object.keys(record[container])) {
        if (containerKeys.length >= 20) break;
        const sanitized = sanitizeDiagnosticKeyName(k);
        if (sanitized && !containerKeys.includes(sanitized)) {
          containerKeys.push(sanitized);
        }
      }
      nested[container] = containerKeys;
    }
  }

  return { topLevel, nested };
}

/**
 * Custom error class for BotSailor webhook ingestion failures.
 * Carries extracted source and diagnostic key metadata without exposing sensitive PII.
 */
export class BotSailorIngestionError extends Error {
  sourceType: BotSailorSource;
  diagnosticKeys?: {
    topLevel?: string[];
    nested?: Record<string, string[]>;
  };
  statusCode: number;

  constructor(
    message: string,
    options?: {
      sourceType?: BotSailorSource;
      diagnosticKeys?: { topLevel?: string[]; nested?: Record<string, string[]> };
      statusCode?: number;
    }
  ) {
    super(message);
    this.name = "BotSailorIngestionError";
    this.sourceType = options?.sourceType || "unknown";
    this.diagnosticKeys = options?.diagnosticKeys;
    this.statusCode = options?.statusCode || 400;
  }
}

const CONTAINER_PHONE_KEYS = new Set([
  "phone",
  "phone_number",
  "phone_no",
  "phonenumber",
  "mobile",
  "mobile_number",
  "mobile_no",
  "mobilenumber",
  "whatsapp",
  "whatsapp_number",
  "whatsapp_no",
  "whatsappnumber",
  "user_phone",
  "user_mobile",
  "contact",
  "contact_number",
  "contact_no",
  "contact_phone",
  "telephone",
  "tel",
  "msisdn",
  "chat_id",
]);

function extractContainerPhoneCandidates(container: unknown): unknown[] {
  if (!container || typeof container !== "object" || Array.isArray(container)) return [];
  const results: unknown[] = [];
  for (const [k, v] of Object.entries(container)) {
    const clean = k.toLowerCase().trim().replace(/[\s\-]/g, "_");
    if (CONTAINER_PHONE_KEYS.has(clean) && v !== undefined && v !== null && v !== "") {
      results.push(v);
    }
  }
  return results;
}

/**
 * Extracts and normalizes a candidate phone number across supported BotSailor schemas.
 * Iterates candidates in priority order and normalizes each candidate with normalizePhoneE164.
 * If a candidate fails normalization (e.g. "N/A"), it continues checking subsequent candidates.
 * Returns { phoneE164: string } on success, or { error: "missing" | "invalid" } on failure.
 * Resolves Devin Issue 1.
 */
export function extractAndNormalizeBotSailorPhone(
  body: BotSailorInboundPayload,
  anyBody: Record<string, unknown>
): { phoneE164?: string; error: "missing" | "invalid" } {
  const subscriber = asRecord(anyBody.subscriber);
  const contact = asRecord(anyBody.contact);
  const data = asRecord(anyBody.data);
  const dataSubscriber = asRecord(data?.subscriber);
  const variables = asRecord(anyBody.variables);
  const inputData = asRecord(anyBody.input_data);
  const formData = asRecord(anyBody.form_data);

  const candidatePool: unknown[] = [
    // 1. Top-level verified phone fields (prioritized in established order)
    body.phone,
    body.phone_number,
    anyBody.phone_no,
    body.whatsapp_number,
    body.whatsapp_id,
    anyBody.whatsapp_no,
    body.mobile,
    anyBody.mobile_no,
    body.user_phone,
    anyBody.from,
    anyBody.sender,
    anyBody.sender_phone,
    anyBody.chat_id, // Core BotSailor WhatsApp subscriber/chat identifier

    // 2. Nested subscriber object
    subscriber?.phone_number,
    subscriber?.phone,
    subscriber?.phone_no,
    subscriber?.mobile,
    subscriber?.mobile_no,
    subscriber?.whatsapp_number,
    subscriber?.whatsapp_id,
    subscriber?.whatsapp_no,
    subscriber?.user_phone,
    subscriber?.chat_id,
    ...extractContainerPhoneCandidates(subscriber),

    // 3. Nested contact object
    contact?.phone_number,
    contact?.phone,
    contact?.phone_no,
    contact?.mobile,
    contact?.mobile_no,
    contact?.whatsapp_number,
    contact?.whatsapp_no,
    contact?.user_phone,
    contact?.chat_id,
    ...extractContainerPhoneCandidates(contact),

    // 4. Nested data container
    data?.phone_number,
    data?.phone,
    data?.phone_no,
    data?.mobile,
    data?.mobile_no,
    data?.whatsapp_number,
    data?.whatsapp_no,
    data?.user_phone,
    data?.chat_id,
    dataSubscriber?.phone_number,
    dataSubscriber?.phone,
    ...extractContainerPhoneCandidates(data),

    // 5. Nested variables container (BotSailor user variables)
    variables?.phone,
    variables?.phone_number,
    variables?.phone_no,
    variables?.mobile,
    variables?.mobile_no,
    variables?.user_phone,
    variables?.whatsapp_number,
    variables?.whatsapp_no,
    variables?.contact_number,
    variables?.contact_no,
    variables?.chat_id,
    ...extractContainerPhoneCandidates(variables),

    // 6. Nested input_data container (BotSailor User Input Flow)
    inputData?.phone,
    inputData?.phone_number,
    inputData?.phone_no,
    inputData?.mobile,
    inputData?.mobile_no,
    inputData?.user_phone,
    inputData?.whatsapp_number,
    inputData?.whatsapp_no,
    inputData?.contact_number,
    inputData?.contact_no,
    inputData?.chat_id,
    ...extractContainerPhoneCandidates(inputData),

    // 7. Nested form_data container
    formData?.phone,
    formData?.phone_number,
    formData?.phone_no,
    formData?.mobile,
    formData?.mobile_no,
    formData?.user_phone,
    ...extractContainerPhoneCandidates(formData),

    // 8. Dedicated question answers container
    body.answers?.phone,
    body.answers?.phone_number,
    body.answers?.phone_no,
    body.answers?.mobile,
    body.answers?.mobile_no,
    body.answers?.whatsapp_number,
    body.answers?.whatsapp_no,
    body.answers?.user_phone,
    body.answers?.contact_number,
    body.answers?.contact_no,
    body.answers?.chat_id,
    ...extractContainerPhoneCandidates(body.answers),

    // 9. Custom fields container
    body.custom_fields?.phone,
    body.custom_fields?.phone_number,
    body.custom_fields?.phone_no,
    body.custom_fields?.mobile,
    body.custom_fields?.mobile_no,
    body.custom_fields?.whatsapp_number,
    body.custom_fields?.whatsapp_no,
    body.custom_fields?.user_phone,
    body.custom_fields?.contact_number,
    body.custom_fields?.contact_no,
    body.custom_fields?.chat_id,
    ...extractContainerPhoneCandidates(body.custom_fields),

    // 10. Secondary/alias phone fields
    anyBody.telephone,
    anyBody.tel,
    anyBody.msisdn,
    anyBody.customer_phone,
    anyBody.subscriber_phone,
    subscriber?.telephone,
    subscriber?.msisdn,
    contact?.msisdn,
  ];

  let hasCandidate = false;

  for (const raw of candidatePool) {
    const candidate = sanitizePhoneCandidate(raw);
    if (!candidate) continue;
    hasCandidate = true;

    try {
      const normalized = normalizePhoneE164(candidate);
      if (normalized) {
        return { phoneE164: normalized, error: "missing" };
      }
    } catch {
      // Normalization failed for this candidate (e.g. "N/A"); try subsequent candidates in pool
      continue;
    }
  }

  return {
    error: hasCandidate ? "invalid" : "missing",
  };
}

/**
 * Backward-compatible helper returning normalized E.164 phone string or null.
 */
export function extractBotSailorPhoneCandidate(
  body: BotSailorInboundPayload,
  anyBody: Record<string, unknown>
): string | null {
  return extractAndNormalizeBotSailorPhone(body, anyBody).phoneE164 || null;
}

/**
 * Parses and extracts lead, button, menu, and questionnaire data from a BotSailor webhook payload.
 * Supports standard BotSailor field paths, nested subscriber objects, custom fields, and variables.
 * Resolves PR 2 Phase 4: Produces a normalized internal event structure (NormalizedBotSailorEvent).
 */
export function parseBotSailorPayload(
  rawBody: unknown,
  searchParams?: URLSearchParams,
  headers?: Headers | Record<string, string | string[] | undefined>
): NormalizedBotSailorEvent {
  if (!rawBody || typeof rawBody !== "object") {
    throw new BotSailorIngestionError("Invalid request body. Expected JSON object from BotSailor.", {
      statusCode: 400,
    });
  }

  const body = rawBody as BotSailorInboundPayload;
  const anyBody = rawBody as Record<string, unknown>;

  // 1. Resolve event classification and source type FIRST (PR 2.1 Requirement 2)
  // Ensures source metadata is available for diagnostics even if phone extraction fails
  const { eventType, sourceType } = resolveBotSailorClassification(body, anyBody, searchParams, headers);

  // Optional debug logging of incoming BotSailor payload in development
  if (process.env.NODE_ENV !== "production") {
    console.log("[BotSailor Webhook] Incoming raw payload keys:", Object.keys(anyBody));
  }

  // 2. Extract and validate phone number across supported schemas (PR 2.1 Requirement 1 & Devin Issue 1)
  const phoneResult = extractAndNormalizeBotSailorPhone(body, anyBody);

  if (!phoneResult.phoneE164) {
    const diagnosticKeys = extractDiagnosticKeys(anyBody);
    const errorMessage =
      phoneResult.error === "invalid"
        ? "Invalid international phone number. Must be valid E.164 format."
        : "Missing required field: phone number (e.g. 'phone' or 'phone_number').";
    throw new BotSailorIngestionError(errorMessage, {
      sourceType,
      diagnosticKeys,
      statusCode: 400,
    });
  }

  const phoneE164 = phoneResult.phoneE164;

  const subscriber = asRecord(anyBody.subscriber);
  const contact = asRecord(anyBody.contact);
  const data = asRecord(anyBody.data);
  const conversation = asRecord(anyBody.conversation);
  const button = asRecord(anyBody.button);
  const quickReply = asRecord(anyBody.quick_reply);
  const listReply = asRecord(anyBody.list_reply);
  const postback = asRecord(anyBody.postback);

  // Extract subscriber ID if provided by BotSailor (bounded to MAX_SUBSCRIBER_ID_LENGTH)
  const rawSubscriberId =
    body.subscriber_id ||
    subscriber?.id ||
    subscriber?.subscriber_id ||
    anyBody.subscriber_id ||
    data?.subscriber_id ||
    null;
  const subscriberId =
    typeof rawSubscriberId === "string" && rawSubscriberId.trim()
      ? rawSubscriberId.trim().slice(0, MAX_SUBSCRIBER_ID_LENGTH)
      : typeof rawSubscriberId === "number"
      ? String(rawSubscriberId).slice(0, MAX_SUBSCRIBER_ID_LENGTH)
      : null;

  // Extract event ID if provided
  const rawEventId =
    body.event_id ||
    body.id ||
    anyBody.message_id ||
    anyBody.msg_id ||
    anyBody.webhook_id ||
    anyBody.delivery_id ||
    null;
  const eventId =
    typeof rawEventId === "string" && rawEventId.trim()
      ? rawEventId.trim().slice(0, 128)
      : typeof rawEventId === "number"
      ? String(rawEventId).slice(0, 128)
      : null;

  // Extract conversation ID if provided
  const rawConversationId =
    body.conversation_id ||
    conversation?.id ||
    anyBody.chat_id ||
    anyBody.session_id ||
    null;
  const conversationId =
    typeof rawConversationId === "string" && rawConversationId.trim()
      ? rawConversationId.trim().slice(0, 128)
      : typeof rawConversationId === "number"
      ? String(rawConversationId).slice(0, 128)
      : null;

  // Extract event timestamp
  const eventTimestamp = parseEventTimestamp(
    body.timestamp || body.time || anyBody.created_at || anyBody.date
  );

  // Extract button and menu interaction details
  const rawButtonTitle =
    body.button_text ||
    body.button_title ||
    body.title ||
    button?.text ||
    button?.title ||
    quickReply?.text ||
    quickReply?.title ||
    listReply?.title ||
    anyBody.menu_item ||
    null;
  const buttonTitle =
    typeof rawButtonTitle === "string" && rawButtonTitle.trim()
      ? rawButtonTitle.trim().slice(0, 256)
      : null;

  const rawButtonPayload =
    body.button_payload ||
    body.payload ||
    button?.payload ||
    quickReply?.payload ||
    listReply?.id ||
    postback?.payload ||
    anyBody.menu_id ||
    null;
  const buttonPayload =
    typeof rawButtonPayload === "string" && rawButtonPayload.trim()
      ? rawButtonPayload.trim().slice(0, 256)
      : typeof rawButtonPayload === "number" || typeof rawButtonPayload === "boolean"
      ? String(rawButtonPayload)
      : null;

  const isMenuSelection = checkIsMenuSelection(anyBody, buttonPayload);
  const rawMenuTitle = anyBody.menu_title || anyBody.menu || null;
  const menuTitle =
    typeof rawMenuTitle === "string" && rawMenuTitle.trim()
      ? rawMenuTitle.trim().slice(0, 256)
      : null;

  // Check if dedicated answer containers (answers, input_data, form_data, variables) are present.
  // If ANY dedicated container is present (even if empty, e.g. answers: {}), custom_fields contains
  // persistent subscriber attributes and must NOT pollute fresh answers (Resolves Devin Review).
  const hasDedicatedContainer = Boolean(
    body.answers !== undefined ||
    body.input_data !== undefined ||
    anyBody.form_data !== undefined ||
    body.variables !== undefined
  );

  // Require an explicit marker that identifies custom_fields as values submitted in this particular flow
  // (e.g. BotSailor User Input Flow webhook action configured with ?source=customer_details or flow markers).
  // Do NOT infer freshness merely from an absent or empty dedicated container (Resolves Devin Review).
  const rawEvent = (body.event || body.event_type || anyBody.trigger || anyBody.event || "")
    .toString()
    .toLowerCase()
    .trim();
  const rawAction = (body.action || anyBody.action || "")
    .toString()
    .toLowerCase()
    .trim();

  const isExplicitFlowSubmission = Boolean(
    eventType === "CUSTOMER_DETAILS_SUBMISSION" &&
    !hasDedicatedContainer &&
    (
      sourceType === "customer_details" ||
      searchParams?.get("source") === "customer_details" ||
      [
        "user_input_flow",
        "form_submission",
        "flow_completed",
        "questionnaire_submission",
        "customer_details_submission",
        "submission",
      ].includes(rawEvent) ||
      [
        "user_input_flow",
        "form_submission",
        "flow_completed",
        "questionnaire_completed",
        "completed",
      ].includes(rawAction) ||
      Boolean(body.flow_id || body.flow_name || anyBody.user_input_flow || anyBody.input_flow)
    )
  );

  // Keep fresh custom fields (explicitly submitted in current flow/form) separate from persistent subscriber attributes (Resolves Devin Review)
  const freshCustomFields = asRecord(body.custom_fields) ?? asRecord(anyBody.custom_fields);

  const persistentSubscriberFields =
    asRecord(subscriber?.custom_fields) ?? asRecord(contact?.custom_fields);

  // 3. Extract customer name
  // Differentiate fresh submission values from persistent subscriber custom_fields (Resolves Devin Review)
  let submittedName: string | null = null;
  const rawSubmittedName =
    getNormalizedProperty(body.answers, "name", "full_name", "customer_name", "user_name") ||
    (getNormalizedProperty(body.answers, "first_name")
      ? `${getNormalizedProperty(body.answers, "first_name")} ${getNormalizedProperty(body.answers, "last_name") || ""}`.trim()
      : null) ||
    getNormalizedProperty(body.input_data, "name", "full_name", "customer_name", "user_name") ||
    getNormalizedProperty(anyBody.form_data, "name", "full_name", "customer_name", "user_name") ||
    getNormalizedProperty(body.variables, "name", "full_name", "customer_name", "user_name") ||
    body.name ||
    body.full_name ||
    body.customer_name ||
    (isExplicitFlowSubmission && freshCustomFields
      ? (getNormalizedProperty(freshCustomFields, "name", "full_name", "customer_name", "user_name") ||
         (getNormalizedProperty(freshCustomFields, "first_name")
           ? `${getNormalizedProperty(freshCustomFields, "first_name")} ${getNormalizedProperty(freshCustomFields, "last_name") || ""}`.trim()
           : null))
      : null) ||
    // Accept root first_name and last_name as submitted name for verified customer-details submissions if both first and last name are explicitly supplied
    (eventType === "CUSTOMER_DETAILS_SUBMISSION" && body.first_name && body.last_name
      ? `${body.first_name} ${body.last_name}`.trim()
      : null);

  if (rawSubmittedName && typeof rawSubmittedName === "string") {
    const check = validateCustomerName(rawSubmittedName);
    if (check.isValid && check.name) {
      submittedName = check.name;
    }
  }

  let name: string | null = submittedName;
  if (!name) {
    const rawFallbackName =
      (freshCustomFields
        ? getNormalizedProperty(freshCustomFields, "name", "full_name") ||
          (getNormalizedProperty(freshCustomFields, "first_name")
            ? `${getNormalizedProperty(freshCustomFields, "first_name")} ${getNormalizedProperty(freshCustomFields, "last_name") || ""}`.trim()
            : null)
        : null) ||
      (persistentSubscriberFields
        ? getNormalizedProperty(persistentSubscriberFields, "name", "full_name") ||
          (getNormalizedProperty(persistentSubscriberFields, "first_name")
            ? `${getNormalizedProperty(persistentSubscriberFields, "first_name")} ${getNormalizedProperty(persistentSubscriberFields, "last_name") || ""}`.trim()
            : null)
        : null) ||
      (body.first_name ? `${body.first_name} ${body.last_name || ""}`.trim() : null) ||
      (subscriber?.first_name
        ? `${subscriber.first_name} ${subscriber.last_name || ""}`.trim()
        : null) ||
      subscriber?.name ||
      contact?.name;

    if (rawFallbackName && typeof rawFallbackName === "string") {
      const check = validateCustomerName(rawFallbackName);
      if (check.isValid && check.name) {
        name = check.name;
      }
    }
  }

  // 4. Extract age & gender
  const submittedAge =
    parseAge(getNormalizedProperty(body.answers, "age", "customer_age", "user_age")) ??
    parseAge(getNormalizedProperty(body.input_data, "age", "customer_age", "user_age")) ??
    parseAge(getNormalizedProperty(anyBody.form_data, "age", "customer_age", "user_age")) ??
    parseAge(getNormalizedProperty(body.variables, "age", "customer_age", "user_age")) ??
    parseAge(body.age) ??
    (isExplicitFlowSubmission && freshCustomFields ? parseAge(getNormalizedProperty(freshCustomFields, "age", "customer_age", "user_age")) : null);

  const age =
    submittedAge ??
    (freshCustomFields ? parseAge(getNormalizedProperty(freshCustomFields, "age", "customer_age", "user_age")) : null) ??
    (persistentSubscriberFields ? parseAge(getNormalizedProperty(persistentSubscriberFields, "age", "customer_age", "user_age")) : null) ??
    parseAge(subscriber?.age);

  const submittedGender =
    parseGender(getNormalizedProperty(body.answers, "gender", "sex", "customer_gender", "user_gender")) ??
    parseGender(getNormalizedProperty(body.input_data, "gender", "sex", "customer_gender", "user_gender")) ??
    parseGender(getNormalizedProperty(anyBody.form_data, "gender", "sex", "customer_gender", "user_gender")) ??
    parseGender(getNormalizedProperty(body.variables, "gender", "sex", "customer_gender", "user_gender")) ??
    parseGender(body.gender) ??
    (isExplicitFlowSubmission && freshCustomFields ? parseGender(getNormalizedProperty(freshCustomFields, "gender", "sex", "customer_gender", "user_gender")) : null);

  const gender =
    submittedGender ??
    (freshCustomFields ? parseGender(getNormalizedProperty(freshCustomFields, "gender", "sex", "customer_gender", "user_gender")) : null) ??
    (persistentSubscriberFields ? parseGender(getNormalizedProperty(persistentSubscriberFields, "gender", "sex", "customer_gender", "user_gender")) : null) ??
    parseGender(subscriber?.gender);

  // 5. Extract fitness goal (strictly fitness goals, never membership plans)
  const rawSubmittedGoal =
    getNormalizedProperty(body.answers, "fitness_goal", "primary_goal", "goal", "workout_goal", "fitnessgoal") ||
    getNormalizedProperty(body.input_data, "fitness_goal", "primary_goal", "goal", "workout_goal", "fitnessgoal") ||
    getNormalizedProperty(anyBody.form_data, "fitness_goal", "primary_goal", "goal", "workout_goal", "fitnessgoal") ||
    getNormalizedProperty(body.variables, "fitness_goal", "primary_goal", "goal", "workout_goal", "fitnessgoal") ||
    body.fitness_goal ||
    body.goal ||
    body.primary_goal ||
    (isExplicitFlowSubmission && freshCustomFields
      ? getNormalizedProperty(freshCustomFields, "fitness_goal", "primary_goal", "goal", "workout_goal", "fitnessgoal")
      : null);

  const submittedFitnessGoal =
    typeof rawSubmittedGoal === "string" && rawSubmittedGoal.trim() ? rawSubmittedGoal.trim() : null;

  const rawFallbackGoal =
    (freshCustomFields ? getNormalizedProperty(freshCustomFields, "fitness_goal", "primary_goal", "goal", "workout_goal") : null) ||
    (persistentSubscriberFields ? getNormalizedProperty(persistentSubscriberFields, "fitness_goal", "primary_goal", "goal", "workout_goal") : null) ||
    (typeof body.custom_fields?.fitness_goal === "string" ? body.custom_fields.fitness_goal : null) ||
    (typeof body.custom_fields?.goal === "string" ? body.custom_fields.goal : null) ||
    (typeof body.custom_fields?.primary_goal === "string" ? body.custom_fields.primary_goal : null);

  const fitnessGoal =
    submittedFitnessGoal || (typeof rawFallbackGoal === "string" && rawFallbackGoal.trim() ? rawFallbackGoal.trim() : null);

  // Extract submitted membership plan (distinct from fitness goal)
  const rawSubmittedPlan =
    getNormalizedProperty(body.answers, "plan", "membership_preference", "membership_plan", "membership", "plan_preference") ||
    getNormalizedProperty(body.input_data, "plan", "membership_preference", "membership_plan", "membership", "plan_preference") ||
    getNormalizedProperty(anyBody.form_data, "plan", "membership_preference", "membership_plan", "membership", "plan_preference") ||
    getNormalizedProperty(body.variables, "plan", "membership_preference", "membership_plan", "membership", "plan_preference") ||
    body.plan ||
    (isExplicitFlowSubmission && freshCustomFields
      ? getNormalizedProperty(freshCustomFields, "plan", "membership_preference", "membership_plan", "membership", "plan_preference")
      : null);

  const submittedPlan =
    typeof rawSubmittedPlan === "string" && rawSubmittedPlan.trim() ? rawSubmittedPlan.trim() : null;

  // 6. Extract incoming message text if present
  const rawMessageText =
    body.message ||
    body.text ||
    body.message_text ||
    anyBody.user_message ||
    body.body ||
    body.content ||
    anyBody.last_message ||
    null;

  const messageText = typeof rawMessageText === "string" && rawMessageText.trim() ? rawMessageText.trim().slice(0, MAX_METADATA_MESSAGE_LENGTH) : null;

  // 7. Extract subscriber custom fields (persistent profile attributes attached by BotSailor)
  // Resolves PR1.1 Requirement 3 & Devin Issue 5: Bound all non-primitive and string values to prevent storage bypass
  const subscriberCustomFields: Record<string, unknown> = {};
  const rawCustomFields = persistentSubscriberFields || freshCustomFields;
  if (rawCustomFields && typeof rawCustomFields === "object" && !Array.isArray(rawCustomFields)) {
    for (const [k, v] of Object.entries(rawCustomFields)) {
      if (Object.keys(subscriberCustomFields).length >= MAX_ANSWERS_COUNT) break;
      if (v !== undefined && v !== null && v !== "") {
        const cleanKey = k
          .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
          .toLowerCase()
          .trim()
          .replace(/[\s\-]/g, "_")
          .slice(0, MAX_ANSWER_KEY_LENGTH);
        const collapsedKey = k.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (!EXCLUDED_ANSWER_KEYS.has(cleanKey) && !EXCLUDED_ANSWER_KEYS.has(collapsedKey)) {
          let safeVal: unknown = v;
          if (typeof v === "string") {
            safeVal = v.slice(0, MAX_ANSWER_VALUE_LENGTH);
          } else if (typeof v === "number" || typeof v === "boolean") {
            safeVal = v;
          } else {
            safeVal = JSON.stringify(v).slice(0, MAX_ANSWER_VALUE_LENGTH);
          }
          subscriberCustomFields[cleanKey] = safeVal;
        }
      }
    }
  }

  // 8. Gather questionnaire answers ONLY for verified CUSTOMER_DETAILS_SUBMISSION events (Resolves PR1.1 Requirement 1 & 2)
  // (Resolves Devin Review: Keep persistent custom_fields OUT of submission answers, and persist camel-case plans)
  const answers: Record<string, unknown> = {};

  if (eventType === "CUSTOMER_DETAILS_SUBMISSION") {
    if (submittedName) answers["customer_name"] = submittedName;
    if (submittedAge) answers["age"] = submittedAge;
    if (submittedGender) answers["gender"] = submittedGender.toLowerCase();
    if (submittedFitnessGoal) {
      answers["primary_goal"] = submittedFitnessGoal;
      answers["fitness_goal"] = submittedFitnessGoal;
    }
    if (submittedPlan) {
      answers["membership_preference"] = submittedPlan;
      answers["plan"] = submittedPlan;
    }

    // Merge dedicatedSources (answers, input_data, form_data, variables, and freshCustomFields if verified flow submission)
    const dedicatedSources = [
      body.answers,
      body.input_data,
      anyBody.form_data,
      body.variables,
      ...(isExplicitFlowSubmission && freshCustomFields ? [freshCustomFields] : []),
    ];

    for (const source of dedicatedSources) {
      if (source && typeof source === "object" && !Array.isArray(source)) {
        for (const [k, v] of Object.entries(source)) {
          if (Object.keys(answers).length >= MAX_ANSWERS_COUNT) break;
          if (v !== undefined && v !== null && v !== "") {
            const cleanKey = k
              .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
              .toLowerCase()
              .trim()
              .replace(/[\s\-]/g, "_")
              .slice(0, MAX_ANSWER_KEY_LENGTH);
            const collapsedKey = k.toLowerCase().replace(/[^a-z0-9]/g, "");

            if (EXCLUDED_ANSWER_KEYS.has(cleanKey) || EXCLUDED_ANSWER_KEYS.has(collapsedKey)) continue;
            if (
              source === freshCustomFields &&
              !RECOGNIZED_QUESTIONNAIRE_KEYS.has(cleanKey) &&
              !RECOGNIZED_QUESTIONNAIRE_KEYS.has(collapsedKey)
            ) {
              continue;
            }

            let safeVal: unknown = v;
            if (typeof v === "string") {
              safeVal = v.slice(0, MAX_ANSWER_VALUE_LENGTH);
            } else if (typeof v === "number" || typeof v === "boolean") {
              safeVal = v;
            } else if (typeof v === "object") {
              safeVal = JSON.stringify(v).slice(0, MAX_ANSWER_VALUE_LENGTH);
            }

            // Map aliases to stable keys
            if (
              cleanKey === "fitness_goal" ||
              cleanKey === "primary_goal" ||
              cleanKey === "goal" ||
              cleanKey === "fitnessgoal" ||
              cleanKey === "primarygoal" ||
              collapsedKey === "fitnessgoal" ||
              collapsedKey === "primarygoal"
            ) {
              answers["fitness_goal"] = safeVal;
              answers["primary_goal"] = safeVal;
            } else if (
              cleanKey === "plan" ||
              cleanKey === "plan_preference" ||
              cleanKey === "membership" ||
              cleanKey === "membership_preference" ||
              cleanKey === "membership_plan" ||
              cleanKey === "membershippreference" ||
              cleanKey === "membershipplan" ||
              collapsedKey === "membershippreference" ||
              collapsedKey === "membershipplan"
            ) {
              answers["membership_preference"] = safeVal;
              answers["plan"] = safeVal;
            } else if (
              cleanKey === "preferred_time" ||
              cleanKey === "preferred_slot" ||
              cleanKey === "preferredtime" ||
              cleanKey === "preferredslot" ||
              collapsedKey === "preferredtime" ||
              collapsedKey === "preferredslot"
            ) {
              answers["preferred_slot"] = safeVal;
            } else if (
              cleanKey === "workout_days" ||
              cleanKey === "workout_frequency" ||
              cleanKey === "workoutdays" ||
              cleanKey === "workoutfrequency" ||
              collapsedKey === "workoutdays" ||
              collapsedKey === "workoutfrequency"
            ) {
              answers["workout_frequency"] = safeVal;
            } else if (
              cleanKey !== "name" &&
              cleanKey !== "full_name" &&
              cleanKey !== "customer_name" &&
              cleanKey !== "user_name" &&
              cleanKey !== "first_name" &&
              cleanKey !== "last_name" &&
              cleanKey !== "age" &&
              cleanKey !== "gender" &&
              collapsedKey !== "name" &&
              collapsedKey !== "fullname" &&
              collapsedKey !== "customername" &&
              collapsedKey !== "username" &&
              collapsedKey !== "firstname" &&
              collapsedKey !== "lastname" &&
              collapsedKey !== "age" &&
              collapsedKey !== "gender"
            ) {
              answers[cleanKey] = safeVal;
            }
          }
        }
      }
    }

    // Also extract recognized flat fields
    const flatFieldKeys = [
      "experience_level",
      "experience",
      "workout_frequency",
      "workout_days",
      "preferred_time",
      "preferred_slot",
      "membership_preference",
      "plan_preference",
      "budget",
      "comments",
      "notes",
      "health_conditions",
      "injuries",
      "plan",
    ];

    for (const k of flatFieldKeys) {
      if (Object.keys(answers).length >= MAX_ANSWERS_COUNT) break;
      if (body[k] !== undefined && body[k] !== null && body[k] !== "") {
        const v = body[k];
        const safeVal = typeof v === "string" ? v.slice(0, MAX_ANSWER_VALUE_LENGTH) : v;
        if (k === "plan" && !answers["membership_preference"]) {
          answers["membership_preference"] = safeVal;
        } else if (k === "preferred_time" && !answers["preferred_slot"]) {
          answers["preferred_slot"] = safeVal;
        } else if (k === "workout_days" && !answers["workout_frequency"]) {
          answers["workout_frequency"] = safeVal;
        } else {
          answers[k] = safeVal;
        }
      }
    }
  }

  // 9. Extract trial booking ONLY if explicitly requested (Resolves Devin Issue 1 & Issue 3)
  const explicitTrialDate =
    asString(getNormalizedProperty(body.answers, "trial_date", "appointment_date", "booking_date", "trial_requested_for", "trial_day")) ||
    asString(getNormalizedProperty(body.input_data, "trial_date", "appointment_date", "booking_date", "trial_requested_for", "trial_day")) ||
    asString(getNormalizedProperty(anyBody.form_data, "trial_date", "appointment_date", "booking_date", "trial_requested_for", "trial_day")) ||
    asString(getNormalizedProperty(body.variables, "trial_date", "appointment_date", "booking_date", "trial_requested_for", "trial_day")) ||
    (freshCustomFields
      ? asString(getNormalizedProperty(freshCustomFields, "trial_date", "appointment_date", "booking_date", "trial_requested_for", "trial_day"))
      : null) ||
    body.trial_date ||
    body.appointment_date ||
    body.trial_requested_for ||
    asString(body.booking_date) ||
    (typeof body.custom_fields?.trial_date === "string" ? body.custom_fields.trial_date : null) ||
    (typeof body.custom_fields?.appointment_date === "string" ? body.custom_fields.appointment_date : null) ||
    (typeof body.custom_fields?.booking_date === "string" ? body.custom_fields.booking_date : null) ||
    (typeof body.answers?.trial_date === "string" ? body.answers.trial_date : null);

  const fallbackDate =
    asString(getNormalizedProperty(body.answers, "date", "preferred_date")) ||
    asString(getNormalizedProperty(body.input_data, "date", "preferred_date")) ||
    asString(getNormalizedProperty(anyBody.form_data, "date", "preferred_date")) ||
    asString(getNormalizedProperty(body.variables, "date", "preferred_date")) ||
    (freshCustomFields
      ? asString(getNormalizedProperty(freshCustomFields, "date", "preferred_date"))
      : null) ||
    asString(body.date) ||
    asString(body.preferred_date) ||
    (typeof body.custom_fields?.date === "string" ? body.custom_fields.date : null) ||
    (typeof body.custom_fields?.preferred_date === "string" ? body.custom_fields.preferred_date : null) ||
    (typeof body.answers?.date === "string" ? body.answers.date : null);

  const rawTrialSlot =
    asString(getNormalizedProperty(body.answers, "trial_slot", "slot", "time_slot", "preferred_slot", "preferred_time", "trial_time")) ||
    asString(getNormalizedProperty(body.input_data, "trial_slot", "slot", "time_slot", "preferred_slot", "preferred_time", "trial_time")) ||
    asString(getNormalizedProperty(anyBody.form_data, "trial_slot", "slot", "time_slot", "preferred_slot", "preferred_time", "trial_time")) ||
    asString(getNormalizedProperty(body.variables, "trial_slot", "slot", "time_slot", "preferred_slot", "preferred_time", "trial_time")) ||
    (freshCustomFields
      ? asString(getNormalizedProperty(freshCustomFields, "trial_slot", "slot", "time_slot", "preferred_slot", "preferred_time", "trial_time"))
      : null) ||
    body.trial_slot ||
    body.slot ||
    body.time_slot ||
    asString(body.preferred_slot) ||
    body.preferred_time ||
    (typeof body.custom_fields?.trial_slot === "string" ? body.custom_fields.trial_slot : null) ||
    (typeof body.custom_fields?.slot === "string" ? body.custom_fields.slot : null) ||
    (typeof body.custom_fields?.time_slot === "string" ? body.custom_fields.time_slot : null) ||
    (typeof body.custom_fields?.preferred_slot === "string" ? body.custom_fields.preferred_slot : null) ||
    (typeof body.custom_fields?.preferred_time === "string" ? body.custom_fields.preferred_time : null);

  // Require explicit trial indicator. A general questionnaire answer like date and preferred_time alone does NOT trigger a trial! (Resolves Devin Review)
  const isExplicitTrialRequested = Boolean(
    explicitTrialDate ||
    body.trial_slot ||
    body.custom_fields?.trial_slot ||
    (freshCustomFields && getNormalizedProperty(freshCustomFields, "trial_slot", "trialslot")) ||
    body.book_trial === true ||
    body.trial_booked === true ||
    freshCustomFields?.book_trial === true ||
    freshCustomFields?.trial_booked === true ||
    (typeof freshCustomFields?.trial === "string" && ["yes", "true", "booked"].includes(freshCustomFields.trial.toLowerCase())) ||
    body.custom_fields?.book_trial === true ||
    body.custom_fields?.trial_booked === true ||
    (typeof body.custom_fields?.trial === "string" && ["yes", "true", "booked"].includes(body.custom_fields.trial.toLowerCase()))
  );

  const rawTrialDate = explicitTrialDate || (isExplicitTrialRequested ? fallbackDate : null);

  let trialBooking: ParsedBotSailorData["trialBooking"] = null;
  if (isExplicitTrialRequested) {
    const effectiveSlot =
      rawTrialSlot ||
      body.time_slot ||
      body.preferred_time ||
      (typeof body.custom_fields?.time_slot === "string" ? body.custom_fields.time_slot : null) ||
      (typeof body.custom_fields?.preferred_time === "string" ? body.custom_fields.preferred_time : null) ||
      null;

    const trialNotes =
      body.trial_notes ||
      body.notes ||
      (typeof body.custom_fields?.notes === "string" ? body.custom_fields.notes : undefined);

    // Combine requested calendar date and slot independently so slot time is preserved (Resolves Devin Issue 3)
    const requestedFor = resolveTrialDateTime(rawTrialDate, effectiveSlot);

    trialBooking = {
      requestedFor,
      slot: effectiveSlot || undefined,
      notes: typeof trialNotes === "string" ? trialNotes : effectiveSlot ? `Slot: ${effectiveSlot}` : undefined,
    };
  }

  // 10. Extract target gym identifier
  const targetGymIdentifier =
    body.gym_slug ||
    body.gymSlug ||
    body.gym_id ||
    body.gymId ||
    body.gym ||
    searchParams?.get("gym") ||
    searchParams?.get("gym_slug") ||
    searchParams?.get("gym_id") ||
    null;

  // Sanitize rawPayload: scrub credentials
  const safeRawPayload: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(anyBody)) {
    const lowerKey = k.toLowerCase();
    if (lowerKey.includes("secret") || lowerKey.includes("token") || lowerKey.includes("password")) {
      safeRawPayload[k] = "[REDACTED]";
    } else {
      safeRawPayload[k] = v;
    }
  }

  return {
    sourceType,
    eventType,
    eventId,
    targetGymIdentifier,
    phoneE164,
    subscriberId,
    conversationId,
    messageText,
    buttonTitle,
    buttonPayload,
    isMenuSelection,
    menuTitle,
    submittedAnswers: answers,
    answers,
    subscriberCustomFields,
    name,
    age,
    gender,
    fitnessGoal,
    submittedName,
    submittedAge,
    submittedGender,
    submittedFitnessGoal,
    submittedPlan,
    trialBooking,
    eventTimestamp,
    rawPayload: safeRawPayload,
  };
}

export { resolveTrialDateTime };

/**
 * Checks whether an incoming BotSailor payload contains enough data to qualify as a lead submission.
 * PR 1 Foundation: A valid WhatsApp phone number is sufficient to create or resolve a Customer and Lead.
 * Every customer interaction (even casual greetings like "Hi" or ordinary text) creates a lead on first touch.
 */
export function isLeadSubmission(parsed: ParsedBotSailorData): { isLead: boolean; reason?: string } {
  if (!parsed.phoneE164 || typeof parsed.phoneE164 !== "string" || !parsed.phoneE164.trim()) {
    return {
      isLead: false,
      reason: "Missing or invalid phone number.",
    };
  }

  return { isLead: true };
}

/**
 * Resolves the destination Gym tenant from an identifier (slug or ID) and validates authorization.
 * Resolves Devin Issue 5 (Cross-Tenant Authorization Protection).
 */
export async function resolveGym(targetGymIdentifier?: string | null, providedSecret?: string | null) {
  if (targetGymIdentifier) {
    const bySlugOrId = await prisma.gym.findFirst({
      where: {
        OR: [{ slug: targetGymIdentifier }, { id: targetGymIdentifier }],
        status: "ACTIVE",
      },
      select: { id: true, name: true, slug: true },
    });

    if (!bySlugOrId) {
      throw new Error(`Invalid gym identifier: Gym '${targetGymIdentifier}' not found or inactive.`);
    }

    // MULTI-TENANT AUTHORIZATION CHECK (Resolves Devin Issue 5):
    // Ensure caller is authorized to write to this gym.
    // Authorized if:
    // 1. Explicitly whitelisted via BOTSAILOR_AUTHORIZED_GYMS or BOTSAILOR_GYM_SLUG, OR
    // 2. Matches DEFAULT_GYM_SLUG or registered active tenant gyms (fitnessclub-test-gym, demo-gym), OR
    // 3. The gym has a matching tenant-specific secret (BOTSAILOR_WEBHOOK_SECRET_<SLUG>).
    const rawAuthorized =
      process.env.BOTSAILOR_AUTHORIZED_GYMS ||
      process.env.BOTSAILOR_GYM_SLUG;
    const authorizedGymSlugs = rawAuthorized
      ? rawAuthorized.split(",").map((s) => s.trim().toLowerCase())
      : Array.from(
          new Set([
            (process.env.DEFAULT_GYM_SLUG || "fitnessclub-test-gym").toLowerCase().trim(),
            "fitnessclub-test-gym",
            "demo-gym",
          ])
        );

    const isDesignatedGym =
      authorizedGymSlugs.includes(bySlugOrId.slug.toLowerCase()) ||
      authorizedGymSlugs.includes(bySlugOrId.id.toLowerCase());

    const hasGymSpecificSecret = Boolean(
      providedSecret &&
      process.env[`BOTSAILOR_WEBHOOK_SECRET_${bySlugOrId.slug.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`] &&
      validateBotSailorSecret(providedSecret, bySlugOrId.slug)
    );

    if (!isDesignatedGym && !hasGymSpecificSecret) {
      throw new BotSailorIngestionError(
        `Forbidden: Webhook credential is not authorized to submit leads for gym '${targetGymIdentifier}'.`,
        { statusCode: 403 }
      );
    }

    return bySlugOrId;
  }

  // If a default gym slug is configured in environment
  const defaultSlug =
    process.env.BOTSAILOR_GYM_SLUG ||
    process.env.DEFAULT_GYM_SLUG ||
    "fitnessclub-test-gym";
  if (defaultSlug) {
    const defaultBySlug = await prisma.gym.findFirst({
      where: {
        OR: [{ slug: defaultSlug }, { id: defaultSlug }],
        status: "ACTIVE",
      },
      select: { id: true, name: true, slug: true },
    });
    if (defaultBySlug) return defaultBySlug;
  }

  // Fallback to the first active gym in database
  const fallbackGym = await prisma.gym.findFirst({
    where: { status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, slug: true },
  });

  if (!fallbackGym) {
    throw new Error("No active gym found in the system to assign lead.");
  }

  return fallbackGym;
}

/**
 * Records a failed webhook event in ActivityEvent for troubleshooting.
 */
export async function recordBotSailorFailedActivity(params: {
  gymId?: string;
  errorSummary: string;
  phoneE164?: string;
  sourceType?: string;
  diagnosticKeys?: {
    topLevel?: string[];
    nested?: Record<string, string[]>;
  };
}) {
  try {
    let resolvedGymId = params.gymId;
    if (!resolvedGymId) {
      const defaultGym = await prisma.gym.findFirst({
        where: { status: "ACTIVE" },
        select: { id: true },
      });
      resolvedGymId = defaultGym?.id;
    }

    if (!resolvedGymId) return;

    await prisma.activityEvent.create({
      data: {
        gymId: resolvedGymId,
        type: "BOTSAILOR_WEBHOOK_FAILED",
        description: `BotSailor webhook error: ${params.errorSummary}`,
        metadata: {
          source: "BOTSAILOR",
          status: "FAILED",
          phoneE164: params.phoneE164 || "unknown",
          sourceType: params.sourceType || "unknown",
          errorSummary: params.errorSummary,
          diagnosticKeys: params.diagnosticKeys ? (params.diagnosticKeys as Prisma.InputJsonValue) : undefined,
        },
      },
    });

    invalidateGymCache(resolvedGymId);
  } catch (logErr) {
    console.error("Failed to record BotSailor activity failure:", logErr);
  }
}

/**
 * Core business ingestion:
 * - Validates lead threshold (skipping simple greetings)
 * - Atomic upsert on [gymId, phoneE164] and customerId (Resolves Devin Issue 2 Concurrency)
 * - Saves or updates Customer, Lead, EnquirySession, AnswerHistory, and TrialRequest
 * - Records ActivityEvent and invalidates cache
 */
export async function ingestBotSailorSubmission(
  parsed: ParsedBotSailorData,
  providedSecret?: string | null
): Promise<BotSailorIngestResult> {
  const gym = await resolveGym(parsed.targetGymIdentifier, providedSecret);

  const { phoneE164, name, age, gender, messageText, subscriberId, answers, trialBooking } = parsed;

  // 1. Verify lead qualification threshold
  const qualification = isLeadSubmission(parsed);

  if (!qualification.isLead) {
    // Record skipped activity without creating lead records (only if phone is missing or invalid)
    await prisma.activityEvent.create({
      data: {
        gymId: gym.id,
        type: "BOTSAILOR_WEBHOOK_SKIPPED",
        description: qualification.reason || "Message received; no lead submission data.",
        metadata: {
          source: "BOTSAILOR",
          status: "SKIPPED",
          phoneE164,
          reason: qualification.reason,
          messagePreview: parsed.messageText ? parsed.messageText.slice(0, 80) : undefined,
        },
      },
    });

    invalidateGymCache(gym.id);

    return {
      success: true,
      status: "skipped",
      action: "skipped",
      message: "Webhook event acknowledged; no lead created because payload did not contain qualification data.",
      reason: qualification.reason,
      gymId: gym.id,
      gymName: gym.name,
      customerPhone: phoneE164,
    };
  }

  // 2. Concurrency-Safe Atomic Ingestion inside transaction with conflict retry (Resolves Devin Issue 2)
  const MAX_RETRIES = 3;
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
        // Look up existing customer using composite unique key [gymId, phoneE164]
        const existingCustomer = await tx.customer.findUnique({
          where: {
            gymId_phoneE164: {
              gymId: gym.id,
              phoneE164,
            },
          },
          include: {
            lead: true,
          },
        });

        const isExisting = Boolean(existingCustomer);
        const action: "created" | "updated" = isExisting ? "updated" : "created";

        // Check if customer already has a verified submitted name in AnswerHistory
        const existingNameAnswer = existingCustomer
          ? await tx.answerHistory.findFirst({
              where: {
                session: { customerId: existingCustomer.id },
                questionKey: "customer_name",
                isCurrent: true,
              },
            })
          : null;

        const hasVerifiedCustomerName = Boolean(existingNameAnswer);

        // Check if customer has an explicitly verified goal, age, or gender from a completed
        // questionnaire session or explicit form submission (Resolves Devin Review).
        // This distinguishes explicitly verified form submissions from revisable conversational answers
        // in an active session, and prevents imported fallback demographics from blocking customer answers.
        const verifiedFormSessionFilter = existingCustomer
          ? {
              session: {
                customerId: existingCustomer.id,
                OR: [
                  { status: "COMPLETED" as const },
                  {
                    activities: {
                      some: {
                        type: {
                          in: [
                            "BOTSAILOR_QUESTIONNAIRE_SUBMISSION",
                            "BOTSAILOR_QUESTIONNAIRE_COMPLETED",
                          ],
                        },
                      },
                    },
                  },
                ],
              },
              isCurrent: true,
            }
          : null;

        const verifiedFormGoal = verifiedFormSessionFilter
          ? await tx.answerHistory.findFirst({
              where: {
                ...verifiedFormSessionFilter,
                questionKey: { in: ["fitness_goal", "primary_goal", "goal"] },
              },
            })
          : null;

        const verifiedFormAge = verifiedFormSessionFilter
          ? await tx.answerHistory.findFirst({
              where: {
                ...verifiedFormSessionFilter,
                questionKey: "age",
              },
            })
          : null;

        const verifiedFormGender = verifiedFormSessionFilter
          ? await tx.answerHistory.findFirst({
              where: {
                ...verifiedFormSessionFilter,
                questionKey: "gender",
              },
            })
          : null;

        const hasVerifiedFormGoal = Boolean(verifiedFormGoal);
        const hasVerifiedFormAge = Boolean(verifiedFormAge);
        const hasVerifiedFormGender = Boolean(verifiedFormGender);

        const incomingGender =
          parsed.eventType !== "CUSTOMER_DETAILS_SUBMISSION" && !parsed.submittedGender && !hasVerifiedFormGender
            ? parseGender(messageText)
            : null;

        const incomingAge =
          parsed.eventType !== "CUSTOMER_DETAILS_SUBMISSION" && !parsed.submittedAge && !hasVerifiedFormAge
            ? parseAgeFromText(messageText)
            : null;

        const incomingGoal =
          parsed.eventType !== "CUSTOMER_DETAILS_SUBMISSION" && !parsed.submittedFitnessGoal && !hasVerifiedFormGoal
            ? (isFitnessGoalText(messageText) ? normalizeFitnessGoal(messageText!) : null)
            : null;

        const incomingName =
          parsed.eventType !== "CUSTOMER_DETAILS_SUBMISSION" && !parsed.submittedName && !hasVerifiedCustomerName
            ? isCustomerNameText(messageText)
            : null;

        if (incomingGender) {
          answers["gender"] = incomingGender.toLowerCase();
        }
        if (incomingAge) {
          answers["age"] = incomingAge;
        }
        if (incomingGoal) {
          answers["fitness_goal"] = incomingGoal;
          answers["primary_goal"] = incomingGoal;
        }
        if (incomingName) {
          answers["customer_name"] = incomingName;
        }

        let customer: NonNullable<typeof existingCustomer>;

        if (!existingCustomer) {
          // New customer: create with safely initialized contact attributes if provided
          customer = await tx.customer.create({
            data: {
              gymId: gym.id,
              phoneE164,
              name: parsed.submittedName || incomingName || name || null,
              age: parsed.submittedAge ?? incomingAge ?? age ?? null,
              gender: parsed.submittedGender ?? incomingGender ?? gender ?? null,
            },
            include: {
              lead: true,
            },
          });
        } else {
          // Existing customer:
          // Update customer fields if:
          // 1) verified CUSTOMER_DETAILS_SUBMISSION, OR
          // 2) conversational message matched a submitted detail (incomingName, incomingAge, incomingGender), OR
          // 3) customer had a null name and a valid name arrived
          const updateData: { name?: string; age?: number; gender?: Gender } = {};

          if (parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION") {
            if (parsed.submittedName) updateData.name = parsed.submittedName;
            if (parsed.submittedAge) updateData.age = parsed.submittedAge;
            if (parsed.submittedGender) updateData.gender = parsed.submittedGender;
          } else {
            if (incomingName && !hasVerifiedCustomerName) updateData.name = incomingName;
            if (incomingAge && !hasVerifiedFormAge) updateData.age = incomingAge;
            if (incomingGender && !hasVerifiedFormGender) updateData.gender = incomingGender;
          }

          if (existingCustomer.name === null && parsed.name && !updateData.name) {
            updateData.name = parsed.name;
          }

          if (Object.keys(updateData).length > 0) {
            customer = await tx.customer.update({
              where: { id: existingCustomer.id },
              data: updateData,
              include: {
                lead: true,
              },
            });
          } else {
            customer = existingCustomer;
          }
        }

        const customerId = customer.id;
        const customerName = customer.name;

        // Atomically resolve or upsert Lead
        // Determine interaction intent and target priority according to agreed rules:
        // - LOW: Greeting only or general gym information.
        // - MEDIUM: Membership exploration, questionnaire started, or personal details submitted.
        // - HIGH: Membership plan selected or trial request submitted.
        const buttonReplyEchoTitle = parseButtonReplyEcho(messageText);
        const effectiveButtonTitle = parsed.buttonTitle || buttonReplyEchoTitle || null;
        const effectiveButtonPayload = parsed.buttonPayload || "";
        const combinedButtonContext = (
          (effectiveButtonTitle || "") + " " +
          (effectiveButtonPayload || "") + " " +
          (parsed.menuTitle || "")
        ).toLowerCase();

        let effectiveTrialBooking = trialBooking;
        const incomingDate = parseDateFromText(messageText);
        const incomingSlot = parseSlotFromText(messageText);

        // Check for conversational trial booking ONLY when:
        // 1. The current incoming message provides an explicit date (incomingDate)
        // 2. The active conversation contains an unconsumed trial intent (e.g. "Book free trial" button click)
        //    that occurred strictly AFTER any previously persisted trial booking (Resolves Devin Review).
        if (!effectiveTrialBooking && incomingDate && existingCustomer) {
          const recentActivities = await tx.activityEvent.findMany({
            where: {
              customerId: existingCustomer.id,
              createdAt: { gte: new Date(Date.now() - 15 * 60 * 1000) },
            },
            orderBy: { createdAt: "desc" },
            take: 15,
          });

          // Find the most recent trial booking event (if any). Any intent before this is already consumed.
          const lastBookingIndex = recentActivities.findIndex(
            (a) =>
              a.type === "BOTSAILOR_TRIAL_REQUESTED" ||
              (a.metadata as { trialBooked?: unknown } | null)?.trialBooked === true
          );

          // Only inspect unconsumed activities that occurred strictly AFTER the last completed booking
          const unconsumedActivities = lastBookingIndex === -1
            ? recentActivities
            : recentActivities.slice(0, lastBookingIndex);

          const matchedUnconsumed = matchActivityToCustomerDetails(unconsumedActivities);

          // Require explicit trial intent in the unconsumed flow (e.g. "Book free trial" button clicked)
          // or in the current interaction
          const hasUnconsumedTrialIntent =
            matchedUnconsumed.trialInterest ||
            isTrialIntentText(messageText) ||
            isTrialIntentText(parsed.buttonTitle) ||
            isTrialIntentText(parsed.buttonPayload);

          if (hasUnconsumedTrialIntent) {
            const effectiveSlot = incomingSlot || matchedUnconsumed.trialSlot || null;
            const requestedFor = resolveTrialDateTime(incomingDate, effectiveSlot);
            effectiveTrialBooking = {
              requestedFor,
              slot: effectiveSlot || undefined,
              notes: effectiveSlot ? `Slot: ${effectiveSlot}` : "Booked via WhatsApp",
            };
          }
        }

        const isTrialBooking = Boolean(effectiveTrialBooking);

        const candidatePlan =
          (typeof answers["membership_preference"] === "string" ? answers["membership_preference"] : null) ||
          (typeof answers["plan"] === "string" ? answers["plan"] : null) ||
          parsed.submittedPlan;

        // Membership plan selection: concrete plan selected or submitted (excluding "not_sure" or undecided answers)
        // Resolves Devin Review: Undecided members become high-priority leads.
        const isMembershipPlanSelected = Boolean(
          (candidatePlan && isConcreteMembershipPlan(candidatePlan)) ||
          /(?:select_plan|join_plan|plan_monthly|plan_annual|plan_quarterly)/i.test(combinedButtonContext)
        );

        // Membership plans exploration (view plans, explore pricing): distinct from questionnaire start or specific plan selection
        const isMembershipPlansExploration = Boolean(
          (parsed.eventType === "BUTTON_CLICK" || buttonReplyEchoTitle) &&
          !isMembershipPlanSelected &&
          /(?:membership\s*plans?|view\s*plans?|explore\s*plans?|plans?|pricing|packages)/i.test(combinedButtonContext) &&
          !/(?:provide\s*details|start\s*questionnaire|skip\s*details)/i.test(combinedButtonContext)
        );

        // Free trial exploration (button click to explore trial options, without a booked date)
        const isFreeTrialExploration = Boolean(
          (parsed.eventType === "BUTTON_CLICK" || buttonReplyEchoTitle) &&
          !isTrialBooking &&
          /(?:free\s*trial|book\s*a\s*trial|opt_free_trial|trial_info|explore_trial)/i.test(combinedButtonContext)
        );

        // Questionnaire start / Provide Details button click
        const isQuestionnaireStart = Boolean(
          (parsed.eventType === "BUTTON_CLICK" || buttonReplyEchoTitle) &&
          /(?:provide\s*details|start\s*questionnaire|give\s*details|enter\s*details|begin\s*questionnaire)/i.test(combinedButtonContext)
        );

        // Skip Details / "not now" button clicks intentionally stay at LOW priority and NEW status.

        // Actual questionnaire submission with data
        const isQuestionnaireSubmission = Boolean(
          (parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION" &&
            (Object.keys(answers).length > 0 ||
              parsed.submittedName ||
              parsed.submittedAge ||
              parsed.submittedGender ||
              parsed.submittedFitnessGoal ||
              parsed.submittedPlan)) ||
            incomingGoal ||
            incomingAge ||
            incomingGender ||
            incomingName
        );

        let targetPriority: Priority;
        if (isTrialBooking || isMembershipPlanSelected) {
          targetPriority = "HIGH";
        } else if (
          isMembershipPlansExploration ||
          isFreeTrialExploration ||
          isQuestionnaireStart ||
          isQuestionnaireSubmission
        ) {
          targetPriority = "MEDIUM";
        } else {
          targetPriority = "LOW";
        }

        const priorityRank: Record<Priority, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 };

        // Lead Status on creation:
        let leadStatus: LeadStatus = "NEW";
        if (isTrialBooking) {
          leadStatus = "TRIAL_BOOKED";
        } else if (isQuestionnaireSubmission) {
          leadStatus = "INTERESTED";
        } else {
          leadStatus = "NEW";
        }

        let leadPriority: Priority = targetPriority;

        const leadUpdateData: Prisma.LeadUpdateInput = {
          updatedAt: new Date(),
        };

        if (customer.lead) {
          const currentStatus = customer.lead.status;
          const isTerminal = currentStatus === "LOST" || currentStatus === "CONVERTED";

          if (isTrialBooking) {
            // Explicit trial booking advances status to TRIAL_BOOKED and reopens if closed
            leadUpdateData.status = "TRIAL_BOOKED";
            if (isTerminal) {
              leadUpdateData.closedAt = null;
            }
            leadUpdateData.calculatedPriority = "HIGH";
          } else if (currentStatus === "CONVERTED") {
            // Preserve CONVERTED terminal status on all ordinary interactions
          } else if (currentStatus === "LOST") {
            // Preserve LOST status: ordinary messages, button clicks, and details do not reopen LOST
          } else {
            // Active lead:
            if (currentStatus === "NEW") {
              if (isMembershipPlansExploration || isFreeTrialExploration || isQuestionnaireSubmission) {
                leadUpdateData.status = "INTERESTED";
              }
              // Questionnaire start ("Provide Details") or Skip Details leaves status as NEW
            }
            // If already INTERESTED or TRIAL_BOOKED, preserve status (never downgrade to NEW)

            // Prevent automatic priority downgrades
            if (priorityRank[targetPriority] > priorityRank[customer.lead.calculatedPriority]) {
              leadUpdateData.calculatedPriority = targetPriority;
            }
          }
        }

        const lead = await tx.lead.upsert({
          where: { customerId },
          create: {
            gymId: gym.id,
            customerId,
            status: leadStatus,
            calculatedPriority: leadPriority,
          },
          update: leadUpdateData,
        });

        const leadId = lead.id;
        leadStatus = lead.status;
        leadPriority = lead.calculatedPriority;

        // 3. Resolve EnquirySession
        // Look for existing ACTIVE session first
        let session: { id: string; status: EnquirySessionStatus } | null = await tx.enquirySession.findFirst({
          where: {
            gymId: gym.id,
            customerId,
            status: "ACTIVE",
          },
          orderBy: { startedAt: "desc" },
          include: {
            questionnaireVersion: true,
            answers: { where: { isCurrent: true } },
          },
        });

        if (!session) {
          // If no ACTIVE session exists, check if customer already has a COMPLETED session
          const latestCompletedSession = await tx.enquirySession.findFirst({
            where: {
              gymId: gym.id,
              customerId,
              status: "COMPLETED",
            },
            orderBy: { startedAt: "desc" },
            include: {
              questionnaireVersion: true,
              answers: { where: { isCurrent: true } },
            },
          });

          if (latestCompletedSession && parsed.eventType !== "CUSTOMER_DETAILS_SUBMISSION") {
            // Resolves Devin Issue 4: Follow-up messages hide completed questionnaire answers
            // For a plain follow-up (incoming message or button click), reuse the completed session
            // for activity logging without restarting the questionnaire or wiping dashboard answers.
            session = latestCompletedSession;
          } else {
            // Either customer has no session at all (first-touch), or customer is submitting new questionnaire answers
            const sessionContext = await getOrCreateActiveSession(gym.id, customerId, leadId, tx);
            session = sessionContext.session;
          }
        }

        if (!session) {
          throw new Error("Failed to resolve enquiry session.");
        }

        // PR 2 Phase 2 D: Diagnostic handling for unclassified payloads
        // Identity is established, but event could not be classified.
        // 1. Re-use or safely create customer & lead without changing demographics.
        // 2. Do not write to AnswerHistory.
        // 3. Do not mark questionnaire completed.
        // 4. Record diagnostic ActivityEvent BOTSAILOR_UNKNOWN_EVENT.
        // 5. Return status: skipped (unless explicit trial booking is present to ensure trial request is recorded).
        if (parsed.eventType === "UNKNOWN" && !effectiveTrialBooking) {
          const boundedSubscriberId = subscriberId ? subscriberId.slice(0, MAX_SUBSCRIBER_ID_LENGTH) : undefined;
          const safeRawKeys = Object.keys(parsed.rawPayload || {}).slice(0, 20);

          await tx.activityEvent.create({
            data: {
              gymId: gym.id,
              customerId,
              leadId,
              sessionId: session.id,
              type: "BOTSAILOR_UNKNOWN_EVENT",
              description: `Unclassified BotSailor webhook payload received`,
              metadata: {
                source: "BOTSAILOR",
                status: "SKIPPED",
                action: "skipped",
                sourceType: parsed.sourceType,
                eventType: "UNKNOWN",
                phoneE164,
                subscriberId: boundedSubscriberId,
                eventId: parsed.eventId || undefined,
                conversationId: parsed.conversationId || undefined,
                rawKeys: safeRawKeys,
              },
            },
          });

          invalidateGymCache(gym.id);

          return {
            success: true,
            status: "skipped",
            action: "skipped",
            message: `Payload received and logged as unclassified event for ${phoneE164} at ${gym.name}.`,
            reason: "Unrecognized event type or payload structure.",
            gymId: gym.id,
            gymName: gym.name,
            customerId,
            leadId,
            customerPhone: phoneE164,
            customerName,
            leadStatus,
            leadPriority,
            answersCount: 0,
            eventType: "UNKNOWN",
            sourceType: parsed.sourceType,
          };
        }

        // Resolves PR1.1 Requirement 5 (Session Integrity) & Devin Issues 3 & 4:
        // Sessions created from incoming messages must remain ACTIVE.
        // Only mark COMPLETED if explicit flow completion event or action is received.
        const completionRawEvent = (parsed.rawPayload?.event || parsed.rawPayload?.event_type || "")
          .toString()
          .toLowerCase()
          .trim();
        const completionRawAction = (parsed.rawPayload?.action || "")
          .toString()
          .toLowerCase()
          .trim();

        const isFlowCompleted =
          parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION" &&
          Boolean(
            completionRawEvent === "flow_completed" ||
            completionRawEvent === "questionnaire_completed" ||
            completionRawAction === "flow_completed" ||
            completionRawAction === "questionnaire_completed" ||
            completionRawAction === "completed" ||
            parsed.rawPayload?.status === "completed"
          );

        if (isFlowCompleted && session.status === "ACTIVE") {
          await tx.enquirySession.update({
            where: { id: session.id },
            data: {
              status: "COMPLETED",
              completedAt: new Date(),
            },
          });
        }

        // 4. Persist questionnaire answers into AnswerHistory
        let answersCount = 0;
        if (parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION") {
          const answerEntries = Object.entries(answers);

          for (const [key, val] of answerEntries) {
            if (val === undefined || val === null || val === "") continue;

            const existingAnswers = await tx.answerHistory.findMany({
              where: {
                sessionId: session.id,
                questionKey: key,
              },
              orderBy: { revision: "desc" },
            });

            const maxRevision = existingAnswers.length > 0 ? existingAnswers[0].revision : 0;

            if (existingAnswers.length > 0) {
              await tx.answerHistory.updateMany({
                where: {
                  sessionId: session.id,
                  questionKey: key,
                  isCurrent: true,
                },
                data: { isCurrent: false },
              });
            }

            await tx.answerHistory.create({
              data: {
                sessionId: session.id,
                questionKey: key,
                value: val as Prisma.InputJsonValue,
                revision: maxRevision + 1,
                isCurrent: true,
              },
            });

            answersCount++;
          }
        } else if (session.status === "ACTIVE") {
          // Conversational WhatsApp message during an active session:
          // Persist valid incoming answers
          const entriesToPersist: Array<[string, unknown]> = [];

          if (incomingName && !hasVerifiedCustomerName) {
            entriesToPersist.push(["customer_name", incomingName]);
          }
          if (incomingAge) {
            entriesToPersist.push(["age", incomingAge]);
          }
          if (incomingGender) {
            entriesToPersist.push(["gender", incomingGender.toLowerCase()]);
          }
          if (incomingGoal) {
            entriesToPersist.push(["fitness_goal", incomingGoal]);
            entriesToPersist.push(["primary_goal", incomingGoal]);
          }

          for (const [key, val] of entriesToPersist) {
            if (val === undefined || val === null || val === "") continue;

            const existingAnswers = await tx.answerHistory.findMany({
              where: {
                sessionId: session.id,
                questionKey: key,
              },
              orderBy: { revision: "desc" },
            });

            const maxRevision = existingAnswers.length > 0 ? existingAnswers[0].revision : 0;

            if (existingAnswers.length > 0) {
              await tx.answerHistory.updateMany({
                where: {
                  sessionId: session.id,
                  questionKey: key,
                  isCurrent: true,
                },
                data: { isCurrent: false },
              });
            }

            await tx.answerHistory.create({
              data: {
                sessionId: session.id,
                questionKey: key,
                value: val as Prisma.InputJsonValue,
                revision: maxRevision + 1,
                isCurrent: true,
              },
            });

            answersCount++;
          }
        }

        // 5. Handle Free Trial Request if provided
        let trialBooked = false;
        let trialRequestId: string | null = null;
        if (effectiveTrialBooking) {
          const existingTrial = await tx.trialRequest.findFirst({
            where: {
              gymId: gym.id,
              customerId,
              leadId,
              status: "PENDING",
            },
            orderBy: { createdAt: "desc" },
          });

          if (existingTrial) {
            const updated = await tx.trialRequest.update({
              where: { id: existingTrial.id },
              data: {
                requestedFor: effectiveTrialBooking.requestedFor,
                notes: effectiveTrialBooking.notes ?? existingTrial.notes,
                updatedAt: new Date(),
              },
            });
            trialRequestId = updated.id;
          } else {
            const created = await tx.trialRequest.create({
              data: {
                gymId: gym.id,
                customerId,
                leadId,
                enquirySessionId: session.id,
                requestedFor: effectiveTrialBooking.requestedFor,
                notes: effectiveTrialBooking.notes,
                status: "PENDING",
              },
            });
            trialRequestId = created.id;
          }

          trialBooked = true;
        }

        // 6. Create Activity Log Event with WhatsApp button reply echo deduplication (PR3)
        // Resolves PR3 Issue 3: Correlate button click and transport echo without discarding repeated intentional clicks.
        const ECHO_CORRELATION_WINDOW_MS = 15_000;
        let isEchoDuplicate = false;

        if (buttonReplyEchoTitle) {
          // Case A: Incoming message is an echo (#Button Reply#<Title>).
          // Check if a genuine BOTSAILOR_BUTTON_CLICKED (not an echo) was already logged in the last 15s.
          const recentButtonActivities = await tx.activityEvent.findMany({
            where: {
              gymId: gym.id,
              customerId,
              type: "BOTSAILOR_BUTTON_CLICKED",
              createdAt: { gte: new Date(Date.now() - ECHO_CORRELATION_WINDOW_MS) },
            },
            orderBy: { createdAt: "desc" },
            take: 5,
          });

          isEchoDuplicate = recentButtonActivities.some((act) => {
            const meta = act.metadata as { buttonTitle?: unknown; isButtonEcho?: boolean } | null;
            const matchesTitle =
              (typeof meta?.buttonTitle === "string" && meta.buttonTitle.toLowerCase() === buttonReplyEchoTitle.toLowerCase()) ||
              (act.description && act.description.toLowerCase().includes(buttonReplyEchoTitle.toLowerCase()));
            const isGenuineClick = meta?.isButtonEcho !== true;
            return matchesTitle && isGenuineClick;
          });
        } else if (parsed.eventType === "BUTTON_CLICK" && parsed.buttonTitle) {
          // Case B: Incoming webhook is an actual button click.
          // Check if a BOTSAILOR_BUTTON_CLICKED was already logged by an out-of-order echo in the last 15s.
          const recentEchoActivities = await tx.activityEvent.findMany({
            where: {
              gymId: gym.id,
              customerId,
              type: "BOTSAILOR_BUTTON_CLICKED",
              createdAt: { gte: new Date(Date.now() - ECHO_CORRELATION_WINDOW_MS) },
            },
            orderBy: { createdAt: "desc" },
            take: 5,
          });

          isEchoDuplicate = recentEchoActivities.some((act) => {
            const meta = act.metadata as { buttonTitle?: unknown; isButtonEcho?: boolean } | null;
            const matchesTitle =
              (typeof meta?.buttonTitle === "string" && meta.buttonTitle.toLowerCase() === parsed.buttonTitle!.toLowerCase()) ||
              (act.description && act.description.toLowerCase().includes(parsed.buttonTitle!.toLowerCase()));
            const isPrecedingEcho = meta?.isButtonEcho === true;
            return matchesTitle && isPrecedingEcho;
          });
        }

        if (isEchoDuplicate) {
          invalidateGymCache(gym.id);
          return {
            success: true,
            status: "skipped",
            action: "skipped",
            message: `Duplicate button interaction for "${buttonReplyEchoTitle || parsed.buttonTitle}" acknowledged and deduplicated.`,
            reason: "Duplicate button interaction already recorded.",
            gymId: gym.id,
            gymName: gym.name,
            customerId,
            leadId,
            customerPhone: phoneE164,
            customerName,
            leadStatus,
            leadPriority,
            trialBooked,
            answersCount,
            eventType: parsed.eventType,
            sourceType: parsed.sourceType,
          };
        }

        let eventType: string;
        let eventDescription: string;

        if (trialBooked) {
          eventType = "BOTSAILOR_TRIAL_REQUESTED";
          eventDescription = `Trial booking requested via BotSailor WhatsApp chatbot`;
        } else if (isFlowCompleted) {
          // Resolves Devin Issues 3 & 4: Base questionnaire completion activity strictly on isFlowCompleted
          // regardless of answer count, and never emit completion activity for incoming messages.
          eventType = "BOTSAILOR_QUESTIONNAIRE_COMPLETED";
          eventDescription = `Questionnaire completed via BotSailor WhatsApp chatbot${answersCount > 0 ? ` (${answersCount} answers recorded)` : ""}`;
        } else if (parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION") {
          eventType = "BOTSAILOR_LEAD_UPDATED";
          eventDescription = answersCount > 0
            ? `Lead updated via BotSailor questionnaire submission (${answersCount} answers recorded)`
            : `Lead updated via BotSailor questionnaire submission`;
        } else if (parsed.eventType === "BUTTON_CLICK" || buttonReplyEchoTitle) {
          const effectiveButtonTitle = parsed.buttonTitle || buttonReplyEchoTitle;
          if (parsed.isMenuSelection) {
            eventType = "BOTSAILOR_MENU_SELECTED";
            eventDescription = effectiveButtonTitle
              ? `Menu item selected via BotSailor: "${effectiveButtonTitle}"${parsed.buttonPayload ? ` (id: ${parsed.buttonPayload})` : ""}`
              : `Menu selection made via BotSailor WhatsApp chatbot`;
          } else {
            eventType = "BOTSAILOR_BUTTON_CLICKED";
            eventDescription = effectiveButtonTitle
              ? `Button clicked via BotSailor: "${effectiveButtonTitle}"${parsed.buttonPayload ? ` (payload: ${parsed.buttonPayload})` : ""}`
              : `Button clicked via BotSailor WhatsApp chatbot`;
          }
        } else if (!isExisting) {
          eventType = "BOTSAILOR_LEAD_CREATED";
          eventDescription = messageText
            ? `New lead created from incoming WhatsApp message: "${messageText.slice(0, 50)}"`
            : `New lead created from BotSailor WhatsApp chatbot`;
        } else {
          eventType = "BOTSAILOR_MESSAGE_RECEIVED";
          eventDescription = messageText
            ? `Incoming WhatsApp message: "${messageText.slice(0, 50)}"`
            : `Incoming WhatsApp message received`;
        }

        // Bounded metadata fields to prevent storage exhaustion (Resolves Devin Issue 4)
        const boundedSubscriberId = subscriberId ? subscriberId.slice(0, MAX_SUBSCRIBER_ID_LENGTH) : undefined;
        const boundedMessageText = messageText ? messageText.slice(0, MAX_METADATA_MESSAGE_LENGTH) : undefined;

        // Resolves PR1.1 Requirement 3: Safely capture historical imported attributes in metadata without corrupting AnswerHistory
        const importedProfile =
          !isExisting && parsed.subscriberCustomFields && Object.keys(parsed.subscriberCustomFields).length > 0
            ? parsed.subscriberCustomFields
            : undefined;

        await tx.activityEvent.create({
          data: {
            gymId: gym.id,
            customerId,
            leadId,
            sessionId: session.id,
            trialRequestId: trialRequestId || undefined,
            type: eventType,
            description: eventDescription,
            metadata: {
              source: "BOTSAILOR",
              status: "SUCCESS",
              action,
              sourceType: parsed.sourceType,
              eventType: parsed.eventType,
              phoneE164,
              subscriberId: boundedSubscriberId,
              conversationId: parsed.conversationId || undefined,
              eventId: parsed.eventId || undefined,
              messageText: boundedMessageText,
              buttonTitle: parsed.buttonTitle || buttonReplyEchoTitle || undefined,
              buttonPayload: parsed.buttonPayload || undefined,
              isButtonEcho: Boolean(buttonReplyEchoTitle),
              isMenuSelection: parsed.isMenuSelection || undefined,
              menuTitle: parsed.menuTitle || undefined,
              eventTimestamp: parsed.eventTimestamp ? parsed.eventTimestamp.toISOString() : undefined,
              answersCount,
              trialBooked,
              importedProfile: importedProfile ? (importedProfile as Prisma.InputJsonValue) : undefined,
            },
          },
        });

        // 7. Invalidate generation-tracked tenant cache so dashboard updates immediately
        invalidateGymCache(gym.id);

        return {
          success: true,
          status: "success",
          action,
          message: isExisting
            ? `Successfully updated existing lead for ${phoneE164} at ${gym.name}.`
            : `Successfully created new lead for ${phoneE164} at ${gym.name}.`,
          gymId: gym.id,
          gymName: gym.name,
          customerId,
          leadId,
          customerPhone: phoneE164,
          customerName,
          leadStatus,
          leadPriority,
          trialBooked,
          answersCount,
          eventType: parsed.eventType,
          sourceType: parsed.sourceType,
        };
      },
      {
        maxWait: 15000,
        timeout: 35000,
      });
    } catch (err: unknown) {
      lastError = err;
      const errObj =
        err && typeof err === "object"
          ? (err as {
              code?: string;
              message?: string;
              meta?: { driverAdapterError?: { message?: string; cause?: { message?: string } } };
            })
          : null;
      const isUniqueConflict =
        errObj?.code === "P2002" ||
        errObj?.message?.includes("Unique constraint failed") ||
        errObj?.meta?.driverAdapterError?.cause?.message?.includes("duplicate key") ||
        errObj?.meta?.driverAdapterError?.message?.includes("UniqueConstraintViolation");

      if (isUniqueConflict && attempt < MAX_RETRIES) {
        // Concurrent delivery race condition: another concurrent webhook just created the record.
        // Wait briefly (50ms - 100ms) and retry so this request takes the update path seamlessly.
        await new Promise((resolve) => setTimeout(resolve, 50 * attempt));
        continue;
      }

      throw err;
    }
  }

  throw lastError;
}

/**
 * Formats relative time (e.g. "Just now", "5m ago", "2h ago").
 */
function formatTimeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/**
 * Aggregates integration metrics and recent event feed for the Dashboard Settings area.
 */
export async function getBotSailorIntegrationStats(gymId: string): Promise<BotSailorIntegrationStats> {
  const isConfigured = Boolean(process.env.BOTSAILOR_WEBHOOK_SECRET);
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://gym-chatbot-rho.vercel.app";
  const webhookUrl = `${baseUrl}/api/webhook/botsailor`;

  const events = await prisma.activityEvent.findMany({
    where: {
      gymId,
      type: { startsWith: "BOTSAILOR_" },
    },
    orderBy: { createdAt: "desc" },
    take: 10,
    include: {
      customer: {
        select: { name: true, phoneE164: true },
      },
    },
  });

  const [totalSuccess, totalSkipped, totalFailed] = await Promise.all([
    prisma.activityEvent.count({
      where: {
        gymId,
        type: {
          in: [
            "BOTSAILOR_LEAD_CREATED",
            "BOTSAILOR_LEAD_UPDATED",
            "BOTSAILOR_MESSAGE_RECEIVED",
            "BOTSAILOR_BUTTON_CLICKED",
            "BOTSAILOR_MENU_SELECTED",
            "BOTSAILOR_QUESTIONNAIRE_COMPLETED",
            "BOTSAILOR_TRIAL_REQUESTED",
          ],
        },
      },
    }),
    prisma.activityEvent.count({
      where: {
        gymId,
        type: {
          in: ["BOTSAILOR_WEBHOOK_SKIPPED", "BOTSAILOR_UNKNOWN_EVENT"],
        },
      },
    }),
    prisma.activityEvent.count({
      where: {
        gymId,
        type: "BOTSAILOR_WEBHOOK_FAILED",
      },
    }),
  ]);

  const lastSuccessEvent = events.find(
    (e) =>
      e.type === "BOTSAILOR_LEAD_CREATED" ||
      e.type === "BOTSAILOR_LEAD_UPDATED" ||
      e.type === "BOTSAILOR_MESSAGE_RECEIVED" ||
      e.type === "BOTSAILOR_BUTTON_CLICKED" ||
      e.type === "BOTSAILOR_MENU_SELECTED" ||
      e.type === "BOTSAILOR_QUESTIONNAIRE_COMPLETED" ||
      e.type === "BOTSAILOR_TRIAL_REQUESTED"
  );
  const lastReceivedEvent = events[0];

  const recentEvents: BotSailorRecentEvent[] = events.map((event) => {
    let status: "SUCCESS" | "SKIPPED" | "FAILED" = "SUCCESS";
    if (event.type === "BOTSAILOR_WEBHOOK_SKIPPED" || event.type === "BOTSAILOR_UNKNOWN_EVENT") {
      status = "SKIPPED";
    } else if (event.type === "BOTSAILOR_WEBHOOK_FAILED") {
      status = "FAILED";
    }

    const meta = event.metadata as Record<string, unknown> | null;
    const phone = (meta?.phoneE164 as string) || event.customer?.phoneE164;
    const name = event.customer?.name || (meta?.customerName as string) || undefined;

    return {
      id: event.id,
      type: event.type,
      status,
      description: event.description,
      phoneE164: phone,
      customerName: name,
      createdAt: event.createdAt.toISOString(),
      timeAgo: formatTimeAgo(event.createdAt),
    };
  });

  return {
    isConfigured,
    webhookUrl,
    totalSubmissions: totalSuccess + totalSkipped + totalFailed,
    totalSuccess,
    totalSkipped,
    totalFailed,
    lastSuccessAt: lastSuccessEvent ? formatTimeAgo(lastSuccessEvent.createdAt) : null,
    lastReceivedAt: lastReceivedEvent ? formatTimeAgo(lastReceivedEvent.createdAt) : null,
    recentEvents,
  };
}
