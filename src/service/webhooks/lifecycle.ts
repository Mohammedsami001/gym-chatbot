import type { Prisma, WebhookEvent, WebhookProvider } from "@/generated/prisma/client";
import {
  classifyWebhookFailure,
  computeNextWebhookRetryAt,
  MAX_WEBHOOK_RETRY_ATTEMPTS,
  STALE_WEBHOOK_LOCK_MS,
} from "@/config/webhook";
import {
  claimWebhookEventAtomically,
  findInFlightWebhookEvent,
  findWebhookEventByDedupeKey,
  markWebhookEventFailedRepo,
  markWebhookEventSuccessRepo,
  toTenantScopeKey,
  tryCreateWebhookEventAsProcessing,
} from "@/repo/webhook-repo";
import type { WebhookFailureCategoryType } from "@/types";
import { prisma } from "@/lib/prisma";
import {
  deriveWebhookIdentity,
  sanitizeErrorMessage,
  sanitizeWebhookPayloadForStorage,
} from "./fingerprint";

export class TransientWebhookError extends Error {
  readonly statusCode = 503;
  readonly isTransient = true;

  constructor(message: string) {
    super(message);
    this.name = "TransientWebhookError";
  }
}

export type BeginWebhookProcessingResult =
  | { decision: "ACQUIRED"; event: WebhookEvent; isRetry: boolean }
  | { decision: "DUPLICATE_PROCESSED"; event: WebhookEvent }
  | { decision: "DUPLICATE_IN_FLIGHT"; event: WebhookEvent | null }
  | { decision: "DUPLICATE_NON_RETRYABLE_FAILURE"; event: WebhookEvent };

export interface BeginWebhookProcessingParams {
  gymId: string | null;
  provider: WebhookProvider;
  sourceType: string;
  eventType: string;
  providerEventId?: string | null;
  phoneE164?: string | null;
  conversationId?: string | null;
  subscriberId?: string | null;
  eventTimestamp?: Date | string | null;
  deliveryHeaderNonce?: string | null;
  semanticPayload: unknown;
  isRepeatableWithoutDiscriminator?: boolean;
  diagnosticKeys?: Record<string, unknown>;
  replayPayload?: Record<string, unknown>;
  now?: Date;
}

/**
 * Persists or acquires an idempotent WebhookEvent lock before processing business logic.
 * - Prefers providerEventId when present
 * - Falls back to deterministic canonical fingerprint + in-flight partial PROCESSING lock
 */
export async function beginWebhookEventProcessing(
  params: BeginWebhookProcessingParams
): Promise<BeginWebhookProcessingResult> {
  const now = params.now ?? new Date();
  const tenantScopeKey = toTenantScopeKey(params.gymId);
  const staleLockCutoff = new Date(now.getTime() - STALE_WEBHOOK_LOCK_MS);

  const identity = deriveWebhookIdentity({
    tenantScopeKey,
    provider: params.provider,
    eventType: params.eventType,
    providerEventId: params.providerEventId,
    phoneE164: params.phoneE164,
    conversationId: params.conversationId,
    subscriberId: params.subscriberId,
    eventTimestamp: params.eventTimestamp,
    deliveryHeaderNonce: params.deliveryHeaderNonce,
    semanticPayload: params.semanticPayload,
    isRepeatableWithoutDiscriminator: params.isRepeatableWithoutDiscriminator,
  });

  const safeReplayJson = params.replayPayload
    ? (sanitizeWebhookPayloadForStorage(params.replayPayload) as Prisma.InputJsonValue)
    : undefined;
  const safeDiagJson = params.diagnosticKeys
    ? (params.diagnosticKeys as Prisma.InputJsonValue)
    : undefined;

  if (identity.dedupeKey) {
    const existing = await findWebhookEventByDedupeKey(
      tenantScopeKey,
      params.provider,
      identity.dedupeKey
    );
    if (existing) {
      return resolveExistingWebhookEvent(existing, now, staleLockCutoff);
    }
  }

  const createRes = await tryCreateWebhookEventAsProcessing({
    gymId: params.gymId,
    tenantScopeKey,
    provider: params.provider,
    sourceType: params.sourceType,
    eventType: params.eventType,
    providerEventId: identity.providerEventId,
    fingerprint: identity.fingerprint,
    dedupeKey: identity.dedupeKey,
    phoneE164: params.phoneE164,
    diagnosticKeys: safeDiagJson,
    sanitizedPayload: safeReplayJson,
    maxAttempts: MAX_WEBHOOK_RETRY_ATTEMPTS,
    now,
  });

  if (createRes.created) {
    return { decision: "ACQUIRED", event: createRes.event, isRetry: false };
  }

  if (identity.dedupeKey) {
    const raced = await findWebhookEventByDedupeKey(
      tenantScopeKey,
      params.provider,
      identity.dedupeKey
    );
    if (raced) {
      return resolveExistingWebhookEvent(raced, now, staleLockCutoff);
    }
  }

  const inFlight = await findInFlightWebhookEvent(
    tenantScopeKey,
    params.provider,
    params.eventType,
    identity.fingerprint
  );
  return { decision: "DUPLICATE_IN_FLIGHT", event: inFlight };
}

