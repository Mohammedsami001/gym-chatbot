import type { Gender } from "@/generated/prisma/client";
import { prisma } from "../prisma";
import { validateCustomerName } from "../conversation/question-flow";
import { invalidateTenantCache } from "../cache/tenant-cache";

/**
 * Normalizes gender strings into Prisma Gender enum.
 */
export function parseGender(raw: unknown): Gender | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const val = raw.trim().toLowerCase();
  if (val === "male" || val === "m") return "MALE";
  if (val === "female" || val === "f") return "FEMALE";
  if (val === "other" || val === "o" || val === "non-binary") return "OTHER";
  return null;
}

/**
 * Extracts and validates age from numbers or strings like "21", "21 years", "100".
 * Supports ages between 14 and 100 inclusive (Resolves Devin Issue 4).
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
 * Detects standalone fitness goal keywords in conversational text.
 * Strictly requires the entire message to represent the goal, rejecting sentences,
 * questions (e.g. "Do you offer weight loss?"), or inquiries (Resolves Devin Issue 1).
 */
export function isFitnessGoalText(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 50) return false;
  // Reject sentences, questions, or conversational inquiries
  if (/[?!]/.test(trimmed)) return false;
  if (/^(?:do\s+you|can\s+i|can\s+you|is\s+there|how\s+much|what\s+is|tell\s+me|i\s+want\s+to\s+know|are\s+there)\b/i.test(trimmed)) {
    return false;
  }
  const goalRegex = /^(?:body(?:y|ies)?|body\s*building|bodybuilding|body\s*builder|bodybuilder|muscle(?:\s*mass|\s*gain|\s*building)?|weight\s*loss|weightloss|fat\s*loss|fatloss|lose\s*weight|lose\s*fat|weight\s*gain|gain\s*weight|bulking?|strength(?:\s*gain|\s*training)?|powerlifting|fitness|general\s*fitness|stay\s*fit|get\s*fit|staying\s*fit|cardio|endurance|crossfit|hiit|toning|body\s*toning|tone(?:\s*up)?|flexibility|stamina|calisthenics|mobility|shred(?:ding|ded)?|lean(?:\s*body|\s*muscle)?|get\s*lean|physique|abs|six\s*pack|sixpack|flat\s*stomach|belly\s*fat|body\s*transformation|transformation|health|wellness|pilates)$/i;
  return goalRegex.test(trimmed);
}

/**
 * Normalizes user-submitted fitness goal text (e.g. "Bodyy" -> "Bodybuilding").
 */
export function normalizeFitnessGoal(raw: string): string {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (/^body(?:y|ies)?$/i.test(lower) || /^body\s*building$/i.test(lower) || /^bodybuilding$/i.test(lower) || /^body\s*builder$/i.test(lower)) {
    return "Bodybuilding";
  }
  if (/^muscle/i.test(lower) || lower === "mass" || lower === "bulking" || lower === "bulk" || lower === "weight gain" || lower === "gain weight") {
    return "Muscle mass";
  }
  if (/^weight\s*loss/i.test(lower) || lower === "weightloss" || lower === "lose weight") {
    return "Weight loss";
  }
  if (/^fat\s*loss/i.test(lower) || lower === "fatloss" || lower === "lose fat" || lower === "belly fat") {
    return "Fat loss";
  }
  if (/^strength/i.test(lower) || lower === "powerlifting") {
    return "Strength training";
  }
  if (/^toning/i.test(lower) || /^body\s*toning/i.test(lower) || lower === "tone up" || lower === "tone") {
    return "Body toning";
  }
  if (/^cardio/i.test(lower) || lower === "endurance" || lower === "stamina" || lower === "crossfit" || lower === "hiit") {
    return "Cardio & Endurance";
  }
  if (/^general\s*fitness/i.test(lower) || lower === "fitness" || lower === "stay fit" || lower === "get fit" || lower === "staying fit") {
    return "General fitness";
  }
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Detects membership plan keywords in text.
 */
export function isMembershipPlanText(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 50) return false;
  if (/[?!]/.test(trimmed)) return false;
  const planRegex = /^(?:\d+\s*(?:month|year|week|day)s?|monthly|annual(?:ly)?|quarterly|yearly|per\s*month|membership)$/i;
  return planRegex.test(trimmed) && !isFitnessGoalText(trimmed);
}

