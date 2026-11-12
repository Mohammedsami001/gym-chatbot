import { prisma } from "@/lib/prisma";
import type { LeadStatus, Priority, Prisma } from "@/generated/prisma/client";
import type { FollowUpSummaryDto } from "@/types";
import {
  completeFollowUpInTx,
  createManualFollowUpInTx,
  serializeFollowUp,
  updateFollowUpInTx,
} from "@/service/leads/followup-service";

export interface MutationResult<T = unknown> {
  success: boolean;
  message?: string;
  error?: string;
  data?: T;
}

// Convert any Prisma Decimal objects inside convertedPlan to plain numbers for safe serialization
function serializeLead<T>(lead: T): T {
  if (!lead || typeof lead !== "object") return lead;
  const obj = lead as Record<string, unknown>;
  if (obj.convertedPlan && typeof obj.convertedPlan === "object") {
    const plan = obj.convertedPlan as Record<string, unknown>;
    return {
      ...obj,
      convertedPlan: {
        ...plan,
        price: plan.price != null ? Number(plan.price) : plan.price,
        offerPrice: plan.offerPrice != null ? Number(plan.offerPrice) : plan.offerPrice,
      },
    } as T;
  }
  return lead;
}

/**
 * Updates a lead's status within a gym's workspace.
 * Direct transitions to CONVERTED are rejected (requires conversion workflow).
 * Transactional: updates lead and creates an ActivityEvent atomically.
 */
export async function updateLeadStatusInDb({
  gymId,
  leadId,
  status,
  lostReason,
}: {
  gymId: string;
  leadId: string;
  status: LeadStatus;
  lostReason?: string;
}): Promise<MutationResult> {
  // 1. Resolve lead within gym scope
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, gymId },
    include: { customer: true },
  });

  if (!lead) {
    return {
      success: false,
      error: "Lead not found in this gym workspace.",
    };
  }

  // 2. Direct conversion without plan details is disallowed
  if (status === "CONVERTED") {
    return {
      success: false,
      error:
        "Converting a lead requires selecting a membership plan and conversion date. Please use the conversion workflow.",
    };
  }

  // 3. Avoid duplicate event if status is identical
  if (lead.status === status) {
    return {
      success: true,
      message: "Lead is already in this status.",
      data: serializeLead(lead),
    };
  }

  // 4. Determine event type and metadata
  let eventType: string;
  let description: string;
  let metadata: Prisma.InputJsonObject;
  const updateData: {
    status: LeadStatus;
    closedAt?: Date | null;
  } = { status };

  if (status === "LOST") {
    eventType = "LEAD_MARKED_LOST";
    description = lostReason?.trim()
      ? `Lead marked as Lost: ${lostReason.trim()}`
      : "Lead marked as Lost";
    metadata = {
      previousStatus: lead.status,
      newStatus: "LOST",
      reason: lostReason?.trim() || null,
    };
    updateData.closedAt = new Date();
  } else if ((lead.status === "LOST" || lead.status === "CONVERTED") && status === "NEW") {
    // Reopening a closed lead
    eventType = "LEAD_REOPENED";
    description = `Lead reopened (status changed from ${lead.status.replaceAll("_", " ")} to New)`;
    metadata = {
      previousStatus: lead.status,
      newStatus: "NEW",
    };
    updateData.closedAt = null;
    // Historical conversion details (convertedAt, convertedPlanId, notes) are intentionally preserved
  } else {
    eventType = "LEAD_STATUS_CHANGED";
    description = `Lead status changed from ${lead.status.replaceAll(
      "_",
      " "
    )} to ${status.replaceAll("_", " ")}`;
    metadata = {
      previousStatus: lead.status,
      newStatus: status,
    };
  }

  // 5. Execute transaction: update lead and record activity event
  const [updatedLead] = await prisma.$transaction([
    prisma.lead.update({
      where: { id: lead.id },
      data: updateData,
      include: {
        customer: true,
        convertedPlan: true,
      },
    }),
    prisma.activityEvent.create({
      data: {
        gymId,
        customerId: lead.customerId,
        leadId: lead.id,
        type: eventType,
        description,
        metadata,
      },
    }),
  ]);

  return {
    success: true,
    message: `Lead status updated to ${status.replaceAll("_", " ")}.`,
    data: serializeLead(updatedLead),
  };
}

/**
 * Updates or resets a manual priority override for a lead.
 * Transactional: updates lead and creates an ActivityEvent atomically.
 */
