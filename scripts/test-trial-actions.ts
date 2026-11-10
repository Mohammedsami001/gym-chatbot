import "dotenv/config";
import assert from "node:assert/strict";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();

import { prisma } from "../src/lib/prisma";
import { getGymBySlug } from "../src/lib/gym-data";
import {
  markTrialContactedInDb,
  confirmTrialInDb,
  rescheduleTrialInDb,
  declineTrialInDb,
  markTrialCompletedInDb,
  markTrialNoShowInDb,
} from "../src/lib/trial-mutations";

async function main() {
  console.log("Starting Trial Requests Management test suite...\n");

  // 1. Resolve gyms
  const apex = await getGymBySlug("apex-fitness");
  const pulse = await getGymBySlug("pulse-gym");
  assert.ok(apex, "Apex Fitness must exist.");
  assert.ok(pulse, "Pulse Gym must exist.");

  // Pick trial requests for each gym
  const apexTrial = await prisma.trialRequest.findFirst({
    where: { gymId: apex.id },
    include: { customer: true, lead: true },
  });
  assert.ok(apexTrial, "Expected trial request in Apex Fitness.");

  const pulseTrial = await prisma.trialRequest.findFirst({
    where: { gymId: pulse.id },
    include: { customer: true, lead: true },
  });
  assert.ok(pulseTrial, "Expected trial request in Pulse Gym.");

  console.log(`Apex Trial: ID=${apexTrial.id}, Customer=${apexTrial.customer.name}, Status=${apexTrial.status}`);
  console.log(`Pulse Trial: ID=${pulseTrial.id}, Customer=${pulseTrial.customer.name}, Status=${pulseTrial.status}\n`);

  // Save original trial and lead state to restore at the end
  const originalStatus = apexTrial.status;
  const originalRequestedFor = apexTrial.requestedFor;
  const originalNotes = apexTrial.notes;
  const originalLeadStatus = apexTrial.lead.status;

  // Track activity event IDs created during testing to clean up
  const createdActivityIds: string[] = [];

  try {
    // =========================================================================
    // SECTION 1: Tenant Isolation Tests (Cross-gym protection)
    // =========================================================================
    console.log("--- Section 1: Tenant Isolation & Scope Guard Tests ---");

    // 1.1 Mutating Pulse's trial using Apex's gymId must be blocked
    const crossContact = await markTrialContactedInDb({
      gymId: apex.id,
      trialId: pulseTrial.id,
    });
    assert.equal(crossContact.success, false, "Cross-gym Contacted mutation must be rejected.");
    assert.match(crossContact.error || "", /not found in this gym/i);

    const crossConfirm = await confirmTrialInDb({
      gymId: apex.id,
      trialId: pulseTrial.id,
      staffConfirmedAvailability: true,
    });
    assert.equal(crossConfirm.success, false, "Cross-gym Confirm mutation must be rejected.");

    const crossReschedule = await rescheduleTrialInDb({
      gymId: apex.id,
      trialId: pulseTrial.id,
      proposedDateTime: "2026-11-10T10:00:00.000Z",
    });
    assert.equal(crossReschedule.success, false, "Cross-gym Reschedule mutation must be rejected.");

    const crossDecline = await declineTrialInDb({
      gymId: apex.id,
      trialId: pulseTrial.id,
    });
    assert.equal(crossDecline.success, false, "Cross-gym Decline mutation must be rejected.");

    const crossCompleted = await markTrialCompletedInDb({
      gymId: apex.id,
      trialId: pulseTrial.id,
    });
    assert.equal(crossCompleted.success, false, "Cross-gym Completed mutation must be rejected.");

    const crossNoShow = await markTrialNoShowInDb({
      gymId: apex.id,
      trialId: pulseTrial.id,
    });
    assert.equal(crossNoShow.success, false, "Cross-gym No-show mutation must be rejected.");

    console.log("✓ All cross-gym mutation attempts successfully blocked.");

    // =========================================================================
    // SECTION 2: Input Validation Tests
    // =========================================================================
    console.log("\n--- Section 2: Input Validation Tests ---");

    // 2.1 Confirm requires explicit staffConfirmedAvailability: true
    const unconfirmedAttempt = await confirmTrialInDb({
      gymId: apex.id,
      trialId: apexTrial.id,
      staffConfirmedAvailability: false,
    });
    assert.equal(unconfirmedAttempt.success, false, "Confirm without staff availability check must fail.");
    assert.match(unconfirmedAttempt.error || "", /Staff must explicitly confirm/i);

    // 2.2 Reschedule requires valid date
    const invalidDateAttempt = await rescheduleTrialInDb({
      gymId: apex.id,
      trialId: apexTrial.id,
      proposedDateTime: "invalid-date-string",
    });
    assert.equal(invalidDateAttempt.success, false, "Reschedule with invalid date string must fail.");
    assert.match(invalidDateAttempt.error || "", /Invalid.*date/i);

    const emptyDateAttempt = await rescheduleTrialInDb({
      gymId: apex.id,
      trialId: apexTrial.id,
      proposedDateTime: "   ",
    });
    assert.equal(emptyDateAttempt.success, false, "Reschedule with empty date string must fail.");

    console.log("✓ Input validation (availability checkbox, date parser) passed.");

    // =========================================================================
    // SECTION 3: Mark Contacted
    // =========================================================================
    console.log("\n--- Section 3: Mark Contacted ---");

    const contactedResult = await markTrialContactedInDb({
      gymId: apex.id,
      trialId: apexTrial.id,
      notes: "Called customer via WhatsApp, discussed preferred morning slots.",
    });
    assert.equal(contactedResult.success, true, "Mark Contacted must succeed.");

    // Check DB
    const contactedDb = await prisma.trialRequest.findUniqueOrThrow({
      where: { id: apexTrial.id },
      include: { activities: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    assert.equal(contactedDb.status, "CONTACTED", "Trial status in DB must be CONTACTED.");
    assert.notEqual(contactedDb.status, "CONFIRMED", "Contacted must not imply Confirmed.");

    const contactedActivity = contactedDb.activities[0];
    assert.ok(contactedActivity, "Activity event must be created.");
    assert.equal(contactedActivity.type, "TRIAL_CONTACTED");
    createdActivityIds.push(contactedActivity.id);

    // Idempotency: calling contacted again when already contacted
    const repeatedContacted = await markTrialContactedInDb({
      gymId: apex.id,
      trialId: apexTrial.id,
    });
    assert.equal(repeatedContacted.success, true);
    assert.match(repeatedContacted.message || "", /already.*Contacted/i);

    // Verify no extra event created
    const activitiesAfterRepeat = await prisma.activityEvent.findMany({
      where: { trialRequestId: apexTrial.id, type: "TRIAL_CONTACTED" },
    });
    assert.equal(activitiesAfterRepeat.length, 1, "Idempotent call must not produce duplicate activity events.");

    console.log("✓ Mark Contacted verified with transactional activity log and idempotency.");

    // =========================================================================
    // SECTION 4: Reschedule (Preserving Original Time & Recording Proposed Time)
    // =========================================================================
    console.log("\n--- Section 4: Reschedule Proposal ---");

    const originalAppointmentTime = apexTrial.requestedFor;
    const proposedReplacement = new Date("2026-11-06T15:00:00.000Z");

    const rescheduleResult = await rescheduleTrialInDb({
      gymId: apex.id,
      trialId: apexTrial.id,
      proposedDateTime: proposedReplacement.toISOString(),
      notes: "Customer has work conflict on Monday; proposed Friday 3 PM.",
    });
    assert.equal(rescheduleResult.success, true, "Reschedule must succeed.");

    // Check DB
    const rescheduledDb = await prisma.trialRequest.findUniqueOrThrow({
      where: { id: apexTrial.id },
      include: { activities: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    assert.equal(rescheduledDb.status, "RESCHEDULED", "Status must be RESCHEDULED.");
    assert.notEqual(rescheduledDb.status, "CONFIRMED", "Proposed replacement time is NOT confirmed yet.");
    assert.equal(
      rescheduledDb.requestedFor.getTime(),
      proposedReplacement.getTime(),
      "requestedFor must reflect proposed replacement time."
    );

    const rescheduleActivity = rescheduledDb.activities[0];
    assert.ok(rescheduleActivity, "Reschedule activity event must be created.");
    assert.equal(rescheduleActivity.type, "TRIAL_RESCHEDULED");
    createdActivityIds.push(rescheduleActivity.id);

    const meta = rescheduleActivity.metadata as Record<string, unknown>;
    assert.ok(meta, "Metadata must be present in reschedule activity.");
    assert.ok(meta.originalRequestedFor, "Original requested date must be preserved in activity metadata.");
    assert.equal(
      new Date(meta.originalRequestedFor as string).getTime(),
      originalAppointmentTime.getTime(),
      "Original requested time must match the pre-reschedule time."
    );
    assert.equal(
      new Date(meta.proposedReplacementTime as string).getTime(),
      proposedReplacement.getTime(),
      "Proposed replacement time must be recorded in metadata."
    );
    assert.equal(meta.isConfirmed, false, "Metadata must clearly mark booking as unconfirmed.");

    console.log("✓ Reschedule verified: original time preserved in audit trail, replacement recorded.");

    // =========================================================================
    // SECTION 5: Confirm (Agreement on Replacement Time)
    // =========================================================================
    console.log("\n--- Section 5: Confirm Trial ---");

    const confirmResult = await confirmTrialInDb({
      gymId: apex.id,
      trialId: apexTrial.id,
      staffConfirmedAvailability: true,
      notes: "Staff checked floor capacity; customer confirmed Friday 3 PM slot via WhatsApp.",
    });
    assert.equal(confirmResult.success, true, "Confirm must succeed with staff agreement.");

    const confirmedDb = await prisma.trialRequest.findUniqueOrThrow({
      where: { id: apexTrial.id },
      include: { activities: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    assert.equal(confirmedDb.status, "CONFIRMED", "Trial status must be CONFIRMED.");
    assert.equal(
      confirmedDb.requestedFor.getTime(),
      proposedReplacement.getTime(),
      "Agreed appointment time must be preserved."
    );

    const confirmActivity = confirmedDb.activities[0];
    assert.equal(confirmActivity.type, "TRIAL_CONFIRMED");
    createdActivityIds.push(confirmActivity.id);

    // Repeated confirmation
    const repeatConfirm = await confirmTrialInDb({
      gymId: apex.id,
      trialId: apexTrial.id,
      staffConfirmedAvailability: true,
    });
    assert.equal(repeatConfirm.success, true);
    assert.match(repeatConfirm.message || "", /already.*Confirmed/i);

    console.log("✓ Confirm verified: staff availability check enforced, agreed time preserved.");

    // =========================================================================
    // SECTION 6: Mark Completed (Without Altering Lead Status)
    // =========================================================================
    console.log("\n--- Section 6: Mark Completed ---");

    const preCompletedLead = await prisma.lead.findUniqueOrThrow({
      where: { id: apexTrial.leadId },
    });

    const completedResult = await markTrialCompletedInDb({
      gymId: apex.id,
      trialId: apexTrial.id,
      notes: "Customer completed upper-body trial workout with coach Rahul.",
    });
    assert.equal(completedResult.success, true, "Mark Completed must succeed.");

    const completedDb = await prisma.trialRequest.findUniqueOrThrow({
      where: { id: apexTrial.id },
      include: { activities: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    assert.equal(completedDb.status, "COMPLETED");

    const postCompletedLead = await prisma.lead.findUniqueOrThrow({
      where: { id: apexTrial.leadId },
    });
    assert.equal(
      postCompletedLead.status,
      preCompletedLead.status,
      "Marking trial completed MUST NOT automatically alter lead status."
    );

    const completedActivity = completedDb.activities[0];
    assert.equal(completedActivity.type, "TRIAL_COMPLETED");
    createdActivityIds.push(completedActivity.id);

    console.log("✓ Mark Completed verified: preserves appointment, lead status completely unchanged.");

    // =========================================================================
    // SECTION 7: Mark No-Show (Without Marking Lead Lost)
    // =========================================================================
    console.log("\n--- Section 7: Mark No-Show ---");

    const preNoShowLead = await prisma.lead.findUniqueOrThrow({
      where: { id: apexTrial.leadId },
    });

    const noShowResult = await markTrialNoShowInDb({
      gymId: apex.id,
      trialId: apexTrial.id,
      notes: "Customer did not arrive for the scheduled slot.",
    });
    assert.equal(noShowResult.success, true, "Mark No-show must succeed.");

    const noShowDb = await prisma.trialRequest.findUniqueOrThrow({
      where: { id: apexTrial.id },
      include: { activities: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    assert.equal(noShowDb.status, "NO_SHOW");

    const postNoShowLead = await prisma.lead.findUniqueOrThrow({
      where: { id: apexTrial.leadId },
    });
    assert.notEqual(
      postNoShowLead.status,
      "LOST",
      "Marking trial No-show MUST NOT automatically mark the lead Lost."
    );
    assert.equal(postNoShowLead.status, preNoShowLead.status);

    const noShowActivity = noShowDb.activities[0];
    assert.equal(noShowActivity.type, "TRIAL_NO_SHOW");
    createdActivityIds.push(noShowActivity.id);

    console.log("✓ Mark No-show verified: lead is NOT marked lost.");

    // =========================================================================
    // SECTION 8: Decline with Reason Preservation
    // =========================================================================
    console.log("\n--- Section 8: Decline Trial ---");

    const declineReason = "Trainer unavailable and gym floor closed for annual maintenance.";
    const declineResult = await declineTrialInDb({
      gymId: apex.id,
      trialId: apexTrial.id,
      reason: declineReason,
    });
    assert.equal(declineResult.success, true, "Decline must succeed.");

    const declinedDb = await prisma.trialRequest.findUniqueOrThrow({
      where: { id: apexTrial.id },
      include: { activities: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    assert.equal(declinedDb.status, "DECLINED");
    assert.ok(
      declinedDb.notes?.includes(declineReason),
      "Decline reason must be preserved in trial notes."
    );

    const declineActivity = declinedDb.activities[0];
    assert.equal(declineActivity.type, "TRIAL_DECLINED");
    createdActivityIds.push(declineActivity.id);

    const declineMeta = declineActivity.metadata as Record<string, unknown>;
    assert.equal(
      declineMeta.reason,
      declineReason,
      "Decline reason must be stored in activity metadata."
    );

    console.log("✓ Decline verified: reason preserved in notes and activity metadata.");

    // =========================================================================
    // SECTION 9: Rebooking Capability for Same Customer
    // =========================================================================
    console.log("\n--- Section 9: Subsequent Trial Request Creation ---");

    const nextDate = new Date("2026-11-15T10:00:00.000Z");
    const secondTrial = await prisma.trialRequest.create({
      data: {
        gymId: apex.id,
        customerId: apexTrial.customerId,
        leadId: apexTrial.leadId,
        requestedFor: nextDate,
        status: "PENDING",
        notes: "Follow-up trial request after previous decline/no-show.",
      },
    });
    assert.ok(secondTrial.id, "Subsequent trial request for customer must be creatable.");

    const customerTrials = await prisma.trialRequest.findMany({
      where: { gymId: apex.id, customerId: apexTrial.customerId },
    });
    assert.equal(customerTrials.length >= 2, true, "Customer can have multiple historical trial requests.");

    // Clean up temporary second trial
    await prisma.trialRequest.delete({ where: { id: secondTrial.id } });

    console.log("✓ Subsequent trial request creation verified.");

  } finally {
    // =========================================================================
    // RESTORATION: Restore Demo Workspace State
    // =========================================================================
    console.log("\n--- Cleaning up test records & restoring demo state ---");

    // Delete created activity events
    if (createdActivityIds.length > 0) {
      await prisma.activityEvent.deleteMany({
        where: { id: { in: createdActivityIds } },
      });
      console.log(`Cleaned up ${createdActivityIds.length} test activity events.`);
    }

    // Restore Apex demo trial to original state
    await prisma.trialRequest.update({
      where: { id: apexTrial.id },
      data: {
        status: originalStatus,
        requestedFor: originalRequestedFor,
        notes: originalNotes,
      },
    });

    // Ensure lead status is intact
    await prisma.lead.update({
      where: { id: apexTrial.leadId },
      data: { status: originalLeadStatus },
    });

    console.log(`Restored Apex trial ${apexTrial.id} to status: ${originalStatus}.`);
  }

  console.log("\n🎉 ALL TRIAL MANAGEMENT TESTS PASSED SUCCESSFULLY!\n");
}

main()
  .catch((err) => {
    console.error("Test failed with error:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
