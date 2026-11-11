/**
 * Central configuration helpers for EnquirySession inactivity & cron execution (Config layer).
 */

export const SESSION_INACTIVITY_TIMEOUT_HOURS = 24;
export const SESSION_INACTIVITY_TIMEOUT_MS = SESSION_INACTIVITY_TIMEOUT_HOURS * 60 * 60 * 1000;
export const DEFAULT_SESSION_ABANDON_BATCH_SIZE = 100;

/**
 * Computes the UTC cutoff Date before which ACTIVE sessions with no customer-originated
 * activity are considered abandoned.
 */
export function computeSessionInactivityCutoff(
  now: Date = new Date(),
  inactivityTimeoutMs: number = SESSION_INACTIVITY_TIMEOUT_MS
): Date {
  return new Date(now.getTime() - inactivityTimeoutMs);
}

/**
 * Reads the configured Bearer secret protecting Vercel / scheduled cron endpoints.
 */
export function getConfiguredCronSecret(): string | null {
  const raw = process.env.CRON_SECRET;
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  return trimmed.length > 0 ? trimmed : null;
}
