import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { syncCustomerWithActivityDetails } from "../src/lib/botsailor/activity-matcher";
import { invalidateTenantCache } from "../src/lib/cache/tenant-cache";

/**
 * Idempotent CLI backfill utility to reconcile historical BotSailor activity
 * timelines with Customer, Lead, EnquirySession, AnswerHistory, and TrialRequest
 * rows without mutating database state during GET page renders.
 *
 * Usage:
 *   npx tsx scripts/backfill-activity-sync.ts [--gym=<slug>] [--limit=100]
 */
async function main() {
  const args = process.argv.slice(2);
  const gymFlag = args.find((a) => a.startsWith("--gym="))?.slice(6);
  const limitFlag = args.find((a) => a.startsWith("--limit="))?.slice(8);
  const limit = limitFlag ? Math.max(1, Math.min(1000, parseInt(limitFlag, 10) || 200)) : 200;

  const targetGyms = gymFlag
    ? await prisma.gym.findMany({
        where: { OR: [{ slug: gymFlag }, { id: gymFlag }], status: "ACTIVE" },
        select: { id: true, slug: true, name: true },
      })
    : await prisma.gym.findMany({
        where: { status: "ACTIVE" },
        select: { id: true, slug: true, name: true },
      });

  if (targetGyms.length === 0) {
    console.log("[backfill-activity-sync] No matching active gyms found.");
    return;
  }

  let processedLeads = 0;

  for (const gym of targetGyms) {
    const leads = await prisma.lead.findMany({
      where: {
        gymId: gym.id,
        activities: { some: {} },
      },
      take: limit,
      orderBy: { updatedAt: "desc" },
      include: {
        customer: true,
        enquirySessions: {
          orderBy: { startedAt: "desc" },
          take: 1,
          include: {
            answers: { where: { isCurrent: true } },
          },
        },
        activities: {
          orderBy: { createdAt: "desc" },
          take: 50,
        },
      },
    });

    for (const lead of leads) {
      if (!lead.customer || lead.activities.length === 0) continue;
      await syncCustomerWithActivityDetails(
        lead.customer,
        lead.activities,
        gym.id,
        lead.enquirySessions[0] ?? null,
        lead
      );
      processedLeads++;
    }

    invalidateTenantCache(gym.id);
    console.log(
      `[backfill-activity-sync] Synced ${leads.length} lead(s) for gym '${gym.slug}' (${gym.name}).`
    );
  }

  console.log(`[backfill-activity-sync] Done. Total leads processed: ${processedLeads}.`);
}

main()
  .catch((err) => {
    console.error("[backfill-activity-sync] Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

