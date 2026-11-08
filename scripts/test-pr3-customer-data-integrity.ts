import "dotenv/config";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { ensureSafeTestDatabase, validateSyntheticTestPhones } from "./test-db-safety";

// Verify test database safety before connecting or executing test operations
ensureSafeTestDatabase();

import { prisma } from "../src/lib/prisma";
import { POST } from "../src/app/api/webhook/botsailor/route";
import { extractFitnessGoal, findLeadForGym } from "../src/lib/gym-data";

const TEST_SECRET = process.env.BOTSAILOR_WEBHOOK_SECRET || "botsailor_gymflow_secret_key_2026";

// Dedicated test numbers for PR 3 Customer Data Integrity test suite
const PHONE_1 = "+919876506001"; // Test 1: Full submission mapping (Mohammedsami, 19, Male, Muscle mass)
const PHONE_2 = "+919876506002"; // Test 2 & 3: First touch WhatsApp pushname -> User Input Flow real name update
const PHONE_3 = "+919876506003"; // Test 4: Preserving existing demographic attributes when omitted
const PHONE_4 = "+919876506004"; // Test 5: Changing answers updates AnswerHistory revisions
const PHONE_5 = "+919876506005"; // Test 6: Button click escalates lead NEW -> INTERESTED
const PHONE_6 = "+919876506006"; // Test 7: Questionnaire submission escalates lead to INTERESTED with HIGH priority
const PHONE_7 = "+919876506007"; // Test 8: Protection of CONVERTED status and staff priorityOverride
const PHONE_8 = "+919876506008"; // Test 9: Button click followed by WhatsApp #Button Reply# echo
const PHONE_9 = "+919876506009"; // Test 10: Standalone #Button Reply# echo (reverse order)
const PHONE_10 = "+919876506010"; // Test 11: Legitimate incoming messages preserved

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
];

// Strictly enforce synthetic prefixes before executing cleanup
validateSyntheticTestPhones(ALL_TEST_PHONES);

function makeRequest(body: Record<string, any>, queryParams: Record<string, string> = {}) {
  const url = new URL("http://localhost:3000/api/webhook/botsailor");
  for (const [k, v] of Object.entries(queryParams)) {
    url.searchParams.set(k, v);
  }
  return new NextRequest(url.toString(), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-botsailor-secret": TEST_SECRET,
    },
    body: JSON.stringify(body),
  });
}

async function cleanupTestData(gymId: string) {
  const customers = await prisma.customer.findMany({
    where: { gymId, phoneE164: { in: ALL_TEST_PHONES } },
    select: { id: true },
  });
  const customerIds = customers.map((c) => c.id);

  if (customerIds.length > 0) {
    const leads = await prisma.lead.findMany({
      where: { customerId: { in: customerIds } },
      select: { id: true },
    });
    const leadIds = leads.map((l) => l.id);

    const sessions = await prisma.enquirySession.findMany({
      where: { customerId: { in: customerIds } },
      select: { id: true },
    });
    const sessionIds = sessions.map((s) => s.id);

    await prisma.activityEvent.deleteMany({
      where: {
        OR: [
          { customerId: { in: customerIds } },
          { leadId: { in: leadIds } },
        ],
      },
    });

    await prisma.answerHistory.deleteMany({
      where: { sessionId: { in: sessionIds } },
    });

    await prisma.trialRequest.deleteMany({
      where: { customerId: { in: customerIds } },
    });

    await prisma.enquirySession.deleteMany({
      where: { id: { in: sessionIds } },
    });

    await prisma.lead.deleteMany({
      where: { id: { in: leadIds } },
    });

    await prisma.customer.deleteMany({
      where: { id: { in: customerIds } },
    });
  }
}