/**
 * Extracts button echo title from "#Button Reply#Title"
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

const COMMON_CONVERSATIONAL_WORDS = new Set([
  "hi", "hello", "hey", "hola", "namaste", "start", "menu", "help",
  "yes", "no", "ok", "okay", "sure", "fine", "thanks", "thank",
  "what", "when", "where", "why", "how", "who", "which",
  "want", "need", "like", "price", "pricing", "cost", "fee", "fees",
  "time", "timings", "hours", "open", "close", "opening", "closing",
  "trainer", "trainers", "gym", "gyms", "fitness", "workout", "membership",
  "plan", "plans", "join", "joining", "trial", "free", "book", "booking",
  "location", "address", "parking", "shower", "pool", "schedule",
  "provide", "details", "skip", "later", "morning", "evening",
  "today", "tomorrow", "yesterday", "tonight", "soon",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "visit", "reach", "call", "appointment", "see", "meet", "coming", "come",
  "do", "can", "will", "would", "could", "should", "shall", "is", "are", "am",
  // Fitness, goal, and body terminology that must NEVER be treated as customer names
  "body", "bodyy", "bodies", "building", "builder", "muscle", "muscles", "mass",
  "gain", "gains", "loss", "lose", "losing", "fat", "weight", "weights",
  "bulk", "bulking", "shred", "shredding", "tone", "toning", "abs", "physique",
  "cardio", "strength", "powerlifting", "endurance", "stamina", "calisthenics",
  "flexibility", "mobility", "crossfit", "hiit", "pilates", "aerobics",
  "exercise", "exercises", "diet", "diets", "shape", "shaping", "transformation",
]);

/**
 * Determines whether raw text is a genuine submitted customer name.
 * Rejects conversational words like "Tomorrow", questions, and numbers (Resolves Devin Issue 1).
 */
export function isCustomerNameText(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length < 2 || trimmed.length > 80) return null;
  if (parseButtonReplyEcho(trimmed) || trimmed.startsWith("#")) return null;
  if (/[?!]/.test(trimmed)) return null;
  if (parseGender(trimmed)) return null;
  if (parseAgeFromText(trimmed)) return null;
  if (isFitnessGoalText(trimmed)) return null;
  if (isMembershipPlanText(trimmed)) return null;

  const words = trimmed.split(/\s+/);
  if (words.length > 4) return null;

  const lowerWords = words.map((w) => w.toLowerCase().replace(/[^a-z]/g, ""));
  for (const lw of lowerWords) {
    if (COMMON_CONVERSATIONAL_WORDS.has(lw)) {
      return null;
    }
  }

  const check = validateCustomerName(trimmed);
  if (check.isValid && check.name) {
    return check.name;
  }
  return null;
}

export interface MatchedCustomerProfile {
  name: string | null;
  age: number | null;
  gender: Gender | null;
  fitnessGoal: string | null;
  plan: string | null;
}

/**
 * Scans activity events in chronological order to match submitted customer details
 * (name, age, gender, fitness goal, plan) from direct WhatsApp customer messages.
 * Does NOT read from cached importedProfile to prevent resurrecting outdated subscriber data (Resolves Devin Issue 2 & 3).
 */
export function matchActivityToCustomerDetails(
  activities: Array<{
    description?: string | null;
    metadata?: unknown;
    createdAt?: Date | string;
  }>
): MatchedCustomerProfile {
  const result: MatchedCustomerProfile = {
    name: null,
    age: null,
    gender: null,
    fitnessGoal: null,
    plan: null,
  };

  if (!activities || activities.length === 0) return result;

  // Sort activities chronologically: oldest to newest
  const sorted = [...activities].sort((a, b) => {
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tA - tB;
  });

  for (const act of sorted) {
    const meta =
      act.metadata && typeof act.metadata === "object"
        ? (act.metadata as Record<string, unknown>)
        : null;

    // Only inspect direct messageText from incoming WhatsApp messages
    let messageText: string | null = null;
    if (meta && typeof meta.messageText === "string" && meta.messageText.trim()) {
      messageText = meta.messageText.trim();
    } else if (act.description) {
      const match = act.description.match(/Incoming WhatsApp message:\s*"([^"]+)"/);
      if (match && match[1]) {
        messageText = match[1].trim();
      }
    }

    if (messageText) {
      const matchedGender = parseGender(messageText);
      if (matchedGender) {
        result.gender = matchedGender;
      }

      const matchedAge = parseAgeFromText(messageText);
      if (matchedAge) {
        result.age = matchedAge;
      }

      if (isFitnessGoalText(messageText)) {
        result.fitnessGoal = normalizeFitnessGoal(messageText);
      }

      if (isMembershipPlanText(messageText)) {
        result.plan = messageText;
      }

      const matchedName = isCustomerNameText(messageText);
      if (matchedName && !result.name) {
        result.name = matchedName;
      }
    }
  }

  return result;
}

