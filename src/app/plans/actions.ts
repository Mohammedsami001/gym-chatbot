"use server";

import { revalidatePath } from "next/cache";
import { getGymBySlug } from "@/lib/gym-data";
import {
  createMembershipPlanInDb,
  updateMembershipPlanInDb,
  toggleMembershipPlanStatusInDb,
  type SerializedPlan,
} from "@/lib/plan-mutations";

const DEMO_GYM_SLUG = "apex-fitness";

async function resolveTrustedGym() {
  const gym = await getGymBySlug(DEMO_GYM_SLUG);
  if (!gym || gym.status !== "ACTIVE") {
    throw new Error(
      `Active demo gym '${DEMO_GYM_SLUG}' not found in the database. Ensure seed has been executed.`
    );
  }
  return gym;
}

export interface PlanActionResult {
  success: boolean;
  message?: string;
  error?: string;
  plan?: SerializedPlan;
}

export async function createPlanAction(payload: {
  name: string;
  description?: string;
  durationValue: number;
  durationUnit: string;
  durationLabel?: string;
  price: number | string;
  offerPrice?: number | string | null;
  currency?: string;
  facilities?: string[];
  benefits?: string[];
  trialOffer?: string;
  isActive?: boolean;
}): Promise<PlanActionResult> {
  try {
    const gym = await resolveTrustedGym();
    const result = await createMembershipPlanInDb({
      gymId: gym.id,
      ...payload,
    });

    if (result.success) {
      revalidatePath("/plans");
      revalidatePath("/leads");
      revalidatePath("/");
    }

    return {
      success: result.success,
      message: result.message,
      error: result.error,
      plan: result.data,
    };
  } catch (error) {
    console.error("Failed to create plan action:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while creating the membership plan.",
    };
  }
}

export async function updatePlanAction(
  planId: string,
  payload: {
    name?: string;
    description?: string | null;
    durationValue?: number;
    durationUnit?: string;
    durationLabel?: string | null;
    price?: number | string;
    offerPrice?: number | string | null;
    currency?: string;
    facilities?: string[];
    benefits?: string[];
    trialOffer?: string | null;
    isActive?: boolean;
  }
): Promise<PlanActionResult> {
  try {
    const gym = await resolveTrustedGym();
    const result = await updateMembershipPlanInDb({
      gymId: gym.id,
      planId,
      ...payload,
    });

    if (result.success) {
      revalidatePath("/plans");
      revalidatePath("/leads");
      revalidatePath("/");
    }

    return {
      success: result.success,
      message: result.message,
      error: result.error,
      plan: result.data,
    };
  } catch (error) {
    console.error("Failed to update plan action:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while updating the membership plan.",
    };
  }
}

export async function togglePlanStatusAction(
  planId: string,
  isActive: boolean
): Promise<PlanActionResult> {
  try {
    const gym = await resolveTrustedGym();
    const result = await toggleMembershipPlanStatusInDb({
      gymId: gym.id,
      planId,
      isActive,
    });

    if (result.success) {
      revalidatePath("/plans");
      revalidatePath("/leads");
      revalidatePath("/");
    }

    return {
      success: result.success,
      message: result.message,
      error: result.error,
      plan: result.data,
    };
  } catch (error) {
    console.error("Failed to toggle plan status action:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while updating plan status.",
    };
  }
}
