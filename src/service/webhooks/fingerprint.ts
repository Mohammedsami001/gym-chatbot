import crypto from "node:crypto";
import type { WebhookProviderType } from "@/types";

const MAX_ERROR_MESSAGE_LENGTH = 500;
const MAX_SANITIZE_DEPTH = 6;
const MAX_SANITIZED_KEYS = 50;
const MAX_ARRAY_ITEMS = 50;

const SENSITIVE_KEY_PATTERN =
  /(?:secret|token|password|passwd|auth(?:orization)?|api[-_]?key|access[-_]?key|signature|cookie)/i;

/**
 * Scrubs webhook secrets, Bearer headers, and DB credentials before persisting or logging errors.
 */
export function sanitizeErrorMessage(raw: string | null | undefined): string {
  if (!raw || typeof raw !== "string") return "Unknown webhook processing error.";
  return raw
    .replace(/([?&](?:secret|token|access_token|api_key)=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/\b(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, "$1[REDACTED]")
    .replace(/(postgres(?:ql)?:\/\/)[^@\s]+@/gi, "$1[REDACTED]@")
    .slice(0, MAX_ERROR_MESSAGE_LENGTH);
}

/**
 * Masks E.164 phone numbers for safe administrative inspection without exposing raw customer PII.
 */
export function maskPhoneForDisplay(phoneE164: string | null | undefined): string | null {
  if (!phoneE164 || typeof phoneE164 !== "string") return null;
  const trimmed = phoneE164.trim();
  if (trimmed.length <= 6) return "***";
  const prefix = trimmed.slice(0, Math.min(3, trimmed.length - 4));
  const suffix = trimmed.slice(-4);
  return `${prefix}****${suffix}`;
}

/**
 * Recursively strips credentials and bounds container sizes for replay-safe webhook payload storage.
 */
export function sanitizeWebhookPayloadForStorage(rawPayload: unknown, depth = 0): unknown {
  if (rawPayload === null || rawPayload === undefined) return null;
  if (depth >= MAX_SANITIZE_DEPTH) return "[MAX_DEPTH]";

  if (typeof rawPayload === "string") {
    return rawPayload.length > 2000 ? rawPayload.slice(0, 2000) : rawPayload;
  }
  if (typeof rawPayload === "number" || typeof rawPayload === "boolean") {
    return rawPayload;
  }
  if (rawPayload instanceof Date) {
    return isNaN(rawPayload.getTime()) ? null : rawPayload.toISOString();
  }
  if (Array.isArray(rawPayload)) {
    return rawPayload
      .slice(0, MAX_ARRAY_ITEMS)
      .map((item) => sanitizeWebhookPayloadForStorage(item, depth + 1));
  }
  if (typeof rawPayload === "object") {
    const out: Record<string, unknown> = {};
    let count = 0;
    for (const [k, v] of Object.entries(rawPayload as Record<string, unknown>)) {
      if (count >= MAX_SANITIZED_KEYS) break;
      count += 1;
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitizeWebhookPayloadForStorage(v, depth + 1);
      }
    }
    return out;
  }

  return String(rawPayload);
}

/**
 * Produces deterministic key-sorted JSON so equivalent payloads hash identically.
 */
export function stableCanonicalJson(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableCanonicalJson(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  const entries = sortedKeys.map((k) => `${JSON.stringify(k)}:${stableCanonicalJson(obj[k])}`);
  return `{${entries.join(",")}}`;
}

export interface DeriveWebhookIdentityParams {
  tenantScopeKey: string;
  provider: WebhookProviderType;
  eventType: string;
  providerEventId?: string | null;
  phoneE164?: string | null;
  conversationId?: string | null;
  subscriberId?: string | null;
  eventTimestamp?: Date | string | null;
  deliveryHeaderNonce?: string | null;
  semanticPayload: unknown;
  isRepeatableWithoutDiscriminator?: boolean;
}

export interface DerivedWebhookIdentity {
  providerEventId: string | null;
  fingerprint: string;
  dedupeKey: string | null;
}

/**
 * Extracts explicit delivery idempotency headers if supplied by webhook infrastructure.
 */
export function extractDeliveryHeaderNonce(headers?: Headers): string | null {
  if (!headers) return null;
  const candidate =
    headers.get("x-webhook-id") ||
    headers.get("x-delivery-id") ||
    headers.get("x-idempotency-key") ||
    headers.get("x-botsailor-delivery-id") ||
    null;
  const trimmed = candidate?.trim();
  return trimmed && trimmed.length > 0 ? trimmed.slice(0, 128) : null;
}

/**
 * Derives scoped webhook identity:
 * 1. Prefers explicit providerEventId ("pid:...") scoped by tenantScopeKey, provider & eventType.
 * 2. Computes deterministic SHA-256 fingerprint over canonical normalized event fields.
 * 3. Uses permanent fingerprint dedupeKey ("fp:...") when timestamp/nonce or non-repeatable submission is present,
 *    preserving sequential timestamp-less human replies/button taps while partial PROCESSING lock blocks races.
 */
export function deriveWebhookIdentity(params: DeriveWebhookIdentityParams): DerivedWebhookIdentity {
  const cleanProviderId =
    typeof params.providerEventId === "string" && params.providerEventId.trim()
      ? params.providerEventId.trim().slice(0, 191)
      : null;

  let timestampIso: string | null = null;
  if (params.eventTimestamp instanceof Date && !isNaN(params.eventTimestamp.getTime())) {
    timestampIso = params.eventTimestamp.toISOString();
  } else if (typeof params.eventTimestamp === "string" && params.eventTimestamp.trim()) {
    const parsed = new Date(params.eventTimestamp.trim());
    timestampIso = isNaN(parsed.getTime()) ? params.eventTimestamp.trim() : parsed.toISOString();
  }

  const cleanNonce =
    typeof params.deliveryHeaderNonce === "string" && params.deliveryHeaderNonce.trim()
      ? params.deliveryHeaderNonce.trim().slice(0, 128)
      : null;

  const canonical = stableCanonicalJson({
    tenantScopeKey: params.tenantScopeKey,
    provider: params.provider,
    eventType: params.eventType,
    phoneE164: params.phoneE164 ?? null,
    conversationId: params.conversationId ?? null,
    subscriberId: params.subscriberId ?? null,
    eventTimestamp: timestampIso,
    deliveryHeaderNonce: cleanNonce,
    semanticPayload: sanitizeWebhookPayloadForStorage(params.semanticPayload),
  });

  const fingerprint = crypto.createHash("sha256").update(canonical).digest("hex");

  let dedupeKey: string | null = null;
  if (cleanProviderId) {
    dedupeKey = `pid:${params.eventType}:${cleanProviderId}`;
  } else if (timestampIso || cleanNonce || !params.isRepeatableWithoutDiscriminator) {
    dedupeKey = `fp:${params.eventType}:${fingerprint}`;
  }

  return {
    providerEventId: cleanProviderId,
    fingerprint,
    dedupeKey,
  };
}