export async function updatePriorityOverrideInDb({
  gymId,
  leadId,
  priority,
}: {
  gymId: string;
  leadId: string;
  priority: Priority | null;
}): Promise<MutationResult> {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, gymId },
    include: { customer: true },
  });

  if (!lead) {
    return {
      success: false,
      error: "Lead not found in this gym workspace.",
    };
  }

  // Avoid duplicate event if already matching
  if (lead.priorityOverride === priority) {
    return {
      success: true,
      message: "Priority override already matches current setting.",
      data: lead,
    };
  }

  let eventType: string;
  let description: string;
  let metadata: Prisma.InputJsonObject;

  if (priority === null) {
    eventType = "PRIORITY_OVERRIDE_RESET";
    description = `Priority override reset to automatic calculation (effective priority: ${lead.calculatedPriority})`;
    metadata = {
      previousOverride: lead.priorityOverride,
      newOverride: null,
      calculatedPriority: lead.calculatedPriority,
    };
  } else if (lead.priorityOverride === null) {
    eventType = "PRIORITY_OVERRIDE_APPLIED";
    description = `Priority override set to ${priority} (was calculated as ${lead.calculatedPriority})`;
    metadata = {
      previousOverride: null,
      newOverride: priority,
      calculatedPriority: lead.calculatedPriority,
    };
  } else {
    eventType = "PRIORITY_OVERRIDE_CHANGED";
    description = `Priority override changed from ${lead.priorityOverride} to ${priority}`;
    metadata = {
      previousOverride: lead.priorityOverride,
      newOverride: priority,
      calculatedPriority: lead.calculatedPriority,
    };
  }

  const [updatedLead] = await prisma.$transaction([
    prisma.lead.update({
      where: { id: lead.id },
      data: { priorityOverride: priority },
      include: {
        customer: true,
        convertedPlan: true,
      },
    }),
    prisma.activityEvent.create({
      data: {
        gymId,
        customerId: lead.customerId,
        leadId: lead.id,
        type: eventType,
        description,
        metadata,
      },
    }),
  ]);

  return {
    success: true,
    message:
      priority === null
        ? "Priority override reset to automatic calculation."
        : `Priority override set to ${priority}.`,
    data: serializeLead(updatedLead),
  };
}

/**
 * Records a membership plan conversion for a lead.
 * Validates membership plan ownership and active state.
 * Transactional: updates lead status, plan, timestamps, notes, and records an ActivityEvent.
 */
export async function recordLeadConversionInDb({
  gymId,
  leadId,
  planId,
  conversionDate,
  notes,
}: {
  gymId: string;
  leadId: string;
  planId: string;
  conversionDate: string | Date;
  notes?: string;
}): Promise<MutationResult> {
  // 1. Resolve lead within gym scope
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, gymId },
    include: { customer: true, convertedPlan: true },
  });

  if (!lead) {
    return {
      success: false,
      error: "Lead not found in this gym workspace.",
    };
  }

  // 2. Validate conversion date
  const parsedDate = new Date(conversionDate);
  if (isNaN(parsedDate.getTime())) {
    return {
      success: false,
      error: "Invalid conversion date provided.",
    };
  }

  // 3. Validate plan: must belong to the same gym and be active
  const plan = await prisma.membershipPlan.findFirst({
    where: {
      id: planId,
      gymId,
      isActive: true,
    },
  });

  if (!plan) {
    return {
      success: false,
      error: "Selected membership plan does not exist, is inactive, or belongs to another gym.",
    };
  }

  // 4. Duplicate request check (idempotency)
  if (
    lead.status === "CONVERTED" &&
    lead.convertedPlanId === plan.id &&
    lead.conversionNotes === (notes?.trim() || null)
  ) {
    return {
      success: true,
      message: "Lead has already been converted to this plan.",
      data: serializeLead(lead),
    };
  }

  const cleanNotes = notes?.trim() || null;

  // 5. Transaction: record conversion and create activity event
  const [updatedLead] = await prisma.$transaction([
    prisma.lead.update({
      where: { id: lead.id },
      data: {
        status: "CONVERTED",
        convertedPlanId: plan.id,
        convertedAt: parsedDate,
        conversionNotes: cleanNotes,
        closedAt: parsedDate,
        followUpRequired: false,
        followUpStatus: "COMPLETED",
      },
      include: {
        customer: true,
        convertedPlan: true,
      },
    }),
    prisma.activityEvent.create({
      data: {
        gymId,
        customerId: lead.customerId,
        leadId: lead.id,
        type: "LEAD_CONVERTED",
        description: `Lead converted to membership plan "${plan.name}"`,
        metadata: {
          previousStatus: lead.status,
          planId: plan.id,
          planName: plan.name,
          price: Number(plan.price),
          currency: plan.currency,
          durationDays: plan.durationDays,
          convertedAt: parsedDate.toISOString(),
          notes: cleanNotes,
        },
      },
    }),
  ]);

  return {
    success: true,
    message: `Lead successfully converted to ${plan.name}.`,
    data: serializeLead(updatedLead),
  };
}

