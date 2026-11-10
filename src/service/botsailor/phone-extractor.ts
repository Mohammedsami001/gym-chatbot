import type { BotSailorInboundPayload } from "@/lib/botsailor/types";
import { normalizePhoneE164 } from "@/lib/conversation/phone";
import { asRecord } from "./constants-and-errors";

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
  "whatsapp_id",
  "user_phone",
  "contact_number",
  "contact_no",
  "contact_phone",
  "tel",
  "telephone",
  "msisdn",
  "customer_phone",
  "subscriber_phone",
  "wa_id",
  "chat_id",
]);

function sanitizePhoneCandidate(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === "number") {
    if (!Number.isSafeInteger(raw)) {
      return null;
    }
    return String(raw);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    return trimmed;
  }
  return null;
}

function extractContainerPhoneCandidates(container: unknown): unknown[] {
  if (!container || typeof container !== "object" || Array.isArray(container)) return [];
  const results: unknown[] = [];
  for (const [k, v] of Object.entries(container)) {
    const clean = k
      .toLowerCase()
      .trim()
      .replace(/[\s\-]/g, "_");
    if (CONTAINER_PHONE_KEYS.has(clean) && v !== undefined && v !== null && v !== "") {
      results.push(v);
    }
  }
  return results;
}

/**
 * Extracts and normalizes a candidate phone number across supported BotSailor schemas.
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
    anyBody.chat_id,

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

    formData?.phone,
    formData?.phone_number,
    formData?.phone_no,
    formData?.mobile,
    formData?.mobile_no,
    formData?.user_phone,
    ...extractContainerPhoneCandidates(formData),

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
      // Try subsequent candidates before rejecting
    }
  }

  return { error: hasCandidate ? "invalid" : "missing" };
}

export function extractBotSailorPhoneCandidate(
  body: BotSailorInboundPayload,
  anyBody: Record<string, unknown>
): string | null {
  return extractAndNormalizeBotSailorPhone(body, anyBody).phoneE164 || null;
}
