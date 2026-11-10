"use server";

import { revalidatePath } from "next/cache";
import { invalidateGymCache } from "@/lib/gym-data";
import {
  markTrialContactedInDb,
  confirmTrialInDb,
  rescheduleTrialInDb,
  declineTrialInDb,
  markTrialCompletedInDb,
  markTrialNoShowInDb,
} from "@/lib/trial-mutations";

import { requireActionAuth } from "@/runtime/auth";

export async function markTrialContactedAction(trialId: string) {
  try {
    const { gym } = await requireActionAuth();
    const result = await markTrialContactedInDb({
      gymId: gym.id,
      trialId,
    });

    if (result.success) {
      revalidatePath("/trials");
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
    console.error("Failed to mark trial contacted:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "An unexpected error occurred while updating the trial request.",
    };
  }
}

export async function confirmTrialAction(
  trialId: string,
  staffConfirmedAvailability: boolean,
  notes?: string
) {
  try {
    const { gym } = await requireActionAuth();
    const result = await confirmTrialInDb({
      gymId: gym.id,
      trialId,
      staffConfirmedAvailability,
      notes,
    });

    if (result.success) {
      revalidatePath("/trials");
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
    console.error("Failed to confirm trial:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "An unexpected error occurred while confirming the trial request.",
    };
  }
}

export async function rescheduleTrialAction(
  trialId: string,
  proposedTime: string,
  notes?: string
) {
  try {
    const { gym } = await requireActionAuth();
    const result = await rescheduleTrialInDb({
      gymId: gym.id,
      trialId,
      proposedTime,
      notes,
    });

    if (result.success) {
      revalidatePath("/trials");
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
    console.error("Failed to reschedule trial:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "An unexpected error occurred while rescheduling the trial request.",
    };
  }
}

export async function declineTrialAction(trialId: string, reason?: string) {
  try {
    const { gym } = await requireActionAuth();
    const result = await declineTrialInDb({
      gymId: gym.id,
      trialId,
      reason,
    });

    if (result.success) {
      revalidatePath("/trials");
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
    console.error("Failed to decline trial:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "An unexpected error occurred while declining the trial request.",
    };
  }
}

export async function markTrialCompletedAction(
  trialId: string,
  notes?: string
) {
  try {
    const { gym } = await requireActionAuth();
    const result = await markTrialCompletedInDb({
      gymId: gym.id,
      trialId,
      notes,
    });

    if (result.success) {
      revalidatePath("/trials");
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
    console.error("Failed to mark trial completed:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "An unexpected error occurred while marking the trial completed.",
    };
  }
}

export async function markTrialNoShowAction(trialId: string, notes?: string) {
  try {
    const { gym } = await requireActionAuth();
    const result = await markTrialNoShowInDb({
      gymId: gym.id,
      trialId,
      notes,
    });

    if (result.success) {
      revalidatePath("/trials");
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
    console.error("Failed to mark trial as no-show:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "An unexpected error occurred while marking the trial as no-show.",
    };
  }
}
