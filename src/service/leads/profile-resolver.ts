import {
  isFitnessGoalText,
  matchActivityToCustomerDetails,
} from "@/lib/botsailor/activity-matcher";
import { parseGender } from "@/service/parsers/customer-fields";
import type { Gender } from "@/types";

export interface ProfileCustomerInput {
  name: string | null;
  age: number | null;
  gender: Gender | string | null;
}

export interface ProfileAnswerInput {
  questionKey: string;
  value: unknown;
  isCurrent?: boolean;
}

export interface ProfileActivityInput {
  type?: string;
  description?: string | null;
  metadata?: unknown;
  createdAt?: Date | string;
}

export interface ResolvedCustomerProfileDisplay {
  name: string | null;
  age: number | null;
  gender: string | null;
}

function findAnswerAcrossSessions(
  sessions: Array<{ answers?: ProfileAnswerInput[] } | null | undefined>,
  matcher: (questionKey: string) => boolean
): ProfileAnswerInput | undefined {
  for (const session of sessions) {
    const answers = session?.answers ?? [];
    if (answers.length === 0) continue;
    const currentPool = answers.filter((a) => a.isCurrent !== false);
    const pool = currentPool.length > 0 ? currentPool : answers;
    const found = pool.find((a) => matcher(a.questionKey));
    if (found && found.value !== null && found.value !== undefined) {
      return found;
    }
  }
  return undefined;
}

/**
 * Extracts fitness goal from a session (or ordered list of sessions, newest first),
 * falling back cleanly to timeline activities without copying old AnswerHistory rows.
 */
export function extractGoalFromSessionList(
  sessionOrSessions?:
    { answers?: ProfileAnswerInput[] } | Array<{ answers?: ProfileAnswerInput[] }> | null,
  activities?: ProfileActivityInput[] | null
): string {
  const sessionList = Array.isArray(sessionOrSessions)
    ? sessionOrSessions
    : sessionOrSessions
      ? [sessionOrSessions]
      : [];

  const goalAnswer = findAnswerAcrossSessions(sessionList, (rawKey) => {
    const key = rawKey.toLowerCase();
    return (
      key === "goal" ||
      key === "fitness_goal" ||
      key === "fitnessgoal" ||
      key === "primary_goal" ||
      key.includes("goal")
    );
  });

  if (goalAnswer && goalAnswer.value !== null && goalAnswer.value !== undefined) {
    if (typeof goalAnswer.value === "string") {
      return goalAnswer.value;
    }

    if (typeof goalAnswer.value === "object" && goalAnswer.value !== null) {
      const obj = goalAnswer.value as Record<string, unknown>;
      if (typeof obj.goal === "string") return obj.goal;
      if (typeof obj.value === "string") return obj.value;
      if (typeof obj.label === "string") return obj.label;
      if (Array.isArray(goalAnswer.value)) return goalAnswer.value.join(", ");
    }

    return String(goalAnswer.value);
  }

  if (activities && activities.length > 0) {
    const matched = matchActivityToCustomerDetails(activities);
    if (matched.fitnessGoal) {
      return matched.fitnessGoal;
    }
  }

  return "Not provided";
}

/**
 * Extracts membership preference from a session (or ordered list of sessions, newest first),
 * falling back to converted plan or timeline activities.
 */
