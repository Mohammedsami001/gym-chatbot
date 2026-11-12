"use server";

import { revalidatePath } from "next/cache";
import { invalidateGymCache } from "@/lib/gym-data";
import {
  updateLeadStatusInDb,
  updatePriorityOverrideInDb,
  recordLeadConversionInDb,
  reopenLeadInDb,
  deleteLeadAndCustomerInDb,
  createFollowUpInDb,
  completeFollowUpInDb,
  updateFollowUpInDb,
} from "@/lib/lead-mutations";
import type { LeadStatus, Priority } from "@/generated/prisma/client";

import { requireActionAuth } from "@/runtime/auth";

/**
 * Server Action: Update lead status
 */
export async function updateLeadStatusAction(
  leadId: string,
  status: LeadStatus,
  lostReason?: string
) {
  try {
    const { gym } = await requireActionAuth();
    const result = await updateLeadStatusInDb({
      gymId: gym.id,
      leadId,
      status,
      lostReason,
    });

    if (result.success) {
      revalidatePath(`/leads/${leadId}`);
      revalidatePath("/leads");
      revalidatePath("/clients");
      revalidatePath("/");
      invalidateGymCache(gym.id);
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
      error:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while updating the lead status.",
    };
  }
}

/**
 * Server Action: Update or reset priority override
 */
export async function updatePriorityOverrideAction(leadId: string, priority: Priority | null) {
  try {
    const { gym } = await requireActionAuth();
    const result = await updatePriorityOverrideInDb({
      gymId: gym.id,
      leadId,
      priority,
    });

    if (result.success) {
      revalidatePath(`/leads/${leadId}`);
      revalidatePath("/leads");
      revalidatePath("/clients");
      revalidatePath("/");
      invalidateGymCache(gym.id);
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
      error:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while updating the priority override.",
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
    const { gym } = await requireActionAuth();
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
      revalidatePath("/clients");
      revalidatePath("/");
      invalidateGymCache(gym.id);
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
      error:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while recording the conversion.",
    };
  }
}

/**
 * Server Action: Reopen a Lost or Converted lead
 */
export async function reopenLeadAction(leadId: string) {
  try {
    const { gym } = await requireActionAuth();
    const result = await reopenLeadInDb({
      gymId: gym.id,
      leadId,
    });

    if (result.success) {
      revalidatePath(`/leads/${leadId}`);
      revalidatePath("/leads");
      revalidatePath("/clients");
      revalidatePath("/");
      invalidateGymCache(gym.id);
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
      error:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while reopening the lead.",
    };
  }
}

/**
 * Server Action: Permanently delete a client and associated records
 */
export async function deleteLeadAction(leadId: string) {
  try {
    const { gym } = await requireActionAuth();
    const result = await deleteLeadAndCustomerInDb({
      gymId: gym.id,
      leadId,
    });

    if (result.success) {
      revalidatePath("/clients");
      revalidatePath("/leads");
      revalidatePath(`/leads/${leadId}`);
      revalidatePath("/");
      invalidateGymCache(gym.id);
    }

    return {
      success: result.success,
      message: result.message,
      error: result.error,
    };
  } catch (error) {
    console.error("Failed to delete client:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while deleting the client.",
    };
  }
}

/**
 * Server Action: Create or schedule a follow-up for a lead
 */
export async function createFollowUpAction(
  leadId: string,
  params?: {
    scheduledAt?: string | null;
    notes?: string | null;
  }
) {
  try {
    const { gym, account } = await requireActionAuth();
    const result = await createFollowUpInDb({
      gymId: gym.id,
      leadId,
      scheduledAt: params?.scheduledAt,
      notes: params?.notes,
      staffAccountId: account?.id ?? null,
    });

    if (result.success) {
      revalidatePath(`/leads/${leadId}`);
      revalidatePath("/leads");
      revalidatePath("/clients");
      revalidatePath("/");
      invalidateGymCache(gym.id);
    }

    return result;
  } catch (error) {
    console.error("Failed to create follow-up:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while creating the follow-up.",
    };
  }
}

/**
 * Server Action: Mark a lead's follow-up as completed
 */
export async function completeFollowUpAction(
  leadId: string,
  params?: {
    followUpId?: string | null;
    notes?: string | null;
  }
) {
  try {
    const { gym, account } = await requireActionAuth();
    const result = await completeFollowUpInDb({
      gymId: gym.id,
      leadId,
      followUpId: params?.followUpId,
      notes: params?.notes,
      staffAccountId: account?.id ?? null,
    });

    if (result.success) {
      revalidatePath(`/leads/${leadId}`);
      revalidatePath("/leads");
      revalidatePath("/clients");
      revalidatePath("/");
      invalidateGymCache(gym.id);
    }

    return result;
  } catch (error) {
    console.error("Failed to complete follow-up:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while completing the follow-up.",
    };
  }
}

/**
 * Server Action: Update follow-up schedule date or notes
 */
export async function updateFollowUpAction(
  leadId: string,
  followUpId: string,
  params: {
    scheduledAt?: string | null;
    notes?: string | null;
  }
) {
  try {
    const { gym } = await requireActionAuth();
    const result = await updateFollowUpInDb({
      gymId: gym.id,
      leadId,
      followUpId,
      scheduledAt: params.scheduledAt,
      notes: params.notes,
    });

    if (result.success) {
      revalidatePath(`/leads/${leadId}`);
      revalidatePath("/leads");
      revalidatePath("/clients");
      revalidatePath("/");
      invalidateGymCache(gym.id);
    }

    return result;
  } catch (error) {
    console.error("Failed to update follow-up:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while updating the follow-up.",
    };
  }
}
