import type {
  BotSailorEventType,
  BotSailorInboundPayload,
  BotSailorSource,
} from "@/lib/botsailor/types";
import { parseButtonReplyEcho } from "@/service/parsers/customer-fields";
import { asString, EXCLUDED_ANSWER_KEYS } from "./constants-and-errors";

/**
 * Extracts and normalizes explicit source parameter from query parameters, headers, or body attributes.
 */
export function extractExplicitSource(
  body: BotSailorInboundPayload,
  anyBody: Record<string, unknown>,
  searchParams?: URLSearchParams,
  headers?: Headers | Record<string, string | string[] | undefined>
): BotSailorSource | null {
  let rawSource: string | null = null;

  if (searchParams) {
    rawSource =
      searchParams.get("source") ||
      searchParams.get("event_source") ||
      searchParams.get("source_type");
  }

  if (!rawSource && headers) {
    if (typeof (headers as Headers).get === "function") {
      rawSource =
        (headers as Headers).get("x-botsailor-source") || (headers as Headers).get("x-source");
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

  const normalized = rawSource
    .toLowerCase()
    .trim()
    .replace(/[\s\-]/g, "_");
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

  return null;
}

/**
 * Checks whether a button click represents an interactive menu or list selection.
 */
export function checkIsMenuSelection(
  anyBody: Record<string, unknown>,
  buttonPayload: string | null
): boolean {
  if (
    anyBody.list_reply ||
    anyBody.menu_title ||
    anyBody.menu_item ||
    anyBody.menu ||
    anyBody.menu_id
  ) {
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

function hasGenuineQuestionnaireAnswers(container: unknown): boolean {
  if (!container || typeof container !== "object" || Array.isArray(container)) return false;
  return Object.keys(container).some((k) => {
    const clean = k
      .toLowerCase()
      .trim()
      .replace(/[\s\-]/g, "_");
    return !EXCLUDED_ANSWER_KEYS.has(clean);
  });
}

/**
 * Resolves both EventType and SourceType for incoming BotSailor webhooks.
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

  const rawEvent = (body.event || body.event_type || anyBody.trigger || anyBody.event || "")
    .toString()
    .toLowerCase()
    .trim();
  const rawAction = (body.action || anyBody.action || "").toString().toLowerCase().trim();
  const rawStatus = (body.status || anyBody.status || "").toString().toLowerCase().trim();
  const rawDirection = (
    anyBody.direction ||
    anyBody.message_direction ||
    anyBody.msg_direction ||
    ""
  )
    .toString()
    .toLowerCase()
    .trim();
  const rawSenderType = (
    anyBody.sender_type ||
    anyBody.sender ||
    anyBody.author_type ||
    anyBody.actor_type ||
    ""
  )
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

  const hasDedicatedAnswers = Boolean(
    hasGenuineQuestionnaireAnswers(body.answers) ||
    hasGenuineQuestionnaireAnswers(body.input_data) ||
    hasGenuineQuestionnaireAnswers(anyBody.form_data) ||
    (typeof body.fitness_goal === "string" && body.fitness_goal.trim().length > 0) ||
    (typeof body.goal === "string" && body.goal.trim().length > 0)
  );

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
    (typeof body.custom_fields?.appointment_date === "string" &&
      body.custom_fields.appointment_date.trim()) ||
    (typeof body.custom_fields?.booking_date === "string" &&
      body.custom_fields.booking_date.trim()) ||
    (typeof body.custom_fields?.trial === "string" &&
      ["yes", "true", "booked"].includes(body.custom_fields.trial.toLowerCase()))
  );

  const isOutgoingBotSignal =
    anyBody.from_me === true ||
    anyBody.is_from_me === true ||
    anyBody.fromMe === true ||
    anyBody.isFromMe === true ||
    ["outbound", "outgoing"].includes(rawDirection) ||
    ["bot", "assistant", "system", "auto_reply", "operator", "agent"].includes(rawSenderType) ||
    ["message_sent", "outgoing_message", "outbound_message", "bot_message", "bot_reply"].includes(
      rawEvent
    ) ||
    ["message_sent", "outgoing_message", "outbound_message", "bot_message", "bot_reply"].includes(
      rawAction
    );

  const rawMessageText =
    body.message ||
    body.text ||
    body.message_text ||
    anyBody.user_message ||
    body.body ||
    body.content ||
    anyBody.last_message ||
    null;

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

  const isStatusReceiptSignal =
    [
      "message_status",
      "delivery_status",
      "status_callback",
      "status_update",
      "delivery_receipt",
      "read_receipt",
      "message_delivered",
      "message_read",
      "message_failed",
    ].includes(rawEvent) ||
    [
      "message_status",
      "delivery_status",
      "status_update",
      "delivery_receipt",
      "read_receipt",
    ].includes(rawAction) ||
    (Array.isArray(anyBody.statuses) && anyBody.statuses.length > 0 && !anyBody.messages) ||
    (["sent", "delivered", "read", "failed", "undelivered"].includes(rawStatus) &&
      !isExplicitSubmissionEvent &&
      !hasDedicatedAnswers &&
      !isTrialBookingSignal &&
      !hasButtonSignal &&
      !explicitSource);

  if (
    (isOutgoingBotSignal || isStatusReceiptSignal) &&
    !hasDedicatedAnswers &&
    !isTrialBookingSignal
  ) {
    return {
      eventType: "NON_CUSTOMER_EVENT",
      sourceType: "non_customer",
    };
  }

  if (isExplicitSubmissionEvent || hasDedicatedAnswers || isTrialBookingSignal) {
    return {
      eventType: "CUSTOMER_DETAILS_SUBMISSION",
      sourceType: explicitSource || "customer_details",
    };
  }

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

  return {
    eventType: "UNKNOWN",
    sourceType: "unknown",
  };
}

export function classifyBotSailorEvent(
  body: BotSailorInboundPayload,
  anyBody: Record<string, unknown>,
  searchParams?: URLSearchParams,
  headers?: Headers | Record<string, string | string[] | undefined>
): BotSailorEventType {
  return resolveBotSailorClassification(body, anyBody, searchParams, headers).eventType;
}
