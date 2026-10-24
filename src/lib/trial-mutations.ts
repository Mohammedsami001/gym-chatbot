import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

export interface TrialMutationResult<T = unknown> {
  success: boolean;
  message?: string;
  error?: string;
  data?: T;
}

/**
 * Mark a trial request as Contacted.
 * Note: Contacting a customer does NOT imply appointment confirmation.
 */
export async function markTrialContactedInDb({
  gymId,
  trialId,
  notes,
}: {
  gymId: string;
  trialId: string;
  notes?: string;
}): Promise<TrialMutationResult> {
  const trial = await prisma.trialRequest.findFirst({
    where: { id: trialId, gymId },
    include: { customer: true, lead: true },
  });

  if (!trial) {
    return {
      success: false,
      error: "Trial request not found in this gym workspace.",
    };
  }

  // Idempotency check
  if (trial.status === "CONTACTED") {
    return {
      success: true,
      message: "Trial request is already marked as Contacted.",
      data: trial,
    };
  }

  const previousStatus = trial.status;
  const cleanNotes = notes?.trim() || null;

  const metadata: Prisma.InputJsonObject = {
    previousStatus,
    newStatus: "CONTACTED",
    requestedFor: trial.requestedFor.toISOString(),
    notes: cleanNotes,
  };

  const [updatedTrial] = await prisma.$transaction([
    prisma.trialRequest.update({
      where: { id: trial.id },
      data: {
        status: "CONTACTED",
        ...(cleanNotes ? { notes: cleanNotes } : {}),
      },
      include: { customer: true, lead: true },
    }),
    prisma.activityEvent.create({
      data: {
        gymId,
        customerId: trial.customerId,
        leadId: trial.leadId,
        trialRequestId: trial.id,
        type: "TRIAL_CONTACTED",
        description: cleanNotes
          ? `Trial request marked as Contacted: ${cleanNotes}`
          : "Trial request marked as Contacted: Staff reached out to customer.",
        metadata,
      },
    }),
  ]);

  return {
    success: true,
    message: "Trial request marked as Contacted.",
    data: updatedTrial,
  };
}

/**
 * Confirm a trial request appointment.
 * Requires staff to explicitly confirm slot/trainer availability.
 */
export async function confirmTrialInDb({
  gymId,
  trialId,
  staffConfirmedAvailability,
  notes,
}: {
  gymId: string;
  trialId: string;
  staffConfirmedAvailability: boolean;
  notes?: string;
}): Promise<TrialMutationResult> {
  const trial = await prisma.trialRequest.findFirst({
    where: { id: trialId, gymId },
    include: { customer: true, lead: true },
  });

  if (!trial) {
    return {
      success: false,
      error: "Trial request not found in this gym workspace.",
    };
  }

  if (!staffConfirmedAvailability) {
    return {
      success: false,
      error:
        "Staff must explicitly confirm that slot/trainer availability was verified and the customer agreed to this appointment.",
    };
  }

  // Idempotency check
  if (trial.status === "CONFIRMED") {
    return {
      success: true,
      message: "Trial appointment is already confirmed.",
      data: trial,
    };
  }

  const previousStatus = trial.status;
  const cleanNotes = notes?.trim() || null;

  const metadata: Prisma.InputJsonObject = {
    previousStatus,
    newStatus: "CONFIRMED",
    appointmentTime: trial.requestedFor.toISOString(),
    availabilityConfirmed: true,
    notes: cleanNotes,
  };

  const [updatedTrial] = await prisma.$transaction([
    prisma.trialRequest.update({
      where: { id: trial.id },
      data: {
        status: "CONFIRMED",
        ...(cleanNotes ? { notes: cleanNotes } : {}),
      },
      include: { customer: true, lead: true },
    }),
    prisma.activityEvent.create({
      data: {
        gymId,
        customerId: trial.customerId,
        leadId: trial.leadId,
        trialRequestId: trial.id,
        type: "TRIAL_CONFIRMED",
        description: cleanNotes
          ? `Trial appointment confirmed for ${trial.requestedFor.toISOString()}: ${cleanNotes}`
          : `Trial appointment confirmed for ${trial.requestedFor.toISOString()}.`,
        metadata,
      },
    }),
  ]);

  return {
    success: true,
    message: "Trial appointment confirmed successfully.",
    data: updatedTrial,
  };
}

