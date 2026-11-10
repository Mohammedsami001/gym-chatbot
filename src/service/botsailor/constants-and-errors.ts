import type { BotSailorSource } from "@/lib/botsailor/types";

// Resource and payload bounds to protect against DoS / memory / database exhaustion (Resolves Devin Issue 4 & Issue 7)
export const MAX_ANSWERS_COUNT = 30;
export const MAX_ANSWER_KEY_LENGTH = 64;
export const MAX_ANSWER_VALUE_LENGTH = 1000;
export const MAX_METADATA_MESSAGE_LENGTH = 1000;
export const MAX_SUBSCRIBER_ID_LENGTH = 128;

// Transport, routing, and metadata keys that must NEVER be treated as questionnaire answers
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
  "quick_reply",
  "list_reply",
  "menu_id",
  "menu_title",
  "menu_item",
]);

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

export const KNOWN_DIAGNOSTIC_SCHEMA_KEYS = new Set([
  "phone",
  "phone_number",
  "phone_no",
  "whatsapp_number",
  "whatsapp_id",
  "whatsapp_no",
  "mobile",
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
 * Distinguishes concrete plan selections from undecided answers (e.g. "not_sure", "undecided").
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

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function asString(value: unknown): string | null {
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
