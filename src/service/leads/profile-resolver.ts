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
  type: string;
  description: string | null;
  metadata?: unknown;
  createdAt?: Date;
}

export interface ResolvedCustomerProfileDisplay {
  name: string | null;
  age: number | null;
  gender: string | null;
}

/**
 * Canonical profile display resolver shared across /clients and /leads/[leadId].
 * Precedence:
 * 1. Verified current AnswerHistory answers
 * 2. Persisted Customer demographics
 * 3. Matched timeline activity fallback
 * Strictly rejects fitness-goal keywords from masquerading as customer names.
 */
export function resolveCustomerProfileDisplay(params: {
  customer: ProfileCustomerInput;
  latestSession?: { answers?: ProfileAnswerInput[] } | null;
  activities?: ProfileActivityInput[] | null;
}): ResolvedCustomerProfileDisplay {
  const { customer, latestSession, activities } = params;
  const matched =
    activities && activities.length > 0 ? matchActivityToCustomerDetails(activities) : null;

  const answers = latestSession?.answers ?? [];
  const verifiedNameAns = answers.find(
    (a) => a.questionKey === "customer_name" && a.isCurrent !== false
  );
  const verifiedAgeAns = answers.find(
    (a) => a.questionKey === "age" && a.isCurrent !== false
  );
  const verifiedGenderAns = answers.find(
    (a) => a.questionKey === "gender" && a.isCurrent !== false
  );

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
    const safeMatchedName =
      matched?.name && !isFitnessGoalText(matched.name) ? matched.name : null;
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

