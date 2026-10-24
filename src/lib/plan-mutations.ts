import { prisma } from "./prisma";
import { Prisma, type MembershipPlan } from "@/generated/prisma/client";
import { parsePlanFeatures, type ParsedPlanFeatures } from "./gym-data";

export interface SerializedPlan extends ParsedPlanFeatures {
  id: string;
  gymId: string;
  name: string;
  description: string | null;
  durationDays: number | null;
  durationLabel: string | null;
  price: number;
  offerPrice: number | null;
  currency: string;
  trialOffer: string | null;
  isActive: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  formattedPrice: string;
  formattedOfferPrice: string | null;
  formattedUpdatedAt: string;
}

export function formatCurrency(amount: number, currency = "INR") {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

export function formatDate(date: Date) {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(date);
  } catch {
    return date.toISOString().split("T")[0];
  }
}

export function serializePlan(plan: MembershipPlan): SerializedPlan {
  const priceNum = Number(plan.price);
  const offerPriceNum = plan.offerPrice !== null ? Number(plan.offerPrice) : null;
  const features = parsePlanFeatures(plan.benefits);

  return {
    id: plan.id,
    gymId: plan.gymId,
    name: plan.name,
    description: plan.description,
    durationDays: plan.durationDays,
    durationLabel: plan.durationLabel,
    price: priceNum,
    offerPrice: offerPriceNum,
    currency: plan.currency,
    facilities: features.facilities,
    benefits: features.benefits,
    allFeatures: features.allFeatures,
    trialOffer: plan.trialOffer,
    isActive: plan.isActive,
    version: plan.version,
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString(),
    formattedPrice: formatCurrency(priceNum, plan.currency),
    formattedOfferPrice:
      offerPriceNum !== null ? formatCurrency(offerPriceNum, plan.currency) : null,
    formattedUpdatedAt: formatDate(plan.updatedAt),
  };
}

export interface PlanMutationResult {
  success: boolean;
  message?: string;
  error?: string;
  data?: SerializedPlan;
}

export interface CreatePlanInput {
  gymId: string;
  name: string;
  description?: string | null;
  durationValue: number;
  durationUnit: "days" | "weeks" | "months" | "years" | string;
  durationLabel?: string | null;
  price: number | string;
  offerPrice?: number | string | null;
  currency?: string;
  facilities?: string[];
  benefits?: string[];
  trialOffer?: string | null;
  isActive?: boolean;
}

export interface UpdatePlanInput {
  gymId: string;
  planId: string;
  name?: string;
  description?: string | null;
  durationValue?: number;
  durationUnit?: "days" | "weeks" | "months" | "years" | string;
  durationLabel?: string | null;
  price?: number | string;
  offerPrice?: number | string | null;
  currency?: string;
  facilities?: string[];
  benefits?: string[];
  trialOffer?: string | null;
  isActive?: boolean;
}

function calculateDurationDays(
  value: number,
  unit: string
): { days: number; defaultLabel: string } {
  const normUnit = unit.toLowerCase().trim();
  let days: number;
  let unitLabel: string;

  if (normUnit.startsWith("day")) {
    days = value;
    unitLabel = value === 1 ? "Day" : "Days";
  } else if (normUnit.startsWith("week")) {
    days = value * 7;
    unitLabel = value === 1 ? "Week" : "Weeks";
  } else if (normUnit.startsWith("year")) {
    days = value * 365;
    unitLabel = value === 1 ? "Year" : "Years";
  } else {
    // Default to months
    days = value * 30;
    unitLabel = value === 1 ? "Month" : "Months";
  }

  return {
    days,
    defaultLabel: `${value} ${unitLabel}`,
  };
}

/**
 * Creates a new MembershipPlan for the resolved gym.
 */
