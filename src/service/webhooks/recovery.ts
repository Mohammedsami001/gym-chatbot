import { prisma } from "@/lib/prisma";
import { STALE_WEBHOOK_LOCK_MS } from "@/config/webhook";
import {
  claimWebhookEventAtomically,
  createWebhookRecoveryAttemptRepo,
  findWebhookEventByIdForGymRepo,
  finishWebhookRecoveryAttemptRepo,
  listWebhookEventsForGymRepo,
} from "@/repo/webhook-repo";
import type {
  ManualWebhookRetryResult,
  WebhookEventLifecycleStatus,
  WebhookEventSummaryDto,
  WebhookProviderType,
} from "@/types";
import { maskPhoneForDisplay, sanitizeErrorMessage } from "./fingerprint";
import { markWebhookEventFailed, markWebhookEventSuccess } from "./lifecycle";
import { executeStoredWebhookEnvelope } from "./executor";
import { invalidateGymCache } from "@/lib/gym-data";

function serializeWebhookEventSummary(
  row: Awaited<ReturnType<typeof listWebhookEventsForGymRepo>>[number]
): WebhookEventSummaryDto {
  return {
    id: row.id,
    gymId: row.gymId,
    provider: row.provider,
    sourceType: row.sourceType,
    eventType: row.eventType,
    providerEventId: row.providerEventId,
    fingerprint: row.fingerprint,
    maskedPhone: maskPhoneForDisplay(row.phoneE164),
    status: row.status,
    failureCategory: row.failureCategory,
    isRetryable: row.isRetryable,
    attemptCount: row.attemptCount,
    maxAttempts: row.maxAttempts,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    receivedAt: row.receivedAt.toISOString(),
    lastAttemptAt: row.lastAttemptAt ? row.lastAttemptAt.toISOString() : null,
    nextRetryAt: row.nextRetryAt ? row.nextRetryAt.toISOString() : null,
    processedAt: row.processedAt ? row.processedAt.toISOString() : null,
    exhaustedAt: row.exhaustedAt ? row.exhaustedAt.toISOString() : null,
    diagnosticKeys: (row.diagnosticKeys as Record<string, unknown>) || null,
    recoveryAttempts: row.recoveryAttempts.map((a) => ({
      id: a.id,
      triggerType: a.triggerType,
      triggeredByAccountId: a.triggeredByAccountId,
      attemptNumber: a.attemptNumber,
      status: a.status,
      errorMessage: a.errorMessage,
      startedAt: a.startedAt.toISOString(),
      finishedAt: a.finishedAt ? a.finishedAt.toISOString() : null,
    })),
  };
}

/**
 * Lists redacted WebhookEvent summaries strictly scoped to the authenticated gym tenant.
 */
export async function listWebhookEventsForGym(params: {
  gymId: string;
  status?: WebhookEventLifecycleStatus;
  provider?: WebhookProviderType;
  isRetryable?: boolean;
  limit?: number;
}): Promise<WebhookEventSummaryDto[]> {
  const limit = Math.max(1, Math.min(params.limit ?? 50, 100));
  const rows = await listWebhookEventsForGymRepo({
    gymId: params.gymId,
    status: params.status,
    provider: params.provider,
    isRetryable: params.isRetryable,
    limit,
  });
  return rows.map(serializeWebhookEventSummary);
}

/**
 * Retrieves a single WebhookEvent detail and its recovery history strictly within gymId scope.
 */
export async function getWebhookEventDetailForGym(params: {
  gymId: string;
  eventId: string;
}): Promise<WebhookEventSummaryDto | null> {
  const row = await findWebhookEventByIdForGymRepo(params.gymId, params.eventId);
  return row ? serializeWebhookEventSummary(row) : null;
}

/**
 * Manually retries an eligible failed WebhookEvent for an authorized gym staff account:
 * - Enforces strict tenant ownership (gymId)
 * - Refuses permanent VALIDATION / AUTH / already-SUCCESS events and missing payloads
 * - Prevents concurrent manual/auto retries via atomic PROCESSING compare-and-swap lock
 * - Records WebhookRecoveryAttempt + de-identified ActivityEvent audit trail
 */
