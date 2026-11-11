import type { BotSailorInboundPayload, NormalizedBotSailorEvent } from "@/lib/botsailor/types";
import {
  asRecord,
  BotSailorIngestionError,
  MAX_METADATA_MESSAGE_LENGTH,
  MAX_SUBSCRIBER_ID_LENGTH,
} from "./constants-and-errors";
import { extractDiagnosticKeys } from "./diagnostics";
import {
  checkIsMenuSelection,
  parseEventTimestamp,
  resolveBotSailorClassification,
} from "./classifier";
import { extractAndNormalizeBotSailorPhone } from "./phone-extractor";
import { extractCustomFieldsSnapshot, extractDemographicsAndGoals } from "./payload-demographics";
import { extractSubmissionAnswers } from "./payload-answers";
import { extractTrialBookingFromPayload } from "./payload-trial";

/**
 * Parses and normalizes an incoming BotSailor webhook payload into `NormalizedBotSailorEvent`.
 */
export function parseBotSailorPayload(
  rawBody: unknown,
  searchParams?: URLSearchParams,
  headers?: Headers | Record<string, string | string[] | undefined>
): NormalizedBotSailorEvent {
  if (!rawBody || typeof rawBody !== "object") {
    throw new BotSailorIngestionError(
      "Invalid request body. Expected JSON object from BotSailor.",
      {
        statusCode: 400,
      }
    );
  }

  const body = rawBody as BotSailorInboundPayload;
  const anyBody = rawBody as Record<string, unknown>;

  const { eventType, sourceType } = resolveBotSailorClassification(
    body,
    anyBody,
    searchParams,
    headers
  );

  if (process.env.NODE_ENV !== "production") {
    console.log("[BotSailor Webhook] Incoming raw payload keys:", Object.keys(anyBody));
  }

  const phoneResult = extractAndNormalizeBotSailorPhone(body, anyBody);
  if (!phoneResult.phoneE164) {
    const diagnosticKeys = extractDiagnosticKeys(anyBody);
    const errorMessage =
      phoneResult.error === "invalid"
        ? "Invalid international phone number extracted from payload. Expected country code + digits (e.g. +919876543210)."
        : "Missing required field: phone number (or chat_id / whatsapp_number) from BotSailor payload.";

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

  const rawConversationId =
    body.conversation_id || conversation?.id || anyBody.chat_id || anyBody.session_id || null;
  const conversationId =
    typeof rawConversationId === "string" && rawConversationId.trim()
      ? rawConversationId.trim().slice(0, 128)
      : typeof rawConversationId === "number"
        ? String(rawConversationId).slice(0, 128)
        : null;

  const eventTimestamp = parseEventTimestamp(
    body.timestamp || body.time || anyBody.created_at || anyBody.date
  );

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

  const hasDedicatedContainer = Boolean(
    body.answers !== undefined ||
    body.input_data !== undefined ||
    anyBody.form_data !== undefined ||
    body.variables !== undefined
  );

  const rawEvent = (body.event || body.event_type || anyBody.trigger || anyBody.event || "")
    .toString()
    .toLowerCase()
    .trim();
  const rawAction = (body.action || anyBody.action || "").toString().toLowerCase().trim();

  const isExplicitFlowSubmission = Boolean(
    eventType === "CUSTOMER_DETAILS_SUBMISSION" &&
    !hasDedicatedContainer &&
    (sourceType === "customer_details" ||
      searchParams?.get("source") === "customer_details" ||
      [
        "user_input_flow",
        "form_submission",
        "flow_completed",
        "questionnaire_submission",
        "customer_details_submission",
      ].includes(rawEvent) ||
      [
        "user_input_flow",
        "form_submission",
        "flow_completed",
        "questionnaire_completed",
        "completed",
      ].includes(rawAction) ||
      Boolean(body.flow_id || body.flow_name || anyBody.user_input_flow))
  );

  const freshCustomFields = asRecord(body.custom_fields) ?? asRecord(anyBody.custom_fields);
  const persistentSubscriberFields =
    asRecord(subscriber?.custom_fields) ?? asRecord(contact?.custom_fields);

  const demographics = extractDemographicsAndGoals({
    body,
    anyBody,
    subscriber,
    contact,
    freshCustomFields,
    persistentSubscriberFields,
    eventType,
    isExplicitFlowSubmission,
  });

  const rawMessageText =
    body.message ||
    body.text ||
    body.message_text ||
    anyBody.user_message ||
    body.body ||
    body.content ||
    anyBody.last_message ||
    null;

  const messageText =
    typeof rawMessageText === "string" && rawMessageText.trim()
      ? rawMessageText.trim().slice(0, MAX_METADATA_MESSAGE_LENGTH)
      : null;

  const subscriberCustomFields = extractCustomFieldsSnapshot(
    persistentSubscriberFields,
    freshCustomFields
  );

  const answers =
    eventType === "CUSTOMER_DETAILS_SUBMISSION"
      ? extractSubmissionAnswers({
          body,
          anyBody,
          freshCustomFields,
          isExplicitFlowSubmission,
          submittedName: demographics.submittedName,
          submittedAge: demographics.submittedAge,
          submittedGender: demographics.submittedGender,
          submittedFitnessGoal: demographics.submittedFitnessGoal,
          submittedPlan: demographics.submittedPlan,
        })
      : {};

  const trialBooking =
    eventType === "NON_CUSTOMER_EVENT"
      ? null
      : extractTrialBookingFromPayload(body, anyBody, freshCustomFields);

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

  const safeRawPayload: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(anyBody)) {
    const lowerKey = k.toLowerCase();
    if (
      lowerKey.includes("secret") ||
      lowerKey.includes("token") ||
      lowerKey.includes("password")
    ) {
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
    name: demographics.name,
    age: demographics.age,
    gender: demographics.gender,
    fitnessGoal: demographics.fitnessGoal,
    submittedName: demographics.submittedName,
    submittedAge: demographics.submittedAge,
    submittedGender: demographics.submittedGender,
    submittedFitnessGoal: demographics.submittedFitnessGoal,
    submittedPlan: demographics.submittedPlan,
    trialBooking,
    eventTimestamp,
    rawPayload: safeRawPayload,
  };
}
