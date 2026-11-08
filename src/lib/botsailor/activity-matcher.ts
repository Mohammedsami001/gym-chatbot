import type { Gender, Prisma } from "@/generated/prisma/client";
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
 * Extracts and validates age from numbers or strings like "21", "21 years", "21 yrs".
 */
export function parseAgeFromText(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 14 && raw <= 100) {
    return raw;
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{2})(?:\s*(?:years|yrs|yo|years\s*old))?$/i);
  if (match) {
    const num = parseInt(match[1], 10);
    if (num >= 14 && num <= 100) return num;
  }
  return null;
}

/**
 * Detects fitness goal keywords in conversational text.
 */
export function isFitnessGoalText(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80) return false;
  const goalRegex = /\b(?:bodybuilding|muscle(?:\s*mass|\s*gain|\s*building)?|weight\s*loss|fat\s*loss|lose\s*weight|weight\s*gain|bulking?|strength(?:\s*gain|\s*training)?|powerlifting|general\s*fitness|stay\s*fit|cardio|endurance|crossfit|toning|body\s*toning|flexibility|stamina|calisthenics|mobility)\b/i;
  return goalRegex.test(trimmed);
}

/**
 * Detects membership plan keywords in text.
 */
export function isMembershipPlanText(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80) return false;
  const planRegex = /\b(?:\d+\s*(?:month|year|week|day)s?|monthly|annual(?:ly)?|quarterly|yearly|per\s*month|membership)\b/i;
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
]);

/**
 * Determines whether raw text is a genuine submitted customer name.
 */
export function isCustomerNameText(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length < 2 || trimmed.length > 80) return null;
  if (parseButtonReplyEcho(trimmed) || trimmed.startsWith("#")) return null;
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
 * (name, age, gender, fitness goal, plan) from WhatsApp conversational messages or payloads.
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

  // Sort activities chronologically: oldest to newest so latest answers win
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

    // 1. Direct messageText from incoming WhatsApp messages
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
        result.fitnessGoal = messageText;
      }

      if (isMembershipPlanText(messageText)) {
        result.plan = messageText;
      }

      const matchedName = isCustomerNameText(messageText);
      if (matchedName) {
        result.name = matchedName;
      }
    }

    // 2. Check importedProfile in metadata if present (fallback)
    if (meta?.importedProfile && typeof meta.importedProfile === "object") {
      const imp = meta.importedProfile as Record<string, unknown>;
      if (!result.name && (imp.full_name || imp.name)) {
        const check = validateCustomerName(String(imp.full_name || imp.name));
        if (check.isValid && check.name) result.name = check.name;
      }
      if (result.age === null && imp.age) {
        const parsed = parseAgeFromText(imp.age);
        if (parsed) result.age = parsed;
      }
      if (result.gender === null && imp.gender) {
        const parsed = parseGender(imp.gender);
        if (parsed) result.gender = parsed;
      }
      if (!result.fitnessGoal && imp.fitness_goal) {
        result.fitnessGoal = String(imp.fitness_goal).trim();
      }
      if (!result.plan && imp.plan) {
        result.plan = String(imp.plan).trim();
      }
    }

    // 3. Check answers container in metadata if present
    if (meta?.answers && typeof meta.answers === "object") {
      const ans = meta.answers as Record<string, unknown>;
      if (ans.customer_name || ans.name || ans.full_name) {
        const check = validateCustomerName(String(ans.customer_name || ans.name || ans.full_name));
        if (check.isValid && check.name) result.name = check.name;
      }
      if (ans.age) {
        const parsed = parseAgeFromText(ans.age);
        if (parsed) result.age = parsed;
      }
      if (ans.gender) {
        const parsed = parseGender(ans.gender);
        if (parsed) result.gender = parsed;
      }
      if (ans.fitness_goal || ans.primary_goal) {
        result.fitnessGoal = String(ans.fitness_goal || ans.primary_goal).trim();
      }
      if (ans.membership_preference || ans.plan) {
        result.plan = String(ans.membership_preference || ans.plan).trim();
      }
    }
  }

  return result;
}

/**
 * Synchronizes customer demographic records and active enquiry session AnswerHistory
 * with details matched from activity events.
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
    id: string;
    answers?: Array<{ questionKey: string; value: unknown; isCurrent?: boolean }>;
  } | null
): Promise<MatchedCustomerProfile> {
  const matched = matchActivityToCustomerDetails(activities);
  const updateData: { name?: string; age?: number; gender?: Gender } = {};

  if (matched.name && matched.name !== customer.name) {
    updateData.name = matched.name;
    customer.name = matched.name;
  }
  if (matched.age !== null && matched.age !== customer.age) {
    updateData.age = matched.age;
    customer.age = matched.age;
  }
  if (matched.gender !== null && matched.gender !== customer.gender) {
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

  // Also sync AnswerHistory for active session if session is provided
  if (latestSession) {
    const sessionAnswers = latestSession.answers || [];
    const hasGoal = sessionAnswers.some(
      (a) =>
        a.isCurrent !== false &&
        (a.questionKey === "fitness_goal" || a.questionKey === "primary_goal")
    );
    if (matched.fitnessGoal && !hasGoal) {
      await prisma.answerHistory.createMany({
        data: [
          {
            sessionId: latestSession.id,
            questionKey: "fitness_goal",
            value: matched.fitnessGoal,
            revision: 1,
            isCurrent: true,
          },
          {
            sessionId: latestSession.id,
            questionKey: "primary_goal",
            value: matched.fitnessGoal,
            revision: 1,
            isCurrent: true,
          },
        ],
      });
      sessionAnswers.push(
        { questionKey: "fitness_goal", value: matched.fitnessGoal, isCurrent: true },
        { questionKey: "primary_goal", value: matched.fitnessGoal, isCurrent: true }
      );
    }
  }

  return matched;
}
