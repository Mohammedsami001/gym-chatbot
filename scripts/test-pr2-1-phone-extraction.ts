import "dotenv/config";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { ensureSafeTestDatabase, validateSyntheticTestPhones } from "./test-db-safety";

// Verify test database safety before connecting or executing destructive operations
ensureSafeTestDatabase();
process.env.BOTSAILOR_GYM_SLUG ||= "fitnessclub-test-gym";

import { prisma } from "../src/lib/prisma";
import { POST } from "../src/app/api/webhook/botsailor/route";
import {
  extractBotSailorPhoneCandidate,
  extractDiagnosticKeys,
} from "../src/lib/botsailor/service";

const TEST_SECRET = process.env.BOTSAILOR_WEBHOOK_SECRET || "botsailor_gymflow_secret_key_2026";
const GYM_SLUG = "fitnessclub-test-gym";

const TEST_PHONES = [
  "+919876505001", // Test 1: Top-level string phone
  "+919876505002", // Test 2: Nested subscriber.phone_number
  "+919876505003", // Test 3: Nested subscriber.mobile
  "+919876505004", // Test 4: Nested contact.phone
  "+919876505005", // Test 5: variables.phone_number
  "+919876505006", // Test 6: input_data.phone
  "+919876505007", // Test 7: Numeric phone
  "+919876505008", // Test 11: Button click
  "+919876505009", // Test 12: Questionnaire submission
  "+919876505010", // Test 13: Cached custom fields
  "+919876505011", // Test 14: Regression incoming message
  "+919876505012", // Test 16: Devin Issue 1 - Invalid telephone does not block valid from
  "+919876505013", // Test 17: Devin Issue 2 - answers.contact_no excluded from AnswerHistory
  "+919876505014", // Test 18: Devin Issue 2 - answers.contact_number excluded from AnswerHistory
  "+919876505015", // Test 20: Real BotSailor payload with chat_id and user_message
];

async function cleanupTestData() {
  console.log("Cleaning up test records for PR 2.1 phone extraction test suite...");
  validateSyntheticTestPhones(TEST_PHONES);

  const existingCustomers = await prisma.customer.findMany({
    where: { phoneE164: { in: TEST_PHONES } },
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
    where: { phoneE164: { in: TEST_PHONES } },
  });

  // Also clean any unlinked failed activity events created during test runs
  await prisma.activityEvent.deleteMany({
    where: {
      type: "BOTSAILOR_WEBHOOK_FAILED",
      description: { contains: "Missing required field: phone number" },
    },
  });

  console.log("Cleanup complete.\n");
}

function makeRequest(
  body: Record<string, unknown>,
  options: {
    secret?: string | null;
    gymSlug?: string | null;
    source?: string | null;
  } = {}
) {
  const secret = options.secret !== undefined ? options.secret : TEST_SECRET;
  const gymSlug = options.gymSlug !== undefined ? options.gymSlug : GYM_SLUG;
  const source = options.source;

  const urlParams = new URLSearchParams();
  if (secret) urlParams.set("secret", secret);
  if (gymSlug) urlParams.set("gym", gymSlug);
  if (source) urlParams.set("source", source);

  const url = `http://localhost:3000/api/webhook/botsailor?${urlParams.toString()}`;

  return new NextRequest(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-botsailor-secret": secret || "",
    },
    body: JSON.stringify(body),
  });
}

