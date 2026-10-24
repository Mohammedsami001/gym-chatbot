import { prisma } from "@/lib/prisma";
import type { Prisma, MembershipPlan } from "@/generated/prisma/client";
import { parsePlanFeatures } from "@/lib/gym-data";

export interface GeneratedRecommendation {
  planId: string | null;
  planName: string;
  planPrice: number;
  offerPrice: number | null;
  currency: string;
  durationLabel: string;
  trialOffer: string | null;
  reason: string;
  isExactMatch: boolean;
  alternativePlans: Array<{
    id: string;
    name: string;
    price: number;
    offerPrice: number | null;
    durationLabel: string;
  }>;
}

/**
 * Calculates a deterministic, rule-based membership plan recommendation
 * based on customer questionnaire answers and active membership plans.
 * Generates and stores a RecommendationSnapshot in the database.
 */
export async function generateAndStoreRecommendation(params: {
  gymId: string;
  sessionId: string;
  answers: Record<string, unknown>;
  txOrPrisma?: Prisma.TransactionClient | typeof prisma;
}): Promise<GeneratedRecommendation | null> {
  const { gymId, sessionId, answers, txOrPrisma = prisma } = params;

  // 1. Fetch active membership plans
  const activePlans = await txOrPrisma.membershipPlan.findMany({
    where: {
      gymId,
      isActive: true,
    },
    orderBy: { price: "asc" },
  });

  if (activePlans.length === 0) {
    return null;
  }

  // 2. Extract answer dimensions
  const primaryGoal = String(answers.primary_goal || "").toLowerCase();
  const durationPref = String(answers.membership_preference || "").toLowerCase();
  const budgetPref = String(answers.budget || "").toLowerCase();
  const timelinePref = String(answers.joining_timeline || "").toLowerCase();

  // 3. Score each active plan
  interface ScoredPlan {
    plan: MembershipPlan;
    score: number;
    monthlyEquivalent: number;
    durationMatched: boolean;
    budgetMatched: boolean;
    goalMatched: boolean;
  }

  const scored: ScoredPlan[] = activePlans.map((plan) => {
    let score = 0;
    const durationDays = plan.durationDays || 30;
    const effectivePrice = plan.offerPrice ? Number(plan.offerPrice) : Number(plan.price);
    const months = Math.max(1, durationDays / 30);
    const monthlyEquivalent = Math.round(effectivePrice / months);

    let durationMatched = false;
    let budgetMatched = false;
    let goalMatched = false;

    // A. Duration Matching
    if (durationPref === "monthly" && durationDays <= 35) {
      score += 40;
      durationMatched = true;
    } else if (durationPref === "quarterly" && durationDays >= 80 && durationDays <= 110) {
      score += 40;
      durationMatched = true;
    } else if (durationPref === "half_yearly" && durationDays >= 160 && durationDays <= 200) {
      score += 40;
      durationMatched = true;
    } else if (durationPref === "annual" && durationDays >= 340) {
      score += 40;
      durationMatched = true;
    } else if (
      durationPref === "personal_training" &&
      (plan.name.toLowerCase().includes("personal") ||
        plan.name.toLowerCase().includes("pt") ||
        JSON.stringify(plan.benefits).toLowerCase().includes("personal training"))
    ) {
      score += 45;
      durationMatched = true;
    } else if (durationPref === "not_sure" || !durationPref) {
      score += 15;
      durationMatched = true;
    }

    // B. Budget Matching
    if (budgetPref === "under_2000") {
      if (monthlyEquivalent <= 2000) {
        score += 35;
        budgetMatched = true;
      } else if (monthlyEquivalent <= 2800) {
        score += 10;
      }
    } else if (budgetPref === "2000_to_4000") {
      if (monthlyEquivalent >= 1800 && monthlyEquivalent <= 4200) {
        score += 35;
        budgetMatched = true;
      } else {
        score += 10;
      }
    } else if (budgetPref === "4000_to_7000") {
      if (monthlyEquivalent >= 3800 && monthlyEquivalent <= 7500) {
        score += 35;
        budgetMatched = true;
      } else {
        score += 10;
      }
    } else if (budgetPref === "above_7000") {
      if (monthlyEquivalent >= 6500) {
        score += 35;
        budgetMatched = true;
      } else {
        score += 15;
      }
    } else if (budgetPref === "flexible" || !budgetPref) {
      score += 25;
      budgetMatched = true;
    }

    // C. Goal & Feature Matching
    const features = parsePlanFeatures(plan.benefits);
    const planText = `${plan.name} ${plan.description || ""} ${features.allFeatures.join(" ")}`.toLowerCase();

    if (
      (primaryGoal === "build_muscle" || primaryGoal === "improve_strength") &&
      (planText.includes("strength") || planText.includes("lifting") || planText.includes("equipment"))
    ) {
      score += 20;
      goalMatched = true;
    } else if (
      (primaryGoal === "weight_loss" || primaryGoal === "general_fitness" || primaryGoal === "body_toning") &&
      (planText.includes("fitness") || planText.includes("assessment") || planText.includes("classes"))
    ) {
      score += 20;
      goalMatched = true;
    }

    // D. Timeline / Promo matching
    if ((timelinePref === "asap" || timelinePref === "within_week") && (plan.trialOffer || plan.offerPrice)) {
      score += 10;
    }

    return {
      plan,
      score,
      monthlyEquivalent,
      durationMatched,
      budgetMatched,
      goalMatched,
    };
  });

  // Sort by score descending, then price ascending
  scored.sort((a, b) => b.score - a.score || Number(a.plan.price) - Number(b.plan.price));

  const best = scored[0];
  const isExactMatch = best.durationMatched && best.budgetMatched;

  // 4. Generate transparent reason
  const matchedPlan = best.plan;
  const features = parsePlanFeatures(matchedPlan.benefits);
  const featureSnippet =
    features.allFeatures.length > 0 ? features.allFeatures.slice(0, 3).join(", ") : "full gym access";

  let reason = "";
  if (isExactMatch) {
    reason = `Matches your ${matchedPlan.durationLabel || "membership"} preference and ₹${best.monthlyEquivalent}/mo budget. Includes ${featureSnippet}.`;
  } else {
    reason = `Closest active option matching your profile at ₹${best.monthlyEquivalent}/mo. Includes ${featureSnippet}.`;
  }

  if (matchedPlan.offerPrice) {
    reason += ` (Special offer: ₹${Number(matchedPlan.offerPrice)} vs ₹${Number(matchedPlan.price)})`;
  }

  // 5. Build snapshot record
  const planSnapshot = {
    id: matchedPlan.id,
    name: matchedPlan.name,
    price: Number(matchedPlan.price),
    offerPrice: matchedPlan.offerPrice ? Number(matchedPlan.offerPrice) : null,
    currency: matchedPlan.currency,
    durationDays: matchedPlan.durationDays,
    durationLabel: matchedPlan.durationLabel,
    benefits: matchedPlan.benefits,
    trialOffer: matchedPlan.trialOffer,
  };

  await txOrPrisma.recommendationSnapshot.create({
    data: {
      sessionId,
      planId: matchedPlan.id,
      planSnapshot,
      reason,
      isExactMatch,
    },
  });

  // Alternatives
  const alternatives = activePlans
    .filter((p) => p.id !== matchedPlan.id)
    .slice(0, 3)
    .map((p) => ({
      id: p.id,
      name: p.name,
      price: Number(p.price),
      offerPrice: p.offerPrice ? Number(p.offerPrice) : null,
      durationLabel: p.durationLabel || "Standard",
    }));

  return {
    planId: matchedPlan.id,
    planName: matchedPlan.name,
    planPrice: Number(matchedPlan.price),
    offerPrice: matchedPlan.offerPrice ? Number(matchedPlan.offerPrice) : null,
    currency: matchedPlan.currency,
    durationLabel: matchedPlan.durationLabel || "Standard",
    trialOffer: matchedPlan.trialOffer,
    reason,
    isExactMatch,
    alternativePlans: alternatives,
  };
}
