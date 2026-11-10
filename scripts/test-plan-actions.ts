import "dotenv/config";
import assert from "node:assert/strict";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();

import { prisma } from "../src/lib/prisma";
import {
  getGymBySlug,
  listMembershipPlansForGym,
  listAllMembershipPlansForGym,
  findMembershipPlanForGym,
} from "../src/lib/gym-data";
import {
  createMembershipPlanInDb,
  updateMembershipPlanInDb,
  toggleMembershipPlanStatusInDb,
} from "../src/lib/plan-mutations";

async function main() {
  console.log("Starting Membership Plans Management test suite...\n");

  // 1. Resolve gyms
  const apex = await getGymBySlug("apex-fitness");
  const pulse = await getGymBySlug("pulse-gym");
  assert.ok(apex, "Apex Fitness must exist.");
  assert.ok(pulse, "Pulse Gym must exist.");

  const createdPlanIds: string[] = [];
  const createdActivityIds: string[] = [];

  try {
    // =========================================================================
    // SECTION 1: Tenant Scoping & Isolation Tests
    // =========================================================================
    console.log("--- Section 1: Tenant Scoping & Isolation Tests ---");

    // 1.1 List all plans for Apex
    const apexAllPlans = await listAllMembershipPlansForGym(apex.id);
    assert.ok(apexAllPlans.length >= 3, "Apex must have at least 3 seeded plans.");
    assert.ok(
      apexAllPlans.every((p) => p.gymId === apex.id),
      "All plans returned by listAllMembershipPlansForGym must belong strictly to Apex."
    );

    // 1.2 Pick a plan from Pulse Gym
    const pulsePlan = await prisma.membershipPlan.findFirstOrThrow({
      where: { gymId: pulse.id },
    });

    // 1.3 Cross-gym plan lookup must return null
    const crossLookup = await findMembershipPlanForGym(apex.id, pulsePlan.id);
    assert.equal(
      crossLookup,
      null,
      "Apex Fitness must NOT be able to find Pulse Gym's plan through scoped lookup."
    );

    // 1.4 Cross-gym edit mutation must be rejected
    const crossEdit = await updateMembershipPlanInDb({
      gymId: apex.id,
      planId: pulsePlan.id,
      name: "Hacked Plan Name",
    });
    assert.equal(crossEdit.success, false, "Cross-gym plan edit must fail.");
    assert.match(crossEdit.error || "", /not found in this gym/i);

    // 1.5 Cross-gym toggle status mutation must be rejected
    const crossToggle = await toggleMembershipPlanStatusInDb({
      gymId: apex.id,
      planId: pulsePlan.id,
      isActive: false,
    });
    assert.equal(crossToggle.success, false, "Cross-gym status toggle must fail.");
    assert.match(crossToggle.error || "", /not found in this gym/i);

    console.log("✓ Tenant scoping and cross-gym mutation guards verified.");

    // =========================================================================
    // SECTION 2: Input Validation Tests
    // =========================================================================
    console.log("\n--- Section 2: Input Validation Tests ---");

    // 2.1 Name validation
    const emptyNameAttempt = await createMembershipPlanInDb({
      gymId: apex.id,
      name: "   ",
      durationValue: 1,
      durationUnit: "months",
      price: 1500,
    });
    assert.equal(emptyNameAttempt.success, false, "Empty name must be rejected.");
    assert.match(emptyNameAttempt.error || "", /Plan name is required/i);

    const shortNameAttempt = await createMembershipPlanInDb({
      gymId: apex.id,
      name: "A",
      durationValue: 1,
      durationUnit: "months",
      price: 1500,
    });
    assert.equal(shortNameAttempt.success, false, "Single character name must be rejected.");

    // 2.2 Duration validation
    const zeroDurationAttempt = await createMembershipPlanInDb({
      gymId: apex.id,
      name: "Valid Name",
      durationValue: 0,
      durationUnit: "months",
      price: 1500,
    });
    assert.equal(zeroDurationAttempt.success, false, "Zero duration must be rejected.");

    const negativeDurationAttempt = await createMembershipPlanInDb({
      gymId: apex.id,
      name: "Valid Name",
      durationValue: -5,
      durationUnit: "months",
      price: 1500,
    });
    assert.equal(negativeDurationAttempt.success, false, "Negative duration must be rejected.");

    // 2.3 Price validation
    const zeroPriceAttempt = await createMembershipPlanInDb({
      gymId: apex.id,
      name: "Valid Name",
      durationValue: 1,
      durationUnit: "months",
      price: 0,
    });
    assert.equal(zeroPriceAttempt.success, false, "Zero price must be rejected.");

    const negativePriceAttempt = await createMembershipPlanInDb({
      gymId: apex.id,
      name: "Valid Name",
      durationValue: 1,
      durationUnit: "months",
      price: -100,
    });
    assert.equal(negativePriceAttempt.success, false, "Negative price must be rejected.");

    // 2.4 Offer price validation
    const negativeOfferAttempt = await createMembershipPlanInDb({
      gymId: apex.id,
      name: "Valid Name",
      durationValue: 1,
      durationUnit: "months",
      price: 2000,
      offerPrice: -50,
    });
    assert.equal(negativeOfferAttempt.success, false, "Negative offer price must be rejected.");

    const higherOfferAttempt = await createMembershipPlanInDb({
      gymId: apex.id,
      name: "Valid Name",
      durationValue: 1,
      durationUnit: "months",
      price: 2000,
      offerPrice: 2500,
    });
    assert.equal(higherOfferAttempt.success, false, "Offer price >= regular price must be rejected.");

    const equalOfferAttempt = await createMembershipPlanInDb({
      gymId: apex.id,
      name: "Valid Name",
      durationValue: 1,
      durationUnit: "months",
      price: 2000,
      offerPrice: 2000,
    });
    assert.equal(equalOfferAttempt.success, false, "Offer price equal to regular price must be rejected.");

    console.log("✓ All server-side input validation checks passed.");

    // =========================================================================
    // SECTION 3: Create Plan Workflow
    // =========================================================================
    console.log("\n--- Section 3: Plan Creation ---");

    const createResult = await createMembershipPlanInDb({
      gymId: apex.id,
      name: "VIP Elite Transformation",
      description: "Dedicated coaching with unlimited recovery zone access.",
      durationValue: 6,
      durationUnit: "months",
      durationLabel: "6 Months VIP",
      price: 15000,
      offerPrice: 13500,
      currency: "INR",
      facilities: ["Private Locker Room", "Infrared Sauna", "Olympic Lifting Platform"],
      benefits: ["Weekly 1-on-1 Nutrition Coaching", "Unlimited Guest Passes", "Free GymFlow Merch"],
      trialOffer: "Free 3-Day VIP Pass",
      isActive: true,
    });

    assert.equal(createResult.success, true, "Plan creation must succeed.");
    assert.ok(createResult.data, "Created plan data must be returned.");
    createdPlanIds.push(createResult.data.id);

    const createdDb = await prisma.membershipPlan.findUniqueOrThrow({
      where: { id: createResult.data.id },
    });

    assert.equal(createdDb.name, "VIP Elite Transformation");
    assert.equal(createdDb.durationDays, 180); // 6 * 30
    assert.equal(createdDb.durationLabel, "6 Months VIP");
    assert.equal(Number(createdDb.price), 15000);
    assert.equal(Number(createdDb.offerPrice), 13500);
    assert.equal(createdDb.currency, "INR");
    assert.equal(createdDb.trialOffer, "Free 3-Day VIP Pass");
    assert.equal(createdDb.isActive, true);
    assert.equal(createdDb.version, 1);

    // Verify activity event created
    const createEvent = await prisma.activityEvent.findFirst({
      where: { gymId: apex.id, type: "PLAN_CREATED" },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(createEvent, "PLAN_CREATED activity event must be logged.");
    createdActivityIds.push(createEvent.id);

    console.log("✓ Plan created successfully with duration calculation, pricing, features, and audit log.");

    // =========================================================================
    // SECTION 4: Edit Plan Workflow & Versioning
    // =========================================================================
    console.log("\n--- Section 4: Plan Editing & Versioning ---");

    const editResult = await updateMembershipPlanInDb({
      gymId: apex.id,
      planId: createdDb.id,
      name: "VIP Elite Transformation (Updated)",
      price: 16000,
      offerPrice: 14000,
      facilities: ["Private Locker Room", "Infrared Sauna", "Olympic Lifting Platform", "Cold Plunge"],
    });

    assert.equal(editResult.success, true, "Plan edit must succeed.");
    assert.equal(editResult.data?.name, "VIP Elite Transformation (Updated)");
    assert.equal(editResult.data?.version, 2, "Editing plan must increment version to 2.");
    assert.equal(editResult.data?.price, 16000);
    assert.equal(editResult.data?.offerPrice, 14000);

    const updatedDb = await prisma.membershipPlan.findUniqueOrThrow({
      where: { id: createdDb.id },
    });
    assert.equal(updatedDb.version, 2);
    assert.equal(updatedDb.durationDays, 180, "Unedited durationDays must be preserved.");
    assert.equal(updatedDb.durationLabel, "6 Months VIP", "Unedited durationLabel must be preserved.");
    assert.equal(updatedDb.trialOffer, "Free 3-Day VIP Pass", "Unedited trialOffer must be preserved.");

    // Verify edit activity event
    const editEvent = await prisma.activityEvent.findFirst({
      where: { gymId: apex.id, type: "PLAN_UPDATED" },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(editEvent, "PLAN_UPDATED activity event must be logged.");
    createdActivityIds.push(editEvent.id);

    console.log("✓ Plan edited successfully with version increment and field preservation.");

    // =========================================================================
    // SECTION 5: Activate and Deactivate Behavior & Recommendation Scoping
    // =========================================================================
    console.log("\n--- Section 5: Deactivation & Recommendation Scoping ---");

    // 5.1 Deactivate plan
    const deactivateResult = await toggleMembershipPlanStatusInDb({
      gymId: apex.id,
      planId: createdDb.id,
      isActive: false,
    });
    assert.equal(deactivateResult.success, true, "Deactivation must succeed.");
    assert.equal(deactivateResult.data?.isActive, false);

    const deactivatedDb = await prisma.membershipPlan.findUniqueOrThrow({
      where: { id: createdDb.id },
    });
    assert.equal(deactivatedDb.isActive, false);
    assert.equal(deactivatedDb.version, 3, "Deactivation must increment version to 3.");

    const deactEvent = await prisma.activityEvent.findFirst({
      where: { gymId: apex.id, type: "PLAN_DEACTIVATED" },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(deactEvent, "PLAN_DEACTIVATED activity event must be logged.");
    createdActivityIds.push(deactEvent.id);

    // 5.2 Verify inactive plan is EXCLUDED from recommendation eligibility
    const eligibleRecommendationPlans = await listMembershipPlansForGym(apex.id);
    assert.ok(
      eligibleRecommendationPlans.every((p) => p.id !== createdDb.id),
      "Deactivated plan MUST be excluded from listMembershipPlansForGym (recommendations)."
    );

    // 5.3 Idempotency: calling deactivate again on already inactive plan
    const repeatDeactivate = await toggleMembershipPlanStatusInDb({
      gymId: apex.id,
      planId: createdDb.id,
      isActive: false,
    });
    assert.equal(repeatDeactivate.success, true);
    assert.match(repeatDeactivate.message || "", /already inactive/i);

    // 5.4 Reactivate plan
    const reactivateResult = await toggleMembershipPlanStatusInDb({
      gymId: apex.id,
      planId: createdDb.id,
      isActive: true,
    });
    assert.equal(reactivateResult.success, true, "Reactivation must succeed.");
    assert.equal(reactivateResult.data?.isActive, true);

    const reactivatedDb = await prisma.membershipPlan.findUniqueOrThrow({
      where: { id: createdDb.id },
    });
    assert.equal(reactivatedDb.isActive, true);
    assert.equal(reactivatedDb.version, 4, "Reactivation must increment version to 4.");

    const reactEvent = await prisma.activityEvent.findFirst({
      where: { gymId: apex.id, type: "PLAN_ACTIVATED" },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(reactEvent, "PLAN_ACTIVATED activity event must be logged.");
    createdActivityIds.push(reactEvent.id);

    // 5.5 Verify reactivated plan is now INCLUDED in recommendation eligibility
    const eligibleAfterReactivate = await listMembershipPlansForGym(apex.id);
    assert.ok(
      eligibleAfterReactivate.some((p) => p.id === createdDb.id),
      "Reactivated plan MUST be included in listMembershipPlansForGym (recommendations)."
    );

    console.log("✓ Plan activation/deactivation verified with recommendation filtering & idempotency.");

    // =========================================================================
    // SECTION 6: Historical Conversion & Snapshot Integrity
    // =========================================================================
    console.log("\n--- Section 6: Historical Conversion & Snapshot Protection ---");

    // Pick a demo lead and associate a conversion with our test plan
    const testLead = await prisma.lead.findFirstOrThrow({
      where: { gymId: apex.id },
    });
    const originalLeadPlanId = testLead.convertedPlanId;
    const originalLeadStatus = testLead.status;

    // Simulate a recorded conversion pointing to our plan
    await prisma.lead.update({
      where: { id: testLead.id },
      data: {
        convertedPlanId: createdDb.id,
        convertedAt: new Date("2026-10-01T12:00:00Z"),
      },
    });

    // Create a recommendation snapshot pointing to our plan
    const testSession = await prisma.enquirySession.findFirst({
      where: { gymId: apex.id },
    });
    let testSnapshotId: string | null = null;

    if (testSession) {
      const snap = await prisma.recommendationSnapshot.create({
        data: {
          sessionId: testSession.id,
          planId: createdDb.id,
          planSnapshot: {
            name: "VIP Elite Transformation (Historical Snapshot)",
            price: 15000,
            currency: "INR",
          },
          reason: "Recommended based on user fitness goal: Transformation.",
          isExactMatch: true,
        },
      });
      testSnapshotId = snap.id;
    }

    // Now edit and deactivate the plan
    await updateMembershipPlanInDb({
      gymId: apex.id,
      planId: createdDb.id,
      name: "VIP Elite Transformation (Edited Post-Conversion)",
      price: 25000,
    });

    await toggleMembershipPlanStatusInDb({
      gymId: apex.id,
      planId: createdDb.id,
      isActive: false,
    });

    // Verify lead's conversion link and timestamp are completely intact
    const postEditLead = await prisma.lead.findUniqueOrThrow({
      where: { id: testLead.id },
    });
    assert.equal(
      postEditLead.convertedPlanId,
      createdDb.id,
      "Lead conversion reference must remain intact after plan edit/deactivation."
    );
    assert.equal(
      postEditLead.convertedAt?.toISOString(),
      new Date("2026-10-01T12:00:00Z").toISOString(),
      "Lead conversion date must not be changed by plan mutations."
    );

    // Verify recommendation snapshot's planSnapshot JSON is completely untouched
    if (testSnapshotId) {
      const postEditSnapshot = await prisma.recommendationSnapshot.findUniqueOrThrow({
        where: { id: testSnapshotId },
      });
      const snapJson = postEditSnapshot.planSnapshot as Record<string, unknown>;
      assert.equal(
        snapJson.name,
        "VIP Elite Transformation (Historical Snapshot)",
        "Historical recommendation planSnapshot JSON must NOT be altered by plan edits."
      );
      assert.equal(
        snapJson.price,
        15000,
        "Historical price in recommendation snapshot must remain preserved."
      );

      // Clean up test snapshot
      await prisma.recommendationSnapshot.delete({
        where: { id: testSnapshotId },
      });
    }

    // Restore lead state
    await prisma.lead.update({
      where: { id: testLead.id },
      data: {
        convertedPlanId: originalLeadPlanId,
        status: originalLeadStatus,
      },
    });

    console.log("✓ Historical conversions and recommendation snapshots are completely protected.");

  } finally {
    // =========================================================================
    // RESTORATION & CLEANUP
    // =========================================================================
    console.log("\n--- Cleaning up test records ---");

    if (createdPlanIds.length > 0) {
      // Disconnect any leads first if needed
      await prisma.lead.updateMany({
        where: { convertedPlanId: { in: createdPlanIds } },
        data: { convertedPlanId: null },
      });

      await prisma.membershipPlan.deleteMany({
        where: { id: { in: createdPlanIds } },
      });
      console.log(`Deleted ${createdPlanIds.length} test membership plans.`);
    }

    if (createdActivityIds.length > 0) {
      await prisma.activityEvent.deleteMany({
        where: { id: { in: createdActivityIds } },
      });
      console.log(`Deleted ${createdActivityIds.length} test activity events.`);
    }
  }

  console.log("\n🎉 ALL MEMBERSHIP PLAN TESTS PASSED SUCCESSFULLY!\n");
}

main()
  .catch((err) => {
    console.error("Test failed with error:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
