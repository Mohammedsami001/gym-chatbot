import { DEFAULT_WEBHOOK_RETRY_BATCH_SIZE, STALE_WEBHOOK_LOCK_MS } from "@/config/webhook";
import {
  claimWebhookEventAtomically,
  createWebhookRecoveryAttemptRepo,
  finishWebhookRecoveryAttemptRepo,
  listDueRetryableWebhookEventsRepo,
} from "@/repo/webhook-repo";
import type { RetryWebhooksResult } from "@/types";
import { sanitizeErrorMessage } from "./fingerprint";
import { markWebhookEventFailed, markWebhookEventSuccess } from "./lifecycle";
import { executeStoredWebhookEnvelope } from "./executor";

export interface ProcessDueWebhookRetriesParams {
  now?: Date;
  limit?: number;
  gymId?: string;
  retryTimingOptions?: {
    baseDelayMs?: number;
    maxDelayMs?: number;
    jitterRandom?: number;
  };
}

/**
 * Processes due transient FAILED WebhookEvents safely with compare-and-swap locking,
 * exponential backoff, exhaustion enforcement, and WebhookRecoveryAttempt auditing.
 */
export async function processDueWebhookRetries(
  params: ProcessDueWebhookRetriesParams = {}
): Promise<RetryWebhooksResult> {
  const now = params.now ?? new Date();
  const limit = Math.max(1, Math.min(params.limit ?? DEFAULT_WEBHOOK_RETRY_BATCH_SIZE, 200));
  const staleLockCutoff = new Date(now.getTime() - STALE_WEBHOOK_LOCK_MS);

  const dueEvents = await listDueRetryableWebhookEventsRepo({
    now,
    limit,
    gymId: params.gymId,
  });

  let evaluatedCount = 0;
  let succeededCount = 0;
  let rescheduledCount = 0;
  let exhaustedCount = 0;
  let skippedConcurrentCount = 0;
  const affectedGymIdSet = new Set<string>();

  for (const candidate of dueEvents) {
    evaluatedCount += 1;

    const claimed = await claimWebhookEventAtomically({
      eventId: candidate.id,
      allowedStatuses: ["FAILED"],
      now,
      staleLockCutoff,
      enforceAttemptLimit: true,
    });

    if (!claimed) {
      skippedConcurrentCount += 1;
      continue;
    }

    const attempt = await createWebhookRecoveryAttemptRepo({
      webhookEventId: claimed.id,
      gymId: claimed.gymId,
      triggerType: "AUTO_RETRY",
      attemptNumber: claimed.attemptCount,
      status: "STARTED",
      startedAt: now,
    });

    try {
      const execResult = await executeStoredWebhookEnvelope(claimed);
      await markWebhookEventSuccess({
        eventId: claimed.id,
        now,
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
      succeededCount += 1;
      if (claimed.gymId) {
        affectedGymIdSet.add(claimed.gymId);
      }
    } catch (err: unknown) {
      const updatedFailed = await markWebhookEventFailed({
        eventId: claimed.id,
        attemptCount: claimed.attemptCount,
        maxAttempts: claimed.maxAttempts,
        error: err,
        now,
        retryTimingOptions: params.retryTimingOptions,
      });

      const msg = sanitizeErrorMessage(err instanceof Error ? err.message : String(err ?? ""));
      await finishWebhookRecoveryAttemptRepo({
        attemptId: attempt.id,
        status: "FAILED",
        errorMessage: msg,
        finishedAt: new Date(),
      });

      if (updatedFailed.isRetryable) {
        rescheduledCount += 1;
      } else {
        exhaustedCount += 1;
      }
    }
  }

  return {
    success: true,
    evaluatedCount,
    succeededCount,
    rescheduledCount,
    exhaustedCount,
    skippedConcurrentCount,
    affectedGymIds: Array.from(affectedGymIdSet),
  };
}