async function runTests() {
  console.log("===============================================================================");
  console.log("🧪 PR 3: Customer Data Integrity & Webhook Processing Verification Suite");
  console.log("===============================================================================");

  const testGym = await prisma.gym.findFirst({
    where: { status: "ACTIVE" },
    select: { id: true, slug: true, name: true },
  });
  assert(testGym, "Active gym must exist in database to run integration tests.");
  console.log(`Using designated test gym: ${testGym.name} (${testGym.slug}) [${testGym.id}]`);

  // Initial cleanup of synthetic test records
  await cleanupTestData(testGym.id);

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Full submission mapping from real BotSailor User Input Flow payload
    // -------------------------------------------------------------------------
    console.log("\nTest 1: Full submission mapping from real BotSailor User Input Flow payload...");
    {
      // Step 1: Initial greeting creates customer with pushname and lead as NEW
      const reqFirstTouch = makeRequest(
        {
          chat_id: PHONE_1,
          first_name: "mohdsamisanadi",
          message: "Hi",
        },
        { source: "incoming_message" }
      );
      await POST(reqFirstTouch);

      // Step 2: Customer submits User Input Flow
      const req = makeRequest(
        {
          chat_id: PHONE_1,
          first_name: "mohdsamisanadi", // WhatsApp pushname
          custom_fields: {
            name: "Mohammedsami",
            gender: "Male",
            age: 19,
            plan: "Muscle mass",
            date: "2026-11-08",
          },
        },
        { source: "customer_details" }
      );
      const res = await POST(req);
      assert.equal(res.status, 200, "Should return HTTP 200");
      const json = await res.json();
      assert.equal(json.success, true);
      assert.equal(json.eventType, "CUSTOMER_DETAILS_SUBMISSION");
      assert.equal(json.customerName, "Mohammedsami");
      assert.equal(json.leadStatus, "INTERESTED");
      assert.equal(json.leadPriority, "HIGH");

      // Verify Customer record in database
      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_1 } },
        include: {
          lead: {
            include: {
              enquirySessions: {
                include: { answers: { where: { isCurrent: true } } },
              },
            },
          },
        },
      });

      assert(customer, "Customer must exist in DB");
      assert.equal(customer.name, "Mohammedsami", "Customer name must be updated to submitted real name, not pushname");
      assert.equal(customer.age, 19, "Customer age must be parsed and updated to 19");
      assert.equal(customer.gender, "MALE", "Customer gender must be normalized and updated to MALE");

      // Verify Lead
      assert(customer.lead, "Lead must exist");
      assert.equal(customer.lead.status, "INTERESTED", "Lead status must be escalated to INTERESTED");
      assert.equal(customer.lead.calculatedPriority, "HIGH", "Calculated priority must be HIGH with fitness goal");

      // Verify AnswerHistory and extractFitnessGoal
      const session = customer.lead.enquirySessions[0];
      assert(session, "Session must exist");
      const goalStr = extractFitnessGoal(session);
      assert.equal(goalStr, "Muscle mass", "extractFitnessGoal must return submitted goal 'Muscle mass'");

      const goalAnswer = session.answers.find((a) => a.questionKey === "fitness_goal");
      assert(goalAnswer, "AnswerHistory must contain fitness_goal");
      assert.equal(goalAnswer.value, "Muscle mass");

      console.log("  ✓ Test 1 passed: Full Customer profile mapped (name, age, gender), fitness_goal saved, lead INTERESTED/HIGH.");
    }

    // -------------------------------------------------------------------------
    // TEST 2: First-touch incoming message sets initial name from WhatsApp profile without false answers
    // -------------------------------------------------------------------------
    console.log("\nTest 2: First-touch incoming message sets initial name from WhatsApp profile without false answers...");
    {
      const req = makeRequest(
        {
          chat_id: PHONE_2,
          first_name: "mohdsamisanadi",
          message: "Hi",
        },
        { source: "incoming_message" }
      );
      const res = await POST(req);
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.action, "created");
      assert.equal(json.eventType, "INCOMING_MESSAGE");
      assert.equal(json.customerName, "mohdsamisanadi");
      assert.equal(json.leadStatus, "NEW");
      assert.equal(json.leadPriority, "MEDIUM");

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

      assert(customer);
      assert.equal(customer.name, "mohdsamisanadi", "Initial fallback name safely populated from WhatsApp profile");
      assert.equal(customer.age, null, "Age must remain null on greeting");
      assert.equal(customer.gender, null, "Gender must remain null on greeting");
      assert.equal(customer.lead?.status, "NEW", "Lead status must be NEW on first touch");

      const session = customer.lead?.enquirySessions[0];
      assert(session);
      assert.equal(session.answers.length, 0, "No answers must be recorded for casual greeting");
      assert.equal(extractFitnessGoal(session), "Not provided", "extractFitnessGoal must report 'Not provided'");

      console.log("  ✓ Test 2 passed: First touch creates NEW lead with fallback name, 0 answers, age/gender null.");
    }

    // -------------------------------------------------------------------------
    // TEST 3: Existing customer with stale pushname updates name to real submitted name upon submission
    // -------------------------------------------------------------------------
    console.log("\nTest 3: Existing customer with stale pushname updates to real submitted name upon submission...");
    {
      // Customer from Test 2 now submits User Input Flow
      const reqSubmit = makeRequest(
        {
          chat_id: PHONE_2,
          first_name: "mohdsamisanadi", // Top-level remains WhatsApp pushname
          custom_fields: {
            name: "Mohammedsami",
            gender: "Male",
            age: 19,
            fitness_goal: "Muscle mass",
          },
        },
        { source: "customer_details" }
      );
      const resSubmit = await POST(reqSubmit);
      assert.equal(resSubmit.status, 200);
      const jsonSubmit = await resSubmit.json();
      assert.equal(jsonSubmit.action, "updated");
      assert.equal(jsonSubmit.customerName, "Mohammedsami");
      assert.equal(jsonSubmit.leadStatus, "INTERESTED");

      const customerAfterSubmit = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_2 } },
      });
      assert.equal(customerAfterSubmit?.name, "Mohammedsami", "Customer.name must be updated from pushname to submitted real name");
      assert.equal(customerAfterSubmit?.age, 19);
      assert.equal(customerAfterSubmit?.gender, "MALE");

      // Follow-up casual message with pushname must NOT overwrite real name
      const reqFollowUp = makeRequest(
        {
          chat_id: PHONE_2,
          first_name: "mohdsamisanadi",
          message: "Thank you for the info!",
        },
        { source: "incoming_message" }
      );
      const resFollowUp = await POST(reqFollowUp);
      assert.equal(resFollowUp.status, 200);

      const customerAfterFollowUp = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_2 } },
        include: { lead: true },
      });
      assert.equal(customerAfterFollowUp?.name, "Mohammedsami", "Follow-up message must NOT overwrite real name with pushname");
      assert.equal(customerAfterFollowUp?.lead?.status, "INTERESTED", "Follow-up message must NOT downgrade INTERESTED to NEW");

      console.log("  ✓ Test 3 passed: Submitted real name replaces pushname, and subsequent incoming message protects it.");
    }

    // -------------------------------------------------------------------------
    // TEST 4: Existing valid demographic fields are preserved when omitted in subsequent submission
    // -------------------------------------------------------------------------
    console.log("\nTest 4: Existing valid demographic fields are preserved when omitted in subsequent submission...");
    {
      // Create customer with age 25 and gender MALE
      const reqInitial = makeRequest(
        {
          chat_id: PHONE_3,
          name: "Original Name",
          age: 25,
          gender: "Male",
        },
        { source: "customer_details" }
      );
      await POST(reqInitial);

      // Customer submits new form with only fitness goal (omitting age and gender)
      const reqPartial = makeRequest(
        {
          chat_id: PHONE_3,
          custom_fields: {
            plan: "Strength Training",
          },
        },
        { source: "customer_details" }
      );
      const resPartial = await POST(reqPartial);
      assert.equal(resPartial.status, 200);

      const customerAfter = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_3 } },
      });
      assert.equal(customerAfter?.name, "Original Name", "Name must be preserved when omitted");
      assert.equal(customerAfter?.age, 25, "Age must be preserved when omitted in subsequent submission");
      assert.equal(customerAfter?.gender, "MALE", "Gender must be preserved when omitted in subsequent submission");

      console.log("  ✓ Test 4 passed: Existing demographic attributes strictly preserved when omitted in subsequent submission.");
    }

    // -------------------------------------------------------------------------
    // TEST 5: Changing answers updates AnswerHistory revisions
    // -------------------------------------------------------------------------
    console.log("\nTest 5: Changing answers updates AnswerHistory revisions...");
    {
      // First submission: Muscle mass
      const req1 = makeRequest(
        {
          chat_id: PHONE_4,
          custom_fields: {
            fitness_goal: "Muscle mass",
          },
        },
        { source: "customer_details" }
      );
      await POST(req1);

      // Second submission: Fat loss
      const req2 = makeRequest(
        {
          chat_id: PHONE_4,
          custom_fields: {
            fitness_goal: "Fat loss",
          },
        },
        { source: "customer_details" }
      );
      await POST(req2);

      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_4 } },
        include: {
          lead: {
            include: {
              enquirySessions: {
                include: {
                  answers: {
                    orderBy: { revision: "asc" },
                  },
                },
              },
            },
          },
        },
      });

      const session = customer?.lead?.enquirySessions[0];
      assert(session);
      const goalAnswers = session.answers.filter((a) => a.questionKey === "fitness_goal");
      assert.equal(goalAnswers.length, 2, "Must contain exactly 2 revisions for fitness_goal");

      assert.equal(goalAnswers[0].revision, 1);
      assert.equal(goalAnswers[0].value, "Muscle mass");
      assert.equal(goalAnswers[0].isCurrent, false, "Revision 1 must be marked isCurrent: false");

      assert.equal(goalAnswers[1].revision, 2);
      assert.equal(goalAnswers[1].value, "Fat loss");
      assert.equal(goalAnswers[1].isCurrent, true, "Revision 2 must be marked isCurrent: true");

      // Verify dashboard helper extracts current goal
      const currentGoal = extractFitnessGoal(session);
      assert.equal(currentGoal, "Fat loss", "extractFitnessGoal must return current revision answer");

      console.log("  ✓ Test 5 passed: AnswerHistory tracks revisions cleanly; historical revision preserved, current updated.");
    }

    // -------------------------------------------------------------------------
    // TEST 6: Button click escalates lead NEW -> INTERESTED
    // -------------------------------------------------------------------------
    console.log("\nTest 6: Button click escalates lead NEW -> INTERESTED...");
    {
      // Step 1: Initial greeting
      const req1 = makeRequest(
        {
          chat_id: PHONE_5,
          message: "Hello",
        },
        { source: "incoming_message" }
      );
      await POST(req1);

      let lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_5 } },
      });
      assert.equal(lead?.status, "NEW");

      // Step 2: Customer clicks "View Plans" button
      const reqBtn = makeRequest(
        {
          chat_id: PHONE_5,
          button_text: "View Membership Plans",
          button_payload: "view_plans",
        },
        { source: "button_click" }
      );
      const resBtn = await POST(reqBtn);
      assert.equal(resBtn.status, 200);

      lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_5 } },
      });
      assert.equal(lead?.status, "INTERESTED", "Button click must escalate NEW lead to INTERESTED");

      // Step 3: Plain incoming follow-up message must NOT downgrade
      const reqFollowUp = makeRequest(
        {
          chat_id: PHONE_5,
          message: "What are your timings?",
        },
        { source: "incoming_message" }
      );
      await POST(reqFollowUp);

      lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_5 } },
      });
      assert.equal(lead?.status, "INTERESTED", "Incoming message must preserve INTERESTED status");

      console.log("  ✓ Test 6 passed: Button click escalates NEW -> INTERESTED, and follow-up message never downgrades.");
    }

    // -------------------------------------------------------------------------
    // TEST 7: Questionnaire submission escalates lead to INTERESTED with HIGH priority
    // -------------------------------------------------------------------------
    console.log("\nTest 7: Questionnaire submission escalates lead to INTERESTED with HIGH priority...");
    {
      // First touch
      await POST(makeRequest({ chat_id: PHONE_6, message: "Hi" }, { source: "incoming_message" }));

      let lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_6 } },
      });
      assert.equal(lead?.status, "NEW");
      assert.equal(lead?.calculatedPriority, "MEDIUM");

      // Submit details with fitness goal
      await POST(
        makeRequest(
          {
            chat_id: PHONE_6,
            custom_fields: {
              fitness_goal: "Weight Loss",
            },
          },
          { source: "customer_details" }
        )
      );

      lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_6 } },
      });
      assert.equal(lead?.status, "INTERESTED", "Questionnaire submission must escalate to INTERESTED");
      assert.equal(lead?.calculatedPriority, "HIGH", "Calculated priority must be upgraded to HIGH when fitness goal provided");

      console.log("  ✓ Test 7 passed: Lead status advanced to INTERESTED with calculatedPriority HIGH.");
    }

    // -------------------------------------------------------------------------
    // TEST 8: Protection of CONVERTED status and staff priorityOverride
    // -------------------------------------------------------------------------
    console.log("\nTest 8: Protection of CONVERTED status and staff priorityOverride...");
    {
      // Create lead
      await POST(makeRequest({ chat_id: PHONE_7, message: "Hi" }, { source: "incoming_message" }));

      let lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_7 } },
      });
      assert(lead);

      // Staff converts lead and sets manual priority override to LOW
      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          status: "CONVERTED",
          priorityOverride: "LOW",
          convertedAt: new Date(),
        },
      });

      // Customer sends a new message and submits a form
      await POST(makeRequest({ chat_id: PHONE_7, message: "Hi again" }, { source: "incoming_message" }));
      await POST(
        makeRequest(
          {
            chat_id: PHONE_7,
            custom_fields: { fitness_goal: "CrossFit" },
          },
          { source: "customer_details" }
        )
      );

      const leadAfter = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_7 } },
      });
      assert.equal(leadAfter?.status, "CONVERTED", "CONVERTED status must never be downgraded or overwritten");
      assert.equal(leadAfter?.priorityOverride, "LOW", "Staff priorityOverride must be preserved");

      console.log("  ✓ Test 8 passed: CONVERTED terminal status and staff priorityOverride strictly preserved.");
    }

    // -------------------------------------------------------------------------
    // TEST 9: Duplicate activity deduplication (Button click followed by WhatsApp #Button Reply# echo)
    // -------------------------------------------------------------------------
    console.log("\nTest 9: Duplicate activity deduplication (Button click followed by WhatsApp #Button Reply# echo)...");
    {
      // Event 1: Button click webhook arrives from BotSailor
      const reqBtn = makeRequest(
        {
          chat_id: PHONE_8,
          button_text: "Provide Details",
          button_payload: "provide_details",
        },
        { source: "button_click" }
      );
      const resBtn = await POST(reqBtn);
      assert.equal(resBtn.status, 200);
      const jsonBtn = await resBtn.json();
      assert.equal(jsonBtn.eventType, "BUTTON_CLICK");
      assert.equal(jsonBtn.status, "success");

      // Event 2: WhatsApp transport echo message arrives shortly after
      const reqEcho = makeRequest(
        {
          chat_id: PHONE_8,
          message: "#Button Reply#Provide Details",
        },
        { source: "incoming_message" }
      );
      const resEcho = await POST(reqEcho);
      assert.equal(resEcho.status, 200);
      const jsonEcho = await resEcho.json();
      assert.equal(jsonEcho.status, "skipped", "Echo message must be acknowledged with status: skipped");
      assert.ok(jsonEcho.message.includes("Duplicate button interaction"));

      // Verify database activities for this customer
      const activities = await prisma.activityEvent.findMany({
        where: {
          customer: { phoneE164: PHONE_8 },
          type: { startsWith: "BOTSAILOR_" },
        },
        orderBy: { createdAt: "asc" },
      });

      assert.equal(activities.length, 1, "Exactly 1 BotSailor activity event must be recorded, duplicate echo must not create second event");
      assert.equal(activities[0].type, "BOTSAILOR_BUTTON_CLICKED");
      assert.ok(activities[0].description.includes("Provide Details"));

      console.log("  ✓ Test 9 passed: Button click logged, subsequent #Button Reply# echo deduplicated cleanly.");
    }

    // -------------------------------------------------------------------------
    // TEST 10: Standalone #Button Reply# echo (echo arrives first, or only webhook configured)
    // -------------------------------------------------------------------------
    console.log("\nTest 10: Standalone #Button Reply# echo (reverse order arrival)...");
    {
      // Event 1: WhatsApp echo arrives first
      const reqEcho = makeRequest(
        {
          chat_id: PHONE_9,
          message: "#Button Reply#Provide Details",
        },
        { source: "incoming_message" }
      );
      const resEcho = await POST(reqEcho);
      assert.equal(resEcho.status, 200);
      const jsonEcho = await resEcho.json();
      assert.equal(jsonEcho.status, "success");

      // Event 2: Button click webhook arrives shortly after
      const reqBtn = makeRequest(
        {
          chat_id: PHONE_9,
          button_text: "Provide Details",
          button_payload: "provide_details",
        },
        { source: "button_click" }
      );
      const resBtn = await POST(reqBtn);
      assert.equal(resBtn.status, 200);
      const jsonBtn = await resBtn.json();
      assert.equal(jsonBtn.status, "skipped", "Subsequent button click must be acknowledged with status: skipped");

      // Verify database activities
      const activities = await prisma.activityEvent.findMany({
        where: {
          customer: { phoneE164: PHONE_9 },
          type: { startsWith: "BOTSAILOR_" },
        },
      });

      assert.equal(activities.length, 1, "Exactly 1 BotSailor activity event must be recorded in reverse order");
      assert.equal(activities[0].type, "BOTSAILOR_BUTTON_CLICKED");
      assert.ok(activities[0].description.includes("Provide Details"));
      assert.ok(!activities[0].description.includes("#Button Reply#"), "Activity description must not contain ugly raw #Button Reply# text");

      console.log("  ✓ Test 10 passed: Standalone echo logged as clean button click, and subsequent button click deduplicated.");
    }

    // -------------------------------------------------------------------------
    // TEST 11: Legitimate incoming messages containing normal conversational text are preserved
    // -------------------------------------------------------------------------
    console.log("\nTest 11: Legitimate incoming messages containing normal conversational text are preserved...");
    {
      const req = makeRequest(
        {
          chat_id: PHONE_10,
          message: "Can I book a trial session for Monday morning?",
        },
        { source: "incoming_message" }
      );
      const res = await POST(req);
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.status, "success");
      assert.equal(json.eventType, "INCOMING_MESSAGE");

      const activities = await prisma.activityEvent.findMany({
        where: {
          customer: { phoneE164: PHONE_10 },
          type: { startsWith: "BOTSAILOR_" },
        },
      });
      assert.equal(activities.length, 1, "Exactly 1 BotSailor message activity must be recorded");
      assert.ok(
        activities[0].type === "BOTSAILOR_LEAD_CREATED" || activities[0].type === "BOTSAILOR_MESSAGE_RECEIVED"
      );
      assert.ok(activities[0].description.includes("Can I book a trial"));

      console.log("  ✓ Test 11 passed: Legitimate conversational messages are preserved and logged as message events.");
    }

    console.log("\n===============================================================================");
    console.log("🎉 ALL 11 PR 3 CUSTOMER DATA INTEGRITY TESTS PASSED SUCCESSFULLY!");
    console.log("===============================================================================");
  } finally {
    // Teardown synthetic test records
    await cleanupTestData(testGym.id);
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error("\n❌ PR 3 TEST SUITE FAILED:", err);
  process.exit(1);
});

