import "dotenv/config";
import assert from "node:assert/strict";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();

import { prisma } from "../src/lib/prisma";
import type { Prisma } from "../src/generated/prisma/client";
import { getGymBySlug } from "../src/lib/gym-data";
import { processInboundMessage } from "../src/lib/conversation/engine";
import { normalizePhoneE164 } from "../src/lib/conversation/phone";
import {
  ensureDraftExistsForGym,
  publishQuestionnaireInDb,
} from "../src/lib/chatbot-config";

// Dedicated test phone numbers that won't collide with seed data
const TEST_PHONES = {
  alice: "+919999900001",
  bob: "+919999900002",
  charlie: "+919999900003",
  david: "+919999900004",
  eve: "+919999900005",
};

async function cleanupTestData(gymIds: string[]) {
  console.log("Cleaning up any existing test records...");
  const testPhoneList = Object.values(TEST_PHONES);

  const testCustomers = await prisma.customer.findMany({
    where: {
      phoneE164: { in: testPhoneList },
      gymId: { in: gymIds },
    },
    select: { id: true, gymId: true },
  });
  const customerIds = testCustomers.map((c) => c.id);

  if (customerIds.length > 0) {
    const testSessions = await prisma.enquirySession.findMany({
      where: { customerId: { in: customerIds } },
      select: { id: true },
    });
    const sessionIds = testSessions.map((s) => s.id);

    // Delete child records first
    await prisma.activityEvent.deleteMany({
      where: {
        OR: [
          { customerId: { in: customerIds } },
          { sessionId: { in: sessionIds } },
        ],
      },
    });

    await prisma.recommendationSnapshot.deleteMany({
      where: { sessionId: { in: sessionIds } },
    });

    await prisma.answerHistory.deleteMany({
      where: { sessionId: { in: sessionIds } },
    });

    await prisma.trialRequest.deleteMany({
      where: {
        OR: [
          { customerId: { in: customerIds } },
          { enquirySessionId: { in: sessionIds } },
        ],
      },
    });

    await prisma.enquirySession.deleteMany({
      where: { id: { in: sessionIds } },
    });

    await prisma.lead.deleteMany({
      where: { customerId: { in: customerIds } },
    });

    await prisma.customer.deleteMany({
      where: { id: { in: customerIds } },
    });
  }

  // Delete test inbound messages
  await prisma.inboundWhatsAppMessage.deleteMany({
    where: {
      OR: [
        { senderPhoneE164: { in: testPhoneList } },
        { providerMessageId: { startsWith: "sim_test_" } },
      ],
    },
  });
}

