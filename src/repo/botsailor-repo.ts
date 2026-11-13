import { prisma } from "@/lib/prisma";
import type { BotSailorIntegrationStatus } from "@/types";

/**
 * Looks up a BotSailorIntegration by the SHA-256 hash of its webhook token.
 * Constant-time hash comparison protects against token exposure.
 */
export async function findBotSailorIntegrationByTokenHash(webhookTokenHash: string) {
  return prisma.botSailorIntegration.findUnique({
    where: { webhookTokenHash },
    include: { gym: true },
  });
}

/**
 * Looks up a BotSailorIntegration by gymId.
 */
export async function findBotSailorIntegrationByGymId(gymId: string) {
  return prisma.botSailorIntegration.findUnique({
    where: { gymId },
    include: { gym: true },
  });
}

/**
 * Looks up a BotSailorIntegration by gym slug.
 */
export async function findBotSailorIntegrationByGymSlug(slug: string) {
  return prisma.botSailorIntegration.findFirst({
    where: { gym: { slug } },
    include: { gym: true },
  });
}

/**
 * Updates the integration status and timestamps for a gym's BotSailor setup.
 */
export async function updateBotSailorIntegration(params: {
  gymId: string;
  status?: BotSailorIntegrationStatus;
  phoneE164?: string | null;
  displayPhoneNumber?: string | null;
  metaPortfolioId?: string | null;
  wabaId?: string | null;
  botId?: string | null;
  metaAuthorizedAt?: Date | null;
  verifiedAt?: Date | null;
  adminNotes?: string | null;
}) {
  const { gymId, ...data } = params;
  return prisma.botSailorIntegration.update({
    where: { gymId },
    data,
    include: { gym: true },
  });
}

/**
 * Updates the webhook token hash and prefix for a gym's integration.
 */
export async function updateBotSailorWebhookToken(
  gymId: string,
  webhookTokenHash: string,
  webhookTokenPrefix: string
) {
  return prisma.botSailorIntegration.update({
    where: { gymId },
    data: {
      webhookTokenHash,
      webhookTokenPrefix,
    },
  });
}

/**
 * Updates the last successful webhook timestamp.
 */
export async function touchBotSailorLastWebhook(integrationId: string) {
  return prisma.botSailorIntegration.update({
    where: { id: integrationId },
    data: { lastWebhookAt: new Date() },
  });
}
