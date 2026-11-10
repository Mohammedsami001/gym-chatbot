import type { Gender } from "@/types";

const OPT_OUT_GENDER_VALUES = new Set([
  "prefer not to say",
  "prefer not to disclose",
  "prefer not to answer",
  "rather not say",
  "do not wish to say",
  "pnts",
]);

/**
 * Normalizes explicit gender values into the canonical domain Gender enum.
 * Rejects free-form preference sentences (e.g. "I prefer evenings") so
 * conversational scheduling preferences never overwrite demographic fields.
 */
export function parseGender(raw: unknown): Gender | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")
    .replace(/[.!?]+$/, "");

  if (normalized === "male" || normalized === "m") return "MALE";
  if (normalized === "female" || normalized === "f") return "FEMALE";
  if (
    normalized === "other" ||
    normalized === "o" ||
    normalized === "non binary" ||
    normalized === "nonbinary"
  ) {
    return "OTHER";
  }
  if (OPT_OUT_GENDER_VALUES.has(normalized)) return "PREFER_NOT_TO_SAY";
  return null;
}

/**
 * Normalizes age inputs (numbers or conversational text) into a safe integer between 14 and 100.
 */
export function parseAge(raw: unknown): number | null {
  if (typeof raw === "number" && !Number.isNaN(raw) && raw >= 14 && raw <= 100) {
    return Math.floor(raw);
  }
  return parseAgeFromText(raw);
}

/**
 * Extracts and validates conversational age expressions like "21", "21 years", "21 yrs", "21 yo".
 */
export function parseAgeFromText(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 14 && raw <= 100) {
    return raw;
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{2,3})(?:\s*(?:years|yrs|yo|years\s*old))?$/i);
  if (match) {
    const num = parseInt(match[1], 10);
    if (num >= 14 && num <= 100) return num;
  }
  return null;
}

/**
 * Detects and extracts the button title from a WhatsApp button/quick reply echo message
 * (e.g. "#Button Reply#Provide Details", "#Quick Reply#Book Free Trial").
 */
export function parseButtonReplyEcho(rawText?: string | null): string | null {
  if (!rawText || typeof rawText !== "string") return null;
  const trimmed = rawText.trim();
  const match = trimmed.match(/^#(?:button|quick)[\s_]reply[#:]\s*(.+)$/i);
  if (match && match[1] && match[1].trim()) {
    return match[1].trim();
  }
  return null;
}
