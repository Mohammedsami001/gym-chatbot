/**
 * Shared TypeScript contracts for webhook idempotency, retry scheduling,
 * and authorized failure inspection / recovery (Types layer).
 */

export type WebhookProviderType = "BOTSAILOR" | "META_CLOUD";

export type WebhookEventLifecycleStatus = "RECEIVED" | "PROCESSING" | "SUCCESS" | "FAILED";

export type WebhookFailureCategoryType = "TRANSIENT" | "PERMANENT" | "AUTH" | "VALIDATION";

export type WebhookRecoveryTriggerType = "AUTO_RETRY" | "MANUAL_STAFF_RETRY";

export type WebhookRecoveryAttemptStatus =
  "STARTED" | "SUCCEEDED" | "FAILED" | "SKIPPED_CONCURRENT";

export interface WebhookRecoveryAttemptDto {
  id: string;
  triggerType: WebhookRecoveryTriggerType;
  triggeredByAccountId: string | null;
  attemptNumber: number;
  status: WebhookRecoveryAttemptStatus;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface WebhookEventSummaryDto {
  id: string;
  gymId: string | null;
  provider: WebhookProviderType;
  sourceType: string;
  eventType: string;
  providerEventId: string | null;
  fingerprint: string;
  maskedPhone: string | null;
  status: WebhookEventLifecycleStatus;
  failureCategory: WebhookFailureCategoryType | null;
  isRetryable: boolean;
  attemptCount: number;
  maxAttempts: number;
  errorCode: string | null;
  errorMessage: string | null;
  receivedAt: string;
  lastAttemptAt: string | null;
  nextRetryAt: string | null;
  processedAt: string | null;
  exhaustedAt: string | null;
  diagnosticKeys: Record<string, unknown> | null;
  recoveryAttempts?: WebhookRecoveryAttemptDto[];
}

export interface RetryWebhooksResult {
  success: boolean;
  evaluatedCount: number;
  succeededCount: number;
  rescheduledCount: number;
  exhaustedCount: number;
  skippedConcurrentCount: number;
  affectedGymIds: string[];
}

export interface ManualWebhookRetryResult {
  success: boolean;
  webhookEventId: string;
  status: WebhookEventLifecycleStatus;
  retried: boolean;
  conflict?: boolean;
  message: string;
  error?: string;
}
