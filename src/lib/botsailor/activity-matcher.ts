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
 * Preserves user-submitted fitness goal text (trimming whitespace)
 * without replacing the user's input with synthetic goal names (e.g. preserves "bodyy").
 */
export function normalizeFitnessGoal(raw: string): string {
  return raw.trim();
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
 * Detects and extracts appointment / trial date from user messages.
 * Matches explicit date strings (e.g. "2026-11-11", "11/11/2026", "tomorrow").
 * Rejects numbers (e.g. age "21"), short names, fitness goals, etc.
 */
export function parseDateFromText(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length < 4 || trimmed.length > 50) {
    if (/^(?:today|tomorrow)$/i.test(trimmed)) {
      return trimmed.toLowerCase();
    }
    return null;
  }
  // Reject sentences or questions
  if (/[?!]/.test(trimmed)) return null;

  // Relative dates
  if (/^(?:today|tomorrow|day\s+after\s+tomorrow)$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }

  // ISO: YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
  if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(trimmed)) {
    return trimmed;
  }

  // DMY or MDY: DD-MM-YYYY or DD/MM/YYYY or DD-MM-YY
  if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(trimmed)) {
    return trimmed;
  }

  // Formats like "11th Nov", "11 November", "Nov 11", "November 11, 2026"
  if (/^(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s*,?\s*\d{2,4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?(?:\s*,?\s*\d{2,4})?)$/i.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Detects appointment / trial slot keywords (e.g. "Afternoon", "Morning", "Evening", "Weekend").
 */
export function parseSlotFromText(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 50) return null;
  if (/[?!]/.test(trimmed)) return null;

  const echo = parseButtonReplyEcho(trimmed);
  const target = echo || trimmed;
  const lower = target.toLowerCase();

  if (/(?:^|\b)(?:morning|morning_slot)(?:\b|$)/i.test(lower)) return "Morning";
  if (/(?:^|\b)(?:afternoon|afternoon_slot)(?:\b|$)/i.test(lower)) return "Afternoon";
  if (/(?:^|\b)(?:evening|evening_slot)(?:\b|$)/i.test(lower)) return "Evening";
  if (/(?:^|\b)(?:weekend|weekend_slot)(?:\b|$)/i.test(lower)) return "Weekend";

  const timeMatch = target.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (timeMatch) return target;

  return null;
}

/**
 * Detects buttons or keywords indicating free trial interest or booking.
 */
export function isTrialIntentText(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80) return false;
  const echo = parseButtonReplyEcho(trimmed);
  const target = (echo || trimmed).toLowerCase();

  return /(?:free\s*trial|book\s*a?\s*trial|opt_free_trial|trial_request|book_free_trial)/i.test(target);
}

/**
 * Resolves calendar appointment date and slot time independently.
 * Combines explicit calendar date with slot time (e.g. 2026-11-15 + "evening" -> 2026-11-15 18:00:00).
 * Resolves Devin Issue 3.
 */
export function resolveTrialDateTime(rawDate?: string | null, rawSlot?: string | null): Date {
  const now = new Date();
  let baseDate = new Date(now);

  if (rawDate && typeof rawDate === "string" && rawDate.trim()) {
    const trimmed = rawDate.trim().toLowerCase();
    if (trimmed === "today") {
      baseDate = new Date(now);
    } else if (trimmed === "tomorrow") {
      baseDate = new Date(now);
      baseDate.setDate(now.getDate() + 1);
    } else if (trimmed === "day after tomorrow") {
      baseDate = new Date(now);
      baseDate.setDate(now.getDate() + 2);
    } else {
      const isoMatch = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
      const dmyMatch = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
      if (isoMatch) {
        const y = parseInt(isoMatch[1], 10);
        const m = parseInt(isoMatch[2], 10) - 1;
        const d = parseInt(isoMatch[3], 10);
        baseDate = new Date(y, m, d);
      } else if (dmyMatch) {
        const d = parseInt(dmyMatch[1], 10);
        const m = parseInt(dmyMatch[2], 10) - 1;
        const y = parseInt(dmyMatch[3], 10);
        baseDate = new Date(y, m, d);
      } else {
        const parsed = new Date(rawDate.trim());
        if (!isNaN(parsed.getTime())) {
          baseDate = parsed;
        } else {
          baseDate.setDate(now.getDate() + 1);
        }
      }
    }
  } else {
    // Default to tomorrow
    baseDate.setDate(now.getDate() + 1);
  }

  // Determine slot hour & minute
  let slotHour = 10; // default 10:00 AM
  let slotMinute = 0;

  if (rawSlot && typeof rawSlot === "string" && rawSlot.trim()) {
    const cleanSlot = rawSlot.toLowerCase().trim();
    if (cleanSlot.includes("morning") || cleanSlot === "morning_slot") {
      slotHour = 8;
    } else if (cleanSlot.includes("afternoon") || cleanSlot === "afternoon_slot") {
      slotHour = 14;
    } else if (cleanSlot.includes("evening") || cleanSlot === "evening_slot") {
      slotHour = 18;
    } else if (cleanSlot.includes("weekend")) {
      const day = baseDate.getDay();
      const daysUntilSaturday = (6 - day + 7) % 7 || 7;
      baseDate.setDate(baseDate.getDate() + daysUntilSaturday);
      slotHour = 10;
    } else {
      const timeMatch = cleanSlot.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
      if (timeMatch) {
        let h = parseInt(timeMatch[1], 10);
        const m = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
        const meridian = timeMatch[3]?.toLowerCase();
        if (meridian === "pm" && h < 12) h += 12;
        if (meridian === "am" && h === 12) h = 0;
        if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
          slotHour = h;
          slotMinute = m;
        }
      }
    }
  }

  baseDate.setHours(slotHour, slotMinute, 0, 0);
  return baseDate;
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
  trialDate: string | null;
  trialSlot: string | null;
  trialRequested: boolean;
  trialInterest: boolean;
}