export async function retryWebhookEventForGym(params: {
  gymId: string;
  eventId: string;
  triggeredByAccountId?: string | null;
  now?: Date;
}): Promise<ManualWebhookRetryResult> {
  const now = params.now ?? new Date();
  const staleLockCutoff = new Date(now.getTime() - STALE_WEBHOOK_LOCK_MS);

  const target = await findWebhookEventByIdForGymRepo(params.gymId, params.eventId);
  if (!target) {
    return {
      success: false,
      webhookEventId: params.eventId,
      status: "FAILED",
      retried: false,
      message: "Webhook event not found in this gym workspace.",
      error: "Webhook event not found in this gym workspace.",
    };
  }

  if (target.status === "SUCCESS") {
    return {
      success: false,
      webhookEventId: target.id,
      status: "SUCCESS",
      retried: false,
      message: "Webhook event has already been processed successfully.",
      error: "Webhook event has already been processed successfully.",
    };
  }

  if (
    target.failureCategory === "VALIDATION" ||
    target.failureCategory === "AUTH" ||
    target.failureCategory === "PERMANENT" ||
    !target.sanitizedPayload
  ) {
    return {
      success: false,
      webhookEventId: target.id,
      status: target.status,
      retried: false,
      message: `Webhook event cannot be retried (${target.failureCategory || "PERMANENT"} failure).`,
      error: `Webhook event is ineligible for retry (${target.failureCategory || "PERMANENT"}).`,
    };
  }

  const claimed = await claimWebhookEventAtomically({
    eventId: target.id,
    allowedStatuses: ["FAILED", "RECEIVED"],
    now,
    staleLockCutoff,
    enforceAttemptLimit: false,
  });

  if (!claimed) {
    await createWebhookRecoveryAttemptRepo({
      webhookEventId: target.id,
      gymId: params.gymId,
      triggerType: "MANUAL_STAFF_RETRY",
      triggeredByAccountId: params.triggeredByAccountId,
      attemptNumber: target.attemptCount,
      status: "SKIPPED_CONCURRENT",
      errorMessage: "Simultaneous recovery attempt blocked while event is PROCESSING.",
      startedAt: now,
      finishedAt: now,
    });

    return {
      success: false,
      webhookEventId: target.id,
      status: "PROCESSING",
      retried: false,
      conflict: true,
      message: "Recovery already in progress for this webhook event.",
      error: "Simultaneous retry blocked while event is currently PROCESSING.",
    };
  }

  const attempt = await createWebhookRecoveryAttemptRepo({
    webhookEventId: claimed.id,
    gymId: params.gymId,
    triggerType: "MANUAL_STAFF_RETRY",
    triggeredByAccountId: params.triggeredByAccountId,
    attemptNumber: claimed.attemptCount,
    status: "STARTED",
    startedAt: now,
  });

  try {
    const execResult = await executeStoredWebhookEnvelope(claimed);
    const updated = await markWebhookEventSuccess({
      eventId: claimed.id,
      now: new Date(),
      customerId: execResult.customerId,
      leadId: execResult.leadId,
      sessionId: execResult.sessionId,
      phoneE164: execResult.phoneE164,
    });

    await finishWebhookRecoveryAttemptRepo({
      attemptId: attempt.id,
      status: "SUCCEEDED",
      finishedAt: new Date(),
    });

    await prisma.activityEvent.create({
      data: {
        gymId: params.gymId,
        customerId: execResult.customerId ?? undefined,
        leadId: execResult.leadId ?? undefined,
        sessionId: execResult.sessionId ?? undefined,
        type: "WEBHOOK_RECOVERY_SUCCEEDED",
        description: `Authorized recovery succeeded for ${claimed.provider} event (${claimed.eventType})`,
        metadata: {
          webhookEventId: claimed.id,
          provider: claimed.provider,
          eventType: claimed.eventType,
          attemptNumber: claimed.attemptCount,
          triggeredByAccountId: params.triggeredByAccountId ?? undefined,
        },
      },
    });

    invalidateGymCache(params.gymId);

    return {
      success: true,
      webhookEventId: updated.id,
      status: "SUCCESS",
      retried: true,
      message: "Webhook event recovered and processed successfully.",
    };
  } catch (err: unknown) {
    const updatedFailed = await markWebhookEventFailed({
      eventId: claimed.id,
      attemptCount: claimed.attemptCount,
      maxAttempts: claimed.maxAttempts,
      error: err,
    });

    const sanitizedErr = sanitizeErrorMessage(
      err instanceof Error ? err.message : String(err ?? "")
    );

    await finishWebhookRecoveryAttemptRepo({
      attemptId: attempt.id,
      status: "FAILED",
      errorMessage: sanitizedErr,
      finishedAt: new Date(),
    });

    await prisma.activityEvent.create({
      data: {
        gymId: params.gymId,
        type: "WEBHOOK_RECOVERY_FAILED",
        description: `Authorized recovery attempt #${claimed.attemptCount} failed for ${claimed.provider} event`,
        metadata: {
          webhookEventId: claimed.id,
          provider: claimed.provider,
          eventType: claimed.eventType,
          attemptNumber: claimed.attemptCount,
          failureCategory: updatedFailed.failureCategory,
          triggeredByAccountId: params.triggeredByAccountId ?? undefined,
        },
      },
    });

    invalidateGymCache(params.gymId);

    return {
      success: false,
      webhookEventId: updatedFailed.id,
      status: "FAILED",
      retried: true,
      message: `Recovery attempt failed: ${sanitizedErr}`,
      error: sanitizedErr,
    };
  }
}