/**
 * Synchronizes customer demographic records with details matched from activity events
 * and verified questionnaire answers.
 * Resolves profile values against latest verified questionnaire answers first so older
 * activity messages never overwrite newer submitted form responses.
 * Never creates or rewrites AnswerHistory entries across sessions on read.
 */
export async function syncCustomerWithActivityDetails(
  customer: {
    id: string;
    name: string | null;
    age: number | null;
    gender: Gender | null;
  },
  activities: Array<{
    description?: string | null;
    metadata?: unknown;
    createdAt?: Date | string;
  }>,
  gymId: string,
  latestSession?: {
    answers?: Array<{
      questionKey: string;
      value: unknown;
      isCurrent?: boolean;
      answeredAt?: Date | string;
    }>;
  } | null
): Promise<MatchedCustomerProfile> {
  const matched = matchActivityToCustomerDetails(activities);
  const updateData: { name?: string; age?: number; gender?: Gender } = {};

  // If customer.name was corrupted by a fitness goal (e.g. "Bodyy" or "Bodybuilding"), repair it
  if (customer.name && isFitnessGoalText(customer.name)) {
    const validName = matched.name && !isFitnessGoalText(matched.name) ? matched.name : null;
    updateData.name = validName ?? undefined;
    customer.name = validName;
  }

  const verifiedNameAns = latestSession?.answers?.find(
    (a) => a.questionKey === "customer_name" && a.isCurrent !== false
  );
  const verifiedAgeAns = latestSession?.answers?.find(
    (a) => a.questionKey === "age" && a.isCurrent !== false
  );
  const verifiedGenderAns = latestSession?.answers?.find(
    (a) => a.questionKey === "gender" && a.isCurrent !== false
  );

  // 1. Resolve Name: Verified questionnaire answer takes precedence; else fallback to matched.name only if customer.name is unset
  if (verifiedNameAns && typeof verifiedNameAns.value === "string" && verifiedNameAns.value.trim()) {
    const verifiedName = verifiedNameAns.value.trim();
    if (customer.name !== verifiedName) {
      updateData.name = verifiedName;
      customer.name = verifiedName;
    }
  } else if (matched.name && !customer.name) {
    updateData.name = matched.name;
    customer.name = matched.name;
  }

  // 2. Resolve Age: Verified questionnaire answer takes precedence; else fallback to matched.age only if customer.age is null
  if (verifiedAgeAns && verifiedAgeAns.value !== undefined && verifiedAgeAns.value !== null) {
    const parsedAge =
      typeof verifiedAgeAns.value === "number"
        ? verifiedAgeAns.value
        : parseInt(String(verifiedAgeAns.value), 10);
    if (!isNaN(parsedAge) && parsedAge >= 14 && parsedAge <= 100 && customer.age !== parsedAge) {
      updateData.age = parsedAge;
      customer.age = parsedAge;
    }
  } else if (matched.age !== null && customer.age === null) {
    updateData.age = matched.age;
    customer.age = matched.age;
  }

  // 3. Resolve Gender: Verified questionnaire answer takes precedence; else fallback to matched.gender only if customer.gender is null
  if (verifiedGenderAns && verifiedGenderAns.value) {
    const parsedGenderVal = parseGender(verifiedGenderAns.value);
    if (parsedGenderVal && customer.gender !== parsedGenderVal) {
      updateData.gender = parsedGenderVal;
      customer.gender = parsedGenderVal;
    }
  } else if (matched.gender !== null && customer.gender === null) {
    updateData.gender = matched.gender;
    customer.gender = matched.gender;
  }

  if (Object.keys(updateData).length > 0) {
    await prisma.customer.update({
      where: { id: customer.id },
      data: updateData,
    });
    invalidateTenantCache(gymId);
  }

  return matched;
}