/**
 * Propose a new date/time for a trial request (Reschedule).
 * Preserves the original requested time in ActivityEvent history.
 * Explains that this proposed replacement time is pending customer agreement.
 */
export async function rescheduleTrialInDb({
  gymId,
  trialId,
  proposedTime,
  proposedDateTime,
  notes,
}: {
  gymId: string;
  trialId: string;
  proposedTime?: string | Date;
  proposedDateTime?: string | Date;
  notes?: string;
}): Promise<TrialMutationResult> {
  const trial = await prisma.trialRequest.findFirst({
    where: { id: trialId, gymId },
    include: { customer: true, lead: true },
  });

  if (!trial) {
    return {
      success: false,
      error: "Trial request not found in this gym workspace.",
    };
  }

  const rawTime = proposedTime ?? proposedDateTime;
  if (!rawTime || (typeof rawTime === "string" && rawTime.trim() === "")) {
    return {
      success: false,
      error: "Invalid proposed replacement appointment date/time.",
    };
  }

  const parsedDate = new Date(rawTime);
  if (isNaN(parsedDate.getTime())) {
    return {
      success: false,
      error: "Invalid proposed replacement appointment date/time.",
    };
  }

  const previousStatus = trial.status;
  const originalTime = trial.requestedFor;
  const cleanNotes = notes?.trim() || null;

  const metadata: Prisma.InputJsonObject = {
    previousStatus,
    newStatus: "RESCHEDULED",
    originalRequestedFor: originalTime.toISOString(),
    previousAppointmentTime: originalTime.toISOString(),
    proposedReplacementTime: parsedDate.toISOString(),
    isConfirmed: false,
    notes: cleanNotes,
  };

  const [updatedTrial] = await prisma.$transaction([
    prisma.trialRequest.update({
      where: { id: trial.id },
      data: {
        status: "RESCHEDULED",
        requestedFor: parsedDate,
        notes: cleanNotes ? cleanNotes : trial.notes,
      },
      include: { customer: true, lead: true },
    }),
    prisma.activityEvent.create({
      data: {
        gymId,
        customerId: trial.customerId,
        leadId: trial.leadId,
        trialRequestId: trial.id,
        type: "TRIAL_RESCHEDULED",
        description: `Trial proposed for rescheduling to ${parsedDate.toISOString()} (originally requested for ${originalTime.toISOString()}). Awaiting customer confirmation.`,
        metadata,
      },
    }),
  ]);

  return {
    success: true,
    message:
      "Trial rescheduled. Note: Proposed replacement time is pending customer confirmation and is not yet a confirmed booking.",
    data: updatedTrial,
  };
}

/**
 * Decline a trial request with optional reason.
 */
export async function declineTrialInDb({
  gymId,
  trialId,
  reason,
}: {
  gymId: string;
  trialId: string;
  reason?: string;
}): Promise<TrialMutationResult> {
  const trial = await prisma.trialRequest.findFirst({
    where: { id: trialId, gymId },
    include: { customer: true, lead: true },
  });

  if (!trial) {
    return {
      success: false,
      error: "Trial request not found in this gym workspace.",
    };
  }

  // Idempotency check
  if (trial.status === "DECLINED") {
    return {
      success: true,
      message: "Trial request is already declined.",
      data: trial,
    };
  }

  const previousStatus = trial.status;
  const cleanReason = reason?.trim() || null;

  const metadata: Prisma.InputJsonObject = {
    previousStatus,
    newStatus: "DECLINED",
    reason: cleanReason,
    appointmentTime: trial.requestedFor.toISOString(),
  };

  const [updatedTrial] = await prisma.$transaction([
    prisma.trialRequest.update({
      where: { id: trial.id },
      data: {
        status: "DECLINED",
        notes: cleanReason ? `Declined: ${cleanReason}` : trial.notes,
      },
      include: { customer: true, lead: true },
    }),
    prisma.activityEvent.create({
      data: {
        gymId,
        customerId: trial.customerId,
        leadId: trial.leadId,
        trialRequestId: trial.id,
        type: "TRIAL_DECLINED",
        description: cleanReason
          ? `Trial request declined: ${cleanReason}`
          : "Trial request declined by staff.",
        metadata,
      },
    }),
  ]);

  return {
    success: true,
    message: "Trial request declined.",
    data: updatedTrial,
  };
}

