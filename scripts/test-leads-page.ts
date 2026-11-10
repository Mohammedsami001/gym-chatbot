import "dotenv/config";
import assert from "node:assert/strict";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();

import { prisma } from "../src/lib/prisma";
import {
  getGymBySlug,
  getLeadMetricsForGym,
  listLeadsForGym,
  findLeadForGym,
  extractFitnessGoal,
} from "../src/lib/gym-data";

async function main() {
  console.log("Starting Leads page test suite...");

  // 1. Gym lookup
  const apex = await getGymBySlug("apex-fitness");
  assert.ok(apex, "Apex Fitness must exist in database.");
  assert.equal(apex.status, "ACTIVE", "Apex Fitness must be ACTIVE.");

  const pulse = await getGymBySlug("pulse-gym");
  assert.ok(pulse, "Pulse Gym must exist in database.");

  // 2. Metrics computation
  const metrics = await getLeadMetricsForGym(apex.id);
  console.log("Apex Fitness metrics:", metrics);

  assert.equal(metrics.totalLeads, 3, "Apex Fitness should have 3 total leads.");
  assert.equal(metrics.activeLeads, 3, "All 3 seeded demo leads are active (NEW, INTERESTED, TRIAL_BOOKED).");
  assert.equal(metrics.highPriorityLeads, 2, "2 leads have HIGH calculatedPriority without override.");
  assert.equal(metrics.pendingTrials, 1, "Rohan Patel has 1 PENDING trial request.");

  // 3. Leads listing & scoping
  const leads = await listLeadsForGym(apex.id);
  assert.equal(leads.length, 3, "Expected exactly 3 leads for Apex Fitness.");
  assert.ok(
    leads.every((lead) => lead.gymId === apex.id),
    "All returned leads must belong strictly to Apex Fitness."
  );

  // Check ordering (updatedAt desc)
  for (let i = 0; i < leads.length - 1; i++) {
    assert.ok(
      leads[i].updatedAt.getTime() >= leads[i + 1].updatedAt.getTime(),
      "Leads must be sorted by updatedAt in descending order."
    );
  }

  // 4. Fitness goal extraction
  const emptyGoal = extractFitnessGoal(null);
  assert.equal(emptyGoal, "Not provided", "Null session should return 'Not provided'.");

  const goalFromAnswers = extractFitnessGoal({
    answers: [
      { questionKey: "fitness_goal", value: "Muscle Gain" },
    ],
  });
  assert.equal(goalFromAnswers, "Muscle Gain", "Should extract fitness goal correctly.");

  const goalFromObject = extractFitnessGoal({
    answers: [
      { questionKey: "goal", value: { goal: "Fat Loss" } },
    ],
  });
  assert.equal(goalFromObject, "Fat Loss", "Should extract goal from nested object.");

  // 5. Effective priority logic
  const leadWithoutOverride = leads[0];
  const effective1 = leadWithoutOverride.priorityOverride ?? leadWithoutOverride.calculatedPriority;
  assert.equal(effective1, leadWithoutOverride.calculatedPriority);

  // 6. Cross-tenant isolation verification
  const pulseLeads = await listLeadsForGym(pulse.id);
  assert.ok(pulseLeads.length > 0, "Pulse Gym should have demo leads.");
  const pulseLeadId = pulseLeads[0].id;

  const crossTenantAttempt = await findLeadForGym(apex.id, pulseLeadId);
  assert.equal(
    crossTenantAttempt,
    null,
    "Attempting to query Pulse Gym's lead using Apex's gymId MUST return null."
  );

  const reverseCrossTenantAttempt = await findLeadForGym(pulse.id, leads[0].id);
  assert.equal(
    reverseCrossTenantAttempt,
    null,
    "Attempting to query Apex's lead using Pulse's gymId MUST return null."
  );

  console.log("PASS: Lead metrics match database records.");
  console.log("PASS: Gym-scoped leads query enforces tenant isolation.");
  console.log("PASS: Fitness goal extraction handles present and missing data.");
  console.log("PASS: Cross-tenant lead lookup blocked in both directions.");
}

main()
  .catch((err) => {
    console.error("Leads test suite failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
