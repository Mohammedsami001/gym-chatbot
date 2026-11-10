import type { Gender } from "@/types";

/**
 * Normalizes gender strings into the canonical domain Gender enum.
 */
export function parseGender(raw: unknown): Gender | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const val = raw.trim().toLowerCase();
  if (val === "male" || val === "m") return "MALE";
  if (val === "female" || val === "f") return "FEMALE";
  if (val === "other" || val === "o" || val === "non_binary" || val === "non-binary") {
    return "OTHER";
  }
  if (val.includes("prefer") || val === "pnts") return "PREFER_NOT_TO_SAY";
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