/**
 * Scans activity events in chronological order to match submitted customer details
 * (name, age, gender, fitness goal, plan, trial booking) from WhatsApp customer activities.
 * Does NOT read from cached importedProfile to prevent resurrecting outdated subscriber data (Resolves Devin Issue 2 & 3).
 */
export function matchActivityToCustomerDetails(
  activities: Array<{
    type?: string | null;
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
    trialDate: null,
    trialSlot: null,
    trialRequested: false,
    trialInterest: false,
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

    if (act.type === "BOTSAILOR_TRIAL_REQUESTED" || meta?.trialBooked === true) {
      result.trialInterest = true;
    }

    const buttonTitle = typeof meta?.buttonTitle === "string" ? meta.buttonTitle : null;
    const buttonPayload = typeof meta?.buttonPayload === "string" ? meta.buttonPayload : null;

    if (buttonTitle) {
      if (isTrialIntentText(buttonTitle)) result.trialInterest = true;
      const slot = parseSlotFromText(buttonTitle);
      if (slot) result.trialSlot = slot;
    }
    if (buttonPayload) {
      if (isTrialIntentText(buttonPayload)) result.trialInterest = true;
      const slot = parseSlotFromText(buttonPayload);
      if (slot) result.trialSlot = slot;
    }

    if (act.description) {
      if (isTrialIntentText(act.description)) {
        result.trialInterest = true;
      }
      const descSlot = parseSlotFromText(act.description);
      if (descSlot) {
        result.trialSlot = descSlot;
      }
    }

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
      if (isTrialIntentText(messageText)) {
        result.trialInterest = true;
      }

      const slot = parseSlotFromText(messageText);
      if (slot) {
        result.trialSlot = slot;
      }

      const dateStr = parseDateFromText(messageText);
      if (dateStr) {
        result.trialDate = dateStr;
      }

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

    // Also inspect meta properties for trial data
    if (meta?.trialDate || meta?.date || meta?.appointmentDate) {
      result.trialDate = String(meta.trialDate || meta.date || meta.appointmentDate);
    }
    if (meta?.trialSlot || meta?.slot || meta?.timeSlot || meta?.time_slot) {
      result.trialSlot = String(meta.trialSlot || meta.slot || meta.timeSlot || meta.time_slot);
    }
  }

  // A trial booking is only materialized if an explicit date was selected within the trial flow (Resolves Devin Review)
  if (result.trialDate && (result.trialInterest || result.trialSlot)) {
    result.trialRequested = true;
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
    lead?: {
      id: string;
      status: string;
      calculatedPriority?: string;
    } | null;
  },
  activities: Array<{
    type?: string | null;
    description?: string | null;
    metadata?: unknown;
    createdAt?: Date | string;
  }>,
  gymId: string,
  latestSession?: {
    id?: string;
    answers?: Array<{
      questionKey: string;
      value: unknown;
      isCurrent?: boolean;
      answeredAt?: Date | string;
    }>;
  } | null,
  leadContext?: {
    id: string;
    status: string;
    calculatedPriority?: string;
    closedAt?: Date | string | null;
    trialRequests?: Array<{
      id: string;
      status: string;
      requestedFor: Date;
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

  // 4. Synchronize Free Trial Request only if an explicit date was selected and lead is not closed (Resolves Devin Review)
  if (matched.trialRequested && matched.trialDate) {
    const isLeadClosed =
      leadContext?.status === "LOST" ||
      leadContext?.status === "CONVERTED" ||
      Boolean(leadContext?.closedAt);

    // If staff closed the lead, never reopen or rewrite status
    if (!isLeadClosed) {
      const targetLeadId = leadContext?.id || customer.lead?.id;
      let effectiveLeadId = targetLeadId;

      if (!effectiveLeadId) {
        const dbLead = await prisma.lead.findFirst({
          where: { customerId: customer.id, gymId },
          select: { id: true, status: true, closedAt: true },
        });
        if (dbLead?.status === "LOST" || dbLead?.status === "CONVERTED" || dbLead?.closedAt) {
          return matched;
        }
        effectiveLeadId = dbLead?.id;
      }

      if (effectiveLeadId) {
        const existingTrial = await prisma.trialRequest.findFirst({
          where: {
            gymId,
            customerId: customer.id,
            leadId: effectiveLeadId,
          },
          orderBy: { createdAt: "desc" },
        });

        if (!existingTrial) {
          const requestedFor = resolveTrialDateTime(matched.trialDate, matched.trialSlot);
          const notes = matched.trialSlot ? `Slot: ${matched.trialSlot}` : "Booked via WhatsApp";
          await prisma.trialRequest.create({
            data: {
              gymId,
              customerId: customer.id,
              leadId: effectiveLeadId,
              enquirySessionId: latestSession?.id,
              requestedFor,
              notes,
              status: "PENDING",
            },
          });
          invalidateTenantCache(gymId);

          // Update active lead status to TRIAL_BOOKED
          const currentLeadStatus = leadContext?.status;
          if (
            currentLeadStatus !== "CONVERTED" &&
            currentLeadStatus !== "LOST" &&
            currentLeadStatus !== "TRIAL_BOOKED" &&
            !leadContext?.closedAt
          ) {
            await prisma.lead.update({
              where: { id: effectiveLeadId },
              data: {
                status: "TRIAL_BOOKED",
                calculatedPriority: "HIGH",
                updatedAt: new Date(),
              },
            });
            invalidateTenantCache(gymId);
          }
        }
      }
    }
  }

  return matched;
}