async function runPR2_1TestSuite() {
  console.log("================================================================================");
  console.log("PR 2.1 — BOTSAILOR PHONE EXTRACTION & WEBHOOK INGESTION TEST SUITE");
  console.log("================================================================================\n");

  await cleanupTestData();

  const testGym = await prisma.gym.findFirst({
    where: { slug: GYM_SLUG, status: "ACTIVE" },
  });
  assert(testGym, `Active gym with slug "${GYM_SLUG}" must exist in test database`);

  // ---------------------------------------------------------------------------
  // Test 1: Top-level string phone
  // ---------------------------------------------------------------------------
  console.log("Test 1: Existing top-level string phone...");
  {
    const req = makeRequest({
      phone: "+919876505001",
      message: "Hello from top-level phone",
    });
    const res = await POST(req);
    assert.equal(res.status, 200, "Top-level string phone must return 200");
    const json = await res.json();
    assert.equal(json.customerPhone, "+919876505001");
    assert.equal(json.action, "created");
    console.log("  ✓ Test 1 passed: Top-level string phone normalized and created lead.");
  }

  // ---------------------------------------------------------------------------
  // Test 2: Nested subscriber.phone_number
  // ---------------------------------------------------------------------------
  console.log("\nTest 2: Nested subscriber.phone_number...");
  {
    const req = makeRequest({
      subscriber: {
        phone_number: "+919876505002",
        first_name: "Subscriber Two",
      },
      message: "Testing subscriber.phone_number",
    });
    const res = await POST(req);
    assert.equal(res.status, 200, "Nested subscriber.phone_number must return 200");
    const json = await res.json();
    assert.equal(json.customerPhone, "+919876505002");
    console.log("  ✓ Test 2 passed: Nested subscriber.phone_number successfully extracted.");
  }

  // ---------------------------------------------------------------------------
  // Test 3: Nested subscriber.mobile
  // ---------------------------------------------------------------------------
  console.log("\nTest 3: Nested subscriber.mobile (local format)...");
  {
    const req = makeRequest({
      subscriber: {
        mobile: "9876505003",
      },
      message: "Testing subscriber.mobile",
    });
    const res = await POST(req);
    assert.equal(res.status, 200, "Nested subscriber.mobile must return 200");
    const json = await res.json();
    assert.equal(json.customerPhone, "+919876505003");
    console.log("  ✓ Test 3 passed: Nested subscriber.mobile normalized to E.164.");
  }

  // ---------------------------------------------------------------------------
  // Test 4: Nested contact.phone
  // ---------------------------------------------------------------------------
  console.log("\nTest 4: Nested contact.phone...");
  {
    const req = makeRequest({
      contact: {
        phone: "+919876505004",
      },
      message: "Testing contact.phone",
    });
    const res = await POST(req);
    assert.equal(res.status, 200, "Nested contact.phone must return 200");
    const json = await res.json();
    assert.equal(json.customerPhone, "+919876505004");
    console.log("  ✓ Test 4 passed: Nested contact.phone successfully extracted.");
  }

  // ---------------------------------------------------------------------------
  // Test 5: Phone under variables container
  // ---------------------------------------------------------------------------
  console.log("\nTest 5: Phone under variables container...");
  {
    const req = makeRequest({
      variables: {
        phone_number: "+919876505005",
      },
      message: "Testing variables.phone_number",
    });
    const res = await POST(req);
    assert.equal(res.status, 200, "variables.phone_number must return 200");
    const json = await res.json();
    assert.equal(json.customerPhone, "+919876505005");
    console.log("  ✓ Test 5 passed: Phone under variables successfully extracted.");
  }

  // ---------------------------------------------------------------------------
  // Test 6: Phone under input_data container
  // ---------------------------------------------------------------------------
  console.log("\nTest 6: Phone under input_data container...");
  {
    const req = makeRequest({
      input_data: {
        phone: "+919876505006",
      },
      event: "form_submission",
    });
    const res = await POST(req);
    assert.equal(res.status, 200, "input_data.phone must return 200");
    const json = await res.json();
    assert.equal(json.customerPhone, "+919876505006");
    console.log("  ✓ Test 6 passed: Phone under input_data successfully extracted.");
  }

  // ---------------------------------------------------------------------------
  // Test 7: Numeric phone candidate
  // ---------------------------------------------------------------------------
  console.log("\nTest 7: Numeric phone candidate...");
  {
    const req = makeRequest({
      phone: 919876505007,
      message: "Testing numeric phone integer",
    });
    const res = await POST(req);
    assert.equal(res.status, 200, "Numeric phone must return 200");
    const json = await res.json();
    assert.equal(json.customerPhone, "+919876505007");

    // Decimal numbers must be rejected rather than mathematically truncated
    const reqDecimal = makeRequest({
      phone: 919876505007.45,
      message: "Testing decimal phone rejection",
    });
    const resDecimal = await POST(reqDecimal);
    assert.equal(resDecimal.status, 400, "Decimal phone number must be rejected");

    console.log("  ✓ Test 7 passed: Safe integer converted; decimal numbers strictly rejected.");
  }

  // ---------------------------------------------------------------------------
  // Test 8: Missing phone
  // ---------------------------------------------------------------------------
  console.log("\nTest 8: Missing phone rejection...");
  {
    const req = makeRequest({
      message: "I did not supply any phone number",
    });
    const res = await POST(req);
    assert.equal(res.status, 400, "Missing phone must return HTTP 400");
    const json = await res.json();
    assert.equal(json.success, false);
    assert.ok(json.error.includes("Missing required field: phone number"));
    console.log("  ✓ Test 8 passed: Missing phone rejected with HTTP 400.");
  }

  // ---------------------------------------------------------------------------
  // Test 9: Invalid phone format
  // ---------------------------------------------------------------------------
  console.log("\nTest 9: Invalid phone format rejection...");
  {
    const req = makeRequest({
      phone: "invalid_not_a_phone_string",
      message: "Testing bad phone format",
    });
    const res = await POST(req);
    assert.equal(res.status, 400, "Invalid phone format must return HTTP 400");
    const json = await res.json();
    assert.equal(json.success, false);
    assert.ok(json.error.includes("Invalid international phone number"));
    console.log("  ✓ Test 9 passed: Malformed phone rejected with HTTP 400.");
  }

  // ---------------------------------------------------------------------------
  // Test 10: Internal subscriber ID that is not a phone number
  // ---------------------------------------------------------------------------
  console.log("\nTest 10: Internal subscriber ID is NOT used as phone number...");
  {
    const candidate = extractBotSailorPhoneCandidate(
      { subscriber_id: "sub_alpha_998877" },
      { subscriber_id: "sub_alpha_998877", subscriber: { id: "sub_internal_555" } }
    );
    assert.equal(
      candidate,
      null,
      "Internal subscriber IDs must not be extracted as phone candidates"
    );

    const req = makeRequest({
      subscriber_id: "sub_alpha_998877",
      message: "Hello without explicit phone",
    });
    const res = await POST(req);
    assert.equal(res.status, 400, "Request with only internal subscriber ID must return HTTP 400");
    const json = await res.json();
    assert.ok(json.error.includes("Missing required field: phone number"));
    console.log(
      "  ✓ Test 10 passed: Internal subscriber IDs strictly ignored for phone extraction."
    );
  }

  // ---------------------------------------------------------------------------
  // Test 11: Button click with a valid phone
  // ---------------------------------------------------------------------------
  console.log("\nTest 11: Button click with a valid phone...");
  {
    const req = makeRequest(
      {
        phone: "+919876505008",
        button_text: "Membership Plans",
        button_payload: "view_plans",
        event_id: "btn_test_11",
      },
      { source: "button_click" }
    );
    const res = await POST(req);
    assert.equal(res.status, 200, "Button click must return 200");
    const json = await res.json();
    assert.equal(json.eventType, "BUTTON_CLICK");
    assert.equal(json.sourceType, "button_click");
    assert.equal(json.answersCount, 0);

    const activity = await prisma.activityEvent.findFirst({
      where: { customer: { phoneE164: "+919876505008" } },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(activity?.type, "BOTSAILOR_BUTTON_CLICKED");
    assert.equal(
      (activity?.metadata as { buttonPayload?: string } | null)?.buttonPayload,
      "view_plans"
    );
    console.log("  ✓ Test 11 passed: Button click ingested and logged cleanly with 0 answers.");
  }

  // ---------------------------------------------------------------------------
  // Test 12: Questionnaire submission with a valid phone
  // ---------------------------------------------------------------------------
  console.log("\nTest 12: Questionnaire submission with a valid phone...");
  {
    const req = makeRequest(
      {
        phone: "+919876505009",
        event: "form_submission",
        action: "flow_completed",
        answers: {
          fitness_goal: "Weight Loss",
          experience_level: "Intermediate",
          age: 27,
        },
      },
      { source: "customer_details" }
    );
    const res = await POST(req);
    assert.equal(res.status, 200, "Questionnaire submission must return 200");
    const json = await res.json();
    assert.equal(json.eventType, "CUSTOMER_DETAILS_SUBMISSION");
    assert.equal(json.sourceType, "customer_details");
    assert.ok(json.answersCount >= 2, "Answers must be recorded");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: "+919876505009" } },
      include: { lead: { include: { enquirySessions: { include: { answers: true } } } } },
    });
    assert(customer, "Customer must exist");
    assert.equal(customer.age, 27);
    const session = customer.lead?.enquirySessions[0];
    assert.equal(session?.status, "COMPLETED");
    assert.ok(session?.answers.length >= 2);
    console.log(
      "  ✓ Test 12 passed: Questionnaire submission completed session and saved answers."
    );
  }

  // ---------------------------------------------------------------------------
  // Test 13: Cached custom_fields NOT becoming fresh questionnaire answers
  // ---------------------------------------------------------------------------
  console.log("\nTest 13: Cached custom_fields NOT becoming fresh questionnaire answers...");
  {
    const req = makeRequest(
      {
        phone: "+919876505010",
        message: "Hi",
        name: "Test User 13",
        custom_fields: {
          fitness_goal: "Strength",
          age: 30,
          cached_plan: "Annual",
        },
      },
      { source: "incoming_message" }
    );
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.answersCount, 0, "No answers in AnswerHistory from cached custom_fields");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: "+919876505010" } },
      include: { lead: { include: { enquirySessions: { include: { answers: true } } } } },
    });
    assert(customer, "Customer must exist");
    const session = customer.lead?.enquirySessions[0];
    assert.equal(session?.answers.length, 0, "AnswerHistory must be empty for incoming message");
    console.log("  ✓ Test 13 passed: Cached custom_fields safely quarantined from AnswerHistory.");
  }

  // ---------------------------------------------------------------------------
  // Test 14: Existing incoming-message regression tests
  // ---------------------------------------------------------------------------
  console.log("\nTest 14: Incoming message regression tests...");
  {
    // First message: "Hi"
    const req1 = makeRequest({
      phone: "+919876505011",
      message: "Hi",
    });
    const res1 = await POST(req1);
    assert.equal(res1.status, 200);
    const json1 = await res1.json();
    assert.equal(json1.action, "created");
    assert.equal(json1.leadStatus, "NEW");

    // Second message: Follow-up text
    const req2 = makeRequest({
      phone: "+919876505011",
      message: "What are your membership fees?",
    });
    const res2 = await POST(req2);
    assert.equal(res2.status, 200);
    const json2 = await res2.json();
    assert.equal(json2.action, "updated");
    assert.equal(json2.answersCount, 0);

    const activity = await prisma.activityEvent.findFirst({
      where: { customer: { phoneE164: "+919876505011" } },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(activity?.type, "BOTSAILOR_MESSAGE_RECEIVED");
    console.log(
      "  ✓ Test 14 passed: First-touch creates NEW lead, follow-up logs BOTSAILOR_MESSAGE_RECEIVED."
    );
  }

  // ---------------------------------------------------------------------------
  // Test 15: Safe diagnostics on failure
  // ---------------------------------------------------------------------------
  console.log("\nTest 15: Safe diagnostics on failure (no secrets or customer PII in keys)...");
  {
    const keys = extractDiagnosticKeys({
      secret: "super_secret_token_123",
      token: "secret_token_abc",
      button_text: "Membership Plans",
      button_payload: "view_plans",
      subscriber: {
        id: "sub_12345",
        secret_hash: "do_not_log",
      },
    });

    assert.ok(!keys.topLevel.includes("secret"), "Secret must be filtered from topLevel keys");
    assert.ok(!keys.topLevel.includes("token"), "Token must be filtered from topLevel keys");
    assert.ok(keys.topLevel.includes("button_text"), "Safe key must be present");
    assert.ok(keys.nested.subscriber, "Nested subscriber keys must be extracted");
    assert.ok(
      !keys.nested.subscriber.includes("secret_hash"),
      "Nested secret keys must be filtered"
    );

    console.log(
      "  ✓ Test 15 passed: Safe diagnostics strictly exclude credentials and customer values."
    );
  }

  // ---------------------------------------------------------------------------
  // Test 16: Devin Issue 1 - Invalid telephone does not block valid from
  // ---------------------------------------------------------------------------
  console.log("\nTest 16: Invalid telephone does not block valid from...");
  {
    const req = makeRequest({
      telephone: "N/A",
      from: "+919876505012",
      message: "Testing candidate priority with invalid telephone",
    });
    const res = await POST(req);
    assert.equal(
      res.status,
      200,
      "Valid sender must not be blocked by invalid telephone candidate"
    );
    const json = await res.json();
    assert.equal(json.success, true);
    assert.equal(json.action, "created");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: "+919876505012" } },
    });
    assert(customer, "Customer must be created with phone from valid candidate");
    console.log(
      "  ✓ Test 16 passed: Invalid telephone candidate skipped; valid 'from' field accepted."
    );
  }

  // ---------------------------------------------------------------------------
  // Test 17: Devin Issue 2 - answers.contact_no excluded from AnswerHistory
  // ---------------------------------------------------------------------------
  console.log(
    "\nTest 17: answers.contact_no excluded from AnswerHistory (not counted as questionnaire answer)..."
  );
  {
    const req = makeRequest({
      answers: {
        contact_no: "+919876505013",
      },
      message: "Hello from user input flow",
    });
    const res = await POST(req);
    assert.equal(res.status, 200, "Submission with contact_no must return 200");
    const json = await res.json();
    assert.equal(json.success, true);
    assert.equal(json.answersCount, 0, "contact_no must not inflate answersCount");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: "+919876505013" } },
      include: { lead: { include: { enquirySessions: { include: { answers: true } } } } },
    });
    assert(customer, "Customer must be created via contact_no");
    const session = customer.lead?.enquirySessions[0];
    const contactNoAnswers = session?.answers.filter((a) => a.questionKey === "contact_no") || [];
    assert.equal(contactNoAnswers.length, 0, "contact_no must NEVER be written to AnswerHistory");
    console.log(
      "  ✓ Test 17 passed: contact_no correctly extracts phone without polluting AnswerHistory."
    );
  }

  // ---------------------------------------------------------------------------
  // Test 18: Devin Issue 2 - answers.contact_number excluded from questionnaire answers
  // ---------------------------------------------------------------------------
  console.log(
    "\nTest 18: answers.contact_number excluded while preserving genuine questionnaire answers..."
  );
  {
    const req = makeRequest(
      {
        name: "Devin Test User",
        answers: {
          fitness_goal: "Weight Loss",
          contact_number: "+919876505014",
        },
      },
      { source: "customer_details" }
    );
    const res = await POST(req);
    assert.equal(res.status, 200, "Questionnaire submission must return 200");
    const json = await res.json();
    assert.equal(json.success, true);

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: "+919876505014" } },
      include: { lead: { include: { enquirySessions: { include: { answers: true } } } } },
    });
    assert(customer, "Customer must be created via contact_number");
    const session = customer.lead?.enquirySessions[0];
    const contactAnswers = session?.answers.filter((a) => a.questionKey === "contact_number") || [];
    assert.equal(contactAnswers.length, 0, "contact_number must NOT be in AnswerHistory");

    const goalAnswers = session?.answers.filter((a) => a.questionKey === "fitness_goal") || [];
    assert.ok(
      goalAnswers.length > 0,
      "Genuine fitness_goal answer must be preserved in AnswerHistory"
    );
    console.log(
      "  ✓ Test 18 passed: contact_number excluded from AnswerHistory while preserving genuine answers."
    );
  }

  // ---------------------------------------------------------------------------
  // Test 19: Devin Issue 3 - Customer PII in JSON keys is redacted to [unrecognized_field]
  // ---------------------------------------------------------------------------
  console.log("\nTest 19: Devin Issue 3 - Customer PII in JSON keys is redacted in diagnostics...");
  {
    const keys = extractDiagnosticKeys({
      phone: "+919876505001",
      "John Doe": "accidental_key_name",
      "+919876543210": "phone_in_key_name",
      "user@example.com": "email_in_key_name",
      secret: "should_be_omitted",
      subscriber: {
        id: "sub_12345",
        "Jane Smith": "nested_customer_key",
      },
    });

    assert.ok(keys.topLevel.includes("phone"), "Known schema key 'phone' must be retained");
    assert.ok(!keys.topLevel.includes("John Doe"), "Customer name in key must be redacted");
    assert.ok(!keys.topLevel.includes("+919876543210"), "Phone number in key must be redacted");
    assert.ok(!keys.topLevel.includes("user@example.com"), "Email in key must be redacted");
    assert.ok(!keys.topLevel.includes("secret"), "Secret key must be completely omitted");
    assert.ok(
      keys.topLevel.includes("[unrecognized_field]"),
      "Unrecognized keys must map to '[unrecognized_field]'"
    );

    assert.ok(keys.nested.subscriber.includes("id"), "Known nested key 'id' must be retained");
    assert.ok(
      !keys.nested.subscriber.includes("Jane Smith"),
      "Nested customer name in key must be redacted"
    );
    assert.ok(
      keys.nested.subscriber.includes("[unrecognized_field]"),
      "Nested unrecognized keys must map to '[unrecognized_field]'"
    );

    console.log(
      "  ✓ Test 19 passed: Unrecognized dynamic JSON keys containing PII redacted to '[unrecognized_field]'."
    );
  }

  // ---------------------------------------------------------------------------
  // Test 20: Real BotSailor payload with chat_id and user_message
  // ---------------------------------------------------------------------------
  console.log("\nTest 20: Real BotSailor webhook payload with chat_id and user_message...");
  {
    const req = makeRequest(
      {
        subscriber_id: "sub_real_12345",
        chat_id: "919876505015",
        first_name: "Rahul",
        user_message: "Hi, I want to join GymFlow",
        custom_fields: {
          age: 26,
          plan: "Annual Strength",
          gender: "male",
          date: "2026-11-20",
        },
      },
      { source: "incoming_message" }
    );
    const res = await POST(req);
    assert.equal(res.status, 200, "Real BotSailor payload with chat_id must succeed with 200");
    const json = await res.json();
    assert.equal(json.success, true);
    assert.equal(json.customerPhone, "+919876505015");
    assert.equal(json.sourceType, "incoming_message");

    const customer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: "+919876505015" } },
      include: { lead: true },
    });
    assert(customer, "Customer must be created with phone from chat_id");
    assert.equal(customer.name, "Rahul");
    console.log(
      "  ✓ Test 20 passed: Real BotSailor payload with chat_id & user_message creates lead successfully."
    );
  }

  await cleanupTestData();

  console.log("\n================================================================================");
  console.log("ALL 20 PR 2.1 TESTS PASSED SUCCESSFULLY! ✓");
  console.log("================================================================================\n");
}

runPR2_1TestSuite().catch((err) => {
  console.error("PR 2.1 Test Suite Error:", err);
  process.exit(1);
});
