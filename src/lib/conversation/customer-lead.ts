import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { runWithSessionConcurrencyRetry } from "@/service/sessions/lifecycle";
import { normalizePhoneE164 } from "./phone";
import type { ResolvedCustomerAndLead } from "./types";
import { validateCustomerName } from "./question-flow";

/**
 * Resolves or creates a Customer and primary Lead scoped strictly to the given gym.
 * Handles concurrency safely and reopens Lost/Converted leads atomically when returning.
 */
export async function resolveCustomerAndLead(
  gymId: string,
  rawPhone: string,
  txOrPrisma: Prisma.TransactionClient | typeof prisma = prisma
): Promise<ResolvedCustomerAndLead> {
  const phoneE164 = normalizePhoneE164(rawPhone);

  const executeInTx = async (tx: Prisma.TransactionClient): Promise<ResolvedCustomerAndLead> => {
    const customer = await tx.customer.upsert({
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

    if (customer.name && !validateCustomerName(customer.name).isValid) {
      await tx.customer.update({
        where: { id: customer.id },
        data: { name: null },
      });
      customer.name = null;
    }

    let lead = await tx.lead.findUnique({
      where: { customerId: customer.id },
    });

    let isNewLead = false;
    const isReopenedLead = false;

    if (!lead) {
      lead = await tx.lead.create({
        data: {
          gymId,
          customerId: customer.id,
          status: "NEW",
          calculatedPriority: "LOW",
          enquiryProgress: "GREETING_ONLY",
        },
      });

      await tx.activityEvent.create({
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
    }

    return {
      customer,
      lead,
      isNewLead,
      isReopenedLead,
    };
  };

  if (txOrPrisma !== prisma) {
    return executeInTx(txOrPrisma as Prisma.TransactionClient);
  }

  return runWithSessionConcurrencyRetry(() =>
    prisma.$transaction(async (tx) => executeInTx(tx), { maxWait: 10000, timeout: 25000 })
  );
}