/**
 * Explicit staff action to reopen a Lost or Converted lead.
 * Preserves historical conversion details and activity history.
 */
export async function reopenLeadInDb({
  gymId,
  leadId,
}: {
  gymId: string;
  leadId: string;
}): Promise<MutationResult> {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, gymId },
    include: { customer: true, convertedPlan: true },
  });

  if (!lead) {
    return {
      success: false,
      error: "Lead not found in this gym workspace.",
    };
  }

  if (lead.status !== "LOST" && lead.status !== "CONVERTED") {
    return {
      success: false,
      error: "Only Lost or Converted leads can be reopened.",
    };
  }

  const previousStatus = lead.status;

  const [updatedLead] = await prisma.$transaction([
    prisma.lead.update({
      where: { id: lead.id },
      data: {
        status: "NEW",
        closedAt: null,
      },
      include: {
        customer: true,
        convertedPlan: true,
      },
    }),
    prisma.activityEvent.create({
      data: {
        gymId,
        customerId: lead.customerId,
        leadId: lead.id,
        type: "LEAD_REOPENED",
        description: `Lead reopened (status set to New; previously ${previousStatus.replaceAll(
          "_",
          " "
        )})`,
        metadata: {
          previousStatus,
          newStatus: "NEW",
        },
      },
    }),
  ]);

  return {
    success: true,
    message: "Lead reopened successfully and status reset to New.",
    data: serializeLead(updatedLead),
  };
}

/**
 * Permanently deletes a client and their associated lead, questionnaire answers,
 * enquiry sessions, and trial requests from the active gym workspace.
 * Scoped strictly to gymId to prevent cross-tenant deletions.
 * Atomic transaction cleans up all related records without orphaning data.
 */
export async function deleteLeadAndCustomerInDb({
  gymId,
  leadId,
}: {
  gymId: string;
  leadId: string;
}): Promise<MutationResult> {
  if (!leadId || typeof leadId !== "string" || !leadId.trim()) {
    return {
      success: false,
      error: "Invalid client identifier provided.",
    };
  }

  const trimmedId = leadId.trim();

  // 1. Resolve lead and customer scoped strictly to the current gym workspace
  const lead = await prisma.lead.findFirst({
    where: {
      OR: [{ id: trimmedId }, { customerId: trimmedId }],
      gymId,
    },
    include: {
      customer: true,
      enquirySessions: {
        select: { id: true },
      },
    },
  });

  if (!lead) {
    return {
      success: false,
      error: "Client not found in this gym workspace.",
    };
  }

  const customerId = lead.customerId;
  const customerPhone = lead.customer.phoneE164;
  const sessionIds = lead.enquirySessions.map((s) => s.id);

  // 2. Atomically delete all associated records inside transaction
  await prisma.$transaction(async (tx) => {
    // 2a. Purge inbound & outbound WhatsApp messages to prevent retaining client content or phone numbers (Resolves Devin Review)
    await tx.inboundWhatsAppMessage.deleteMany({
      where: {
        gymId,
        senderPhoneE164: customerPhone,
      },
    });

    await tx.outboundWhatsAppMessage.deleteMany({
      where: {
        gymId,
        recipientPhoneE164: customerPhone,
      },
    });

    await tx.webhookEvent.deleteMany({
      where: {
        gymId,
        phoneE164: customerPhone,
      },
    });

    // 2b. Remove questionnaire answers & recommendations for this client's sessions
    if (sessionIds.length > 0) {
      await tx.answerHistory.deleteMany({
        where: { sessionId: { in: sessionIds } },
      });

      await tx.recommendationSnapshot.deleteMany({
        where: { sessionId: { in: sessionIds } },
      });
    }

    // 2c. Remove any trial requests
    await tx.trialRequest.deleteMany({
      where: {
        OR: [{ customerId }, { leadId: lead.id }],
      },
    });

    // 2c2. Remove any follow-ups
    await tx.followUp.deleteMany({
      where: {
        OR: [{ customerId }, { leadId: lead.id }],
      },
    });

    // 2d. Remove enquiry sessions
    await tx.enquirySession.deleteMany({
      where: {
        OR: [{ customerId }, { leadId: lead.id }],
      },
    });

    // 2e. Remove activity events directly linked to this customer or lead
    await tx.activityEvent.deleteMany({
      where: {
        gymId,
        OR: [{ customerId }, { leadId: lead.id }],
      },
    });

    // 2f. Scrub/remove any BotSailor integration events holding this client's phoneE164 in metadata
    const remainingBotSailorEvents = await tx.activityEvent.findMany({
      where: {
        gymId,
        type: { startsWith: "BOTSAILOR_" },
      },
      select: { id: true, metadata: true },
    });

    for (const ev of remainingBotSailorEvents) {
      const meta = (ev.metadata || {}) as Record<string, unknown>;
      if (meta.phoneE164 === customerPhone || meta.customerPhone === customerPhone) {
        await tx.activityEvent.delete({
          where: { id: ev.id },
        });
      }
    }

    // 2g. Remove the lead
    await tx.lead.delete({
      where: { id: lead.id },
    });

    // 2h. Remove the customer record (frees up phoneE164 for clean future re-submissions)
    await tx.customer.delete({
      where: { id: customerId },
    });

    // 2i. Record clean audit event with personal information scrubbed
    await tx.activityEvent.create({
      data: {
        gymId,
        type: "CLIENT_DELETED",
        description: "Client permanently deleted by staff",
        metadata: {
          action: "CLIENT_DELETED",
          deletedLeadId: lead.id,
          timestamp: new Date().toISOString(),
        },
      },
    });
  });

  return {
    success: true,
    message: "Client deleted successfully.",
  };
}

