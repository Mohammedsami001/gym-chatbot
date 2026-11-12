import "dotenv/config";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { ensureSafeTestDatabase, validateSyntheticTestPhones } from "./test-db-safety";

// Verify test database safety before connecting or executing destructive operations
ensureSafeTestDatabase();
process.env.BOTSAILOR_GYM_SLUG ||= "fitnessclub-test-gym";

import { prisma } from "../src/lib/prisma";
import { POST } from "../src/app/api/webhook/botsailor/route";
import { listLeadsForGym } from "../src/lib/gym-data";

const TEST_SECRET = process.env.BOTSAILOR_WEBHOOK_SECRET || "botsailor_gymflow_secret_key_2026";

// Dedicated test numbers for PR 1.1 test suite
const PHONE_1 = "+919876502201"; // Case 1: New customer sends Hi with empty custom_fields
const PHONE_2 = "+919876502202"; // Case 2: New customer sends Hi with populated historical custom_fields
const PHONE_3 = "+919876502203"; // Case 3: Existing customer sends Hi with old cached custom_fields
const PHONE_4 = "+919876502204"; // Case 4: Existing staff-updated customer info not overwritten
const PHONE_7 = "+919876502207"; // Case 7: Genuine verified questionnaire submission
const PHONE_8 = "+919876502208"; // Case 8: Incoming messages create ACTIVE sessions
const PHONE_9 = "+919876502209"; // Case 9: Existing customer and Lead reuse
const PHONE_D1 = "+919876503301"; // Devin Issue 1: Cached profiles on text-less event
const PHONE_D2 = "+919876503302"; // Devin Issue 2: Form submissions importing stale profile answers
const PHONE_D3 = "+919876503303"; // Devin Issue 3: Button markers discarding submitted answers
const PHONE_D4 = "+919876503304"; // Devin Issue 4: Follow-up messages hiding completed questionnaire answers
const PHONE_D5 = "+919876503305"; // Devin Issue 5: Nested profile values bypassing storage limits

const ALL_TEST_PHONES = [
  PHONE_1,
  PHONE_2,
  PHONE_3,
  PHONE_4,
  PHONE_7,
  PHONE_8,
  PHONE_9,
  PHONE_D1,
  PHONE_D2,
  PHONE_D3,
  PHONE_D4,
  PHONE_D5,
];

async function cleanupTestData() {
  console.log("Cleaning up test records for PR1.1 test suite...");
  validateSyntheticTestPhones(ALL_TEST_PHONES);

  const existingCustomers = await prisma.customer.findMany({
    where: { phoneE164: { in: ALL_TEST_PHONES } },
    select: { id: true },
  });

  for (const customer of existingCustomers) {
    const sessions = await prisma.enquirySession.findMany({
      where: { customerId: customer.id },
      select: { id: true },
    });
    const sessionIds = sessions.map((s) => s.id);

    await prisma.activityEvent.deleteMany({
      where: {
        OR: [{ customerId: customer.id }, { sessionId: { in: sessionIds } }],
      },
    });

    await prisma.answerHistory.deleteMany({
      where: { sessionId: { in: sessionIds } },
    });

    await prisma.trialRequest.deleteMany({
      where: { customerId: customer.id },
    });

    await prisma.enquirySession.deleteMany({
      where: { customerId: customer.id },
    });

    await prisma.followUp.deleteMany({
      where: { customerId: customer.id },
    });

    await prisma.lead.deleteMany({
      where: { customerId: customer.id },
    });

    await prisma.customer.delete({
      where: { id: customer.id },
    });
  }

  await prisma.webhookEvent.deleteMany({
    where: { phoneE164: { in: ALL_TEST_PHONES } },
  });

  console.log("Cleanup complete.\n");
}

function makeRequest(
  body: Record<string, unknown>,
  secret: string = TEST_SECRET,
  gymSlug: string = "fitnessclub-test-gym"
) {
  const url = `http://localhost:3000/api/webhook/botsailor?secret=${encodeURIComponent(secret)}&gym=${encodeURIComponent(gymSlug)}`;
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-botsailor-secret": secret,
    },
    body: JSON.stringify(body),
  });
}

