"use server";

import { revalidatePath } from "next/cache";
import { getGymBySlug } from "@/lib/gym-data";
import {
  markTrialContactedInDb,
  confirmTrialInDb,
  rescheduleTrialInDb,
  declineTrialInDb,
  markTrialCompletedInDb,
  markTrialNoShowInDb,
} from "@/lib/trial-mutations";

async function resolveTrustedGym() {
  const gym = await getGymBySlug("apex-fitness");
  if (!gym || gym.status !== "ACTIVE") {
    throw new Error("Demo gym workspace (Apex Fitness) is unavailable.");
  }
  return gym;
}

export async function markTrialContactedAction(trialId: string) {
  try {
    const gym = await resolveTrustedGym();
    const result = await markTrialContactedInDb({
      gymId: gym.id,
      trialId,
    });

    if (result.success) {
      revalidatePath("/trials");
      revalidatePath("/leads");
      revalidatePath("/");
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
      error: "An unexpected error occurred while updating the trial request.",
    };
  }
}

export async function confirmTrialAction(
  trialId: string,
  staffConfirmedAvailability: boolean
) {
  try {
    const gym = await resolveTrustedGym();
    const result = await confirmTrialInDb({
      gymId: gym.id,
      trialId,
      staffConfirmedAvailability,
    });

    if (result.success) {
      revalidatePath("/trials");
      revalidatePath("/leads");
      revalidatePath("/");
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
      error: "An unexpected error occurred while confirming the trial request.",
    };
  }
}

export async function rescheduleTrialAction(
  trialId: string,
  proposedTime: string,
  notes?: string
) {
  try {
    const gym = await resolveTrustedGym();
    const result = await rescheduleTrialInDb({
      gymId: gym.id,
      trialId,
      proposedTime,
      notes,
    });

    if (result.success) {
      revalidatePath("/trials");
      revalidatePath("/leads");
      revalidatePath("/");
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
      error: "An unexpected error occurred while rescheduling the trial request.",
    };
  }
}

export async function declineTrialAction(trialId: string, reason?: string) {
  try {
    const gym = await resolveTrustedGym();
    const result = await declineTrialInDb({
      gymId: gym.id,
      trialId,
      reason,
    });

    if (result.success) {
      revalidatePath("/trials");
      revalidatePath("/leads");
      revalidatePath("/");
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
      error: "An unexpected error occurred while declining the trial request.",
    };
  }
}

export async function markTrialCompletedAction(
  trialId: string,
  notes?: string
) {
  try {
    const gym = await resolveTrustedGym();
    const result = await markTrialCompletedInDb({
      gymId: gym.id,
      trialId,
      notes,
    });

    if (result.success) {
      revalidatePath("/trials");
      revalidatePath("/leads");
      revalidatePath("/");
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
      error: "An unexpected error occurred while marking the trial completed.",
    };
  }
}

export async function markTrialNoShowAction(trialId: string, notes?: string) {
  try {
    const gym = await resolveTrustedGym();
    const result = await markTrialNoShowInDb({
      gymId: gym.id,
      trialId,
      notes,
    });

    if (result.success) {
      revalidatePath("/trials");
      revalidatePath("/leads");
      revalidatePath("/");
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
      error: "An unexpected error occurred while marking the trial as no-show.",
    };
  }
}
