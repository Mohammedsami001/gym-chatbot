import { KNOWN_DIAGNOSTIC_SCHEMA_KEYS } from "./constants-and-errors";

/**
 * Sanitizes a single diagnostic key name to prevent customer PII/secrets leaking via JSON keys.
 */
export function sanitizeDiagnosticKeyName(rawKey: string): string | null {
  const clean = rawKey.trim().toLowerCase();
  if (!clean || clean.length > 32) return "[unrecognized_field]";

  if (clean.includes("secret") || clean.includes("token") || clean.includes("password")) {
    return null;
  }

  const normalizedKey = clean.replace(/[\s\-]/g, "_");
  if (KNOWN_DIAGNOSTIC_SCHEMA_KEYS.has(clean)) {
    return clean;
  }
  if (KNOWN_DIAGNOSTIC_SCHEMA_KEYS.has(normalizedKey)) {
    return normalizedKey;
  }

  return "[unrecognized_field]";
}

/**
 * Safely extracts top-level and nested object keys for diagnostic reporting.
 * Excludes all property values, customer answers, and sensitive credentials.
 */
export function extractDiagnosticKeys(anyBody: unknown): {
  topLevel: string[];
  nested: Record<string, string[]>;
} {
  if (!anyBody || typeof anyBody !== "object" || Array.isArray(anyBody)) {
    return { topLevel: [], nested: {} };
  }

  const record = anyBody as Record<string, unknown>;
  const topLevel: string[] = [];

  for (const k of Object.keys(record)) {
    if (topLevel.length >= 30) break;
    const sanitized = sanitizeDiagnosticKeyName(k);
    if (sanitized && !topLevel.includes(sanitized)) {
      topLevel.push(sanitized);
    }
  }

  const nested: Record<string, string[]> = {};
  const nestedContainers = [
    "subscriber",
    "contact",
    "variables",
    "input_data",
    "form_data",
    "answers",
    "custom_fields",
    "data",
  ];

  for (const container of nestedContainers) {
    if (
      record[container] &&
      typeof record[container] === "object" &&
      !Array.isArray(record[container])
    ) {
      const containerKeys: string[] = [];
      for (const k of Object.keys(record[container])) {
        if (containerKeys.length >= 20) break;
        const sanitized = sanitizeDiagnosticKeyName(k);
        if (sanitized && !containerKeys.includes(sanitized)) {
          containerKeys.push(sanitized);
        }
      }
      nested[container] = containerKeys;
    }
  }

  return { topLevel, nested };
}
