import "dotenv/config";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { ensureSafeTestDatabase, validateSyntheticTestPhones } from "./test-db-safety";

// Verify test database safety before connecting or executing destructive operations
ensureSafeTestDatabase();
process.env.BOTSAILOR_GYM_SLUG ||= "fitnessclub-test-gym";

import { prisma } from "../src/lib/prisma";
import { POST } from "../src/app/api/webhook/botsailor/route";

const TEST_SECRET = process.env.BOTSAILOR_WEBHOOK_SECRET || "botsailor_gymflow_secret_key_2026";

// Dedicated test numbers for PR 2 test suite
const PHONE_1 = "+919876504001"; // Test 1: Incoming message with "Hi"
const PHONE_2 = "+919876504002"; // Test 2: Incoming message with populated historical custom_fields
const PHONE_3 = "+919876504003"; // Test 3: Incoming message with no custom_fields
const PHONE_4 = "+919876504004"; // Test 4: Membership Plans button click
const PHONE_5 = "+919876504005"; // Test 5: Free Trial button click
const PHONE_6 = "+919876504006"; // Test 6: Other menu selections
const PHONE_7 = "+919876504007"; // Test 7: Customer Details submission with valid answers
const PHONE_8 = "+919876504008"; // Test 8: Submission with button metadata and actual answers together
const PHONE_9 = "+919876504009"; // Test 9: Explicit questionnaire completion
const PHONE_10 = "+919876504010"; // Test 10: Unknown event type
const PHONE_11 = "+919876504011"; // Test 11: Missing phone number (synthetic)
const PHONE_12 = "invalid_phone_12345"; // Test 12: Invalid phone number
const PHONE_13 = "+919876504013"; // Test 13: Missing/invalid gym identifier
const PHONE_14 = "+919876504014"; // Test 14: Invalid webhook secret
const PHONE_15 = "+919876504015"; // Test 15: Existing customer & lead reuse across all 3 sources
const PHONE_16 = "+919876504016"; // Test 16: Same WhatsApp number across 2 different gyms
const PHONE_17 = "+919876504017"; // Test 17: No stale custom_fields overwriting staff edits
const PHONE_18 = "+919876504018"; // Test 18: No duplicate AnswerHistory from ordinary incoming messages
const PHONE_19 = "+919876504020"; // Devin Issue 1: Trial bookings on unclassified payloads
const PHONE_20 = "+919876504021"; // Devin Issue 2: Unrecognized source e.g. source: "whatsapp" with message
const PHONE_21 = "+919876504022"; // Devin Issue 3: Answered questionnaire completions with flow_completed
const PHONE_22 = "+919876504023"; // Devin Issue 4: action: "questionnaire_completed" aligned

const ALL_TEST_PHONES = [
  PHONE_1,
  PHONE_2,
  PHONE_3,
  PHONE_4,
  PHONE_5,
  PHONE_6,
  PHONE_7,
  PHONE_8,
  PHONE_9,
  PHONE_10,
  PHONE_11,
  PHONE_13,
  PHONE_14,
  PHONE_15,
  PHONE_16,
  PHONE_17,
  PHONE_18,
  PHONE_19,
  PHONE_20,
  PHONE_21,
  PHONE_22,
];