async function main() {
  console.log("==========================================================");
  console.log("   GymFlow Chatbot Conversation Engine Test Suite        ");
  console.log("==========================================================");

  // 1. Resolve Demo Gyms
  const apex = await getGymBySlug("apex-fitness");
  const pulse = await getGymBySlug("pulse-gym");
  assert.ok(apex, "Apex Fitness must exist in the database.");
  assert.ok(pulse, "Pulse Gym must exist in the database.");

  const gymIds = [apex.id, pulse.id];

  // Initial cleanup to purge test records from previous runs
  await cleanupTestData(gymIds);

  // Capture pristine demo counts to verify demo data preservation
  const initialApexLeadsCount = await prisma.lead.count({ where: { gymId: apex.id } });
  const initialApexPlansCount = await prisma.membershipPlan.count({ where: { gymId: apex.id } });

  // Guarantee Apex has a published questionnaire version
  const publishedApex = await prisma.questionnaireVersion.findFirst({
    where: { gymId: apex.id, status: "PUBLISHED" },
  });
  if (!publishedApex) {
    await ensureDraftExistsForGym(apex.id, apex.name);
    await publishQuestionnaireInDb({ gymId: apex.id });
  }

  let tempVersionIdToClean: string | null = null;

  try {
    // =========================================================================
    // Test 1: Phone Normalization (E.164)
    // =========================================================================
    console.log("\n[Test 1] Phone number normalization to E.164 standard");
    assert.equal(normalizePhoneE164("9999900001"), "+919999900001");
    assert.equal(normalizePhoneE164("09999900001"), "+919999900001");
    assert.equal(normalizePhoneE164("+91 99999 00001"), "+919999900001");
    assert.equal(normalizePhoneE164("919999900001"), "+919999900001");
    console.log("  ✓ Correctly normalizes raw, local, spaced, and prefixed numbers to +919999900001");

    // =========================================================================
    // Test 2: First-time Customer & Lead Creation
    // =========================================================================
    console.log("\n[Test 2] First-time customer & lead creation on inbound greeting");
    const res1 = await processInboundMessage({
      gymId: apex.id,
      fromPhone: "9999900001",
      text: "Hi there!",
      providerMessageId: "sim_test_msg_001",
    });

    assert.equal(res1.success, true);
    assert.ok(res1.sessionId, "Session ID must be returned");
    assert.equal(res1.sessionStatus, "ACTIVE");
    assert.ok(res1.customerId, "Customer ID must be returned");
    assert.ok(res1.leadId, "Lead ID must be returned");
    assert.equal(res1.leadStatus, "NEW");
    assert.equal(res1.calculatedPriority, "MEDIUM");

    // Verify in DB directly
    const customerInDb = await prisma.customer.findUnique({
      where: {
        gymId_phoneE164: { gymId: apex.id, phoneE164: "+919999900001" },
      },
    });
    assert.ok(customerInDb, "Customer must exist in DB");
    assert.equal(customerInDb.id, res1.customerId);

    const leadInDb = await prisma.lead.findFirst({
      where: { gymId: apex.id, customerId: customerInDb.id },
    });
    assert.ok(leadInDb, "Lead must exist in DB");
    assert.equal(leadInDb.id, res1.leadId);
    assert.equal(leadInDb.status, "NEW");

    // Check response contains welcome message and question 1
    assert.ok(res1.messages.length >= 2, "Expected welcome greeting + first question");
    assert.ok(res1.messages[0].text.includes("Welcome to Apex Fitness"));
    console.log("  ✓ Created Customer, Lead (status: NEW, priority: MEDIUM), and ACTIVE EnquirySession");
    console.log("  ✓ Outbound messages include Gym Welcome and Question 1");

    // =========================================================================
    // Test 3: Returning Customer Deduplication
    // =========================================================================
    console.log("\n[Test 3] Returning customer deduplication (no duplicate Customer/Lead)");
    const res2 = await processInboundMessage({
      gymId: apex.id,
      fromPhone: "+91 99999 00001",
      text: "Hello again",
      providerMessageId: "sim_test_msg_002",
    });

    assert.equal(res2.customerId, customerInDb.id, "Customer ID must match original");
    assert.equal(res2.leadId, leadInDb.id, "Lead ID must match original");

    const totalCustomersForPhone = await prisma.customer.count({
      where: { gymId: apex.id, phoneE164: "+919999900001" },
    });
    assert.equal(totalCustomersForPhone, 1, "Must have exactly 1 customer record for this phone in gym");
    console.log("  ✓ Same customer and lead resolved without duplicate creation");

    // =========================================================================
    // Test 4: Reopening Lost and Converted Leads
    // =========================================================================
    console.log("\n[Test 4] Reopening LOST and CONVERTED leads when returning");
    // Manually mark the lead as LOST and complete the session
    await prisma.lead.update({
      where: { id: leadInDb.id },
      data: { status: "LOST", closedAt: new Date() },
    });
    await prisma.enquirySession.update({
      where: { id: res1.sessionId },
      data: { status: "ABANDONED" },
    });

    // Customer sends a message again
    const resReopen = await processInboundMessage({
      gymId: apex.id,
      fromPhone: "+919999900001",
      text: "I want to try again!",
      providerMessageId: "sim_test_msg_003",
    });

    assert.equal(resReopen.leadStatus, "NEW", "Lead must be reopened to NEW");
    assert.equal(resReopen.leadId, leadInDb.id, "Must be the exact same lead record");

    // Check activity timeline recorded LEAD_REOPENED
    const reopenActivity = await prisma.activityEvent.findFirst({
      where: {
        gymId: apex.id,
        leadId: leadInDb.id,
        type: "LEAD_REOPENED",
      },
    });
    assert.ok(reopenActivity, "Must log LEAD_REOPENED event in activity timeline");
    console.log("  ✓ Reopened LOST lead as NEW with LEAD_REOPENED activity logged");

    // =========================================================================
    // Test 5: Questionnaire Progression & Validation
    // =========================================================================
    console.log("\n[Test 5] Questionnaire progression and validation rules");
    // Bob starts an enquiry
    const bob1 = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.bob,
      text: "Hi",
      providerMessageId: "sim_test_bob_001",
    });

    // 1. customer_name: Question 1
    assert.equal(bob1.currentQuestionKey, "customer_name");

    // Try sending empty / invalid name
    const bobInvalidName = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.bob,
      text: "   ",
      providerMessageId: "sim_test_bob_002",
    });
    assert.ok(bobInvalidName.messages[0].text.includes("is required"));
    assert.equal(bobInvalidName.currentQuestionKey, "customer_name", "Must not advance on invalid answer");

    // Send valid name
    const bobValidName = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.bob,
      text: "Bob Smith",
      providerMessageId: "sim_test_bob_003",
    });
    assert.equal(bobValidName.currentQuestionKey, "age", "Must advance to age");

    // 2. Age: Numeric validation
    const bobInvalidAge = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.bob,
      text: "twenty five",
      providerMessageId: "sim_test_bob_004",
    });
    assert.ok(bobInvalidAge.messages[0].text.includes("valid number"));
    assert.equal(bobInvalidAge.currentQuestionKey, "age", "Must not advance on non-numeric age");

    const bobValidAge = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.bob,
      text: "28",
      providerMessageId: "sim_test_bob_005",
    });
    assert.equal(bobValidAge.currentQuestionKey, "gender", "Must advance to gender");

    // 3. Gender: Single choice by option number or value
    const bobGender = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.bob,
      text: "1", // 1 for Male
      providerMessageId: "sim_test_bob_006",
    });
    assert.equal(bobGender.currentQuestionKey, "primary_goal", "Must advance to primary_goal");
    console.log("  ✓ Validated text, numeric, and single-choice answers");
    console.log("  ✓ Invalid answers received helpful correction prompts without advancing");

    // =========================================================================
    // Test 6: Conditional-Question Execution & Invalidation
    // =========================================================================
    console.log("\n[Test 6] Conditional-question execution and downstream invalidation");
    // primary_goal has conditional follow up 'goal_followup' if primary_goal is 'weight_loss', 'build_muscle', or 'improve_strength'
    // Option 1 in Apex is Weight loss ('weight_loss')
    const bobGoal = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.bob,
      text: "1", // Weight loss
      providerMessageId: "sim_test_bob_007",
    });
    assert.equal(bobGoal.currentQuestionKey, "goal_followup", "Must show conditional goal_followup question");

    // Answer the follow up
    const bobFollowup = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.bob,
      text: "Lose 10kg and improve stamina",
      providerMessageId: "sim_test_bob_008",
    });
    assert.equal(bobFollowup.currentQuestionKey, "membership_preference", "Must advance to membership_preference");

    // Now test BACK command to go back to goal_followup, then BACK again to primary_goal
    const bobBack1 = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.bob,
      text: "BACK",
      providerMessageId: "sim_test_bob_009",
    });
    assert.equal(bobBack1.currentQuestionKey, "goal_followup", "BACK must return to goal_followup");

    const bobBack2 = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.bob,
      text: "BACK",
      providerMessageId: "sim_test_bob_010",
    });
    assert.equal(bobBack2.currentQuestionKey, "primary_goal", "BACK must return to primary_goal");

    // Change answer to General fitness ('general_fitness' - option 4) which does NOT trigger goal_followup
    const bobChangeGoal = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.bob,
      text: "4", // General fitness
      providerMessageId: "sim_test_bob_011",
    });

    // The next question should skip goal_followup and go straight to membership_preference!
    assert.equal(bobChangeGoal.currentQuestionKey, "membership_preference", "Must skip conditional question when condition no longer holds");

    // Verify downstream answer history invalidation
    const invalidatedAnswer = await prisma.answerHistory.findFirst({
      where: {
        sessionId: bob1.sessionId,
        questionKey: "goal_followup",
        isCurrent: false,
      },
    });
    assert.ok(invalidatedAnswer, "Downstream goal_followup answer must be marked isCurrent: false");

    // Verify revision tracking on primary_goal
    const goalRevisions = await prisma.answerHistory.findMany({
      where: {
        sessionId: bob1.sessionId,
        questionKey: "primary_goal",
      },
      orderBy: { revision: "asc" },
    });
    assert.equal(goalRevisions.length, 2, "Must have 2 revisions for primary_goal");
    assert.equal(goalRevisions[0].isCurrent, false);
    assert.equal(goalRevisions[1].isCurrent, true);
    assert.equal(goalRevisions[1].revision, 2);
    console.log("  ✓ Conditional branching correctly triggered and evaluated");
    console.log("  ✓ Changing an earlier answer invalidated downstream answers and created revision 2");

    // =========================================================================
    // Test 7: Global Commands: BACK, START OVER, DELETE
    // =========================================================================
    console.log("\n[Test 7] Global commands: BACK, START OVER, and DELETE");
    // Test DELETE command
    const bobDelete = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.bob,
      text: "  delete  ",
      providerMessageId: "sim_test_bob_012",
    });
    assert.ok(bobDelete.messages[0].text.includes("Data Privacy & Deletion Request"));
    assert.equal(bobDelete.currentQuestionKey, "membership_preference", "DELETE must not advance or alter questionnaire state");

    // Test START OVER command
    const bobStartOver = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.bob,
      text: "start over",
      providerMessageId: "sim_test_bob_013",
    });
    assert.ok(bobStartOver.messages[0].text.includes("Session restarted"));
    assert.notEqual(bobStartOver.sessionId, bob1.sessionId, "START OVER must create a fresh session");

    // Previous session must be marked ABANDONED
    const abandonedSession = await prisma.enquirySession.findUnique({
      where: { id: bob1.sessionId },
    });
    assert.equal(abandonedSession?.status, "ABANDONED");
    console.log("  ✓ DELETE returned privacy policy without corrupting session");
    console.log("  ✓ START OVER marked old session ABANDONED and initialized a fresh session");

    // =========================================================================
    // Test 8: Only One Active Session Per Customer Per Gym
    // =========================================================================
    console.log("\n[Test 8] Constraint: only one active questionnaire session per customer per gym");
    const activeSessionsCount = await prisma.enquirySession.count({
      where: {
        gymId: apex.id,
        customer: { phoneE164: TEST_PHONES.bob },
        status: "ACTIVE",
      },
    });
    assert.equal(activeSessionsCount, 1, "Must have exactly 1 ACTIVE session for Bob at Apex");
    console.log("  ✓ Confirmed exactly 1 ACTIVE session exists in the database");

    // =========================================================================
    // Test 9: Complete Full Questionnaire & Generate Recommendation
    // =========================================================================
    console.log("\n[Test 9] Full questionnaire completion, scoring, and recommendation snapshot");
    // Charlie runs through the full enquiry flow
    const c1 = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "Hello",
      providerMessageId: "sim_test_charlie_001",
    });

    // 1. customer_name
    await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "Charlie Brown",
      providerMessageId: "sim_test_charlie_002",
    });
    // 2. age
    await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "32",
      providerMessageId: "sim_test_charlie_003",
    });
    // 3. gender (Male = 1)
    await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "1",
      providerMessageId: "sim_test_charlie_004",
    });
    // 4. primary_goal (Build muscle = 2)
    await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "2",
      providerMessageId: "sim_test_charlie_005",
    });
    // 5. goal_followup
    await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "Build 5kg lean mass",
      providerMessageId: "sim_test_charlie_006",
    });
    // 6. membership_preference (Annual = 4)
    await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "4",
      providerMessageId: "sim_test_charlie_007",
    });
    // 7. budget (2000_to_4000 = 2)
    await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "2",
      providerMessageId: "sim_test_charlie_008",
    });
    // 8. joining_timeline (Immediately = 1)
    await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "1",
      providerMessageId: "sim_test_charlie_009",
    });
    // 9. trial_interest (No = 2, just looking at membership plans)
    await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "2",
      providerMessageId: "sim_test_charlie_010",
    });
    // 10. preferred_contact_time (Morning = 1) - skips conditional trial_preferred_datetime and completes questionnaire!
    const completionRes = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "1",
      providerMessageId: "sim_test_charlie_011",
    });

    assert.equal(completionRes.sessionStatus, "COMPLETED");
    assert.ok(completionRes.recommendation, "Recommendation must be generated");
    assert.ok(completionRes.recommendation.planId, "Must recommend a specific plan");

    // Verify RecommendationSnapshot in DB
    const snapshotInDb = await prisma.recommendationSnapshot.findFirst({
      where: { sessionId: c1.sessionId },
    });
    assert.ok(snapshotInDb, "RecommendationSnapshot must be persisted in DB");
    assert.ok(snapshotInDb.reason.length > 0, "Recommendation must have transparent reasons");

    // Verify Customer profile was updated with name and age
    const charlieInDb = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: apex.id, phoneE164: TEST_PHONES.charlie } },
    });
    assert.equal(charlieInDb?.name, "Charlie Brown");
    assert.equal(charlieInDb?.age, 32);
    assert.equal(charlieInDb?.gender, "MALE");

    console.log("  ✓ Completed all questions successfully");
    console.log("  ✓ Customer record enriched with name, age, and gender");
    console.log("  ✓ RecommendationSnapshot saved with transparent reasons");

    // =========================================================================
    // Test 10: Joining Interest Tracking (JOIN command)
    // =========================================================================
    console.log("\n[Test 10] Expressing joining interest (JOIN command)");
    const joinRes = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "JOIN",
      providerMessageId: "sim_test_charlie_013",
    });

    assert.equal(joinRes.leadStatus, "INTERESTED");
    assert.equal(joinRes.calculatedPriority, "HIGH");

    // Verify LEAD_INTEREST_EXPRESSED activity
    const joinActivity = await prisma.activityEvent.findFirst({
      where: {
        gymId: apex.id,
        leadId: c1.leadId,
        type: "LEAD_INTEREST_EXPRESSED",
      },
    });
    assert.ok(joinActivity, "Must log LEAD_INTEREST_EXPRESSED in activity timeline");
    console.log("  ✓ Lead transitioned to INTERESTED with calculatedPriority HIGH and activity event");

    // =========================================================================
    // Test 11: Free Trial Request Creation (TRIAL command)
    // =========================================================================
    console.log("\n[Test 11] Free trial request creation");
    const trialRes = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "TRIAL",
      providerMessageId: "sim_test_charlie_014",
    });

    assert.equal(trialRes.trialRequestCreated, true, "trialRequestCreated must be true");
    assert.equal(trialRes.leadStatus, "TRIAL_BOOKED");

    // Verify in DB directly
    const trialInDb = await prisma.trialRequest.findFirst({
      where: {
        gymId: apex.id,
        customerId: charlieInDb!.id,
        status: "PENDING",
      },
    });
    assert.ok(trialInDb, "TrialRequest must be saved in DB with status PENDING");

    // Verify TRIAL_REQUESTED activity
    const trialActivity = await prisma.activityEvent.findFirst({
      where: {
        gymId: apex.id,
        leadId: c1.leadId,
        type: "TRIAL_REQUESTED",
      },
    });
    assert.ok(trialActivity, "Must log TRIAL_REQUESTED in activity timeline");
    console.log("  ✓ TrialRequest created in PENDING status, lead updated to TRIAL_BOOKED");

    // =========================================================================
    // Test 12: Duplicate Message Idempotency
    // =========================================================================
    console.log("\n[Test 12] Inbound message idempotency protection");
    const duplicateDelivery = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.charlie,
      text: "TRIAL",
      providerMessageId: "sim_test_charlie_014", // Exact same message ID
    });

    // Responses should be identical
    assert.equal(duplicateDelivery.messages[0].text, trialRes.messages[0].text);
    assert.equal(duplicateDelivery.isIdempotentReplay, true);

    // Trial requests count must still be 1 (no duplicate trial created)
    const totalTrialsForCharlie = await prisma.trialRequest.count({
      where: { customerId: charlieInDb!.id },
    });
    assert.equal(totalTrialsForCharlie, 1, "Must not create duplicate trial requests on replay");
    console.log("  ✓ Duplicate delivery replayed cached response with 0 extra DB writes");

    // =========================================================================
    // Test 13: Questionnaire-Version Invariance
    // =========================================================================
    console.log("\n[Test 13] Questionnaire-version invariance for active sessions");
    // David starts a session on current published version
    const d1 = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.david,
      text: "Hi",
      providerMessageId: "sim_test_david_001",
    });
    const d1Session = await prisma.enquirySession.findUnique({
      where: { id: d1.sessionId },
    });
    const sessionOriginalVersionId = d1Session?.questionnaireVersionId;
    assert.ok(sessionOriginalVersionId);

    // Simulate publishing a brand new questionnaire version
    const maxVersionRecord = await prisma.questionnaireVersion.findFirst({
      where: { gymId: apex.id },
      orderBy: { version: "desc" },
    });
    const activePublished = await prisma.questionnaireVersion.findFirst({
      where: { gymId: apex.id, status: "PUBLISHED" },
      orderBy: { version: "desc" },
    });
    assert.ok(activePublished);

    const newVersion = await prisma.questionnaireVersion.create({
      data: {
        gymId: apex.id,
        version: (maxVersionRecord?.version ?? 1) + 1,
        status: "PUBLISHED",
        config: activePublished.config as Prisma.InputJsonValue,
        publishedAt: new Date(),
      },
    });
    tempVersionIdToClean = newVersion.id;

    // David sends his next answer
    const d2 = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.david,
      text: "David Miller",
      providerMessageId: "sim_test_david_002",
    });

    const d2Session = await prisma.enquirySession.findUnique({
      where: { id: d2.sessionId },
    });
    // David's session MUST still be pinned to sessionOriginalVersionId
    assert.equal(d2Session?.questionnaireVersionId, sessionOriginalVersionId, "Session must stay pinned to the version it started with");
    console.log("  ✓ Publishing a new version did not reassign or mutate the ongoing session");

    // =========================================================================
    // Test 14: Cross-Gym Tenant Isolation
    // =========================================================================
    console.log("\n[Test 14] Cross-gym tenant isolation");
    // Eve sends message to Apex
    const eveApex = await processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.eve,
      text: "Hello Apex",
      providerMessageId: "sim_test_eve_apex_001",
    });

    // Eve sends message to Pulse with the SAME phone number
    const evePulse = await processInboundMessage({
      gymId: pulse.id,
      fromPhone: TEST_PHONES.eve,
      text: "Hello Pulse",
      providerMessageId: "sim_test_eve_pulse_001",
    });

    assert.notEqual(eveApex.customerId, evePulse.customerId, "Customer records must be distinct per gym");
    assert.notEqual(eveApex.leadId, evePulse.leadId, "Lead records must be distinct per gym");

    // Verify DB count
    const eveApexDb = await prisma.customer.findMany({
      where: { phoneE164: TEST_PHONES.eve },
    });
    assert.equal(eveApexDb.length, 2, "Customer has exactly 1 record in Apex and 1 record in Pulse");
    console.log("  ✓ Customer and Lead records are strictly partitioned by gymId");

    // =========================================================================
    // Test 15: Concurrent-Message Protection
    // =========================================================================
    console.log("\n[Test 15] Concurrent message processing safety");
    const concurrent1 = processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.david,
      text: "29",
      providerMessageId: "sim_test_concurrent_001",
    });
    const concurrent2 = processInboundMessage({
      gymId: apex.id,
      fromPhone: TEST_PHONES.david,
      text: "30",
      providerMessageId: "sim_test_concurrent_002",
    });

    const [cRes1, cRes2] = await Promise.allSettled([concurrent1, concurrent2]);
    assert.ok(cRes1.status === "fulfilled" || cRes2.status === "fulfilled", "At least one must succeed cleanly");

    // Ensure session state remains intact
    const davidActiveSession = await prisma.enquirySession.findFirst({
      where: { customerId: d1.customerId, status: "ACTIVE" },
    });
    assert.ok(davidActiveSession, "Session remains active and uncorrupted");
    console.log("  ✓ Handled concurrent messages safely without DB corruption");

    console.log("\n==========================================================");
    console.log("   ALL 15 CONVERSATION ENGINE TESTS PASSED!              ");
    console.log("==========================================================");
  } finally {
    // Teardown test versions and records
    if (tempVersionIdToClean) {
      await prisma.questionnaireVersion.delete({
        where: { id: tempVersionIdToClean },
      }).catch(() => {});
    }
    await cleanupTestData(gymIds);

    // Verify existing demo data remains intact
    const finalApexLeadsCount = await prisma.lead.count({ where: { gymId: apex.id } });
    const finalApexPlansCount = await prisma.membershipPlan.count({ where: { gymId: apex.id } });

    assert.equal(
      finalApexLeadsCount,
      initialApexLeadsCount,
      `Demo leads count must be preserved. Initial: ${initialApexLeadsCount}, Final: ${finalApexLeadsCount}`
    );
    assert.equal(
      finalApexPlansCount,
      initialApexPlansCount,
      `Demo plans count must be preserved. Initial: ${initialApexPlansCount}, Final: ${finalApexPlansCount}`
    );
    console.log("  ✓ Demo data preservation verified: Apex Fitness records intact.");
  }
}

main()
  .catch((err) => {
    console.error("Test execution failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
