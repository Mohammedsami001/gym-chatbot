import "dotenv/config";
import assert from "node:assert/strict";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();

import { prisma } from "../src/lib/prisma";
import { getGymBySlug } from "../src/lib/gym-data";
import {
  updateLeadStatusInDb,
  updatePriorityOverrideInDb,
  recordLeadConversionInDb,
  reopenLeadInDb,
} from "../src/lib/lead-mutations";

async function main() {
  console.log("Starting Lead Actions & Workflow test suite...");

  // 1. Resolve gyms
  const apex = await getGymBySlug("apex-fitness");
  const pulse = await getGymBySlug("pulse-gym");
  assert.ok(apex, "Apex Fitness must exist.");
  assert.ok(pulse, "Pulse Gym must exist.");

  // Pick a lead from Apex Fitness for testing
  const apexLead = await prisma.lead.findFirst({
    where: { gymId: apex.id, customer: { name: "Aarav Sharma" } },
    include: { customer: true },
  });
  assert.ok(apexLead, "Expected Aarav Sharma lead in Apex Fitness.");

  const pulseLead = await prisma.lead.findFirst({
    where: { gymId: pulse.id },
  });
  assert.ok(pulseLead, "Expected a lead in Pulse Gym.");

  const apexPlans = await prisma.membershipPlan.findMany({
    where: { gymId: apex.id, isActive: true },
  });
  assert.ok(apexPlans.length > 0, "Expected active plans in Apex Fitness.");

  const pulsePlans = await prisma.membershipPlan.findMany({
    where: { gymId: pulse.id, isActive: true },
  });
  assert.ok(pulsePlans.length > 0, "Expected active plans in Pulse Gym.");

  // Save original state to restore at end of test
  const originalStatus = apexLead.status;
  const originalOverride = apexLead.priorityOverride;
  const originalConvertedAt = apexLead.convertedAt;
  const originalConvertedPlanId = apexLead.convertedPlanId;
  const originalNotes = apexLead.conversionNotes;
  const originalClosedAt = apexLead.closedAt;

  try {
    // ----------------------------------------------------
    // Test 1: Direct update to CONVERTED must be rejected
    // ----------------------------------------------------
    const directConvertAttempt = await updateLeadStatusInDb({
      gymId: apex.id,
      leadId: apexLead.id,
      status: "CONVERTED",
    });
    assert.equal(
      directConvertAttempt.success,
      false,
      "Direct status update to CONVERTED must be rejected."
    );

    // ----------------------------------------------------
    // Test 2: Status transition: NEW -> INTERESTED
    // ----------------------------------------------------
    const transitionResult = await updateLeadStatusInDb({
      gymId: apex.id,
      leadId: apexLead.id,
      status: "INTERESTED",
    });
    assert.equal(transitionResult.success, true);

    const afterTransition = await prisma.lead.findUniqueOrThrow({
      where: { id: apexLead.id },
    });
    assert.equal(afterTransition.status, "INTERESTED");

    const statusEvent = await prisma.activityEvent.findFirst({
      where: {
        leadId: apexLead.id,
        type: "LEAD_STATUS_CHANGED",
      },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(statusEvent, "ActivityEvent LEAD_STATUS_CHANGED must be created.");
    assert.equal(
      (statusEvent.metadata as Record<string, unknown>)?.newStatus,
      "INTERESTED"
    );

    // ----------------------------------------------------
    // Test 3: Idempotent status update (no duplicate event)
    // ----------------------------------------------------
    const eventCountBefore = await prisma.activityEvent.count({
      where: { leadId: apexLead.id },
    });
    const duplicateStatusUpdate = await updateLeadStatusInDb({
      gymId: apex.id,
      leadId: apexLead.id,
      status: "INTERESTED",
    });
    assert.equal(duplicateStatusUpdate.success, true);
    const eventCountAfter = await prisma.activityEvent.count({
      where: { leadId: apexLead.id },
    });
    assert.equal(
      eventCountBefore,
      eventCountAfter,
      "Duplicate status update should not generate duplicate activity event."
    );

    // ----------------------------------------------------
    // Test 4: Mark as LOST with optional reason
    // ----------------------------------------------------
    const lostResult = await updateLeadStatusInDb({
      gymId: apex.id,
      leadId: apexLead.id,
      status: "LOST",
      lostReason: "Moved to another city",
    });
    assert.equal(lostResult.success, true);

    const afterLost = await prisma.lead.findUniqueOrThrow({
      where: { id: apexLead.id },
    });
    assert.equal(afterLost.status, "LOST");
    assert.ok(afterLost.closedAt, "closedAt should be set when marked LOST.");

    const lostEvent = await prisma.activityEvent.findFirst({
      where: {
        leadId: apexLead.id,
        type: "LEAD_MARKED_LOST",
      },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(lostEvent, "ActivityEvent LEAD_MARKED_LOST must be created.");
    assert.equal(
      (lostEvent.metadata as Record<string, unknown>)?.reason,
      "Moved to another city"
    );

    // ----------------------------------------------------
    // Test 5: Reopen closed lead
    // ----------------------------------------------------
    const reopenResult = await reopenLeadInDb({
      gymId: apex.id,
      leadId: apexLead.id,
    });
    assert.equal(reopenResult.success, true);

    const afterReopen = await prisma.lead.findUniqueOrThrow({
      where: { id: apexLead.id },
    });
    assert.equal(afterReopen.status, "NEW");
    assert.equal(afterReopen.closedAt, null);

    const reopenEvent = await prisma.activityEvent.findFirst({
      where: {
        leadId: apexLead.id,
        type: "LEAD_REOPENED",
      },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(reopenEvent, "ActivityEvent LEAD_REOPENED must be created.");

    // ----------------------------------------------------
    // Test 6: Priority Overrides (Apply, Change, Reset)
    // ----------------------------------------------------
    // Apply HIGH
    const applyOverrideResult = await updatePriorityOverrideInDb({
      gymId: apex.id,
      leadId: apexLead.id,
      priority: "HIGH",
    });
    assert.equal(applyOverrideResult.success, true);

    const afterApply = await prisma.lead.findUniqueOrThrow({
      where: { id: apexLead.id },
    });
    assert.equal(afterApply.priorityOverride, "HIGH");

    // Change to LOW
    const changeOverrideResult = await updatePriorityOverrideInDb({
      gymId: apex.id,
      leadId: apexLead.id,
      priority: "LOW",
    });
    assert.equal(changeOverrideResult.success, true);

    const afterChange = await prisma.lead.findUniqueOrThrow({
      where: { id: apexLead.id },
    });
    assert.equal(afterChange.priorityOverride, "LOW");

    // Reset to auto (null)
    const resetOverrideResult = await updatePriorityOverrideInDb({
      gymId: apex.id,
      leadId: apexLead.id,
      priority: null,
    });
    assert.equal(resetOverrideResult.success, true);

    const afterReset = await prisma.lead.findUniqueOrThrow({
      where: { id: apexLead.id },
    });
    assert.equal(afterReset.priorityOverride, null);

    const resetEvent = await prisma.activityEvent.findFirst({
      where: {
        leadId: apexLead.id,
        type: "PRIORITY_OVERRIDE_RESET",
      },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(resetEvent, "ActivityEvent PRIORITY_OVERRIDE_RESET must be created.");

    // ----------------------------------------------------
    // Test 7: Conversion Validation & Tenant Plan Isolation
    // ----------------------------------------------------
    // Attempt conversion with Pulse Gym plan (cross-tenant plan)
    const crossPlanConversion = await recordLeadConversionInDb({
      gymId: apex.id,
      leadId: apexLead.id,
      planId: pulsePlans[0].id,
      conversionDate: "2026-10-24",
    });
    assert.equal(
      crossPlanConversion.success,
      false,
      "Selecting a membership plan belonging to another gym must fail."
    );

    // Valid conversion with Apex Fitness plan
    const validPlan = apexPlans[0];
    const validConversion = await recordLeadConversionInDb({
      gymId: apex.id,
      leadId: apexLead.id,
      planId: validPlan.id,
      conversionDate: "2026-10-24",
      notes: "Enquired on WhatsApp and signed up.",
    });
    assert.equal(validConversion.success, true);

    const afterConvert = await prisma.lead.findUniqueOrThrow({
      where: { id: apexLead.id },
    });
    assert.equal(afterConvert.status, "CONVERTED");
    assert.equal(afterConvert.convertedPlanId, validPlan.id);
    assert.equal(afterConvert.conversionNotes, "Enquired on WhatsApp and signed up.");

    const convertEvent = await prisma.activityEvent.findFirst({
      where: {
        leadId: apexLead.id,
        type: "LEAD_CONVERTED",
      },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(convertEvent, "ActivityEvent LEAD_CONVERTED must be created.");

    // Idempotent retry of same conversion
    const countBeforeRetry = await prisma.activityEvent.count({
      where: { leadId: apexLead.id, type: "LEAD_CONVERTED" },
    });
    const retryConversion = await recordLeadConversionInDb({
      gymId: apex.id,
      leadId: apexLead.id,
      planId: validPlan.id,
      conversionDate: "2026-10-24",
      notes: "Enquired on WhatsApp and signed up.",
    });
    assert.equal(retryConversion.success, true);
    const countAfterRetry = await prisma.activityEvent.count({
      where: { leadId: apexLead.id, type: "LEAD_CONVERTED" },
    });
    assert.equal(
      countBeforeRetry,
      countAfterRetry,
      "Retrying same conversion request must not create duplicate event."
    );

    // ----------------------------------------------------
    // Test 8: Reopen converted lead preserves conversion info
    // ----------------------------------------------------
    const reopenConvertedResult = await reopenLeadInDb({
      gymId: apex.id,
      leadId: apexLead.id,
    });
    assert.equal(reopenConvertedResult.success, true);

    const reopenedLead = await prisma.lead.findUniqueOrThrow({
      where: { id: apexLead.id },
    });
    assert.equal(reopenedLead.status, "NEW");
    assert.equal(
      reopenedLead.convertedPlanId,
      validPlan.id,
      "Historical convertedPlanId must be preserved when reopened."
    );
    assert.equal(
      reopenedLead.conversionNotes,
      "Enquired on WhatsApp and signed up.",
      "Historical conversionNotes must be preserved when reopened."
    );

    // ----------------------------------------------------
    // Test 9: Cross-tenant lead mutation blocking
    // ----------------------------------------------------
    const crossGymStatusAttempt = await updateLeadStatusInDb({
      gymId: apex.id,
      leadId: pulseLead.id,
      status: "INTERESTED",
    });
    assert.equal(
      crossGymStatusAttempt.success,
      false,
      "Updating another gym's lead status must be blocked by tenant scoping."
    );

    const crossGymPriorityAttempt = await updatePriorityOverrideInDb({
      gymId: apex.id,
      leadId: pulseLead.id,
      priority: "HIGH",
    });
    assert.equal(
      crossGymPriorityAttempt.success,
      false,
      "Overriding another gym's lead priority must be blocked by tenant scoping."
    );

    const crossGymConvertAttempt = await recordLeadConversionInDb({
      gymId: apex.id,
      leadId: pulseLead.id,
      planId: validPlan.id,
      conversionDate: "2026-10-24",
    });
    assert.equal(
      crossGymConvertAttempt.success,
      false,
      "Converting another gym's lead must be blocked by tenant scoping."
    );

    console.log("PASS: Direct CONVERTED update rejected.");
    console.log("PASS: Status transitions create transactional ActivityEvents.");
    console.log("PASS: Duplicate status updates do not create duplicate events.");
    console.log("PASS: Mark as Lost records reason and closedAt.");
    console.log("PASS: Reopen resets status to New while preserving records.");
    console.log("PASS: Priority override apply, change, and reset work with events.");
    console.log("PASS: Cross-gym membership plan selection rejected.");
    console.log("PASS: Conversion workflow correctly sets plan, date, notes, and event.");
    console.log("PASS: Conversion retries are idempotent.");
    console.log("PASS: Cross-gym lead mutations blocked in all actions.");
  } finally {
    // Restore lead to original state so demo records stay consistent
    await prisma.lead.update({
      where: { id: apexLead.id },
      data: {
        status: originalStatus,
        priorityOverride: originalOverride,
        convertedAt: originalConvertedAt,
        convertedPlanId: originalConvertedPlanId,
        conversionNotes: originalNotes,
        closedAt: originalClosedAt,
      },
    });

    // Clean up test activity events created during test run for this lead
    await prisma.activityEvent.deleteMany({
      where: { leadId: apexLead.id },
    });

    console.log("Cleaned up test events and restored demo lead state.");
  }
}

main()
  .catch((err) => {
    console.error("Test suite failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