export async function createMembershipPlanInDb(
  input: CreatePlanInput
): Promise<PlanMutationResult> {
  const { gymId } = input;
  const name = input.name?.trim();

  // Validate Name
  if (!name || name.length < 2) {
    return {
      success: false,
      error: "Plan name is required and must be at least 2 characters.",
    };
  }

  // Validate Duration
  const durationVal = Number(input.durationValue);
  if (!Number.isInteger(durationVal) || durationVal <= 0) {
    return {
      success: false,
      error: "Duration must be a positive whole number greater than 0.",
    };
  }

  const { days, defaultLabel } = calculateDurationDays(
    durationVal,
    input.durationUnit || "months"
  );
  const finalDurationLabel = input.durationLabel?.trim() || defaultLabel;

  // Validate Price
  const priceNum = Number(input.price);
  if (isNaN(priceNum) || priceNum <= 0) {
    return {
      success: false,
      error: "Regular price must be a valid number greater than 0.",
    };
  }

  // Validate Offer Price
  let finalOfferPrice: Prisma.Decimal | null = null;
  if (
    input.offerPrice !== undefined &&
    input.offerPrice !== null &&
    String(input.offerPrice).trim() !== ""
  ) {
    const offerNum = Number(input.offerPrice);
    if (isNaN(offerNum) || offerNum < 0) {
      return {
        success: false,
        error: "Offer price cannot be negative.",
      };
    }
    if (offerNum >= priceNum) {
      return {
        success: false,
        error: "Offer price must be strictly less than regular price.",
      };
    }
    finalOfferPrice = new Prisma.Decimal(offerNum.toFixed(2));
  }

  // Clean facilities & benefits arrays
  const cleanFacilities = (input.facilities || [])
    .map((f) => f.trim())
    .filter(Boolean);
  const cleanBenefits = (input.benefits || [])
    .map((b) => b.trim())
    .filter(Boolean);

  const structuredFeatures: Prisma.InputJsonObject = {
    facilities: cleanFacilities,
    benefits: cleanBenefits,
  };

  const currency = (input.currency?.trim() || "INR").toUpperCase();
  const description = input.description?.trim() || null;
  const trialOffer = input.trialOffer?.trim() || null;
  const isActive = input.isActive !== undefined ? Boolean(input.isActive) : true;

  try {
    const [createdPlan] = await prisma.$transaction([
      prisma.membershipPlan.create({
        data: {
          gymId,
          name,
          description,
          durationDays: days,
          durationLabel: finalDurationLabel,
          price: new Prisma.Decimal(priceNum.toFixed(2)),
          offerPrice: finalOfferPrice,
          currency,
          benefits: structuredFeatures,
          trialOffer,
          isActive,
          version: 1,
        },
      }),
      prisma.activityEvent.create({
        data: {
          gymId,
          type: "PLAN_CREATED",
          description: `Membership plan "${name}" created (${finalDurationLabel}, ${currency} ${priceNum})`,
          metadata: {
            name,
            price: priceNum,
            offerPrice: finalOfferPrice ? Number(finalOfferPrice) : null,
            durationDays: days,
            durationLabel: finalDurationLabel,
            isActive,
            version: 1,
          },
        },
      }),
    ]);

    return {
      success: true,
      message: `Membership plan "${name}" created successfully.`,
      data: serializePlan(createdPlan),
    };
  } catch (error) {
    console.error("Failed to create membership plan in DB:", error);
    return {
      success: false,
      error: "Failed to persist membership plan. Please check inputs and try again.",
    };
  }
}

/**
 * Updates an existing MembershipPlan. Scoped strictly to the gym.
 * Increments the plan version to preserve recommendation audit integrity.
 */