export function extractMembershipPreferenceFromSessionList(
  sessionOrSessions?:
    { answers?: ProfileAnswerInput[] } | Array<{ answers?: ProfileAnswerInput[] }> | null,
  activities?: ProfileActivityInput[] | null,
  convertedPlanName?: string | null
): string {
  if (convertedPlanName && convertedPlanName.trim()) {
    return convertedPlanName.trim();
  }

  const sessionList = Array.isArray(sessionOrSessions)
    ? sessionOrSessions
    : sessionOrSessions
      ? [sessionOrSessions]
      : [];

  const planAnswer = findAnswerAcrossSessions(sessionList, (rawKey) => {
    const key = rawKey.toLowerCase();
    return (
      key === "plan" ||
      key === "membership" ||
      key === "membership_plan" ||
      key === "membershipplan" ||
      key === "membership_preference" ||
      key === "package" ||
      key.includes("plan") ||
      key.includes("membership")
    );
  });

  if (planAnswer && planAnswer.value !== null && planAnswer.value !== undefined) {
    if (typeof planAnswer.value === "string" && planAnswer.value.trim()) {
      return planAnswer.value.trim();
    }
    if (typeof planAnswer.value === "object" && planAnswer.value !== null) {
      const obj = planAnswer.value as Record<string, unknown>;
      if (typeof obj.name === "string" && obj.name.trim()) return obj.name.trim();
      if (typeof obj.plan === "string" && obj.plan.trim()) return obj.plan.trim();
      if (typeof obj.label === "string" && obj.label.trim()) return obj.label.trim();
      if (typeof obj.value === "string" && obj.value.trim()) return obj.value.trim();
    }
    return String(planAnswer.value).trim();
  }

  if (activities && activities.length > 0) {
    for (const act of activities) {
      if (act.metadata && typeof act.metadata === "object") {
        const meta = act.metadata as Record<string, unknown>;
        if (typeof meta.planName === "string" && meta.planName.trim()) {
          return meta.planName.trim();
        }
        if (typeof meta.membershipPreference === "string" && meta.membershipPreference.trim()) {
          return meta.membershipPreference.trim();
        }
      }
      if (act.description && act.description.toLowerCase().includes("membership")) {
        const match = act.description.match(/plan[:\s]+(["']?)([^"'\n.,]+)\1/i);
        if (match && match[2]?.trim()) {
          return match[2].trim();
        }
      }
    }
  }

  return "Not specified";
}

/**
 * Canonical profile display resolver shared across /clients and /leads/[leadId].
 * Precedence:
 * 1. Verified current AnswerHistory answers (newest session first across sessions)
 * 2. Persisted Customer demographics
 * 3. Matched timeline activity fallback
 * Strictly rejects fitness-goal keywords from masquerading as customer names.
 */
export function resolveCustomerProfileDisplay(params: {
  customer: ProfileCustomerInput;
  latestSession?: { answers?: ProfileAnswerInput[] } | null;
  sessions?: Array<{ answers?: ProfileAnswerInput[] }> | null;
  activities?: ProfileActivityInput[] | null;
}): ResolvedCustomerProfileDisplay {
  const { customer, latestSession, sessions, activities } = params;
  const matched =
    activities && activities.length > 0 ? matchActivityToCustomerDetails(activities) : null;

  const orderedSessions =
    sessions && sessions.length > 0 ? sessions : latestSession ? [latestSession] : [];

  const verifiedNameAns = findAnswerAcrossSessions(orderedSessions, (k) => k === "customer_name");
  const verifiedAgeAns = findAnswerAcrossSessions(orderedSessions, (k) => k === "age");
  const verifiedGenderAns = findAnswerAcrossSessions(orderedSessions, (k) => k === "gender");

  const verifiedName =
    typeof verifiedNameAns?.value === "string" && verifiedNameAns.value.trim()
      ? verifiedNameAns.value.trim()
      : null;

  const verifiedAgeRaw =
    typeof verifiedAgeAns?.value === "number"
      ? verifiedAgeAns.value
      : typeof verifiedAgeAns?.value === "string"
        ? parseInt(verifiedAgeAns.value, 10)
        : null;
  const verifiedAge = verifiedAgeRaw && !Number.isNaN(verifiedAgeRaw) ? verifiedAgeRaw : null;

  const verifiedGender = verifiedGenderAns?.value ? parseGender(verifiedGenderAns.value) : null;

  let resolvedName: string | null = verifiedName || customer.name || matched?.name || null;
  if (resolvedName && isFitnessGoalText(resolvedName)) {
    const safeCustomerName =
      customer.name && !isFitnessGoalText(customer.name) ? customer.name : null;
    const safeMatchedName = matched?.name && !isFitnessGoalText(matched.name) ? matched.name : null;
    resolvedName =
      verifiedName && !isFitnessGoalText(verifiedName)
        ? verifiedName
        : safeCustomerName || safeMatchedName;
  }

  const resolvedAge = verifiedAge ?? customer.age ?? matched?.age ?? null;
  const resolvedGender = verifiedGender || customer.gender || matched?.gender || null;

  return {
    name: resolvedName,
    age: resolvedAge,
    gender: resolvedGender,
  };
}
