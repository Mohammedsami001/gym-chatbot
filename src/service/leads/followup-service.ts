import { prisma } from "@/lib/prisma";
import type { EnquiryProgress, FollowUp, LeadStatus, Prisma } from "@/generated/prisma/client";
import type {
  CompleteFollowUpInput,
  CreateFollowUpInput,
  FollowUpSummaryDto,
  UpdateFollowUpInput,
} from "@/types";

export function serializeFollowUp(row: FollowUp): FollowUpSummaryDto {
  return {
    id: row.id,
    gymId: row.gymId,
    leadId: row.leadId,
    customerId: row.customerId,
    sessionId: row.sessionId,
    status: row.status,
    scheduledAt: row.scheduledAt ? row.scheduledAt.toISOString() : null,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    completedById: row.completedById,
    createdById: row.createdById,
    isAutomatic: row.isAutomatic,
  };
}

export interface FollowUpEligibilityParams {
  leadStatus: LeadStatus;
  sessionStatus?: string;
  progress?: EnquiryProgress | string;
  answersCount?: number;
  hasTrialRequest?: boolean;
}

/**
 * Pure evaluator determining whether an abandoned enquiry session qualifies for automatic follow-up.
 * Rules:
 * - Already converted customers do not qualify.
 * - Valid trial bookings do not qualify.
 * - Successfully completed questionnaires do not qualify.
 * - Incomplete enquiries (Greeting Only, Exploring Membership, Questionnaire started but incomplete) qualify.
 */
export function evaluateAbandonmentFollowUpEligibility(params: FollowUpEligibilityParams): boolean {
  if (params.leadStatus === "CONVERTED") {
    return false;
  }

  if (params.hasTrialRequest) {
    return false;
  }

  if (params.sessionStatus === "COMPLETED") {
    return false;
  }

  if (params.progress === "TRIAL_REQUESTED" || params.progress === "TRIAL_PENDING_CONFIRMATION") {
    return false;
  }

  return true;
}

/**
 * Creates an automated follow-up when an enquiry session is abandoned after 24 hours of inactivity.
 * Idempotent: checks for existing PENDING follow-up on the lead to prevent duplicate records
 * across repeated cron runs or concurrent webhooks.
 */
export async function createAutomaticAbandonmentFollowUpInTx(params: {
  tx: Prisma.TransactionClient;
  gymId: string;
  leadId: string;
  customerId?: string | null;
  sessionId?: string | null;
  progress?: EnquiryProgress;
  abandonedAt: Date;
}): Promise<{ created: boolean; followUp?: FollowUp; reason?: string }> {
  const { tx, gymId, leadId, customerId, sessionId, progress, abandonedAt } = params;

  // 1. Resolve lead status and check existing pending follow-ups
  const lead = await tx.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      status: true,
      followUpRequired: true,
      trialRequests: { select: { id: true } },
    },
  });

  if (!lead) {
    return { created: false, reason: "LEAD_NOT_FOUND" };
  }

  const isEligible = evaluateAbandonmentFollowUpEligibility({
    leadStatus: lead.status,
    progress,
    hasTrialRequest: lead.trialRequests.length > 0,
  });

  if (!isEligible) {
    return { created: false, reason: "INELIGIBLE" };
  }

  // 2. Prevent duplicate pending follow-ups on repeated cron/webhook runs
  const existingPending = await tx.followUp.findFirst({
    where: {
      leadId,
      status: "PENDING",
    },
    select: { id: true },
  });

  if (existingPending) {
    return { created: false, reason: "ALREADY_PENDING" };
  }

  // 3. Create FollowUp record
  const noteText = "Automated follow-up required: enquiry abandoned after 24 hours of inactivity.";
  const followUp = await tx.followUp.create({
    data: {
      gymId,
      leadId,
      customerId: customerId || null,
      sessionId: sessionId || null,
      status: "PENDING",
      isAutomatic: true,
      notes: noteText,
      createdAt: abandonedAt,
      updatedAt: abandonedAt,
    },
  });

  // 4. Update Lead summary fields
  await tx.lead.update({
    where: { id: leadId },
    data: {
      followUpRequired: true,
      followUpStatus: "PENDING",
      followUpNotes: noteText,
    },
  });

  // 5. Append ActivityEvent
  await tx.activityEvent.create({
    data: {
      gymId,
      customerId: customerId || null,
      leadId,
      sessionId: sessionId || null,
      type: "FOLLOWUP_AUTOMATICALLY_REQUIRED",
      description:
        "Follow-up automatically required: enquiry session abandoned after 24 hours of inactivity",
      createdAt: abandonedAt,
      metadata: {
        followUpId: followUp.id,
        isAutomatic: true,
        progress: progress || "GREETING_ONLY",
      },
    },
  });

  return { created: true, followUp };
}

/**
 * Creates or schedules a manual follow-up for staff.
 */
