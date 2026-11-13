import "dotenv/config";
import crypto from "node:crypto";
import { prisma } from "../src/lib/prisma";

export function generateWebhookToken(): { rawToken: string; tokenHash: string; prefix: string } {
  const rawToken = `whsec_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const prefix = rawToken.slice(0, 10);
  return { rawToken, tokenHash, prefix };
}

export function hashWebhookToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

async function main() {
  console.log("=== Backfill SaaS Multi-Tenant Integration Baseline ===");

  const gyms = await prisma.gym.findMany({
    include: {
      botSailorIntegration: true,
      accounts: true,
    },
  });

  console.log(`Found ${gyms.length} gym(s) in database.`);

  for (const gym of gyms) {
    console.log(`\nProcessing gym: ${gym.name} (${gym.slug})`);

    // 1. Ensure BotSailorIntegration exists
    if (!gym.botSailorIntegration) {
      const isLegacyPrimary = gym.slug === "fitnessclub-test-gym";
      const { rawToken, tokenHash, prefix } = generateWebhookToken();

      const integration = await prisma.botSailorIntegration.create({
        data: {
          gymId: gym.id,
          status: isLegacyPrimary ? "CONNECTED" : "REQUESTED",
          webhookTokenHash: tokenHash,
          webhookTokenPrefix: prefix,
          verifiedAt: isLegacyPrimary ? new Date() : null,
          adminNotes: isLegacyPrimary
            ? "Backfilled primary legacy integration for fitnessclub-test-gym"
            : "Initial integration record created during SaaS migration",
        },
      });

      console.log(`  ✓ Created BotSailorIntegration (Status: ${integration.status}, Prefix: ${prefix})`);
      if (isLegacyPrimary) {
        console.log(`  ✓ Generated Raw Token for ${gym.slug}: ${rawToken}`);
      }
    } else {
      console.log(`  - BotSailorIntegration already exists (Status: ${gym.botSailorIntegration.status})`);
    }

    // 2. Ensure accounts have role OWNER if not set
    for (const acc of gym.accounts) {
      if (acc.role !== "OWNER") {
        await prisma.gymAccount.update({
          where: { id: acc.id },
          data: { role: "OWNER" },
        });
        console.log(`  ✓ Updated account ${acc.email} to role OWNER`);
      }
    }
  }

  console.log("\n✓ SaaS Multi-Tenant Integration backfill complete.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Backfill failed:", err);
    process.exit(1);
  });

