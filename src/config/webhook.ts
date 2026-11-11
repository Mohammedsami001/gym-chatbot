/**
 * Webhook retry, exponential backoff, lock lease, and failure classification policy (Config layer).
 */
import type { WebhookFailureCategoryType } from "@/types";

export const UNRESOLVED_TENANT_SCOPE_KEY = "__unresolved__";

export const MAX_WEBHOOK_RETRY_ATTEMPTS = 5;
export const INITIAL_WEBHOOK_RETRY_BACKOFF_MS = 60 * 1000; // 1 minute
export const MAX_WEBHOOK_RETRY_BACKOFF_MS = 30 * 60 * 1000; // 30 minutes
export const WEBHOOK_BACKOFF_JITTER_RATIO = 0.2;
export const STALE_WEBHOOK_LOCK_MS = 5 * 60 * 1000; // 5 minutes
export const DEFAULT_WEBHOOK_RETRY_BATCH_SIZE = 50;

export const RETRYABLE_PRISMA_ERROR_CODES = new Set([
  "P1001", // Can't reach database server
  "P1002", // Database server timed out
  "P1008", // Operations timed out
  "P1017", // Server has closed the connection
  "P2024", // Timed out fetching a new connection from pool
  "P2034", // Transaction write conflict / deadlock
]);

export const RETRYABLE_PG_OR_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ENOTFOUND",
  "EPIPE",
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now
  "53300", // too_many_connections
  "40001", // serialization_failure
  "40P01", // deadlock_detected
]);

export interface FailureClassificationResult {
  category: WebhookFailureCategoryType;
  isRetryable: boolean;
  errorCode: string | null;
}

/**
 * Computes bounded exponential backoff with jitter:
 * attempt 1 failed -> ~1m, 2 -> ~2m, 3 -> ~4m, 4 -> ~8m, capped at 30m.
 */
export function computeWebhookRetryDelayMs(
  attemptCount: number,
  options?: {
    baseDelayMs?: number;
    maxDelayMs?: number;
    jitterRandom?: number;
  }
): number {
  const baseDelayMs = options?.baseDelayMs ?? INITIAL_WEBHOOK_RETRY_BACKOFF_MS;
  const maxDelayMs = options?.maxDelayMs ?? MAX_WEBHOOK_RETRY_BACKOFF_MS;
  const exponent = Math.max(0, attemptCount - 1);
  const rawDelay = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, exponent));
  const randomFactor = options?.jitterRandom ?? Math.random();
  const boundedJitter = 1 + Math.max(0, Math.min(1, randomFactor)) * WEBHOOK_BACKOFF_JITTER_RATIO;
  return Math.round(rawDelay * boundedJitter);
}

export function computeNextWebhookRetryAt(
  attemptCount: number,
  now: Date = new Date(),
  options?: {
    baseDelayMs?: number;
    maxDelayMs?: number;
    jitterRandom?: number;
  }
): Date {
  return new Date(now.getTime() + computeWebhookRetryDelayMs(attemptCount, options));
}

/**
 * Distinguishes transient infrastructure / rate-limit failures from permanent
 * validation, authentication, and authorization failures.
 */
export function classifyWebhookFailure(
  err: unknown,
  explicitCategory?: WebhookFailureCategoryType
): FailureClassificationResult {
  if (explicitCategory) {
    return {
      category: explicitCategory,
      isRetryable: explicitCategory === "TRANSIENT",
      errorCode: extractErrorCode(err),
    };
  }

  const code = extractErrorCode(err);
  const statusCode = extractStatusCode(err);
  const message =
    err instanceof Error ? err.message : typeof err === "string" ? err : String(err ?? "");
  const lower = message.toLowerCase();

  if (
    statusCode === 401 ||
    lower.includes("unauthorized") ||
    lower.includes("invalid webhook secret")
  ) {
    return { category: "AUTH", isRetryable: false, errorCode: code ?? "401" };
  }

  if (
    statusCode === 403 ||
    lower.includes("forbidden") ||
    lower.includes("not authorized to submit")
  ) {
    return { category: "AUTH", isRetryable: false, errorCode: code ?? "403" };
  }

  if (
    statusCode === 400 ||
    statusCode === 413 ||
    lower.includes("missing required field") ||
    lower.includes("invalid international phone") ||
    lower.includes("invalid request body") ||
    lower.includes("malformed json") ||
    lower.includes("invalid gym identifier") ||
    lower.includes("payload too large")
  ) {
    return {
      category: "VALIDATION",
      isRetryable: false,
      errorCode: code ?? String(statusCode ?? 400),
    };
  }

  if (
    (code && RETRYABLE_PRISMA_ERROR_CODES.has(code)) ||
    (code && RETRYABLE_PG_OR_NETWORK_CODES.has(code)) ||
    statusCode === 429 ||
    (typeof statusCode === "number" && statusCode >= 500) ||
    lower.includes("timed out") ||
    lower.includes("timeout") ||
    lower.includes("connection") ||
    lower.includes("pool") ||
    lower.includes("deadlock") ||
    lower.includes("serialization") ||
    lower.includes("temporarily unavailable") ||
    lower.includes("transient") ||
    lower.includes("econnreset") ||
    lower.includes("econnrefused") ||
    lower.includes("network error")
  ) {
    return { category: "TRANSIENT", isRetryable: true, errorCode: code };
  }

  return { category: "PERMANENT", isRetryable: false, errorCode: code };
}

function extractErrorCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const rec = err as { code?: unknown; errorCode?: unknown; cause?: unknown };
  if (typeof rec.code === "string" && rec.code.trim()) return rec.code.trim();
  if (typeof rec.errorCode === "string" || typeof rec.errorCode === "number") {
    return String(rec.errorCode);
  }
  if (rec.cause && typeof rec.cause === "object") {
    const causeCode = (rec.cause as { code?: unknown }).code;
    if (typeof causeCode === "string" && causeCode.trim()) return causeCode.trim();
  }
  return null;
}

function extractStatusCode(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const rec = err as { statusCode?: unknown; status?: unknown };
  if (typeof rec.statusCode === "number") return rec.statusCode;
  if (typeof rec.status === "number") return rec.status;
  return null;
}
