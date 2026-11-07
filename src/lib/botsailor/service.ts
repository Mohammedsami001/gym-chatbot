import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma, Gender, Priority, LeadStatus } from "@/generated/prisma/client";
import { normalizePhoneE164 } from "@/lib/conversation/phone";
import { validateCustomerName } from "@/lib/conversation/question-flow";
import { resolveTrialAppointmentDate } from "@/lib/conversation/trial-service";
import { getOrCreateActiveSession } from "@/lib/conversation/session-manager";
import { invalidateGymCache } from "@/lib/gym-data";
import type {
  BotSailorInboundPayload,
  ParsedBotSailorData,
  BotSailorIngestResult,
  BotSailorIntegrationStats,
  BotSailorRecentEvent,
  BotSailorEventType,
} from "./types";

// Resource and payload bounds to protect against DoS / memory / database exhaustion (Resolves Devin Issue 4 & Issue 7)
export const MAX_ANSWERS_COUNT = 30;
export const MAX_ANSWER_KEY_LENGTH = 64;
export const MAX_ANSWER_VALUE_LENGTH = 1000;
export const MAX_METADATA_MESSAGE_LENGTH = 1000;
export const MAX_SUBSCRIBER_ID_LENGTH = 128;

// Transport, routing, and metadata keys that must NEVER be treated as questionnaire answers (Resolves Devin Issue 4)
export const EXCLUDED_ANSWER_KEYS = new Set([
  "phone",
  "phone_number",
  "whatsapp_number",
  "whatsapp_id",
  "subscriber_id",
  "from",
  "sender",
  "sender_phone",
  "user_phone",
  "mobile",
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
  "body",
  "content",
  "last_message",
  "inquiry_message",
  "status",
  "action",
  "timestamp",
]);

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
function parseGender(raw: unknown): Gender | null {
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
function parseAge(raw: unknown): number | null {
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

/**
 * Explicit ingestion event classification for BotSailor payloads.
 * Resolves PR1.1 Requirement 1:
 * - INCOMING_MESSAGE: Customer sent a plain text message (e.g. "Hi", "Hello")
 * - BUTTON_CLICK: Customer tapped a button / quick reply
 * - CUSTOMER_DETAILS_SUBMISSION: Customer submitted actual questionnaire answers via flow/form
 * - UNKNOWN: Payload does not match recognized triggers
 */
export function classifyBotSailorEvent(
  body: BotSailorInboundPayload,
  anyBody: Record<string, any>
): BotSailorEventType {
  // 1. Explicit User Input Flow / Questionnaire submission signal & dedicated answers check FIRST
  // Resolves Devin Issue 3: Explicit submission/completion signals take precedence over generic button markers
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
      "completed",
    ].includes(rawAction) ||
    Boolean(body.input_data || body.flow_id || body.flow_name || anyBody.user_input_flow);

  // Dedicated current answer containers or explicit root questionnaire fields (not cached subscriber profile)
  const hasDedicatedAnswers = Boolean(
    (body.answers && typeof body.answers === "object" && Object.keys(body.answers).length > 0) ||
    (body.input_data && typeof body.input_data === "object" && Object.keys(body.input_data).length > 0) ||
    (body.form_data && typeof body.form_data === "object" && Object.keys(body.form_data).length > 0) ||
    (typeof body.fitness_goal === "string" && body.fitness_goal.trim().length > 0) ||
    (typeof body.goal === "string" && body.goal.trim().length > 0)
  );

  if (isExplicitSubmissionEvent || hasDedicatedAnswers) {
    return "CUSTOMER_DETAILS_SUBMISSION";
  }

  // 2. Button click / Quick reply interaction (standalone clicks without submission payload)
  const hasButtonSignal = Boolean(
    body.button_text ||
    body.button_payload ||
    anyBody.button ||
    anyBody.quick_reply ||
    anyBody.postback ||
    (body.payload && !body.message && !body.text) ||
    rawEvent === "button_click" ||
    rawAction === "button_click"
  );
  if (hasButtonSignal) {
    return "BUTTON_CLICK";
  }

  // 3. Incoming text message (e.g. "Hi", "Hello", ordinary text)
  // When a subscriber texts WhatsApp, BotSailor populates message/text and attaches their cached profile.
  const rawMessageText =
    body.message ||
    body.text ||
    body.message_text ||
    body.body ||
    body.content ||
    anyBody.last_message ||
    null;

  if (typeof rawMessageText === "string" && rawMessageText.trim().length > 0) {
    return "INCOMING_MESSAGE";
  }

  // Resolves Devin Issue 1: Do NOT use custom_fields alone to classify a text-less payload as CUSTOMER_DETAILS_SUBMISSION!
  // Cached custom_fields are persistent profile attributes, not proof of a new submission.
  return "UNKNOWN";
}

/**
 * Parses and extracts lead and questionnaire data from a BotSailor webhook payload.
 * Supports standard BotSailor field paths, nested subscriber objects, custom fields, and variables.
 */
export function parseBotSailorPayload(
  rawBody: unknown,
  searchParams?: URLSearchParams
): ParsedBotSailorData {
  if (!rawBody || typeof rawBody !== "object") {
    throw new Error("Invalid request body. Expected JSON object from BotSailor.");
  }

  const body = rawBody as BotSailorInboundPayload;
  const anyBody = rawBody as Record<string, any>;

  // Optional debug logging of incoming BotSailor payload
  if (process.env.NODE_ENV !== "production") {
    console.log("[BotSailor Webhook] Incoming raw payload keys:", Object.keys(anyBody));
  }

  // 1. Extract phone number across various BotSailor schemas
  const rawPhone =
    body.phone ||
    body.phone_number ||
    body.whatsapp_number ||
    body.whatsapp_id ||
    body.mobile ||
    body.user_phone ||
    body.subscriber_id ||
    anyBody.from ||
    anyBody.sender ||
    anyBody.sender_phone ||
    anyBody.subscriber?.phone_number ||
    anyBody.subscriber?.phone ||
    anyBody.contact?.phone_number ||
    anyBody.contact?.phone ||
    anyBody.data?.phone_number ||
    anyBody.data?.phone ||
    (typeof body.custom_fields?.phone === "string" ? body.custom_fields.phone : "") ||
    (typeof body.custom_fields?.phone_number === "string" ? body.custom_fields.phone_number : "") ||
    (typeof body.answers?.phone === "string" ? body.answers.phone : "");

  if (!rawPhone || typeof rawPhone !== "string" || !rawPhone.trim()) {
    throw new Error("Missing required field: phone number (e.g. 'phone' or 'phone_number').");
  }

  const phoneE164 = normalizePhoneE164(rawPhone);

  // Extract subscriber ID if provided by BotSailor (bounded to MAX_SUBSCRIBER_ID_LENGTH)
  const rawSubscriberId =
    body.subscriber_id ||
    anyBody.subscriber?.id ||
    anyBody.subscriber?.subscriber_id ||
    anyBody.subscriber_id ||
    anyBody.data?.subscriber_id ||
    null;
  const subscriberId =
    typeof rawSubscriberId === "string" && rawSubscriberId.trim()
      ? rawSubscriberId.trim().slice(0, MAX_SUBSCRIBER_ID_LENGTH)
      : typeof rawSubscriberId === "number"
      ? String(rawSubscriberId).slice(0, MAX_SUBSCRIBER_ID_LENGTH)
      : null;

  // 2. Classify event source (Resolves PR1.1 Requirement 1)
  const eventType = classifyBotSailorEvent(body, anyBody);

  // 3. Extract customer name
  // Differentiate fresh submission values from persistent subscriber custom_fields (Resolves Devin Issue 2)
  let submittedName: string | null = null;
  const rawSubmittedName =
    body.answers?.name ||
    body.answers?.full_name ||
    body.answers?.customer_name ||
    body.input_data?.name ||
    body.input_data?.full_name ||
    body.input_data?.customer_name ||
    anyBody.form_data?.name ||
    anyBody.form_data?.full_name ||
    body.name ||
    body.full_name ||
    body.customer_name ||
    (body.first_name ? `${body.first_name} ${body.last_name || ""}`.trim() : null);

  if (rawSubmittedName && typeof rawSubmittedName === "string") {
    const check = validateCustomerName(rawSubmittedName);
    if (check.isValid && check.name) {
      submittedName = check.name;
    }
  }

  let name: string | null = submittedName;
  if (!name) {
    const rawFallbackName =
      (typeof body.custom_fields?.name === "string" ? body.custom_fields.name : null) ||
      (typeof body.custom_fields?.full_name === "string" ? body.custom_fields.full_name : null) ||
      (typeof body.custom_fields?.first_name === "string"
        ? `${body.custom_fields.first_name} ${body.custom_fields.last_name || ""}`.trim()
        : null) ||
      (anyBody.subscriber?.first_name
        ? `${anyBody.subscriber.first_name} ${anyBody.subscriber.last_name || ""}`.trim()
        : null) ||
      anyBody.subscriber?.name ||
      anyBody.contact?.name;

    if (rawFallbackName && typeof rawFallbackName === "string") {
      const check = validateCustomerName(rawFallbackName);
      if (check.isValid && check.name) {
        name = check.name;
      }
    }
  }

  // 4. Extract age & gender
  const submittedAge =
    parseAge(body.answers?.age) ??
    parseAge(body.input_data?.age) ??
    parseAge(anyBody.form_data?.age) ??
    parseAge(body.age);

  const age =
    submittedAge ??
    parseAge(body.custom_fields?.age) ??
    parseAge(anyBody.subscriber?.age);

  const submittedGender =
    parseGender(body.answers?.gender) ??
    parseGender(body.input_data?.gender) ??
    parseGender(anyBody.form_data?.gender) ??
    parseGender(body.gender);

  const gender =
    submittedGender ??
    parseGender(body.custom_fields?.gender) ??
    parseGender(anyBody.subscriber?.gender);

  // 5. Extract fitness goal
  const rawSubmittedGoal =
    body.answers?.fitness_goal ||
    body.answers?.primary_goal ||
    body.answers?.goal ||
    body.input_data?.fitness_goal ||
    body.input_data?.primary_goal ||
    body.input_data?.goal ||
    anyBody.form_data?.fitness_goal ||
    body.fitness_goal ||
    body.goal ||
    body.primary_goal;

  const submittedFitnessGoal =
    typeof rawSubmittedGoal === "string" && rawSubmittedGoal.trim() ? rawSubmittedGoal.trim() : null;

  const rawFallbackGoal =
    (typeof body.custom_fields?.fitness_goal === "string" ? body.custom_fields.fitness_goal : null) ||
    (typeof body.custom_fields?.goal === "string" ? body.custom_fields.goal : null) ||
    (typeof body.custom_fields?.primary_goal === "string" ? body.custom_fields.primary_goal : null);

  const fitnessGoal =
    submittedFitnessGoal || (typeof rawFallbackGoal === "string" && rawFallbackGoal.trim() ? rawFallbackGoal.trim() : null);

  // 6. Extract incoming message text if present
  const rawMessageText =
    body.message ||
    body.text ||
    body.message_text ||
    body.body ||
    body.content ||
    anyBody.last_message ||
    null;

  const messageText = typeof rawMessageText === "string" && rawMessageText.trim() ? rawMessageText.trim() : null;

  // 7. Extract subscriber custom fields (persistent profile attributes attached by BotSailor)
  // Resolves PR1.1 Requirement 3 & Devin Issue 5: Bound all non-primitive and string values to prevent storage bypass
  const subscriberCustomFields: Record<string, unknown> = {};
  const rawCustomFields = body.custom_fields || anyBody.subscriber?.custom_fields;
  if (rawCustomFields && typeof rawCustomFields === "object" && !Array.isArray(rawCustomFields)) {
    for (const [k, v] of Object.entries(rawCustomFields)) {
      if (Object.keys(subscriberCustomFields).length >= MAX_ANSWERS_COUNT) break;
      if (v !== undefined && v !== null && v !== "") {
        const cleanKey = k.toLowerCase().trim().replace(/[\s\-]/g, "_").slice(0, MAX_ANSWER_KEY_LENGTH);
        if (!EXCLUDED_ANSWER_KEYS.has(cleanKey)) {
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
  // (Resolves Devin Issue 2: Keep persistent custom_fields OUT of submission answers)
  const answers: Record<string, unknown> = {};

  if (eventType === "CUSTOMER_DETAILS_SUBMISSION") {
    if (submittedName) answers["customer_name"] = submittedName;
    if (submittedAge) answers["age"] = submittedAge;
    if (submittedGender) answers["gender"] = submittedGender.toLowerCase();
    if (submittedFitnessGoal) {
      answers["primary_goal"] = submittedFitnessGoal;
      answers["fitness_goal"] = submittedFitnessGoal;
    }

    // Merge ONLY dedicatedSources (answers, input_data, form_data, variables)
    // custom_fields is strictly excluded so historical profile fields do not pollute submitted answers
    const dedicatedSources = [
      body.answers,
      body.input_data,
      anyBody.form_data,
      body.variables,
    ];

    for (const source of dedicatedSources) {
      if (source && typeof source === "object" && !Array.isArray(source)) {
        for (const [k, v] of Object.entries(source)) {
          if (Object.keys(answers).length >= MAX_ANSWERS_COUNT) break;
          if (v !== undefined && v !== null && v !== "") {
            const cleanKey = k.toLowerCase().trim().replace(/[\s\-]/g, "_").slice(0, MAX_ANSWER_KEY_LENGTH);
            if (EXCLUDED_ANSWER_KEYS.has(cleanKey)) continue;

            let safeVal: unknown = v;
            if (typeof v === "string") {
              safeVal = v.slice(0, MAX_ANSWER_VALUE_LENGTH);
            } else if (typeof v === "object") {
              safeVal = JSON.stringify(v).slice(0, MAX_ANSWER_VALUE_LENGTH);
            }
            answers[cleanKey] = safeVal;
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
    ];

    for (const k of flatFieldKeys) {
      if (Object.keys(answers).length >= MAX_ANSWERS_COUNT) break;
      if (body[k] !== undefined && body[k] !== null && body[k] !== "") {
        const v = body[k];
        const safeVal = typeof v === "string" ? v.slice(0, MAX_ANSWER_VALUE_LENGTH) : v;
        answers[k] = safeVal;
      }
    }
  }

  // 9. Extract trial booking ONLY if explicitly requested (Resolves Devin Issue 1 & Issue 3)
  const rawTrialDate =
    body.trial_date ||
    body.appointment_date ||
    body.trial_requested_for ||
    (typeof body.custom_fields?.trial_date === "string" ? body.custom_fields.trial_date : null) ||
    (typeof body.custom_fields?.appointment_date === "string" ? body.custom_fields.appointment_date : null) ||
    (typeof body.answers?.trial_date === "string" ? body.answers.trial_date : null);

  const rawTrialSlot =
    body.trial_slot ||
    (typeof body.custom_fields?.trial_slot === "string" ? body.custom_fields.trial_slot : null) ||
    body.slot ||
    (typeof body.custom_fields?.slot === "string" ? body.custom_fields.slot : null);

  // Require explicit trial indicator. A general questionnaire answer like preferred_time alone does NOT trigger a trial!
  const isExplicitTrialRequested = Boolean(
    rawTrialDate ||
    rawTrialSlot ||
    body.book_trial === true ||
    body.trial_booked === true ||
    body.custom_fields?.book_trial === true ||
    body.custom_fields?.trial_booked === true ||
    (typeof body.custom_fields?.trial === "string" && ["yes", "true", "booked"].includes(body.custom_fields.trial.toLowerCase()))
  );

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

  return {
    phoneE164,
    name,
    age,
    gender,
    fitnessGoal,
    submittedName,
    submittedAge,
    submittedGender,
    submittedFitnessGoal,
    messageText,
    subscriberId,
    eventType,
    answers,
    subscriberCustomFields,
    trialBooking,
    targetGymIdentifier,
    rawPayload: body as Record<string, unknown>,
  };
}

/**
 * Resolves calendar appointment date and slot time independently.
 * Combines explicit calendar date with slot time (e.g. 2026-11-15 + "evening" -> 2026-11-15 18:00:00).
 * Resolves Devin Issue 3.
 */
export function resolveTrialDateTime(rawDate?: string | null, rawSlot?: string | null): Date {
  const now = new Date();
  let baseDate = new Date(now);

  if (rawDate && typeof rawDate === "string" && rawDate.trim()) {
    const parsed = new Date(rawDate.trim());
    if (!isNaN(parsed.getTime())) {
      baseDate = parsed;
    } else {
      baseDate.setDate(now.getDate() + 1);
    }
  } else {
    // Default to tomorrow
    baseDate.setDate(now.getDate() + 1);
  }

  // Determine slot hour & minute
  let slotHour = 10; // default 10:00 AM
  let slotMinute = 0;

  if (rawSlot && typeof rawSlot === "string" && rawSlot.trim()) {
    const cleanSlot = rawSlot.toLowerCase().trim();
    if (cleanSlot.includes("morning") || cleanSlot === "morning_slot") {
      slotHour = 8;
    } else if (cleanSlot.includes("afternoon") || cleanSlot === "afternoon_slot") {
      slotHour = 14;
    } else if (cleanSlot.includes("evening") || cleanSlot === "evening_slot") {
      slotHour = 18;
    } else if (cleanSlot.includes("weekend")) {
      const day = baseDate.getDay();
      const daysUntilSaturday = (6 - day + 7) % 7 || 7;
      baseDate.setDate(baseDate.getDate() + daysUntilSaturday);
      slotHour = 10;
    } else {
      const timeMatch = cleanSlot.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
      if (timeMatch) {
        let h = parseInt(timeMatch[1], 10);
        const m = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
        const meridian = timeMatch[3]?.toLowerCase();
        if (meridian === "pm" && h < 12) h += 12;
        if (meridian === "am" && h === 12) h = 0;
        if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
          slotHour = h;
          slotMinute = m;
        }
      }
    }
  }

  baseDate.setHours(slotHour, slotMinute, 0, 0);
  return baseDate;
}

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
      const err = new Error(`Forbidden: Webhook credential is not authorized to submit leads for gym '${targetGymIdentifier}'.`);
      (err as any).statusCode = 403;
      throw err;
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
          errorSummary: params.errorSummary,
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

  const { phoneE164, name, age, gender, fitnessGoal, messageText, subscriberId, answers, trialBooking } = parsed;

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
      return await prisma.$transaction(async (tx) => {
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

        let customer: NonNullable<typeof existingCustomer>;

        if (!existingCustomer) {
          // New customer: create with safely initialized contact attributes if provided
          customer = await tx.customer.create({
            data: {
              gymId: gym.id,
              phoneE164,
              name: name || null,
              age: age || null,
              gender: gender || null,
            },
            include: {
              lead: true,
            },
          });
        } else {
          // Existing customer (Resolves PR1.1 Requirement 4 - Protect GymFlow as Source of Truth & Devin Issue 2):
          // Only update demographic fields if event is CUSTOMER_DETAILS_SUBMISSION AND values were explicitly submitted in this flow/form.
          // Never overwrite existing customer fields with cached BotSailor custom_fields.
          if (
            parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION" &&
            (parsed.submittedName || parsed.submittedAge || parsed.submittedGender)
          ) {
            customer = await tx.customer.update({
              where: { id: existingCustomer.id },
              data: {
                ...(parsed.submittedName ? { name: parsed.submittedName } : {}),
                ...(parsed.submittedAge ? { age: parsed.submittedAge } : {}),
                ...(parsed.submittedGender ? { gender: parsed.submittedGender } : {}),
              },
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
        let leadStatus: LeadStatus = trialBooking ? "TRIAL_BOOKED" : "NEW";
        let leadPriority: Priority = trialBooking
          ? "HIGH"
          : (parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION" && (parsed.submittedFitnessGoal || fitnessGoal))
          ? "HIGH"
          : "MEDIUM";

        const leadUpdateData: Prisma.LeadUpdateInput = {
          updatedAt: new Date(),
        };

        if (customer.lead) {
          const isTerminal = customer.lead.status === "LOST" || customer.lead.status === "CONVERTED";

          if (trialBooking) {
            // Explicit trial booking advances status to TRIAL_BOOKED and reopens if closed
            leadUpdateData.status = "TRIAL_BOOKED";
            if (isTerminal) {
              leadUpdateData.closedAt = null;
            }
            leadUpdateData.calculatedPriority = "HIGH";
          } else if (isTerminal) {
            // Resolves Devin Issue 2: Greetings reopen closed and converted leads
            // Preserve terminal statuses (CONVERTED and LOST) on ordinary first-touch/follow-up messages.
            // Do NOT reset CONVERTED or LOST to NEW on casual greetings or ordinary text.
            // A closed/converted lead remains unchanged without an explicit qualifying action.
          } else {
            // Active lead: preserve current active status (e.g. INTERESTED, ENGAGED), do not downgrade.
            if (parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION" && (parsed.submittedFitnessGoal || fitnessGoal) && customer.lead.calculatedPriority === "MEDIUM") {
              leadUpdateData.calculatedPriority = "HIGH";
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
        let session = await tx.enquirySession.findFirst({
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
            session = sessionContext.session as any;
          }
        }

        if (!session) {
          throw new Error("Failed to resolve enquiry session.");
        }

        // Resolves PR1.1 Requirement 5 (Session Integrity):
        // Sessions created from incoming messages must remain ACTIVE.
        // Only mark COMPLETED if explicit flow completion event is received.
        const isFlowCompleted =
          parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION" &&
          Boolean(
            parsed.rawPayload?.event === "flow_completed" ||
            parsed.rawPayload?.event === "questionnaire_completed" ||
            parsed.rawPayload?.action === "flow_completed" ||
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

        // 4. Persist questionnaire answers into AnswerHistory ONLY for verified CUSTOMER_DETAILS_SUBMISSION (Resolves PR1.1 Requirement 2 & 5)
        // For INCOMING_MESSAGE or BUTTON_CLICK: do NOT write anything to AnswerHistory!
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
        }

        // 5. Handle Free Trial Request if provided
        let trialBooked = false;
        let trialRequestId: string | null = null;
        if (trialBooking) {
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
                requestedFor: trialBooking.requestedFor,
                notes: trialBooking.notes ?? existingTrial.notes,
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
                requestedFor: trialBooking.requestedFor,
                notes: trialBooking.notes,
                status: "PENDING",
              },
            });
            trialRequestId = created.id;
          }

          trialBooked = true;
        }

        // 6. Create Activity Log Event
        let eventType: string;
        let eventDescription: string;

        if (!isExisting) {
          eventType = "BOTSAILOR_LEAD_CREATED";
          eventDescription = messageText
            ? `New lead created from incoming WhatsApp message: "${messageText.slice(0, 50)}"`
            : `New lead created from BotSailor WhatsApp chatbot`;
        } else if (trialBooked) {
          eventType = "BOTSAILOR_TRIAL_REQUESTED";
          eventDescription = `Trial booking requested via BotSailor WhatsApp chatbot`;
        } else if (parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION") {
          eventType = "BOTSAILOR_LEAD_UPDATED";
          eventDescription = `Lead updated via BotSailor questionnaire submission (${answersCount} answers recorded)`;
        } else if (parsed.eventType === "BUTTON_CLICK") {
          eventType = "BOTSAILOR_BUTTON_CLICKED";
          eventDescription = `Button clicked via BotSailor WhatsApp chatbot`;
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
              eventType: parsed.eventType,
              phoneE164,
              subscriberId: boundedSubscriberId,
              messageText: boundedMessageText,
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
        };
      });
    } catch (err: any) {
      lastError = err;
      const isUniqueConflict =
        err?.code === "P2002" ||
        err?.message?.includes("Unique constraint failed") ||
        err?.meta?.driverAdapterError?.cause?.message?.includes("duplicate key") ||
        err?.meta?.driverAdapterError?.message?.includes("UniqueConstraintViolation");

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
            "BOTSAILOR_TRIAL_REQUESTED",
          ],
        },
      },
    }),
    prisma.activityEvent.count({
      where: {
        gymId,
        type: "BOTSAILOR_WEBHOOK_SKIPPED",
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
      e.type === "BOTSAILOR_TRIAL_REQUESTED"
  );
  const lastReceivedEvent = events[0];

  const recentEvents: BotSailorRecentEvent[] = events.map((event) => {
    let status: "SUCCESS" | "SKIPPED" | "FAILED" = "SUCCESS";
    if (event.type === "BOTSAILOR_WEBHOOK_SKIPPED") status = "SKIPPED";
    else if (event.type === "BOTSAILOR_WEBHOOK_FAILED") status = "FAILED";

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
