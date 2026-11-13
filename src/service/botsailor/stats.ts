import { prisma } from "@/lib/prisma";
import type { BotSailorIntegrationStats, BotSailorRecentEvent } from "@/lib/botsailor/types";

function formatTimeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/**
 * Aggregates integration metrics and recent event feed for the Dashboard Settings area.
 */
export async function getBotSailorIntegrationStats(
  gymId: string
): Promise<BotSailorIntegrationStats> {
  const integration = await prisma.botSailorIntegration.findUnique({
    where: { gymId },
    include: { gym: { select: { slug: true } } },
  });

  const isConfigured = Boolean(
    (integration && integration.status === "CONNECTED") || process.env.BOTSAILOR_WEBHOOK_SECRET
  );
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://gym-chatbot-rho.vercel.app";
  const webhookUrl = integration?.gym.slug
    ? `${baseUrl}/api/webhook/botsailor?gym=${integration.gym.slug}`
    : `${baseUrl}/api/webhook/botsailor`;

  const events = await prisma.activityEvent.findMany({
    where: {
      gymId,
      type: { startsWith: "BOTSAILOR_" },
    },
    orderBy: { createdAt: "desc" },
    take: 10,
    include: {
      customer: {
        select: { name: true, phoneE164: true },
      },
    },
  });

  const [totalSuccess, totalSkipped, totalFailed] = await Promise.all([
    prisma.activityEvent.count({
      where: {
        gymId,
        type: {
          in: [
            "BOTSAILOR_LEAD_CREATED",
            "BOTSAILOR_LEAD_UPDATED",
            "BOTSAILOR_MESSAGE_RECEIVED",
            "BOTSAILOR_BUTTON_CLICKED",
            "BOTSAILOR_MENU_SELECTED",
            "BOTSAILOR_QUESTIONNAIRE_COMPLETED",
            "BOTSAILOR_TRIAL_REQUESTED",
          ],
        },
      },
    }),
    prisma.activityEvent.count({
      where: {
        gymId,
        type: {
          in: ["BOTSAILOR_WEBHOOK_SKIPPED", "BOTSAILOR_UNKNOWN_EVENT"],
        },
      },
    }),
    prisma.activityEvent.count({
      where: {
        gymId,
        type: "BOTSAILOR_WEBHOOK_FAILED",
      },
    }),
  ]);

  const lastSuccessEvent = events.find(
    (e) =>
      e.type === "BOTSAILOR_LEAD_CREATED" ||
      e.type === "BOTSAILOR_LEAD_UPDATED" ||
      e.type === "BOTSAILOR_MESSAGE_RECEIVED" ||
      e.type === "BOTSAILOR_BUTTON_CLICKED" ||
      e.type === "BOTSAILOR_MENU_SELECTED" ||
      e.type === "BOTSAILOR_QUESTIONNAIRE_COMPLETED" ||
      e.type === "BOTSAILOR_TRIAL_REQUESTED"
  );
  const lastReceivedEvent = events[0];

  const recentEvents: BotSailorRecentEvent[] = events.map((event) => {
    let status: "SUCCESS" | "SKIPPED" | "FAILED" = "SUCCESS";
    if (event.type === "BOTSAILOR_WEBHOOK_SKIPPED" || event.type === "BOTSAILOR_UNKNOWN_EVENT") {
      status = "SKIPPED";
    } else if (event.type === "BOTSAILOR_WEBHOOK_FAILED") {
      status = "FAILED";
    }

    const meta = event.metadata as Record<string, unknown> | null;
    const phone = (meta?.phoneE164 as string) || event.customer?.phoneE164;
    const name = event.customer?.name || (meta?.customerName as string) || undefined;

    return {
      id: event.id,
      type: event.type,
      status,
      description: event.description,
      phoneE164: phone,
      customerName: name,
      createdAt: event.createdAt.toISOString(),
      timeAgo: formatTimeAgo(event.createdAt),
    };
  });

  return {
    isConfigured,
    webhookUrl,
    status: integration?.status,
    phoneE164: integration?.phoneE164,
    wabaId: integration?.wabaId,
    tokenPrefix: integration?.webhookTokenPrefix,
    verifiedAt: integration?.verifiedAt ? integration.verifiedAt.toISOString() : null,
    metaAuthorizedAt: integration?.metaAuthorizedAt
      ? integration.metaAuthorizedAt.toISOString()
      : null,
    adminNotes: integration?.adminNotes,
    totalSubmissions: totalSuccess + totalSkipped + totalFailed,
    totalSuccess,
    totalSkipped,
    totalFailed,
    lastSuccessAt: lastSuccessEvent ? formatTimeAgo(lastSuccessEvent.createdAt) : null,
    lastReceivedAt: lastReceivedEvent ? formatTimeAgo(lastReceivedEvent.createdAt) : null,
    recentEvents,
  };
}