export async function createManualFollowUpInTx(params: {
  tx: Prisma.TransactionClient;
  input: CreateFollowUpInput;
}): Promise<FollowUp> {
  const { tx, input } = params;
  const now = new Date();
  const scheduledDate = input.scheduledAt ? new Date(input.scheduledAt) : null;
  const cleanNotes = input.notes?.trim() || null;

  const followUp = await tx.followUp.create({
    data: {
      gymId: input.gymId,
      leadId: input.leadId,
      customerId: input.customerId || null,
      sessionId: input.sessionId || null,
      status: "PENDING",
      scheduledAt: scheduledDate,
      notes: cleanNotes,
      createdById: input.createdById || null,
      isAutomatic: Boolean(input.isAutomatic),
      createdAt: now,
      updatedAt: now,
    },
  });

  await tx.lead.update({
    where: { id: input.leadId },
    data: {
      followUpRequired: true,
      followUpStatus: "PENDING",
      followUpScheduledAt: scheduledDate,
      followUpNotes: cleanNotes,
    },
  });

  const eventType = scheduledDate ? "FOLLOWUP_SCHEDULED" : "FOLLOWUP_CREATED";
  const desc = scheduledDate
    ? `Follow-up scheduled for ${scheduledDate.toLocaleDateString()}`
    : "Follow-up created by staff";

  await tx.activityEvent.create({
    data: {
      gymId: input.gymId,
      customerId: input.customerId || null,
      leadId: input.leadId,
      sessionId: input.sessionId || null,
      type: eventType,
      description: desc,
      metadata: {
        followUpId: followUp.id,
        scheduledAt: scheduledDate ? scheduledDate.toISOString() : null,
        notes: cleanNotes,
        createdById: input.createdById || null,
      },
    },
  });

  return followUp;
}

/**
 * Completes a follow-up task.
 */
export async function completeFollowUpInTx(params: {
  tx: Prisma.TransactionClient;
  input: CompleteFollowUpInput;
}): Promise<FollowUp | null> {
  const { tx, input } = params;
  const now = input.now || new Date();
  const cleanNotes = input.notes?.trim() || null;

  let target = await tx.followUp.findFirst({
    where: {
      id: input.followUpId,
      gymId: input.gymId,
      leadId: input.leadId,
    },
  });

  if (!target) {
    // Fall back to latest pending follow-up for this lead
    target = await tx.followUp.findFirst({
      where: {
        gymId: input.gymId,
        leadId: input.leadId,
        status: "PENDING",
      },
      orderBy: { createdAt: "desc" },
    });
  }

  if (!target) {
    return null;
  }

  const updatedFollowUp = await tx.followUp.update({
    where: { id: target.id },
    data: {
      status: "COMPLETED",
      completedAt: now,
      completedById: input.completedById || null,
      notes: cleanNotes || target.notes,
      updatedAt: now,
    },
  });

  // Check if any other PENDING follow-ups remain for this lead
  const remainingPending = await tx.followUp.count({
    where: {
      leadId: input.leadId,
      status: "PENDING",
    },
  });

  if (remainingPending === 0) {
    await tx.lead.update({
      where: { id: input.leadId },
      data: {
        followUpRequired: false,
        followUpStatus: "COMPLETED",
        followUpNotes: cleanNotes || target.notes,
      },
    });
  }

  await tx.activityEvent.create({
    data: {
      gymId: input.gymId,
      customerId: target.customerId,
      leadId: input.leadId,
      sessionId: target.sessionId,
      type: "FOLLOWUP_COMPLETED",
      description: cleanNotes
        ? `Follow-up completed: ${cleanNotes}`
        : "Follow-up marked as completed",
      metadata: {
        followUpId: target.id,
        completedById: input.completedById || null,
        completedAt: now.toISOString(),
        notes: cleanNotes,
      },
    },
  });

  return updatedFollowUp;
}

/**
 * Updates a follow-up's scheduled date or notes.
 */
export async function updateFollowUpInTx(params: {
  tx: Prisma.TransactionClient;
  input: UpdateFollowUpInput;
}): Promise<FollowUp | null> {
  const { tx, input } = params;
  const now = new Date();
  const scheduledDate =
    input.scheduledAt !== undefined
      ? input.scheduledAt
        ? new Date(input.scheduledAt)
        : null
      : undefined;
  const cleanNotes = input.notes !== undefined ? input.notes?.trim() || null : undefined;

  const target = await tx.followUp.findFirst({
    where: {
      id: input.followUpId,
      gymId: input.gymId,
      leadId: input.leadId,
    },
  });

  if (!target) return null;

  const updated = await tx.followUp.update({
    where: { id: target.id },
    data: {
      ...(scheduledDate !== undefined ? { scheduledAt: scheduledDate } : {}),
      ...(cleanNotes !== undefined ? { notes: cleanNotes } : {}),
      updatedAt: now,
    },
  });

  if (target.status === "PENDING") {
    await tx.lead.update({
      where: { id: input.leadId },
      data: {
        ...(scheduledDate !== undefined ? { followUpScheduledAt: scheduledDate } : {}),
        ...(cleanNotes !== undefined ? { followUpNotes: cleanNotes } : {}),
      },
    });
  }

  return updated;
}

/**
 * Lists all follow-ups for a lead in chronological order (newest first).
 * Supports both (gymId, leadId) positional arguments and an object ({ gymId, leadId }).
 */
export async function listFollowUpsForLead(
  gymIdOrParams: string | { gymId: string; leadId: string },
  maybeLeadId?: string
): Promise<FollowUpSummaryDto[]> {
  const gymId = typeof gymIdOrParams === "string" ? gymIdOrParams : gymIdOrParams.gymId;
  const leadId = typeof gymIdOrParams === "string" ? maybeLeadId! : gymIdOrParams.leadId;

  const rows = await prisma.followUp.findMany({
    where: {
      gymId,
      leadId,
    },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(serializeFollowUp);
}