async function runTestSuite() {
  console.log("================================================================================");
  console.log("PR 1.1 — DATA INTEGRITY & HISTORICAL DATA TEST SUITE");
  console.log("================================================================================\n");

  await cleanupTestData();

  const testGym = await prisma.gym.findFirst({
    where: { slug: "fitnessclub-test-gym" },
  });
  assert(testGym, "Test gym 'fitnessclub-test-gym' must exist in database.");

  // -------------------------------------------------------------------------
  // TEST 1: New customer sends "Hi" with empty custom_fields
  // -------------------------------------------------------------------------
  console.log("Test 1: New customer sends 'Hi' with empty custom_fields...");
  {
    const req = makeRequest({
      phone: PHONE_1,
      message: "Hi",
      custom_fields: {},
    });
    const res = await POST(req);
    assert.equal(res.status, 200, "Should return HTTP 200");
    const json = await res.json();
    assert.equal(json.action, "created", "Action should be created");
    assert.equal(json.eventType, "INCOMING_MESSAGE", "Event type should be INCOMING_MESSAGE");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_1 } },
      include: {
        lead: {
          include: {
            enquirySessions: {
              include: { answers: true },
            },
          },
        },
      },
    });

    assert(customer, "Customer must be created in DB");
    assert.equal(customer.name, null, "Name should be null when not provided");
    assert.equal(customer.lead?.status, "NEW", "Lead status must be NEW");
    assert.ok(
      customer.lead?.calculatedPriority === "LOW" || customer.lead?.calculatedPriority === "MEDIUM",
      "Priority should be LOW (under PR3 rules) or default MEDIUM"
    );

    // Must have active session
    const activeSession = customer.lead?.enquirySessions.find((s) => s.status === "ACTIVE");
    assert(activeSession, "An ACTIVE enquiry session must exist");
    assert.equal(activeSession.completedAt, null, "Session must not be completed");

    // AnswerHistory must be EMPTY
    const answersCount = await prisma.answerHistory.count({
      where: { sessionId: activeSession.id },
    });
    assert.equal(answersCount, 0, "AnswerHistory must have 0 records for casual greeting");

    // ActivityEvent check
    const activity = await prisma.activityEvent.findFirst({
      where: { gymId: testGym.id, customerId: customer.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(
      activity?.type,
      "BOTSAILOR_LEAD_CREATED",
      "Activity event should be BOTSAILOR_LEAD_CREATED"
    );
    assert.equal(
      (activity?.metadata as { eventType?: string } | null)?.eventType,
      "INCOMING_MESSAGE"
    );

    console.log(
      "  ✓ Test 1 passed: New customer created, Lead status NEW, 0 answers in AnswerHistory."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 2: New customer sends "Hi" with populated historical custom_fields
  // -------------------------------------------------------------------------
  console.log("\nTest 2: New customer sends 'Hi' with populated historical custom_fields...");
  {
    const req = makeRequest({
      phone: PHONE_2,
      message: "Hi",
      name: "Historical Alice",
      custom_fields: {
        full_name: "Historical Alice",
        age: 28,
        gender: "female",
        fitness_goal: "Weight Loss",
        membership_plan: "Annual Pass",
      },
    });
    const res = await POST(req);
    assert.equal(res.status, 200, "Should return HTTP 200");
    const json = await res.json();
    assert.equal(json.action, "created");
    assert.equal(json.eventType, "INCOMING_MESSAGE");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_2 } },
      include: {
        lead: {
          include: {
            enquirySessions: {
              include: { answers: true },
            },
          },
        },
      },
    });

    assert(customer, "Customer must be created in DB");
    // Initial contact profile can safely use historical attributes
    assert.equal(customer.name, "Historical Alice", "Initial contact name safely initialized");
    assert.equal(customer.age, 28, "Initial contact age safely initialized");
    assert.equal(customer.gender, "FEMALE", "Initial contact gender safely initialized");

    // Lead must be NEW, not immediately escalated
    assert.equal(customer.lead?.status, "NEW", "Lead status must be NEW");

    // Session must be ACTIVE and NOT completed
    const session = customer.lead?.enquirySessions[0];
    assert(session, "Session must exist");
    assert.equal(session.status, "ACTIVE", "Session must remain ACTIVE");
    assert.equal(session.completedAt, null, "Session completedAt must be null");

    // CRITICAL: AnswerHistory must NOT contain cached custom_fields as newly submitted answers!
    const answersCount = await prisma.answerHistory.count({
      where: { sessionId: session.id },
    });
    assert.equal(
      answersCount,
      0,
      "AnswerHistory must NOT contain cached custom_fields for incoming greeting!"
    );

    // Check imported profile in ActivityEvent metadata
    const activity = await prisma.activityEvent.findFirst({
      where: { gymId: testGym.id, customerId: customer.id },
      orderBy: { createdAt: "desc" },
    });
    assert(activity, "ActivityEvent must exist");
    const meta = activity.metadata as {
      eventType?: string;
      importedProfile?: { fitness_goal?: string };
    } | null;
    assert(meta, "Activity metadata must exist");
    assert.equal(meta.eventType, "INCOMING_MESSAGE");
    assert(meta.importedProfile, "importedProfile must be captured in metadata for auditability");
    assert.equal(meta.importedProfile.fitness_goal, "Weight Loss");

    // Dashboard check: listLeadsForGym should show 0 questionnaire responses
    const dashboardLeads = await listLeadsForGym(testGym.id);
    const leadInDashboard = dashboardLeads.find((l) => l.customer.phoneE164 === PHONE_2);
    assert(leadInDashboard, "Lead must appear on dashboard");
    const dashboardAnswersCount = leadInDashboard.enquirySessions[0]?.answers?.length || 0;
    assert.equal(
      dashboardAnswersCount,
      0,
      "Dashboard must show 0 questionnaire answers for casual 'Hi'"
    );

    console.log(
      "  ✓ Test 2 passed: Initial demographic fields safely set on Contact, 0 answers in AnswerHistory, importedProfile stored in metadata, dashboard shows 0 questionnaire answers."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 3: Existing customer sends "Hi" with old cached custom_fields
  // -------------------------------------------------------------------------
  console.log("\nTest 3: Existing customer sends 'Hi' with old cached custom_fields...");
  {
    // First touch
    const req1 = makeRequest({
      phone: PHONE_3,
      message: "Hello",
    });
    const res1 = await POST(req1);
    assert.equal(res1.status, 200);

    const custBefore = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_3 } },
      include: { lead: { include: { enquirySessions: true } } },
    });
    assert(custBefore);
    const initialLeadId = custBefore.lead?.id;
    const initialSessionId = custBefore.lead?.enquirySessions[0]?.id;

    // Second message: Customer sends "Hi" with cached custom_fields
    const req2 = makeRequest({
      phone: PHONE_3,
      message: "Hi again",
      custom_fields: {
        full_name: "Cached Name",
        fitness_goal: "Endurance",
      },
    });
    const res2 = await POST(req2);
    assert.equal(res2.status, 200);
    const json2 = await res2.json();
    assert.equal(json2.action, "updated");
    assert.equal(json2.eventType, "INCOMING_MESSAGE");

    // Ensure customer, lead, and session were reused
    const custAfter = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_3 } },
      include: { lead: { include: { enquirySessions: true } } },
    });
    assert.equal(custAfter?.lead?.id, initialLeadId, "Lead must be reused, not duplicated");
    assert.equal(
      custAfter?.lead?.enquirySessions[0]?.id,
      initialSessionId,
      "Session must be reused"
    );
    assert.equal(
      custAfter?.lead?.enquirySessions[0]?.status,
      "ACTIVE",
      "Session must remain ACTIVE"
    );

    // AnswerHistory must still have 0 records
    const answersCount = await prisma.answerHistory.count({
      where: { sessionId: initialSessionId },
    });
    assert.equal(
      answersCount,
      0,
      "No AnswerHistory records should be added for cached fields on casual message"
    );

    console.log(
      "  ✓ Test 3 passed: Existing customer and session reused, 0 answers added to AnswerHistory."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 4: Existing staff-updated customer information is not overwritten
  // -------------------------------------------------------------------------
  console.log(
    "\nTest 4: Existing staff-updated customer information is NOT overwritten by cached BotSailor attributes..."
  );
  {
    // 1. Create customer first
    const req1 = makeRequest({
      phone: PHONE_4,
      message: "Hi",
    });
    await POST(req1);

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_4 } },
    });
    assert(customer);

    // 2. Staff updates customer information in GymFlow
    await prisma.customer.update({
      where: { id: customer.id },
      data: {
        name: "Staff Set Name",
        age: 42,
        gender: "MALE",
      },
    });

    // 3. Customer sends a casual message ("Hi"), but BotSailor payload contains stale cached fields
    const req2 = makeRequest({
      phone: PHONE_4,
      message: "Hi, I have a question",
      custom_fields: {
        full_name: "Stale BotSailor Name",
        age: 21,
        gender: "female",
      },
    });
    const res2 = await POST(req2);
    assert.equal(res2.status, 200);

    // 4. Verify GymFlow customer information remains UNCHANGED
    const customerAfter = await prisma.customer.findUnique({
      where: { id: customer.id },
    });
    assert.equal(
      customerAfter?.name,
      "Staff Set Name",
      "GymFlow staff-entered name must NOT be overwritten by cached BotSailor data!"
    );
    assert.equal(customerAfter?.age, 42, "GymFlow staff-entered age must NOT be overwritten!");
    assert.equal(
      customerAfter?.gender,
      "MALE",
      "GymFlow staff-entered gender must NOT be overwritten!"
    );

    console.log(
      "  ✓ Test 4 passed: Staff-entered customer information strictly preserved against stale BotSailor attributes."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 5: Historical fields do not generate new AnswerHistory records
  // -------------------------------------------------------------------------
  console.log("\nTest 5: Historical fields do not generate new AnswerHistory records...");
  {
    // Verified across Test 1, Test 2, Test 3, and Test 4.
    const allSessions = await prisma.enquirySession.findMany({
      where: {
        customer: {
          phoneE164: { in: [PHONE_1, PHONE_2, PHONE_3, PHONE_4] },
        },
      },
      select: { id: true },
    });
    const count = await prisma.answerHistory.count({
      where: { sessionId: { in: allSessions.map((s) => s.id) } },
    });
    assert.equal(count, 0, "Total AnswerHistory count across all greeting interactions must be 0!");
    console.log(
      "  ✓ Test 5 passed: Exactly 0 AnswerHistory records created across all greeting tests."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 6: Historical fields do not mark questionnaire as completed
  // -------------------------------------------------------------------------
  console.log("\nTest 6: Historical fields do not mark questionnaire as completed...");
  {
    const allSessions = await prisma.enquirySession.findMany({
      where: {
        customer: {
          phoneE164: { in: [PHONE_1, PHONE_2, PHONE_3, PHONE_4] },
        },
      },
    });
    for (const s of allSessions) {
      assert.equal(s.status, "ACTIVE", `Session ${s.id} must be ACTIVE`);
      assert.equal(s.completedAt, null, `Session ${s.id} completedAt must be null`);
    }
    console.log("  ✓ Test 6 passed: All sessions remain ACTIVE with completedAt null.");
  }

  // -------------------------------------------------------------------------
  // TEST 7: Genuine verified questionnaire submission is processed correctly
  // -------------------------------------------------------------------------
  console.log("\nTest 7: Genuine verified questionnaire submission is processed correctly...");
  {
    // Step 1: Customer sends "Hi" first
    const req1 = makeRequest({
      phone: PHONE_7,
      message: "Hi",
    });
    await POST(req1);

    // Step 2: Customer completes questionnaire flow and submits actual form answers
    const req2 = makeRequest({
      phone: PHONE_7,
      event: "form_submission",
      action: "flow_completed",
      answers: {
        primary_goal: "Hypertrophy",
        fitness_goal: "Hypertrophy",
        experience_level: "Advanced",
        workout_frequency: "5_days",
      },
    });
    const res2 = await POST(req2);
    assert.equal(res2.status, 200);
    const json2 = await res2.json();
    assert.equal(
      json2.eventType,
      "CUSTOMER_DETAILS_SUBMISSION",
      "Should be classified as CUSTOMER_DETAILS_SUBMISSION"
    );
    assert(json2.answersCount > 0, "Substantive answers must be recorded");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_7 } },
      include: {
        lead: {
          include: {
            enquirySessions: {
              include: { answers: true },
            },
          },
        },
      },
    });

    const session = customer?.lead?.enquirySessions[0];
    assert(session, "Session must exist");
    assert.equal(
      session.status,
      "COMPLETED",
      "Session must be marked COMPLETED for explicit flow_completed action"
    );
    assert(session.completedAt !== null, "Session completedAt must be set");

    // AnswerHistory MUST contain the answers
    const answers = await prisma.answerHistory.findMany({
      where: { sessionId: session.id },
    });
    assert(answers.length >= 2, "AnswerHistory must contain the submitted questionnaire answers");
    const goalAnswer = answers.find((a) => a.questionKey === "fitness_goal");
    assert.equal(goalAnswer?.value, "Hypertrophy");

    // ActivityEvent (in PR 2 with Devin Issue 3 fix, flow completion with answers logs BOTSAILOR_QUESTIONNAIRE_COMPLETED)
    const activity = await prisma.activityEvent.findFirst({
      where: { gymId: testGym.id, customerId: customer?.id },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(
      activity?.type === "BOTSAILOR_QUESTIONNAIRE_COMPLETED" ||
        activity?.type === "BOTSAILOR_LEAD_UPDATED",
      `Expected questionnaire completion or lead updated, got ${activity?.type}`
    );

    console.log(
      `  ✓ Test 7 passed: Genuine submission recorded ${answers.length} answers, session marked COMPLETED.`
    );
  }

  // -------------------------------------------------------------------------
  // TEST 8: Incoming messages create ACTIVE sessions
  // -------------------------------------------------------------------------
  console.log("\nTest 8: Incoming messages create ACTIVE sessions...");
  {
    const req = makeRequest({
      phone: PHONE_8,
      message: "Hey there!",
    });
    const res = await POST(req);
    assert.equal(res.status, 200);

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_8 } },
      include: {
        lead: {
          include: {
            enquirySessions: {
              include: { questionnaireVersion: true },
            },
          },
        },
      },
    });

    const session = customer?.lead?.enquirySessions[0];
    assert(session, "EnquirySession must be created");
    assert.equal(session.status, "ACTIVE", "Session must be ACTIVE");
    assert(session.questionnaireVersionId, "Session must have questionnaireVersion attached");
    assert.equal(session.completedAt, null, "completedAt must be null");

    console.log(
      "  ✓ Test 8 passed: Incoming message created ACTIVE session with attached questionnaireVersion."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 9: Existing customer and Lead are reused
  // -------------------------------------------------------------------------
  console.log("\nTest 9: Existing customer and Lead are reused across multiple messages...");
  {
    const req1 = makeRequest({
      phone: PHONE_9,
      message: "First message",
    });
    await POST(req1);

    const cust1 = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_9 } },
      include: { lead: true },
    });
    assert(cust1);
    const originalCustomerId = cust1.id;
    const originalLeadId = cust1.lead?.id;

    // Send second and third messages
    await POST(makeRequest({ phone: PHONE_9, message: "Second message" }));
    await POST(makeRequest({ phone: PHONE_9, message: "Third message" }));

    // Count customer and lead records
    const custCount = await prisma.customer.count({
      where: { gymId: testGym.id, phoneE164: PHONE_9 },
    });
    const leadCount = await prisma.lead.count({
      where: { gymId: testGym.id, customerId: originalCustomerId },
    });

    assert.equal(custCount, 1, "There must be exactly ONE customer record");
    assert.equal(leadCount, 1, "There must be exactly ONE lead record");

    const custFinal = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_9 } },
      include: { lead: true },
    });
    assert.equal(custFinal?.id, originalCustomerId, "Customer ID must not change");
    assert.equal(custFinal?.lead?.id, originalLeadId, "Lead ID must not change");

    console.log("  ✓ Test 9 passed: Customer and Lead records reused without duplication.");
  }

  // -------------------------------------------------------------------------
  // TEST 10: Invalid phone and unauthorized webhook requests remain rejected
  // -------------------------------------------------------------------------
  console.log("\nTest 10: Invalid phone and unauthorized webhook requests remain rejected...");
  {
    // Missing phone returns HTTP 400 Bad Request
    const reqBadPhone = makeRequest({
      phone: "",
      message: "Hi",
    });
    const resBadPhone = await POST(reqBadPhone);
    assert.equal(resBadPhone.status, 400, "Empty phone must return HTTP 400");

    // Invalid phone string
    const reqInvalidPhone = makeRequest({
      phone: "invalid_not_a_phone",
      message: "Hi",
    });
    const resInvalidPhone = await POST(reqInvalidPhone);
    assert.equal(resInvalidPhone.status, 400, "Invalid phone should return HTTP 400");

    // Unauthorized (wrong secret)
    const reqUnauthorized = makeRequest({ phone: "+919876509999", message: "Hi" }, "wrong_secret");
    const resUnauthorized = await POST(reqUnauthorized);
    assert.equal(resUnauthorized.status, 401, "Wrong secret must return HTTP 401");

    console.log(
      "  ✓ Test 10 passed: Invalid phones skipped/rejected and unauthorized requests return 401."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 11 (Devin Issue 1): Cached profiles on text-less event do not become questionnaire answers
  // -------------------------------------------------------------------------
  console.log(
    "\nTest 11 (Devin Issue 1): Text-less event carrying cached custom_fields does NOT create answers..."
  );
  {
    // Create customer first with staff-set age 42
    await POST(makeRequest({ phone: PHONE_D1, message: "Hi" }));
    const cust = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_D1 } },
    });
    assert(cust);
    await prisma.customer.update({
      where: { id: cust.id },
      data: { name: "Staff Master", age: 42 },
    });

    // Deliver text-less event with cached custom_fields
    const reqTextless = makeRequest({
      phone: PHONE_D1,
      event: "message_received",
      custom_fields: { age: 21, fitness_goal: "Weight Loss" },
    });
    const resTextless = await POST(reqTextless);
    assert.equal(resTextless.status, 200);
    const jsonTextless = await resTextless.json();
    assert.equal(
      jsonTextless.eventType,
      "UNKNOWN",
      "Text-less cached profile should be classified UNKNOWN, not SUBMISSION"
    );

    // Verify age was NOT overwritten to 21
    const custAfter = await prisma.customer.findUnique({
      where: { id: cust.id },
      include: { enquirySessions: { include: { answers: true } } },
    });
    assert.equal(
      custAfter?.age,
      42,
      "Staff-set age 42 must NOT be overwritten by cached custom_fields on text-less event"
    );
    assert.equal(
      custAfter?.enquirySessions[0]?.answers.length,
      0,
      "No answers should be written to AnswerHistory"
    );

    console.log(
      "  ✓ Test 11 passed: Text-less event with cached profile safely classified as UNKNOWN without overwriting customer or creating answers."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 12 (Devin Issue 2): Form submissions do not import stale profile answers
  // -------------------------------------------------------------------------
  console.log(
    "\nTest 12 (Devin Issue 2): Form submission with cached custom_fields does NOT import stale profile fields..."
  );
  {
    // Customer submits only experience_level, but BotSailor attaches cached custom_fields (fitness_goal: Strength, age: 20)
    const reqSubmission = makeRequest({
      phone: PHONE_D2,
      event: "form_submission",
      answers: { experience_level: "Beginner" },
      custom_fields: { fitness_goal: "Strength", age: 20 },
    });
    const resSubmission = await POST(reqSubmission);
    assert.equal(resSubmission.status, 200);
    const jsonSubmission = await resSubmission.json();
    assert.equal(jsonSubmission.eventType, "CUSTOMER_DETAILS_SUBMISSION");
    assert.equal(
      jsonSubmission.answersCount,
      1,
      "Only the 1 submitted answer (experience_level) should be recorded"
    );

    const cust = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_D2 } },
      include: {
        enquirySessions: {
          include: { answers: true },
        },
      },
    });
    assert(cust);
    const storedAnswers = cust.enquirySessions[0]?.answers || [];
    assert.equal(storedAnswers.length, 1, "AnswerHistory must contain ONLY the 1 submitted answer");
    assert.equal(storedAnswers[0].questionKey, "experience_level");
    assert.equal(storedAnswers[0].value, "Beginner");

    // Verify fitness_goal from custom_fields was NOT written as an answer
    const hasGoalAnswer = storedAnswers.some((a) => a.questionKey === "fitness_goal");
    assert.equal(
      hasGoalAnswer,
      false,
      "Stale fitness_goal from custom_fields must NOT be saved into AnswerHistory"
    );

    console.log(
      "  ✓ Test 12 passed: Form submission saves only dedicated answers without polluting AnswerHistory with cached profile fields."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 13 (Devin Issue 3): Button markers do not discard submitted answers
  // -------------------------------------------------------------------------
  console.log(
    "\nTest 13 (Devin Issue 3): Button payload alongside flow_completed does NOT discard submitted answers..."
  );
  {
    const reqButtonWithSubmission = makeRequest({
      phone: PHONE_D3,
      event: "flow_completed",
      button_payload: "finish",
      answers: { fitness_goal: "Hypertrophy" },
    });
    const res = await POST(reqButtonWithSubmission);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(
      json.eventType,
      "CUSTOMER_DETAILS_SUBMISSION",
      "Explicit flow_completed must take precedence over button_payload"
    );

    const cust = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_D3 } },
      include: { enquirySessions: { include: { answers: true } } },
    });
    assert(cust);
    const session = cust.enquirySessions[0];
    assert.equal(session.status, "COMPLETED", "Session must be marked COMPLETED");
    assert(session.completedAt !== null, "Session completedAt must be set");

    const goalAnswer = session.answers.find((a) => a.questionKey === "fitness_goal");
    assert.equal(goalAnswer?.value, "Hypertrophy", "Goal answer must be saved in AnswerHistory");

    console.log(
      "  ✓ Test 13 passed: Submission with button payload correctly processed as CUSTOMER_DETAILS_SUBMISSION and completed."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 14 (Devin Issue 4): Follow-up messages do NOT hide completed questionnaire answers
  // -------------------------------------------------------------------------
  console.log(
    "\nTest 14 (Devin Issue 4): Follow-up messages do NOT hide completed questionnaire answers on dashboard..."
  );
  {
    // Step 1: Customer completes questionnaire
    const req1 = makeRequest({
      phone: PHONE_D4,
      event: "form_submission",
      action: "flow_completed",
      answers: { fitness_goal: "Hypertrophy", experience_level: "Intermediate" },
    });
    await POST(req1);

    // Verify dashboard displays the goal
    const dashboardBefore = await listLeadsForGym(testGym.id);
    const leadBefore = dashboardBefore.find((l) => l.customer.phoneE164 === PHONE_D4);
    assert(leadBefore);
    const goalBefore = leadBefore.enquirySessions[0]?.answers.find(
      (a) => a.questionKey === "fitness_goal"
    )?.value;
    assert.equal(
      goalBefore,
      "Hypertrophy",
      "Dashboard must show goal Hypertrophy before follow-up"
    );

    // Step 2: Customer sends routine follow-up message ("Thanks!")
    const reqFollowUp = makeRequest({
      phone: PHONE_D4,
      message: "Thanks!",
    });
    const resFollowUp = await POST(reqFollowUp);
    assert.equal(resFollowUp.status, 200);

    // Verify dashboard STILL displays the goal (does not spawn empty active session hiding answers)
    const dashboardAfter = await listLeadsForGym(testGym.id);
    const leadAfter = dashboardAfter.find((l) => l.customer.phoneE164 === PHONE_D4);
    assert(leadAfter);
    const goalAfter = leadAfter.enquirySessions[0]?.answers.find(
      (a) => a.questionKey === "fitness_goal"
    )?.value;
    assert.equal(
      goalAfter,
      "Hypertrophy",
      "Dashboard must STILL show goal Hypertrophy after routine follow-up message!"
    );

    console.log(
      "  ✓ Test 14 passed: Follow-up message reuses completed session; completed answers remain visible on dashboard."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 15 (Devin Issue 5): Nested profile values capped safely to prevent storage bypass
  // -------------------------------------------------------------------------
  console.log(
    "\nTest 15 (Devin Issue 5): Nested profile values in custom_fields are safely capped..."
  );
  {
    const reqNested = makeRequest({
      phone: PHONE_D5,
      message: "Hi",
      custom_fields: {
        normal_key: "normal_val",
        huge_nested_obj: {
          payload: "x".repeat(3000),
          meta: { sub: "nested" },
        },
      },
    });
    const res = await POST(reqNested);
    assert.equal(res.status, 200);

    const cust = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_D5 } },
    });
    assert(cust);

    const activity = await prisma.activityEvent.findFirst({
      where: { customerId: cust.id },
      orderBy: { createdAt: "desc" },
    });
    assert(activity);
    const meta = activity.metadata as { importedProfile?: { huge_nested_obj?: unknown } } | null;
    assert(meta?.importedProfile);
    const hugeNestedVal = meta.importedProfile.huge_nested_obj;
    assert(typeof hugeNestedVal === "string");
    assert(
      hugeNestedVal.length <= 1000,
      `Nested value length (${hugeNestedVal.length}) must be capped at 1000 characters`
    );

    console.log(
      "  ✓ Test 15 passed: Nested profile values stringified and capped to <= 1000 characters."
    );
  }

  // Cleanup after tests
  await cleanupTestData();

  console.log("\n================================================================================");
  console.log("ALL 15 TESTS (10 CORE + 5 DEVIN ISSUES) PASSED SUCCESSFULLY! ✓");
  console.log("================================================================================\n");
}

runTestSuite()
  .catch((err) => {
    console.error("Test suite failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
