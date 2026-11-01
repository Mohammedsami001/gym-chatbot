import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { normalizePhoneE164 } from "./phone";
import type { ResolvedCustomerAndLead } from "./types";
import { validateCustomerName } from "./question-flow";

/**
 * Resolves or creates a Customer and primary Lead scoped strictly to the given gym.
 * Handles deduplication and atomic reopening of Lost/Converted leads.
 */
export async function resolveCustomerAndLead(
  gymId: string,
  rawPhone: string,
  txOrPrisma: Prisma.TransactionClient | typeof prisma = prisma
): Promise<ResolvedCustomerAndLead> {
  const phoneE164 = normalizePhoneE164(rawPhone);

  // 1. Resolve or create Customer record for this gym and phone
  const customer = await txOrPrisma.customer.upsert({
    where: {
      gymId_phoneE164: {
        gymId,
        phoneE164,
      },
    },
    update: {},
    create: {
      gymId,
      phoneE164,
    },
  });

  // Sanitize previously stored invalid greeting/placeholder names (e.g. "Hi", "test")
  if (customer.name && !validateCustomerName(customer.name).isValid) {
    await txOrPrisma.customer.update({
      where: { id: customer.id },
      data: { name: null },
    });
    customer.name = null;
  }

  // 2. Resolve primary Lead for this customer
  let lead = await txOrPrisma.lead.findUnique({
    where: { customerId: customer.id },
  });

  let isNewLead = false;
  let isReopenedLead = false;

  if (!lead) {
    // Create new primary lead
    lead = await txOrPrisma.lead.create({
      data: {
        gymId,
        customerId: customer.id,
        status: "NEW",
        calculatedPriority: "MEDIUM",
      },
    });

    await txOrPrisma.activityEvent.create({
      data: {
        gymId,
        customerId: customer.id,
        leadId: lead.id,
        type: "LEAD_CREATED",
        description: "New lead created from inbound WhatsApp enquiry",
        metadata: {
          source: "WHATSAPP_CHATBOT",
          phoneE164,
        },
      },
    });

    isNewLead = true;
  } else if (lead.status === "LOST" || lead.status === "CONVERTED") {
    // Returning customer whose previous enquiry was completed or lost:
    // Reopen lead as NEW while preserving historical conversions/notes
    const prevStatus = lead.status;
    lead = await txOrPrisma.lead.update({
      where: { id: lead.id },
      data: {
        status: "NEW",
        closedAt: null,
      },
    });

    await txOrPrisma.activityEvent.create({
      data: {
        gymId,
        customerId: customer.id,
        leadId: lead.id,
        type: "LEAD_REOPENED",
        description: `Lead reopened via WhatsApp enquiry (previously ${prevStatus.replaceAll(
          "_",
          " "
        )})`,
        metadata: {
          previousStatus: prevStatus,
          newStatus: "NEW",
          source: "WHATSAPP_CHATBOT",
        },
      },
    });

    isReopenedLead = true;
  }

  return {
    customer,
    lead,
    isNewLead,
    isReopenedLead,
  };
}