/**
 * Record a trial as Completed.
 * Does NOT automatically alter lead status.
 */
export async function markTrialCompletedInDb({
  gymId,
  trialId,
  notes,
}: {
  gymId: string;
  trialId: string;
  notes?: string;
}): Promise<TrialMutationResult> {
  const trial = await prisma.trialRequest.findFirst({
    where: { id: trialId, gymId },
    include: { customer: true, lead: true },
  });

  if (!trial) {
    return {
      success: false,
      error: "Trial request not found in this gym workspace.",
    };
  }

  // Idempotency check
  if (trial.status === "COMPLETED") {
    return {
      success: true,
      message: "Trial is already marked as Completed.",
      data: trial,
    };
  }

  const previousStatus = trial.status;
  const cleanNotes = notes?.trim() || null;

  const metadata: Prisma.InputJsonObject = {
    previousStatus,
    newStatus: "COMPLETED",
    appointmentTime: trial.requestedFor.toISOString(),
    notes: cleanNotes,
  };

  const [updatedTrial] = await prisma.$transaction([
    prisma.trialRequest.update({
      where: { id: trial.id },
      data: {
        status: "COMPLETED",
        notes: cleanNotes ? cleanNotes : trial.notes,
      },
      include: { customer: true, lead: true },
    }),
    prisma.activityEvent.create({
      data: {
        gymId,
        customerId: trial.customerId,
        leadId: trial.leadId,
        trialRequestId: trial.id,
        type: "TRIAL_COMPLETED",
        description: "Trial appointment marked as Completed.",
        metadata,
      },
    }),
  ]);

  return {
    success: true,
    message: "Trial marked as Completed.",
    data: updatedTrial,
  };
}

/**
 * Record a customer No-show for a trial appointment.
 * Does NOT automatically alter lead status or delete historical records.
 */
export async function markTrialNoShowInDb({
  gymId,
  trialId,
  notes,
}: {
  gymId: string;
  trialId: string;
  notes?: string;
}): Promise<TrialMutationResult> {
  const trial = await prisma.trialRequest.findFirst({
    where: { id: trialId, gymId },
    include: { customer: true, lead: true },
  });

  if (!trial) {
    return {
      success: false,
      error: "Trial request not found in this gym workspace.",
    };
  }

  // Idempotency check
  if (trial.status === "NO_SHOW") {
    return {
      success: true,
      message: "Trial is already marked as No-show.",
      data: trial,
    };
  }

  const previousStatus = trial.status;
  const cleanNotes = notes?.trim() || null;

  const metadata: Prisma.InputJsonObject = {
    previousStatus,
    newStatus: "NO_SHOW",
    appointmentTime: trial.requestedFor.toISOString(),
    notes: cleanNotes,
  };

  const [updatedTrial] = await prisma.$transaction([
    prisma.trialRequest.update({
      where: { id: trial.id },
      data: {
        status: "NO_SHOW",
        notes: cleanNotes ? `No-show: ${cleanNotes}` : trial.notes,
      },
      include: { customer: true, lead: true },
    }),
    prisma.activityEvent.create({
      data: {
        gymId,
        customerId: trial.customerId,
        leadId: trial.leadId,
        trialRequestId: trial.id,
        type: "TRIAL_NO_SHOW",
        description: "Customer did not attend trial appointment (No-show).",
        metadata,
      },
    }),
  ]);

  return {
    success: true,
    message: "Trial marked as No-show.",
    data: updatedTrial,
  };
}
