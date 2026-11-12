import { prisma } from "@/lib/prisma";
import type { Prisma, TrialRequest } from "@/generated/prisma/client";

export interface BookTrialParams {
  gymId: string;
  customerId: string;
  leadId: string;
  sessionId?: string;
  slotOrDate?: string;
  notes?: string;
  txOrPrisma?: Prisma.TransactionClient | typeof prisma;
}

export interface BookTrialResult {
  success: boolean;
  trialRequest: TrialRequest;
  message: string;
  isExisting: boolean;
}

/**
 * Resolves a sensible future Date given a slot label or raw string.
 */
export function resolveTrialAppointmentDate(slotOrDate?: string): Date {
  const now = new Date();
  const appointment = new Date(now);

  // Default to tomorrow
  appointment.setDate(now.getDate() + 1);

  if (!slotOrDate) {
    appointment.setHours(10, 0, 0, 0);
    return appointment;
  }

  const clean = slotOrDate.toLowerCase().trim();

  // Try direct date parse if user typed an ISO or full date
  const parsed = new Date(slotOrDate);
  if (!isNaN(parsed.getTime()) && parsed > now) {
    return parsed;
  }

  if (clean.includes("morning") || clean === "morning_slot") {
    appointment.setHours(8, 0, 0, 0);
  } else if (clean.includes("afternoon") || clean === "afternoon_slot") {
    appointment.setHours(14, 0, 0, 0);
  } else if (clean.includes("evening") || clean === "evening_slot") {
    appointment.setHours(18, 0, 0, 0);
  } else if (clean.includes("weekend") || clean === "weekend_slot") {
    // Advance to upcoming Saturday
    const day = appointment.getDay();
    const daysUntilSaturday = (6 - day + 7) % 7 || 7;
    appointment.setDate(appointment.getDate() + daysUntilSaturday);
    appointment.setHours(10, 0, 0, 0);
  } else {
    appointment.setHours(10, 0, 0, 0);
  }

  return appointment;
}

/**
 * Creates a TrialRequest in PENDING status.
 * Updates lead status to TRIAL_BOOKED and sets calculated priority to HIGH.
 * Records the TRIAL_REQUESTED activity event.
 * Staff confirmation remains required.
 */
export async function createTrialRequest(params: BookTrialParams): Promise<BookTrialResult> {
  const { gymId, customerId, leadId, sessionId, slotOrDate, notes, txOrPrisma = prisma } = params;

  // 1. Idempotency: Check if an active PENDING trial already exists for this customer at this gym
  const existingPending = await txOrPrisma.trialRequest.findFirst({
    where: {
      gymId,
      customerId,
      status: "PENDING",
    },
  });

  if (existingPending) {
    return {
      success: true,
      trialRequest: existingPending,
      message: "You already have a pending trial pass request registered.",
      isExisting: true,
    };
  }

  const requestedFor = resolveTrialAppointmentDate(slotOrDate);
  const cleanNotes =
    notes?.trim() || (slotOrDate ? `Preferred slot: ${slotOrDate}` : "Booked via WhatsApp Chatbot");

  // 2. Create TrialRequest with status PENDING
  const trial = await txOrPrisma.trialRequest.create({
    data: {
      gymId,
      customerId,
      leadId,
      enquirySessionId: sessionId || null,
      requestedFor,
      status: "PENDING",
      notes: cleanNotes,
    },
  });

  // 3. Update Lead status to TRIAL_BOOKED and priority to HIGH (unless already CONVERTED)
  const currentLead = await txOrPrisma.lead.findUnique({
    where: { id: leadId },
  });

  if (currentLead && currentLead.status !== "CONVERTED") {
    const isReopeningLost = currentLead.status === "LOST";
    await txOrPrisma.lead.update({
      where: { id: leadId },
      data: {
        status: "TRIAL_BOOKED",
        calculatedPriority: "HIGH",
        enquiryProgress: "TRIAL_REQUESTED",
        ...(isReopeningLost ? { closedAt: null } : {}),
      },
    });

    if (sessionId) {
      await txOrPrisma.enquirySession.update({
        where: { id: sessionId },
        data: { progress: "TRIAL_REQUESTED" },
      });
    }

    if (isReopeningLost) {
      await txOrPrisma.activityEvent.create({
        data: {
          gymId,
          customerId,
          leadId,
          sessionId: sessionId || null,
          type: "LEAD_REOPENED",
          description: "Lead reopened due to valid free trial booking (previously Lost)",
          metadata: {
            previousStatus: "LOST",
            newStatus: "TRIAL_BOOKED",
            source: "WHATSAPP_CHATBOT",
          },
        },
      });
    }
  }

  // 4. Record ActivityEvent
  await txOrPrisma.activityEvent.create({
    data: {
      gymId,
      customerId,
      leadId,
      sessionId: sessionId || null,
      trialRequestId: trial.id,
      type: "TRIAL_REQUESTED",
      description: `Complimentary trial pass requested for ${requestedFor.toLocaleDateString()}`,
      metadata: {
        trialRequestId: trial.id,
        requestedFor: requestedFor.toISOString(),
        status: "PENDING",
        slotOrDate,
        source: "WHATSAPP_CHATBOT",
      },
    },
  });

  return {
    success: true,
    trialRequest: trial,
    message: "Trial pass requested successfully.",
    isExisting: false,
  };
}