async function resolveExistingWebhookEvent(
  existing: WebhookEvent,
  now: Date,
  staleLockCutoff: Date
): Promise<BeginWebhookProcessingResult> {
  if (existing.status === "SUCCESS") {
    return { decision: "DUPLICATE_PROCESSED", event: existing };
  }

  if (
    existing.status === "PROCESSING" &&
    existing.lockedAt &&
    existing.lockedAt.getTime() >= staleLockCutoff.getTime()
  ) {
    return { decision: "DUPLICATE_IN_FLIGHT", event: existing };
  }

  if (
    existing.status === "FAILED" &&
    (!existing.isRetryable || existing.failureCategory !== "TRANSIENT")
  ) {
    return { decision: "DUPLICATE_NON_RETRYABLE_FAILURE", event: existing };
  }

  const claimed = await claimWebhookEventAtomically({
    eventId: existing.id,
    allowedStatuses: ["RECEIVED", "PROCESSING", "FAILED"],
    now,
    staleLockCutoff,
    enforceAttemptLimit: true,
  });

  if (!claimed) {
    return { decision: "DUPLICATE_IN_FLIGHT", event: existing };
  }

  return { decision: "ACQUIRED", event: claimed, isRetry: existing.status === "FAILED" };
}

export async function markWebhookEventSuccess(params: {
  eventId: string;
  now?: Date;
  customerId?: string | null;
  leadId?: string | null;
  sessionId?: string | null;
  phoneE164?: string | null;
}): Promise<WebhookEvent> {
  return markWebhookEventSuccessRepo({
    eventId: params.eventId,
    now: params.now ?? new Date(),
    customerId: params.customerId,
    leadId: params.leadId,
    sessionId: params.sessionId,
    phoneE164: params.phoneE164,
  });
}

export async function markWebhookEventFailed(params: {
  eventId: string;
  attemptCount: number;
  maxAttempts?: number;
  error: unknown;
  explicitCategory?: WebhookFailureCategoryType;
  diagnosticKeys?: Record<string, unknown>;
  now?: Date;
  retryTimingOptions?: {
    baseDelayMs?: number;
    maxDelayMs?: number;
    jitterRandom?: number;
  };
}): Promise<WebhookEvent> {
  const now = params.now ?? new Date();
  const maxAttempts = params.maxAttempts ?? MAX_WEBHOOK_RETRY_ATTEMPTS;
  const classification = classifyWebhookFailure(params.error, params.explicitCategory);
  const canAutoRetry = classification.isRetryable && params.attemptCount < maxAttempts;
  const nextRetryAt = canAutoRetry
    ? computeNextWebhookRetryAt(params.attemptCount, now, params.retryTimingOptions)
    : null;
  const exhaustedAt = classification.isRetryable && !canAutoRetry ? now : null;
  const rawErrMsg =
    params.error instanceof Error
      ? params.error.message
      : String(params.error ?? "Processing error");

  return markWebhookEventFailedRepo({
    eventId: params.eventId,
    failureCategory: classification.category,
    isRetryable: canAutoRetry,
    nextRetryAt,
    exhaustedAt,
    errorCode: classification.errorCode,
    errorMessage: sanitizeErrorMessage(rawErrMsg),
    diagnosticKeys: params.diagnosticKeys
      ? (params.diagnosticKeys as Prisma.InputJsonValue)
      : undefined,
  });
}

/**
 * Records a permanent pre-ingestion validation or authorization failure safely without retry loops.
 */
export async function recordImmediateFailedWebhookEvent(params: {
  gymId: string | null;
  provider: WebhookProvider;
  sourceType: string;
  eventType: string;
  providerEventId?: string | null;
  phoneE164?: string | null;
  error: unknown;
  failureCategory: "VALIDATION" | "AUTH" | "PERMANENT";
  diagnosticKeys?: Record<string, unknown>;
  rawSemanticSeed?: unknown;
  now?: Date;
}): Promise<WebhookEvent | null> {
  try {
    const now = params.now ?? new Date();
    const tenantScopeKey = toTenantScopeKey(params.gymId);
    const identity = deriveWebhookIdentity({
      tenantScopeKey,
      provider: params.provider,
      eventType: params.eventType,
      providerEventId: params.providerEventId,
      phoneE164: params.phoneE164,
      eventTimestamp: now,
      semanticPayload: params.rawSemanticSeed ?? { err: params.failureCategory },
    });

    const rawErrMsg =
      params.error instanceof Error
        ? params.error.message
        : String(params.error ?? "Invalid webhook");
    const classification = classifyWebhookFailure(params.error, params.failureCategory);

    return await prisma.webhookEvent.create({
      data: {
        gymId: params.gymId,
        tenantScopeKey,
        provider: params.provider,
        sourceType: params.sourceType,
        eventType: params.eventType,
        providerEventId: identity.providerEventId,
        fingerprint: identity.fingerprint,
        dedupeKey: null,
        phoneE164: params.phoneE164 ?? null,
        status: "FAILED",
        failureCategory: classification.category,
        isRetryable: false,
        attemptCount: 1,
        maxAttempts: MAX_WEBHOOK_RETRY_ATTEMPTS,
        receivedAt: now,
        lastAttemptAt: now,
        nextRetryAt: null,
        errorCode: classification.errorCode,
        errorMessage: sanitizeErrorMessage(rawErrMsg),
        diagnosticKeys: params.diagnosticKeys
          ? (params.diagnosticKeys as Prisma.InputJsonValue)
          : undefined,
      },
    });
  } catch (logErr) {
    console.error("[WebhookLifecycle] Failed to persist diagnostic failure record:", logErr);
    return null;
  }
}
