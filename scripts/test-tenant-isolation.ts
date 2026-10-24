
import "dotenv/config";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma";
import {
  findLeadForGym,
  listLeadsForGym,
  listMembershipPlansForGym,
} from "../src/lib/gym-data";

async function main() {
  const gyms = await prisma.gym.findMany({
    where: {
      slug: {
        in: ["apex-fitness", "pulse-gym", "urban-strength"],
      },
    },
    orderBy: { slug: "asc" },
  });

  assert.equal(
    gyms.length,
    3,
    "Expected all three seeded demo gyms to exist.",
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

  const apex = gyms.find((gym) => gym.slug === "apex-fitness")!;
  const pulse = gyms.find((gym) => gym.slug === "pulse-gym")!;

  const pulseLead = await prisma.lead.findFirst({
    where: { gymId: pulse.id },
  });

  assert.ok(pulseLead, "Expected Pulse Gym to have a demo lead.");

  const crossGymLead = await findLeadForGym(
    apex.id,
    pulseLead.id,
  );

  assert.equal(
    crossGymLead,
    null,
    "Apex Fitness must not retrieve a Pulse Gym lead through the scoped query.",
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