/**
 * Creates or schedules a follow-up for a lead.
 */
export async function createFollowUpInDb({
  gymId,
  leadId,
  scheduledAt,
  notes,
  staffAccountId,
}: {
  gymId: string;
  leadId: string;
  scheduledAt?: Date | string | null;
  notes?: string | null;
  staffAccountId?: string | null;
}): Promise<MutationResult<FollowUpSummaryDto>> {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, gymId },
    include: { customer: true },
  });

  if (!lead) {
    return {
      success: false,
      error: "Lead not found in this gym workspace.",
    };
  }

  const followUp = await prisma.$transaction(async (tx) => {
    return createManualFollowUpInTx({
      tx,
      input: {
        gymId,
        leadId,
        customerId: lead.customerId,
        scheduledAt,
        notes,
        createdById: staffAccountId,
        isAutomatic: false,
      },
    });
  });

  return {
    success: true,
    message: "Follow-up created successfully.",
    data: serializeFollowUp(followUp),
  };
}

/**
 * Marks a lead's follow-up task completed.
 */
export async function completeFollowUpInDb({
  gymId,
  leadId,
  followUpId,
  notes,
  staffAccountId,
}: {
  gymId: string;
  leadId: string;
  followUpId?: string | null;
  notes?: string | null;
  staffAccountId?: string | null;
}): Promise<MutationResult<FollowUpSummaryDto | null>> {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, gymId },
  });

  if (!lead) {
    return {
      success: false,
      error: "Lead not found in this gym workspace.",
    };
  }

  const completed = await prisma.$transaction(async (tx) => {
    return completeFollowUpInTx({
      tx,
      input: {
        gymId,
        leadId,
        followUpId: followUpId || "",
        completedById: staffAccountId,
        notes,
      },
    });
  });

  if (!completed) {
    return {
      success: false,
      error: "No pending follow-up found to complete.",
    };
  }

  return {
    success: true,
    message: "Follow-up completed successfully.",
    data: serializeFollowUp(completed),
  };
}

/**
 * Updates a follow-up's scheduled date or notes.
 */
export async function updateFollowUpInDb({
  gymId,
  leadId,
  followUpId,
  scheduledAt,
  notes,
}: {
  gymId: string;
  leadId: string;
  followUpId: string;
  scheduledAt?: Date | string | null;
  notes?: string | null;
}): Promise<MutationResult<FollowUpSummaryDto | null>> {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, gymId },
  });

  if (!lead) {
    return {
      success: false,
      error: "Lead not found in this gym workspace.",
    };
  }

  const updated = await prisma.$transaction(async (tx) => {
    return updateFollowUpInTx({
      tx,
      input: {
        gymId,
        leadId,
        followUpId,
        scheduledAt,
        notes,
      },
    });
  });

  if (!updated) {
    return {
      success: false,
      error: "Follow-up not found in this gym workspace.",
    };
  }

  return {
    success: true,
    message: "Follow-up updated successfully.",
    data: serializeFollowUp(updated),
  };
}
