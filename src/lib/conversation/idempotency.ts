import { prisma } from "@/lib/prisma";
import type { Prisma, InboundWhatsAppMessage } from "@/generated/prisma/client";
import { STALE_WEBHOOK_LOCK_MS } from "@/config/webhook";
import { isWebhookUniqueConstraintError } from "@/repo/webhook-repo";
import { sanitizeErrorMessage } from "@/service/webhooks/fingerprint";
import type { ConversationEngineResult } from "./types";

/**
 * Ensures an active WhatsAppIntegration record exists for the gym.
 * Reuses existing integration or creates a local default integration for simulation.
 */
export async function getOrCreateDefaultIntegration(
  gymId: string,
  txOrPrisma: Prisma.TransactionClient | typeof prisma = prisma
) {
  let integration = await txOrPrisma.whatsAppIntegration.findFirst({
    where: { gymId },
  });

  if (!integration) {
    integration = await txOrPrisma.whatsAppIntegration.create({
      data: {
        gymId,
        phoneNumberId: `simulated_${gymId}`,
        displayPhoneNumber: "+15550000000",
        isActive: true,
      },
    });
  }

  return integration;
}

export interface InboundCheckResult {
  isDuplicate: boolean;
  messageRecord?: InboundWhatsAppMessage;
  cachedResult?: ConversationEngineResult;
}

/**
 * Checks if an inbound message has already been processed or is currently in-flight.
 * Guarantees duplicate delivery protection and idempotency.
 */
export async function checkAndRecordInboundMessage(params: {
  gymId: string;
  senderPhoneE164: string;
  inboundText: string;
  providerMessageId?: string;
  providerTimestamp?: Date | string;
  integrationId?: string;
  txOrPrisma?: Prisma.TransactionClient | typeof prisma;
}): Promise<InboundCheckResult> {
  const {
    gymId,
    senderPhoneE164,
    inboundText,
    providerMessageId,
    providerTimestamp,
    integrationId,
    txOrPrisma = prisma,
  } = params;

  const integration = integrationId
    ? await txOrPrisma.whatsAppIntegration.findUniqueOrThrow({
        where: { id: integrationId },
      })
    : await getOrCreateDefaultIntegration(gymId, txOrPrisma);
  const msgId =
    providerMessageId ||
    `sim_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  const now = new Date();
  const staleCutoff = new Date(now.getTime() - STALE_WEBHOOK_LOCK_MS);

  const handleExisting = async (
    existing: InboundWhatsAppMessage
  ): Promise<InboundCheckResult> => {
    if (existing.status === "PROCESSED" && existing.payload) {
      const payloadObj = existing.payload as Record<string, unknown>;
      const cached = payloadObj.cachedResult as ConversationEngineResult | undefined;
      if (cached) {
        return {
          isDuplicate: true,
          cachedResult: {
            ...cached,
            isIdempotentReplay: true,
          },
        };
      }
    }

    const isFreshProcessing =
      existing.status === "PROCESSING" &&
      (existing.lockedAt ?? existing.receivedAt).getTime() >= staleCutoff.getTime();

    if (isFreshProcessing) {
      return {
        isDuplicate: true,
        cachedResult: {
          success: true,
          messages: [
            {
              text: "Your message is currently being processed. Please wait a moment.",
            },
          ],
          customerId: "",
          leadId: "",
          leadStatus: "NEW",
          calculatedPriority: "MEDIUM",
          sessionId: "",
          sessionStatus: "ACTIVE",
          currentQuestionKey: null,
          isCompleted: false,
          isIdempotentReplay: true,
        },
      };
    }

    // Reclaim FAILED, RECEIVED, or stale PROCESSING record atomically
    const reclaimed = await txOrPrisma.inboundWhatsAppMessage.updateMany({
      where: {
        id: existing.id,
        status: existing.status,
      },
      data: {
        status: "PROCESSING",
        lockedAt: now,
        attemptCount: { increment: 1 },
        errorMessage: null,
      },
    });

    if (reclaimed.count !== 1) {
      return {
        isDuplicate: true,
        cachedResult: {
          success: true,
          messages: [
            {
              text: "Your message is currently being processed. Please wait a moment.",
            },
          ],
          customerId: "",
          leadId: "",
          leadStatus: "NEW",
          calculatedPriority: "MEDIUM",
          sessionId: "",
          sessionStatus: "ACTIVE",
          currentQuestionKey: null,
          isCompleted: false,
          isIdempotentReplay: true,
        },
      };
    }

    const updatedRecord = await txOrPrisma.inboundWhatsAppMessage.findUniqueOrThrow({
      where: { id: existing.id },
    });

    return {
      isDuplicate: false,
      messageRecord: updatedRecord,
    };
  };

  // 1. Check if message already exists
  const existing = await txOrPrisma.inboundWhatsAppMessage.findUnique({
    where: {
      integrationId_providerMessageId: {
        integrationId: integration.id,
        providerMessageId: msgId,
      },
    },
  });

  if (existing) {
    return handleExisting(existing);
  }

  // 2. Register new incoming message in PROCESSING state with atomic P2002 race handling
  try {
    const created = await txOrPrisma.inboundWhatsAppMessage.create({
      data: {
        gymId,
        integrationId: integration.id,
        providerMessageId: msgId,
        senderPhoneE164,
        providerTimestamp: providerTimestamp ? new Date(providerTimestamp) : new Date(),
        status: "PROCESSING",
        lockedAt: now,
        attemptCount: 1,
        payload: {
          inboundText,
        },
      },
    });

    return {
      isDuplicate: false,
      messageRecord: created,
    };
  } catch (err) {
    if (isWebhookUniqueConstraintError(err)) {
      const raced = await txOrPrisma.inboundWhatsAppMessage.findUnique({
        where: {
          integrationId_providerMessageId: {
            integrationId: integration.id,
            providerMessageId: msgId,
          },
        },
      });
      if (raced) {
        return handleExisting(raced);
      }
    }
    throw err;
  }
}

/**
 * Marks an inbound message as PROCESSED and caches the outbound response for idempotent replays.
 */
export async function markInboundMessageProcessed(params: {
  messageRecordId: string;
  result: ConversationEngineResult;
  txOrPrisma?: Prisma.TransactionClient | typeof prisma;
}): Promise<void> {
  const { messageRecordId, result, txOrPrisma = prisma } = params;

  await txOrPrisma.inboundWhatsAppMessage.update({
    where: { id: messageRecordId },
    data: {
      status: "PROCESSED",
      lockedAt: null,
      errorMessage: null,
      processedAt: new Date(),
      payload: {
        cachedResult: result as unknown as Prisma.InputJsonValue,
      },
    },
  });
}

/**
 * Marks an inbound message as FAILED.
 */
export async function markInboundMessageFailed(params: {
  messageRecordId: string;
  error: string;
  txOrPrisma?: Prisma.TransactionClient | typeof prisma;
}): Promise<void> {
  const { messageRecordId, error, txOrPrisma = prisma } = params;

  await txOrPrisma.inboundWhatsAppMessage.update({
    where: { id: messageRecordId },
    data: {
      status: "FAILED",
      lockedAt: null,
      errorMessage: sanitizeErrorMessage(error),
    },
  });
}