async function cleanupTestData() {
  console.log("Cleaning up test records for PR 2 test suite...");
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
  options: {
    secret?: string | null;
    gymSlug?: string | null;
    source?: string | null;
    headerSecret?: string | null;
    headerSource?: string | null;
  } = {}
) {
  const secret = options.secret !== undefined ? options.secret : TEST_SECRET;
  const gymSlug = options.gymSlug !== undefined ? options.gymSlug : "fitnessclub-test-gym";
  const source = options.source;

  const urlParams = new URLSearchParams();
  if (secret) urlParams.set("secret", secret);
  if (gymSlug) urlParams.set("gym", gymSlug);
  if (source) urlParams.set("source", source);

  const url = `http://localhost:3000/api/webhook/botsailor?${urlParams.toString()}`;

  const headers: Record<string, string> = {
    "content-type": "application/json",
  };

  if (options.headerSecret !== undefined) {
    if (options.headerSecret) headers["x-botsailor-secret"] = options.headerSecret;
  } else if (secret) {
    headers["x-botsailor-secret"] = secret;
  }

  if (options.headerSource) {
    headers["x-botsailor-source"] = options.headerSource;
  }

  return new NextRequest(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

async function runPR2TestSuite() {
  console.log("================================================================================");
  console.log("PR 2 — BOTSAILOR EVENT SOURCE INTEGRATION & NORMALIZATION TEST SUITE");
  console.log("================================================================================\n");

  await cleanupTestData();

  const testGym = await prisma.gym.findFirst({
    where: { slug: "fitnessclub-test-gym", status: "ACTIVE" },
  });
  assert(testGym, "Target test gym 'fitnessclub-test-gym' must exist in DB");

  const secondaryGym = await prisma.gym.findFirst({
    where: { slug: "demo-gym", status: "ACTIVE" },
  });
  assert(secondaryGym, "Secondary test gym 'demo-gym' must exist in DB");

  // -------------------------------------------------------------------------
  // TEST 1: Incoming message with text "Hi"
  // -------------------------------------------------------------------------
  console.log("Test 1: Incoming message with text 'Hi'...");
  {
    const req = makeRequest({ phone: PHONE_1, message: "Hi" }, { source: "incoming_message" });
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(json.success, true);
    assert.equal(json.action, "created");
    assert.equal(json.eventType, "INCOMING_MESSAGE");
    assert.equal(json.sourceType, "incoming_message");
    assert.equal(json.answersCount, 0);

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_1 } },
      include: { lead: { include: { enquirySessions: { include: { answers: true } } } } },
    });
    assert(customer, "Customer must exist");
    assert(customer.lead, "Lead must exist");
    const session1 = customer.lead.enquirySessions[0];
    assert(session1, "Session must exist");
    assert.equal(customer.name, null);
    assert.equal(customer.lead.status, "NEW");
    assert.equal(session1.status, "ACTIVE");
    assert.equal(session1.answers.length, 0);

    const activity = await prisma.activityEvent.findFirst({
      where: { customerId: customer.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(activity?.type, "BOTSAILOR_LEAD_CREATED");
    assert.equal(
      (activity?.metadata as { sourceType?: string } | null)?.sourceType,
      "incoming_message"
    );

    console.log(
      "  ✓ Test 1 passed: Incoming message with 'Hi' created NEW lead, ACTIVE session, 0 answers."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 2: Incoming message with populated historical custom_fields
  // -------------------------------------------------------------------------
  console.log("\nTest 2: Incoming message with populated historical custom_fields...");
  {
    const req = makeRequest(
      {
        phone: PHONE_2,
        message: "Hi",
        name: "Rohan Verma",
        custom_fields: { age: 26, fitness_goal: "Weight Loss", plan: "1 Year" },
      },
      { source: "incoming_message" }
    );
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(json.eventType, "INCOMING_MESSAGE");
    assert.equal(json.sourceType, "incoming_message");
    assert.equal(json.answersCount, 0);

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_2 } },
      include: { lead: { include: { enquirySessions: { include: { answers: true } } } } },
    });
    assert(customer, "Customer must exist");
    assert(customer.lead, "Lead must exist");
    const session2 = customer.lead.enquirySessions[0];
    assert(session2, "Session must exist");
    assert.equal(customer.name, "Rohan Verma");
    assert.equal(customer.age, 26);
    assert.equal(customer.lead.status, "NEW");
    assert.equal(session2.status, "ACTIVE");
    assert.equal(session2.answers.length, 0);

    const activity = await prisma.activityEvent.findFirst({
      where: { customerId: customer.id },
      orderBy: { createdAt: "desc" },
    });
    const meta = activity?.metadata as { importedProfile?: { plan?: string } } | null;
    assert.ok(meta?.importedProfile, "Imported profile must be stored in metadata");
    assert.equal(meta?.importedProfile?.plan, "1 Year");

    console.log(
      "  ✓ Test 2 passed: Initial demographics set, 0 answers in AnswerHistory, importedProfile in metadata."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 3: Incoming message with no custom_fields
  // -------------------------------------------------------------------------
  console.log("\nTest 3: Incoming message with no custom_fields...");
  {
    const req = makeRequest({ phone: PHONE_3, message: "Hello! What are your gym timings?" });
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(json.eventType, "INCOMING_MESSAGE");
    assert.equal(json.sourceType, "incoming_message");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_3 } },
      include: { lead: true },
    });
    assert(customer, "Customer must exist");
    assert.equal(customer.lead?.status, "NEW");

    console.log(
      "  ✓ Test 3 passed: Clean incoming message without custom fields created NEW lead."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 4: Membership Plans button click
  // -------------------------------------------------------------------------
  console.log("\nTest 4: Membership Plans button click...");
  {
    const req = makeRequest(
      {
        phone: PHONE_4,
        button_text: "Membership Plans",
        button_payload: "view_plans",
        event_id: "btn_evt_001",
      },
      { source: "button_click" }
    );
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(json.eventType, "BUTTON_CLICK");
    assert.equal(json.sourceType, "button_click");
    assert.equal(json.answersCount, 0);

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_4 } },
      include: { lead: { include: { enquirySessions: { include: { answers: true } } } } },
    });
    assert(customer, "Customer must exist from button click");
    assert(customer.lead, "Lead must exist");
    const session4 = customer.lead.enquirySessions[0];
    assert(session4, "Session must exist");
    assert.equal(customer.lead.status, "INTERESTED"); // PR6: Membership exploration qualifies as INTERESTED
    assert.equal(session4.answers.length, 0);

    const activity = await prisma.activityEvent.findFirst({
      where: { customerId: customer.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(activity?.type, "BOTSAILOR_BUTTON_CLICKED");
    const meta = activity?.metadata as {
      buttonTitle?: string;
      buttonPayload?: string;
      eventId?: string;
    } | null;
    assert.equal(meta?.buttonTitle, "Membership Plans");
    assert.equal(meta?.buttonPayload, "view_plans");
    assert.equal(meta?.eventId, "btn_evt_001");

    console.log(
      "  ✓ Test 4 passed: Button click logged as BOTSAILOR_BUTTON_CLICKED with payload and title, 0 answers."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 5: Free Trial button click
  // -------------------------------------------------------------------------
  console.log("\nTest 5: Free Trial button click...");
  {
    const req = makeRequest(
      {
        phone: PHONE_5,
        button_text: "Free Trial",
        button_payload: "opt_free_trial",
      },
      { source: "button_click" }
    );
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(json.eventType, "BUTTON_CLICK");
    assert.equal(json.sourceType, "button_click");
    assert.equal(json.answersCount, 0);

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_5 } },
      include: { lead: true },
    });
    assert(customer, "Customer created");
    assert.equal(customer.lead?.status, "INTERESTED"); // PR6: Free trial exploration qualifies as INTERESTED

    const activity = await prisma.activityEvent.findFirst({
      where: { customerId: customer.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(activity?.type, "BOTSAILOR_BUTTON_CLICKED");
    assert.equal(
      (activity?.metadata as { buttonTitle?: string } | null)?.buttonTitle,
      "Free Trial"
    );

    console.log(
      "  ✓ Test 5 passed: Free Trial button click logged cleanly without creating fake questionnaire answers."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 6: Other menu selections
  // -------------------------------------------------------------------------
  console.log("\nTest 6: Other menu selections...");
  {
    const req = makeRequest(
      {
        phone: PHONE_6,
        button_text: "Weight Loss Goal",
        button_payload: "menu_goal_weight_loss",
        menu_title: "Fitness Goals Menu",
      },
      { source: "button_click" }
    );
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(json.eventType, "BUTTON_CLICK");
    assert.equal(json.sourceType, "button_click");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_6 } },
    });
    const activity = await prisma.activityEvent.findFirst({
      where: { customerId: customer?.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(activity?.type, "BOTSAILOR_MENU_SELECTED");
    const meta = activity?.metadata as { isMenuSelection?: boolean; buttonTitle?: string } | null;
    assert.equal(meta?.isMenuSelection, true);
    assert.equal(meta?.buttonTitle, "Weight Loss Goal");

    console.log(
      "  ✓ Test 6 passed: Menu selection recognized and logged as BOTSAILOR_MENU_SELECTED."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 7: Customer Details submission with valid answers
  // -------------------------------------------------------------------------
  console.log("\nTest 7: Customer Details submission with valid answers...");
  {
    const req = makeRequest(
      {
        phone: PHONE_7,
        event: "form_submission",
        answers: {
          name: "Aarav Sharma",
          age: 29,
          gender: "male",
          fitness_goal: "Muscle Gain",
          experience_level: "Intermediate",
        },
      },
      { source: "customer_details" }
    );
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(json.eventType, "CUSTOMER_DETAILS_SUBMISSION");
    assert.equal(json.sourceType, "customer_details");
    assert(json.answersCount >= 5, "Expected at least 5 answers recorded");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_7 } },
      include: { lead: { include: { enquirySessions: { include: { answers: true } } } } },
    });
    assert(customer, "Customer must exist");
    assert(customer.lead, "Lead must exist");
    const session7 = customer.lead.enquirySessions[0];
    assert(session7, "Session must exist");
    assert.equal(customer.name, "Aarav Sharma");
    assert.equal(customer.age, 29);
    assert.equal(customer.gender, "MALE");
    assert(session7.answers.length >= 4, "Must persist dedicated answers into AnswerHistory");

    const activity = await prisma.activityEvent.findFirst({
      where: { customerId: customer.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(activity?.type, "BOTSAILOR_LEAD_UPDATED");

    console.log(
      "  ✓ Test 7 passed: Valid questionnaire answers saved to AnswerHistory, Customer demographics updated."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 8: Submission with button metadata and actual answers together
  // -------------------------------------------------------------------------
  console.log("\nTest 8: Submission with button metadata and actual answers together...");
  {
    const req = makeRequest(
      {
        phone: PHONE_8,
        button_payload: "finish_questionnaire",
        button_text: "Submit Form",
        action: "flow_completed",
        answers: {
          fitness_goal: "Strength Training",
          workout_frequency: "4 days/week",
        },
      },
      { source: "button_click" } // Source parameter claims button_click, but payload has actual answers & completion
    );
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(
      json.eventType,
      "CUSTOMER_DETAILS_SUBMISSION",
      "Precedence must give submission priority over button marker"
    );
    assert(json.answersCount >= 2, "Expected at least 2 answers");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_8 } },
      include: { lead: { include: { enquirySessions: { include: { answers: true } } } } },
    });
    assert(customer, "Customer must exist");
    assert(customer.lead, "Lead must exist");
    const session8 = customer.lead.enquirySessions[0];
    assert(session8, "Session must exist");
    assert.equal(session8.status, "COMPLETED");
    assert(session8.answers.length >= 2);

    const activity = await prisma.activityEvent.findFirst({
      where: { customerId: customer?.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(
      (activity?.metadata as { buttonPayload?: string } | null)?.buttonPayload,
      "finish_questionnaire"
    );

    console.log(
      "  ✓ Test 8 passed: Answers preserved and session completed despite button_click marker."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 9: Explicit questionnaire completion
  // -------------------------------------------------------------------------
  console.log("\nTest 9: Explicit questionnaire completion...");
  {
    const req = makeRequest(
      {
        phone: PHONE_9,
        event: "questionnaire_completed",
        action: "flow_completed",
        answers: {
          fitness_goal: "Endurance & Marathon Prep",
        },
      },
      { source: "customer_details" }
    );
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(json.eventType, "CUSTOMER_DETAILS_SUBMISSION");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_9 } },
      include: { lead: { include: { enquirySessions: true } } },
    });
    assert(customer, "Customer must exist");
    assert(customer.lead, "Lead must exist");
    const session9 = customer.lead.enquirySessions[0];
    assert(session9, "Session must exist");
    assert.equal(session9.status, "COMPLETED");
    assert.ok(session9.completedAt, "completedAt must be populated");

    const activity = await prisma.activityEvent.findFirst({
      where: { customerId: customer?.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(activity?.type, "BOTSAILOR_QUESTIONNAIRE_COMPLETED");

    console.log(
      "  ✓ Test 9 passed: Explicit questionnaire completion logged as BOTSAILOR_QUESTIONNAIRE_COMPLETED."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 10: Unknown event type
  // -------------------------------------------------------------------------
  console.log("\nTest 10: Unknown event type...");
  {
    const req = makeRequest({
      phone: PHONE_10,
      custom_fields: { cached_arbitrary_key: "some_value" },
    });
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(json.status, "skipped");
    assert.equal(json.eventType, "UNKNOWN");
    assert.equal(json.answersCount, 0);

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_10 } },
      include: { lead: { include: { enquirySessions: { include: { answers: true } } } } },
    });
    assert.equal(
      customer,
      null,
      "Unclassified UNKNOWN event must NOT create Customer/Lead/Session"
    );

    const activity = await prisma.activityEvent.findFirst({
      where: {
        gymId: testGym.id,
        type: "BOTSAILOR_UNKNOWN_EVENT",
        metadata: { path: ["phoneE164"], equals: PHONE_10 },
      },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(activity?.type, "BOTSAILOR_UNKNOWN_EVENT");

    console.log(
      "  ✓ Test 10 passed: Unclassified payload safely logged as BOTSAILOR_UNKNOWN_EVENT without creating spurious Customer/Session."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 11: Missing phone number
  // -------------------------------------------------------------------------
  console.log("\nTest 11: Missing phone number...");
  {
    const req = makeRequest({ message: "Hello there" });
    const res = await POST(req);
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.equal(json.success, false);
    assert.ok(json.error.includes("Missing required field: phone number"));

    console.log("  ✓ Test 11 passed: Missing phone number rejected with HTTP 400.");
  }

  // -------------------------------------------------------------------------
  // TEST 12: Invalid phone number
  // -------------------------------------------------------------------------
  console.log("\nTest 12: Invalid phone number...");
  {
    const req = makeRequest({ phone: PHONE_12, message: "Hello" });
    const res = await POST(req);
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.equal(json.success, false);
    assert.ok(json.error.includes("Invalid international phone number"));

    console.log("  ✓ Test 12 passed: Invalid phone number rejected with HTTP 400.");
  }

  // -------------------------------------------------------------------------
  // TEST 13: Missing/invalid gym identifier
  // -------------------------------------------------------------------------
  console.log("\nTest 13: Missing/invalid gym identifier...");
  {
    const req = makeRequest(
      { phone: PHONE_13, message: "Hi" },
      { gymSlug: "non_existent_gym_slug_9999" }
    );
    const res = await POST(req);
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.equal(json.success, false);
    assert.ok(json.error.includes("Invalid gym identifier"));

    console.log("  ✓ Test 13 passed: Invalid gym identifier rejected with HTTP 400.");
  }

  // -------------------------------------------------------------------------
  // TEST 14: Invalid webhook secret
  // -------------------------------------------------------------------------
  console.log("\nTest 14: Invalid webhook secret...");
  {
    const req = makeRequest(
      { phone: PHONE_14, message: "Hi" },
      { secret: "invalid_secret_key_xyz", headerSecret: "invalid_secret_key_xyz" }
    );
    const res = await POST(req);
    assert.equal(res.status, 401);
    const json = await res.json();
    assert.equal(json.success, false);
    assert.ok(json.error.includes("Unauthorized"));

    console.log("  ✓ Test 14 passed: Invalid webhook secret rejected with HTTP 401.");
  }

  // -------------------------------------------------------------------------
  // TEST 15: Existing customer and lead reuse across all three sources
  // -------------------------------------------------------------------------
  console.log("\nTest 15: Existing customer and lead reuse across all three sources...");
  {
    // Step 1: Incoming message
    const req1 = makeRequest({ phone: PHONE_15, message: "Hi" }, { source: "incoming_message" });
    const res1 = await POST(req1);
    const json1 = await res1.json();
    const customerId1 = json1.customerId;
    const leadId1 = json1.leadId;

    // Step 2: Button click
    const req2 = makeRequest(
      { phone: PHONE_15, button_text: "Membership Plans", button_payload: "plans" },
      { source: "button_click" }
    );
    const res2 = await POST(req2);
    const json2 = await res2.json();
    assert.equal(json2.customerId, customerId1, "Customer ID must be identical");
    assert.equal(json2.leadId, leadId1, "Lead ID must be identical");

    // Step 3: Customer details submission
    const req3 = makeRequest(
      {
        phone: PHONE_15,
        event: "form_submission",
        answers: { fitness_goal: "CrossFit" },
      },
      { source: "customer_details" }
    );
    const res3 = await POST(req3);
    const json3 = await res3.json();
    assert.equal(
      json3.customerId,
      customerId1,
      "Customer ID must be identical across all 3 sources"
    );
    assert.equal(json3.leadId, leadId1, "Lead ID must be identical across all 3 sources");

    // Verify DB count: strictly 1 customer, 1 lead
    const countCust = await prisma.customer.count({
      where: { gymId: testGym.id, phoneE164: PHONE_15 },
    });
    const countLead = await prisma.lead.count({
      where: { gymId: testGym.id, customer: { phoneE164: PHONE_15 } },
    });
    assert.equal(countCust, 1, "Exactly 1 customer record in DB");
    assert.equal(countLead, 1, "Exactly 1 lead record in DB");

    console.log(
      "  ✓ Test 15 passed: Existing customer and Lead reused across incoming_message, button_click, and customer_details."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 16: Same WhatsApp number belonging to two different gyms
  // -------------------------------------------------------------------------
  console.log("\nTest 16: Same WhatsApp number belonging to two different gyms...");
  {
    const reqGymA = makeRequest(
      { phone: PHONE_16, message: "Hi Gym A" },
      { gymSlug: testGym.slug }
    );
    const resGymA = await POST(reqGymA);
    assert.equal(resGymA.status, 200);

    const reqGymB = makeRequest(
      { phone: PHONE_16, message: "Hi Gym B" },
      { gymSlug: secondaryGym.slug }
    );
    const resGymB = await POST(reqGymB);
    assert.equal(resGymB.status, 200);

    const custA = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_16 } },
      include: { lead: true },
    });
    const custB = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: secondaryGym.id, phoneE164: PHONE_16 } },
      include: { lead: true },
    });

    assert(custA && custB, "Both gym customer records must exist");
    assert.notEqual(custA.id, custB.id, "Customer IDs must be different across tenants");
    assert.notEqual(custA.lead?.id, custB.lead?.id, "Lead IDs must be different across tenants");

    console.log(
      "  ✓ Test 16 passed: Multi-tenant isolation verified for identical phone number across gyms."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 17: No stale custom_fields overwriting existing GymFlow information
  // -------------------------------------------------------------------------
  console.log("\nTest 17: No stale custom_fields overwriting existing GymFlow information...");
  {
    // First touch creates customer
    const reqInit = makeRequest({ phone: PHONE_17, message: "Hi" });
    await POST(reqInit);

    // Staff updates customer details in GymFlow
    await prisma.customer.update({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_17 } },
      data: { name: "Staff Verified User", age: 35, gender: "FEMALE" },
    });

    // Webhook delivers stale BotSailor profile
    const reqStale = makeRequest({
      phone: PHONE_17,
      message: "Can I bring a guest?",
      name: "Old Stale Name",
      custom_fields: { age: 19, gender: "male" },
    });
    await POST(reqStale);

    const verifiedCustomer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_17 } },
    });
    assert.equal(
      verifiedCustomer?.name,
      "Staff Verified User",
      "Staff name must not be overwritten"
    );
    assert.equal(verifiedCustomer?.age, 35, "Staff age must not be overwritten");
    assert.equal(verifiedCustomer?.gender, "FEMALE", "Staff gender must not be overwritten");

    console.log(
      "  ✓ Test 17 passed: GymFlow staff-edited data strictly protected against stale BotSailor attributes."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 18: No duplicate AnswerHistory records from ordinary incoming messages
  // -------------------------------------------------------------------------
  console.log("\nTest 18: No duplicate AnswerHistory records from ordinary incoming messages...");
  {
    await POST(makeRequest({ phone: PHONE_18, message: "Hi" }));
    await POST(makeRequest({ phone: PHONE_18, message: "What are your prices?" }));
    await POST(makeRequest({ phone: PHONE_18, message: "Thanks!" }));

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_18 } },
      include: { enquirySessions: { include: { answers: true } } },
    });

    const totalAnswers = customer?.enquirySessions.flatMap((s) => s.answers) || [];
    assert.equal(
      totalAnswers.length,
      0,
      "Ordinary messages must create exactly 0 AnswerHistory records"
    );

    console.log(
      "  ✓ Test 18 passed: 3 ordinary incoming messages created exactly 0 AnswerHistory records."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 19 (Devin Issue 1): Trial bookings on unclassified events
  // -------------------------------------------------------------------------
  console.log("\nTest 19 (Devin Issue 1): Trial bookings on unclassified events...");
  {
    const req = makeRequest({
      phone: PHONE_19,
      trial_date: "2026-11-20",
    });
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(json.status, "success", "Trial request must not be skipped as unclassified");
    assert.equal(json.trialBooked, true, "trialBooked must be true");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_19 } },
      include: { lead: true, trialRequests: true },
    });
    assert(customer, "Customer must exist");
    assert(customer.lead, "Lead must exist");
    assert.equal(customer.lead.status, "TRIAL_BOOKED", "Lead status must be TRIAL_BOOKED");
    assert.equal(
      customer.trialRequests.length,
      1,
      "Must have exactly 1 TrialRequest record written"
    );
    assert.equal(customer.trialRequests[0].status, "PENDING");

    const activity = await prisma.activityEvent.findFirst({
      where: { customerId: customer.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(activity?.type, "BOTSAILOR_TRIAL_REQUESTED");

    console.log(
      "  ✓ Test 19 passed: Trial request created alongside TRIAL_BOOKED lead status without being dropped."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 20 (Devin Issue 2): Unrecognized source does not drop valid messages
  // -------------------------------------------------------------------------
  console.log("\nTest 20 (Devin Issue 2): Unrecognized source does not drop valid messages...");
  {
    const req = makeRequest({
      phone: PHONE_20,
      source: "whatsapp",
      message: "What are your hours?",
    });
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(json.status, "success", "Must not be skipped as unclassified");
    assert.equal(
      json.eventType,
      "INCOMING_MESSAGE",
      "Payload with message must infer INCOMING_MESSAGE"
    );

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_20 } },
      include: { lead: true },
    });
    assert(customer, "Customer must exist");
    assert.equal(customer.lead?.status, "NEW");

    const activity = await prisma.activityEvent.findFirst({
      where: { customerId: customer.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(activity?.type, "BOTSAILOR_LEAD_CREATED");

    console.log(
      "  ✓ Test 20 passed: Unrecognized source label falls back to message inference and creates lead."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 21 (Devin Issue 3): Answered questionnaire completions logged as completions
  // -------------------------------------------------------------------------
  console.log(
    "\nTest 21 (Devin Issue 3): Answered questionnaire completions logged as completions..."
  );
  {
    const req = makeRequest({
      phone: PHONE_21,
      action: "flow_completed",
      answers: {
        fitness_goal: "Strength",
      },
    });
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(json.eventType, "CUSTOMER_DETAILS_SUBMISSION");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_21 } },
      include: { lead: { include: { enquirySessions: { include: { answers: true } } } } },
    });
    assert(customer, "Customer must exist");
    const session = customer.lead?.enquirySessions[0];
    assert(session, "Session must exist");
    assert.equal(session.status, "COMPLETED", "Session must be COMPLETED");
    assert(session.answers.length >= 1, "Must record submitted answers");
    const goalAnswer = session.answers.find((a) => a.questionKey === "fitness_goal");
    assert(goalAnswer, "Must record fitness_goal answer");
    assert.equal(goalAnswer.value, "Strength");

    const activity = await prisma.activityEvent.findFirst({
      where: { customerId: customer.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(
      activity?.type,
      "BOTSAILOR_QUESTIONNAIRE_COMPLETED",
      "Completed flow with answers must log BOTSAILOR_QUESTIONNAIRE_COMPLETED"
    );
    assert.ok(activity?.description.includes("answers recorded"));

    console.log(
      "  ✓ Test 21 passed: Completed questionnaire flow with answers logged as BOTSAILOR_QUESTIONNAIRE_COMPLETED."
    );
  }

  // -------------------------------------------------------------------------
  // TEST 22 (Devin Issue 4): Completion signals aligned across classification, session, and activity
  // -------------------------------------------------------------------------
  console.log(
    "\nTest 22 (Devin Issue 4): Completion signals aligned across classification, session, and activity..."
  );
  {
    // Part A: Explicit questionnaire_completed action completes session and emits completion activity
    const reqA = makeRequest({
      phone: PHONE_22,
      action: "questionnaire_completed",
      message: "Thanks",
    });
    const resA = await POST(reqA);
    assert.equal(resA.status, 200);

    const customerA = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_22 } },
      include: { lead: { include: { enquirySessions: true } } },
    });
    assert(customerA, "Customer must exist");
    const sessionA = customerA.lead?.enquirySessions[0];
    assert(sessionA, "Session must exist");
    assert.equal(
      sessionA.status,
      "COMPLETED",
      "Session must be COMPLETED when action is questionnaire_completed"
    );

    const activityA = await prisma.activityEvent.findFirst({
      where: { customerId: customerA.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(activityA?.type, "BOTSAILOR_QUESTIONNAIRE_COMPLETED");

    // Part B: Ordinary incoming message without completion signal leaves session ACTIVE and never emits completion activity
    const reqB = makeRequest({
      phone: PHONE_22,
      message: "Can you send the gym address?",
    });
    const resB = await POST(reqB);
    assert.equal(resB.status, 200);

    const activityB = await prisma.activityEvent.findFirst({
      where: { customerId: customerA.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(
      activityB?.type,
      "BOTSAILOR_MESSAGE_RECEIVED",
      "Plain message must not emit BOTSAILOR_QUESTIONNAIRE_COMPLETED"
    );

    console.log(
      "  ✓ Test 22 passed: Completion signals aligned: sessions and completion activities match 100%."
    );
  }

  await cleanupTestData();

  console.log("\n================================================================================");
  console.log("ALL 22 PR 2 TEST CASES (18 CORE + 4 DEVIN ISSUES) PASSED SUCCESSFULLY! ✓");
  console.log("================================================================================\n");
}

runPR2TestSuite()
  .catch((err) => {
    console.error("PR 2 test suite failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
