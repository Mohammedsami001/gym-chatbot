import "dotenv/config";
import assert from "node:assert/strict";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();

import { prisma } from "../src/lib/prisma";
import {
  findLeadForGym,
  listLeadsForGym,
  listMembershipPlansForGym,
} from "../src/lib/gym-data";

async function main() {
  const gyms = await prisma.gym.findMany({
    orderBy: { slug: "asc" },
  });

  assert.ok(
    gyms.length >= 2,
    "Expected at least two gyms to exist in database.",
  );

  for (const gym of gyms) {
    const leads = await listLeadsForGym(gym.id);
    const plans = await listMembershipPlansForGym(gym.id);

    assert.ok(
      leads.every((lead) => lead.gymId === gym.id),
      `Lead isolation failed for ${gym.slug}`,
    );

    assert.ok(
      plans.every((plan) => plan.gymId === gym.id),
      `Plan isolation failed for ${gym.slug}`,
    );

    console.log(
      `${gym.slug}: ${leads.length} leads, ${plans.length} active plans`,
    );
  }

  const gymA = gyms[0];
  const gymB = gyms[1];

  let gymBLead = await prisma.lead.findFirst({
    where: { gymId: gymB.id },
  });

  if (!gymBLead) {
    const customerB = await prisma.customer.upsert({
      where: { gymId_phoneE164: { gymId: gymB.id, phoneE164: "+919999900099" } },
      update: {},
      create: { gymId: gymB.id, phoneE164: "+919999900099", name: "Tenant Test Customer" },
    });
    gymBLead = await prisma.lead.upsert({
      where: { customerId: customerB.id },
      update: {},
      create: { gymId: gymB.id, customerId: customerB.id, status: "NEW", calculatedPriority: "LOW" },
    });
  }

  const crossGymLead = await findLeadForGym(
    gymA.id,
    gymBLead.id,
  );

  assert.equal(
    crossGymLead,
    null,
    `${gymA.name} must not retrieve a ${gymB.name} lead through the scoped query.`,
  );

  console.log("PASS: gym-scoped reads return only the requested gym's records.");
  console.log("PASS: cross-gym lead lookup is blocked by query scoping.");
}

main()
  .catch((error) => {
    console.error("Tenant isolation test failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