export async function updateMembershipPlanInDb(
  input: UpdatePlanInput
): Promise<PlanMutationResult> {
  const { gymId, planId } = input;

  const existingPlan = await prisma.membershipPlan.findFirst({
    where: { id: planId, gymId },
  });

  if (!existingPlan) {
    return {
      success: false,
      error: "Membership plan not found in this gym workspace.",
    };
  }

  // Validate Name if provided
  let name = existingPlan.name;
  if (input.name !== undefined) {
    const cleanName = input.name.trim();
    if (!cleanName || cleanName.length < 2) {
      return {
        success: false,
        error: "Plan name must be at least 2 characters.",
      };
    }
    name = cleanName;
  }

  // Validate Duration if provided
  let durationDays = existingPlan.durationDays;
  let durationLabel = existingPlan.durationLabel;

  if (input.durationValue !== undefined) {
    const durationVal = Number(input.durationValue);
    if (!Number.isInteger(durationVal) || durationVal <= 0) {
      return {
        success: false,
        error: "Duration must be a positive whole number greater than 0.",
      };
    }
    const { days, defaultLabel } = calculateDurationDays(
      durationVal,
      input.durationUnit || "months"
    );
    durationDays = days;
    durationLabel = input.durationLabel?.trim() || defaultLabel;
  } else if (input.durationLabel !== undefined) {
    durationLabel = input.durationLabel?.trim() || null;
  }

  // Validate Price if provided
  let priceDecimal = existingPlan.price;
  let priceNum = Number(existingPlan.price);

  if (input.price !== undefined) {
    const parsedPrice = Number(input.price);
    if (isNaN(parsedPrice) || parsedPrice <= 0) {
      return {
        success: false,
        error: "Regular price must be a valid number greater than 0.",
      };
    }
    priceNum = parsedPrice;
    priceDecimal = new Prisma.Decimal(parsedPrice.toFixed(2));
  }

  // Validate Offer Price if provided
  let offerPriceDecimal = existingPlan.offerPrice;
  if (input.offerPrice !== undefined) {
    if (input.offerPrice === null || String(input.offerPrice).trim() === "") {
      offerPriceDecimal = null;
    } else {
      const offerNum = Number(input.offerPrice);
      if (isNaN(offerNum) || offerNum < 0) {
        return {
          success: false,
          error: "Offer price cannot be negative.",
        };
      }
      if (offerNum >= priceNum) {
        return {
          success: false,
          error: "Offer price must be strictly less than regular price.",
        };
      }
      offerPriceDecimal = new Prisma.Decimal(offerNum.toFixed(2));
    }
  }

  // Handle facilities and benefits
  let benefitsJson = existingPlan.benefits;
  if (input.facilities !== undefined || input.benefits !== undefined) {
    const prevFeatures = parsePlanFeatures(existingPlan.benefits);
    const cleanFacilities =
      input.facilities !== undefined
        ? input.facilities.map((f) => f.trim()).filter(Boolean)
        : prevFeatures.facilities;
    const cleanBenefits =
      input.benefits !== undefined
        ? input.benefits.map((b) => b.trim()).filter(Boolean)
        : prevFeatures.benefits;

    benefitsJson = {
      facilities: cleanFacilities,
      benefits: cleanBenefits,
    };
  }

  const description =
    input.description !== undefined
      ? input.description?.trim() || null
      : existingPlan.description;

  const trialOffer =
    input.trialOffer !== undefined
      ? input.trialOffer?.trim() || null
      : existingPlan.trialOffer;

  const currency =
    input.currency !== undefined
      ? (input.currency.trim() || "INR").toUpperCase()
      : existingPlan.currency;

  const isActive =
    input.isActive !== undefined ? Boolean(input.isActive) : existingPlan.isActive;

  const nextVersion = existingPlan.version + 1;

  try {
    const [updatedPlan] = await prisma.$transaction([
      prisma.membershipPlan.update({
        where: { id: existingPlan.id },
        data: {
          name,
          description,
          durationDays,
          durationLabel,
          price: priceDecimal,
          offerPrice: offerPriceDecimal,
          currency,
          benefits: benefitsJson as Prisma.InputJsonValue,
          trialOffer,
          isActive,
          version: nextVersion,
        },
      }),
      prisma.activityEvent.create({
        data: {
          gymId,
          type: "PLAN_UPDATED",
          description: `Membership plan "${name}" updated (revision v${nextVersion})`,
          metadata: {
            planId: existingPlan.id,
            previousVersion: existingPlan.version,
            newVersion: nextVersion,
            name,
            price: priceNum,
            offerPrice: offerPriceDecimal ? Number(offerPriceDecimal) : null,
            isActive,
          },
        },
      }),
    ]);

    return {
      success: true,
      message: `Plan "${name}" updated successfully (v${nextVersion}).`,
      data: serializePlan(updatedPlan),
    };
  } catch (error) {
    console.error("Failed to update membership plan in DB:", error);
    return {
      success: false,
      error: "Failed to update membership plan. Please check inputs and try again.",
    };
  }
}

/**
 * Activates or deactivates a MembershipPlan.
 * Inactive plans are excluded from future recommendations, but historical conversions
 * and past snapshots remain intact.
 * Idempotent: repeated calls with the same state do not create redundant events.
 */
export async function toggleMembershipPlanStatusInDb({
  gymId,
  planId,
  isActive,
}: {
  gymId: string;
  planId: string;
  isActive: boolean;
}): Promise<PlanMutationResult> {
  const plan = await prisma.membershipPlan.findFirst({
    where: { id: planId, gymId },
  });

  if (!plan) {
    return {
      success: false,
      error: "Membership plan not found in this gym workspace.",
    };
  }

  // Idempotency check: avoid duplicate writes or events
  if (plan.isActive === isActive) {
    return {
      success: true,
      message: `Plan is already ${isActive ? "active" : "inactive"}.`,
      data: serializePlan(plan),
    };
  }

  const nextVersion = plan.version + 1;
  const eventType = isActive ? "PLAN_ACTIVATED" : "PLAN_DEACTIVATED";
  const eventDescription = isActive
    ? `Membership plan "${plan.name}" was activated (now eligible for new recommendations).`
    : `Membership plan "${plan.name}" was deactivated (excluded from new recommendations).`;

  try {
    const [updatedPlan] = await prisma.$transaction([
      prisma.membershipPlan.update({
        where: { id: plan.id },
        data: {
          isActive,
          version: nextVersion,
        },
      }),
      prisma.activityEvent.create({
        data: {
          gymId,
          type: eventType,
          description: eventDescription,
          metadata: {
            planId: plan.id,
            planName: plan.name,
            previousState: plan.isActive,
            newState: isActive,
            version: nextVersion,
          },
        },
      }),
    ]);

    return {
      success: true,
      message: isActive
        ? `Plan "${plan.name}" is now active and available for new member recommendations.`
        : `Plan "${plan.name}" has been deactivated and excluded from new recommendations.`,
      data: serializePlan(updatedPlan),
    };
  } catch (error) {
    console.error("Failed to toggle plan status in DB:", error);
    return {
      success: false,
      error: "Failed to update plan status. Please try again.",
    };
  }
}
