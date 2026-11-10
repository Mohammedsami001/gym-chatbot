/**
 * Cross-cutting provider interfaces & lightweight bindings for the Service layer.
 * Allows Service modules to trigger framework cache invalidation, timestamps, and
 * sanitized structured logging without importing `next/*` or `react`.
 */

export type TagInvalidator = (tag: string) => void;

const REGISTERED_INVALIDATORS: TagInvalidator[] = [];

/**
 * Registers a runtime tag invalidator (e.g., Next.js `revalidateTag`).
 * Safe to skip in CLI scripts and unit tests where Next.js async storage does not exist.
 */
export function registerTagInvalidator(invalidator: TagInvalidator): void {
  if (!REGISTERED_INVALIDATORS.includes(invalidator)) {
    REGISTERED_INVALIDATORS.push(invalidator);
  }
}

export function notifyTagInvalidation(tag: string): void {
  for (const invalidator of REGISTERED_INVALIDATORS) {
    try {
      invalidator(tag);
    } catch {
      // Runtime cache revalidation may throw outside an active Next.js request scope.
    }
  }
}

export interface ClockProvider {
  now(): Date;
}

export const systemClock: ClockProvider = {
  now: () => new Date(),
};

export interface StructuredLogger {
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

const SENSITIVE_KEY_PATTERN = /(secret|token|password|authorization|key)/i;

export function sanitizeLogContext(
  context?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!context) return undefined;
  const sanitized: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(context)) {
    sanitized[k] = SENSITIVE_KEY_PATTERN.test(k) ? "[REDACTED]" : v;
  }
  return sanitized;
}

export const defaultStructuredLogger: StructuredLogger = {
  info(message, context) {
    console.log(message, context ? sanitizeLogContext(context) : "");
  },
  warn(message, context) {
    console.warn(message, context ? sanitizeLogContext(context) : "");
  },
  error(message, context) {
    console.error(message, context ? sanitizeLogContext(context) : "");
  },
};

