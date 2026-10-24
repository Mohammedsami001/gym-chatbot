"use server";

import { revalidatePath } from "next/cache";
import { getGymBySlug } from "@/lib/gym-data";
import {
  updateLeadStatusInDb,
  updatePriorityOverrideInDb,
  recordLeadConversionInDb,
  reopenLeadInDb,
} from "@/lib/lead-mutations";
import type { LeadStatus, Priority } from "@/generated/prisma/client";

/**
 * Helper to resolve the trusted server-side demo gym (Apex Fitness).
 */
async function resolveTrustedGym() {
  const gym = await getGymBySlug("apex-fitness");
  if (!gym || gym.status !== "ACTIVE") {
    throw new Error("Demo gym workspace (Apex Fitness) is unavailable.");
  }
  return gym;
}

/**
 * Server Action: Update lead status
 */
export async function updateLeadStatusAction(
  leadId: string,
  status: LeadStatus,
  lostReason?: string
) {
  try {
    const gym = await resolveTrustedGym();
    const result = await updateLeadStatusInDb({
      gymId: gym.id,
      leadId,
      status,
      lostReason,
    });

    if (result.success) {
      revalidatePath(`/leads/${leadId}`);
      revalidatePath("/leads");
      revalidatePath("/");
    }

    return {
      success: result.success,
      message: result.message,
      error: result.error,
    };
  } catch (error) {
    console.error("Failed to update lead status:", error);
    return {
      success: false,
      error: "An unexpected error occurred while updating the lead status.",
    };
  }
}

/**
 * Server Action: Update or reset priority override
 */
export async function updatePriorityOverrideAction(
  leadId: string,
  priority: Priority | null
) {
  try {
    const gym = await resolveTrustedGym();
    const result = await updatePriorityOverrideInDb({
      gymId: gym.id,
      leadId,
      priority,
    });

    if (result.success) {
      revalidatePath(`/leads/${leadId}`);
      revalidatePath("/leads");
      revalidatePath("/");
    }

    return {
      success: result.success,
      message: result.message,
      error: result.error,
    };
  } catch (error) {
    console.error("Failed to update priority override:", error);
    return {
      success: false,
      error: "An unexpected error occurred while updating the priority override.",
    };
  }
}

/**
 * Server Action: Record lead conversion
 */
export async function recordLeadConversionAction(
  leadId: string,
  planId: string,
  conversionDate: string,
  notes?: string
) {
  try {
    const gym = await resolveTrustedGym();
    const result = await recordLeadConversionInDb({
      gymId: gym.id,
      leadId,
      planId,
      conversionDate,
      notes,
    });

    if (result.success) {
      revalidatePath(`/leads/${leadId}`);
      revalidatePath("/leads");
      revalidatePath("/");
    }

    return {
      success: result.success,
      message: result.message,
      error: result.error,
    };
  } catch (error) {
    console.error("Failed to record lead conversion:", error);
    return {
      success: false,
      error: "An unexpected error occurred while recording the conversion.",
    };
  }
}

/**
 * Server Action: Reopen a Lost or Converted lead
 */
export async function reopenLeadAction(leadId: string) {
  try {
    const gym = await resolveTrustedGym();
    const result = await reopenLeadInDb({
      gymId: gym.id,
      leadId,
    });

    if (result.success) {
      revalidatePath(`/leads/${leadId}`);
      revalidatePath("/leads");
      revalidatePath("/");
    }

    return {
      success: result.success,
      message: result.message,
      error: result.error,
    };
  } catch (error) {
    console.error("Failed to reopen lead:", error);
    return {
      success: false,
      error: "An unexpected error occurred while reopening the lead.",
    };
  }
}
