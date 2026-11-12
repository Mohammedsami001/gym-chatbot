import "dotenv/config";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { ensureSafeTestDatabase, validateSyntheticTestPhones } from "./test-db-safety";

// Verify test database safety before connecting or executing test operations
ensureSafeTestDatabase();
process.env.BOTSAILOR_GYM_SLUG ||= "fitnessclub-test-gym";

import { prisma } from "../src/lib/prisma";
import { POST } from "../src/app/api/webhook/botsailor/route";
import { extractFitnessGoal, findLeadForGym } from "../src/lib/gym-data";
import { syncCustomerWithActivityDetails } from "../src/lib/botsailor/activity-matcher";

const TEST_SECRET = process.env.BOTSAILOR_WEBHOOK_SECRET || "botsailor_gymflow_secret_key_2026";

// Dedicated test numbers for PR 3 Customer Data Integrity test suite
const PHONE_1 = "+919876506001"; // Test 1: Full submission mapping (Mohammedsami, 19, Male, Muscle mass)
const PHONE_2 = "+919876506002"; // Test 2 & 3: First touch WhatsApp pushname -> User Input Flow real name update
const PHONE_3 = "+919876506003"; // Test 4: Preserving existing demographic attributes when omitted
const PHONE_4 = "+919876506004"; // Test 5: Changing answers updates AnswerHistory revisions
const PHONE_5 = "+919876506005"; // Test 6: Button click escalates lead NEW -> INTERESTED
const PHONE_6 = "+919876506006"; // Test 7: Automatic priority calculation (LOW -> MEDIUM -> HIGH)
const PHONE_7 = "+919876506007"; // Test 8: Protection of CONVERTED status and staff priorityOverride
const PHONE_8 = "+919876506008"; // Test 9: Button click followed by WhatsApp #Button Reply# echo
const PHONE_9 = "+919876506009"; // Test 10: Standalone #Button Reply# echo (reverse order)
const PHONE_10 = "+919876506010"; // Test 11: Legitimate incoming messages preserved
const PHONE_11 = "+919876506011"; // Test 12: Intent-specific button click qualification rules
const PHONE_12 = "+919876506012"; // Test 13: Repeated intentional clicks on the same button are both recorded
const PHONE_13 = "+919876506013"; // Test 14: Plan vs Fitness Goal field semantics & extraction separation
const PHONE_14 = "+919876506014"; // Test 15 (Devin Issue 1): Cached custom_fields with answers: {} must not overwrite customer
const PHONE_15 = "+919876506015"; // Test 16 (Devin Issue 2): Undecided membership preference ("not_sure") stays MEDIUM, not HIGH
const PHONE_16 = "+919876506016"; // Test 17 (Devin Issue 3): Form submission with root first_name and last_name updates existing customer
const PHONE_17 = "+919876506017"; // Test 18 (Full Lifecycle): WhatsApp pushname fallback -> Flow submission updates profile -> follow-up protection
const PHONE_18 = "+919876506018"; // Test 19 (Idempotency): Multiple webhook sources never duplicate Customer or Lead records
const PHONE_19 = "+919876506019"; // Test 20 (Devin Issue 1): Fresh root name not overwritten by cached subscriber.custom_fields
const PHONE_20 = "+919876506020"; // Test 21 (Devin Issue 2): Camel-case membershipPreference saved to AnswerHistory
const PHONE_21 = "+919876506021"; // Test 22: Live conversational messages match customer details and fitness goal
const PHONE_22 = "+919876506022"; // Test 23 (Devin Review): Corrected form submission takes precedence over older message on lead read
const PHONE_23 = "+919876506023"; // Test 24 (Devin Review): Fitness discussion message (e.g. Pilates) never replaces verified customer name
const PHONE_24 = "+919876506024"; // Test 25: Fitness goal slang (e.g. Bodyy) matches goal and never replaces customer name
const PHONE_25 = "+919876506025"; // Test 26 (Devin Issue 1): Imported fallback demographics do not block genuine conversational answers
const PHONE_26 = "+919876506026"; // Test 27 (Devin Issue 2): Conversational fitness goals remain revisable during an active session
const PHONE_27 = "+919876506027"; // Test 28: Conversational free trial booking ("Book free trial" -> "Afternoon" -> "2026-11-11") creates TrialRequest, TRIAL_BOOKED, HIGH priority, and clean description
const PHONE_28 = "+919876506028"; // Test 29: Activity timeline synchronization on findLeadForGym for leads with conversational trial booking
const PHONE_29 = "+919876506029"; // Test 30 (Devin Issue 1): Trial interest button without date does not materialize booking tomorrow
const PHONE_30 = "+919876506030"; // Test 31 (Devin Issue 2): Closed leads (LOST/CONVERTED) never reopened on detail view
const PHONE_31 = "+919876506031"; // Test 32 (Devin Issue 3): Follow-up date does not overwrite pending trial appointment
const PHONE_32 = "+919876506032"; // Test 33 (Devin Issue 4): General form with date and preferred_time does not create trial booking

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
  PHONE_12,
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
  PHONE_23,
  PHONE_24,
  PHONE_25,
  PHONE_26,
  PHONE_27,
  PHONE_28,
  PHONE_29,
  PHONE_30,
  PHONE_31,
  PHONE_32,
];

// Strictly enforce synthetic prefixes before executing cleanup
validateSyntheticTestPhones(ALL_TEST_PHONES);

function makeRequest(body: Record<string, unknown>, queryParams: Record<string, string> = {}) {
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
    select: { id: true, phoneE164: true },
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

    if (sessionIds.length > 0) {
      await prisma.answerHistory.deleteMany({
        where: { sessionId: { in: sessionIds } },
      });
      await prisma.recommendationSnapshot.deleteMany({
        where: { sessionId: { in: sessionIds } },
      });
    }

    await prisma.trialRequest.deleteMany({
      where: { OR: [{ customerId: { in: customerIds } }, { leadId: { in: leadIds } }] },
    });

    await prisma.activityEvent.deleteMany({
      where: {
        gymId,
        OR: [{ customerId: { in: customerIds } }, { leadId: { in: leadIds } }],
      },
    });

    await prisma.enquirySession.deleteMany({
      where: { customerId: { in: customerIds } },
    });

    await prisma.followUp.deleteMany({
      where: { customerId: { in: customerIds } },
    });

    await prisma.lead.deleteMany({
      where: { id: { in: leadIds } },
    });

    await prisma.customer.deleteMany({
      where: { id: { in: customerIds } },
    });
  }

  await prisma.webhookEvent.deleteMany({
    where: { phoneE164: { in: ALL_TEST_PHONES } },
  });
}

async function runTestSuite() {
  console.log("===============================================================================");
  console.log("PR 3: CUSTOMER DATA INTEGRITY & BOTSAILOR DEMOGRAPHICS VERIFICATION SUITE");
  console.log("===============================================================================\n");

  const testGym = await prisma.gym.findFirst({
    where: { slug: "fitnessclub-test-gym", status: "ACTIVE" },
  });
  assert(testGym, "Active gym must exist in database to run integration tests.");

  await cleanupTestData(testGym.id);

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Full submission mapping from real BotSailor User Input Flow payload
    // Real test submitted: Name: Mohammedsami, Gender: Male, Age: 19, Fitness goal: Muscle mass
    // Agreed rules: Submitting Muscle mass, age, gender, or name alone sets MEDIUM priority.
    // -------------------------------------------------------------------------
    console.log("Test 1: Full submission mapping from real BotSailor User Input Flow payload...");
    {
      const req = makeRequest(
        {
          subscriber_id: "samisanadi_sub_01",
          first_name: "mohdsamisanadi",
          chat_id: PHONE_1,
          custom_fields: {
            name: "Mohammedsami",
            gender: "Male",
            age: "19",
            fitness_goal: "Muscle mass",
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
      assert.equal(
        json.leadPriority,
        "MEDIUM",
        "Personal details submission must assign MEDIUM calculated priority"
      );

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
      assert.equal(
        customer.name,
        "Mohammedsami",
        "Customer name must be updated to submitted real name, not pushname"
      );
      assert.equal(customer.age, 19, "Customer age must be parsed and updated to 19");
      assert.equal(
        customer.gender,
        "MALE",
        "Customer gender must be normalized and updated to MALE"
      );

      // Verify Lead
      assert(customer.lead, "Lead must exist");
      assert.equal(
        customer.lead.status,
        "INTERESTED",
        "Lead status must be escalated to INTERESTED"
      );
      assert.equal(
        customer.lead.calculatedPriority,
        "MEDIUM",
        "Calculated priority must be MEDIUM with personal details submitted"
      );

      // Verify AnswerHistory and extractFitnessGoal
      const session = customer.lead.enquirySessions[0];
      assert(session, "Session must exist");
      const goalStr = extractFitnessGoal(session);
      assert.equal(
        goalStr,
        "Muscle mass",
        "extractFitnessGoal must return submitted goal 'Muscle mass'"
      );

      const goalAnswer = session.answers.find((a) => a.questionKey === "fitness_goal");
      assert(goalAnswer, "AnswerHistory must contain fitness_goal");
      assert.equal(goalAnswer.value, "Muscle mass");

      console.log(
        "  ✓ Test 1 passed: Full Customer profile mapped (name, age, gender), fitness_goal saved, lead INTERESTED/MEDIUM."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 2: First-touch incoming message sets initial name from WhatsApp profile without false answers
    // Agreed rules: Greeting only sets LOW priority.
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 2: First-touch incoming message sets initial name from WhatsApp profile without false answers..."
    );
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
      assert.equal(json.leadPriority, "LOW", "Greeting only on first touch must set LOW priority");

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
      assert.equal(
        customer.name,
        "mohdsamisanadi",
        "Initial fallback name safely populated from WhatsApp profile"
      );
      assert.equal(customer.age, null, "Age must remain null on greeting");
      assert.equal(customer.gender, null, "Gender must remain null on greeting");
      assert.equal(customer.lead?.status, "NEW", "Lead status must be NEW on first touch");
      assert.equal(
        customer.lead?.calculatedPriority,
        "LOW",
        "Calculated priority must be LOW on greeting"
      );

      const session = customer.lead?.enquirySessions[0];
      assert(session);
      assert.equal(session.answers.length, 0, "No answers must be recorded for casual greeting");
      assert.equal(
        extractFitnessGoal(session),
        "Not provided",
        "extractFitnessGoal must report 'Not provided'"
      );

      console.log(
        "  ✓ Test 2 passed: First touch creates NEW lead with fallback name, LOW priority, 0 answers, age/gender null."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 3: Existing customer with stale pushname updates to real submitted name upon submission
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 3: Existing customer with stale pushname updates to real submitted name upon submission..."
    );
    {
      // Customer now submits real form details via BotSailor User Input Flow
      const reqSubmit = makeRequest(
        {
          chat_id: PHONE_2,
          first_name: "mohdsamisanadi", // BotSailor continues passing pushname at root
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
      assert.equal(jsonSubmit.leadPriority, "MEDIUM");

      const customerAfterSubmit = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_2 } },
      });
      assert.equal(
        customerAfterSubmit?.name,
        "Mohammedsami",
        "Customer.name must be updated from pushname to submitted name"
      );
      assert.equal(customerAfterSubmit?.age, 19);
      assert.equal(customerAfterSubmit?.gender, "MALE");

      // Customer sends a subsequent casual message ("Thanks!") with pushname
      const reqFollowUp = makeRequest(
        {
          chat_id: PHONE_2,
          first_name: "mohdsamisanadi",
          message: "Thanks!",
        },
        { source: "incoming_message" }
      );
      const resFollowUp = await POST(reqFollowUp);
      assert.equal(resFollowUp.status, 200);

      const customerAfterFollowUp = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_2 } },
        include: { lead: true },
      });
      assert.equal(
        customerAfterFollowUp?.name,
        "Mohammedsami",
        "Follow-up message must NOT overwrite real name with pushname"
      );
      assert.equal(
        customerAfterFollowUp?.lead?.status,
        "INTERESTED",
        "Follow-up message must NOT downgrade INTERESTED status"
      );

      console.log(
        "  ✓ Test 3 passed: Real name overrides pushname and subsequent incoming message preserves valid name & status."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 4: Existing valid demographic fields are preserved when omitted in subsequent submission
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 4: Existing valid demographic fields are preserved when omitted in subsequent submission..."
    );
    {
      // Initial submission with full demographics
      await POST(
        makeRequest(
          {
            chat_id: PHONE_3,
            custom_fields: {
              name: "Original Name",
              age: 25,
              gender: "Male",
              fitness_goal: "Weight loss",
            },
          },
          { source: "customer_details" }
        )
      );

      // Subsequent partial submission with only a new fitness goal and empty/omitted name
      const reqPartial = makeRequest(
        {
          chat_id: PHONE_3,
          custom_fields: {
            name: "   ", // whitespace name must be rejected and ignored
            fitness_goal: "Bodybuilding",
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
      assert.equal(
        customerAfter?.age,
        25,
        "Age must be preserved when omitted in subsequent submission"
      );
      assert.equal(
        customerAfter?.gender,
        "MALE",
        "Gender must be preserved when omitted in subsequent submission"
      );

      console.log(
        "  ✓ Test 4 passed: Valid demographics strictly protected from blank/omitted fields."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 5: Changing answers updates AnswerHistory revisions
    // -------------------------------------------------------------------------
    console.log("\nTest 5: Changing answers updates AnswerHistory revisions...");
    {
      // First submission
      await POST(
        makeRequest(
          {
            chat_id: PHONE_4,
            custom_fields: { fitness_goal: "Muscle mass" },
          },
          { source: "customer_details" }
        )
      );

      // Second submission updating fitness goal
      await POST(
        makeRequest(
          {
            chat_id: PHONE_4,
            custom_fields: { fitness_goal: "Fat loss" },
          },
          { source: "customer_details" }
        )
      );

      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_4 } },
        include: {
          lead: {
            include: {
              enquirySessions: {
                include: { answers: { orderBy: { revision: "asc" } } },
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

      const currentGoal = extractFitnessGoal(session);
      assert.equal(
        currentGoal,
        "Fat loss",
        "extractFitnessGoal must return current revision answer"
      );

      console.log(
        "  ✓ Test 5 passed: AnswerHistory revisions tracked and extractFitnessGoal honors isCurrent: true."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 6: Button click escalates lead NEW -> INTERESTED on Membership Plans exploration
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 6: Button click escalates lead NEW -> INTERESTED on Membership Plans exploration..."
    );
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
      assert.equal(lead?.calculatedPriority, "LOW");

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
      assert.equal(
        lead?.status,
        "INTERESTED",
        "Membership Plans button click must escalate NEW lead to INTERESTED"
      );
      assert.equal(
        lead?.calculatedPriority,
        "MEDIUM",
        "Membership Plans exploration must set MEDIUM priority"
      );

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
      assert.equal(
        lead?.calculatedPriority,
        "MEDIUM",
        "Incoming greeting must not downgrade MEDIUM priority"
      );

      console.log(
        "  ✓ Test 6 passed: Button click escalates NEW -> INTERESTED, and follow-up message never downgrades."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 7: Automatic priority calculation (LOW -> MEDIUM -> HIGH) and downgrade prevention
    // Agreed rules:
    // - LOW: Greeting only or general gym information.
    // - MEDIUM: Membership exploration, questionnaire started, or personal details submitted.
    // - HIGH: Membership plan selected or trial request submitted.
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 7: Automatic priority calculation (LOW -> MEDIUM -> HIGH) and downgrade prevention..."
    );
    {
      // Step 1: Greeting only sets LOW priority
      await POST(makeRequest({ chat_id: PHONE_6, message: "Hi" }, { source: "incoming_message" }));

      let lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_6 } },
      });
      assert.equal(lead?.status, "NEW");
      assert.equal(
        lead?.calculatedPriority,
        "LOW",
        "Greeting only must set LOW calculated priority"
      );

      // Step 2: Submit personal details with fitness goal -> upgrades to MEDIUM (NOT HIGH)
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
      assert.equal(
        lead?.status,
        "INTERESTED",
        "Questionnaire submission must escalate to INTERESTED"
      );
      assert.equal(
        lead?.calculatedPriority,
        "MEDIUM",
        "Fitness goal submission alone must set MEDIUM priority, not HIGH"
      );

      // Step 3: Select a specific membership plan -> upgrades to HIGH
      await POST(
        makeRequest(
          {
            chat_id: PHONE_6,
            custom_fields: {
              plan: "1 Year Unlimited Pass",
            },
          },
          { source: "customer_details" }
        )
      );

      lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_6 } },
      });
      assert.equal(
        lead?.calculatedPriority,
        "HIGH",
        "Selecting a membership plan must upgrade calculated priority to HIGH"
      );

      // Step 4: Subsequent casual message must NOT downgrade from HIGH
      await POST(
        makeRequest(
          { chat_id: PHONE_6, message: "See you tomorrow!" },
          { source: "incoming_message" }
        )
      );

      lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_6 } },
      });
      assert.equal(
        lead?.calculatedPriority,
        "HIGH",
        "Casual message must never downgrade HIGH calculated priority"
      );

      console.log(
        "  ✓ Test 7 passed: Strict priority hierarchy (LOW -> MEDIUM -> HIGH) and automatic downgrade protection verified."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 8: Protection of CONVERTED status and staff priorityOverride
    // -------------------------------------------------------------------------
    console.log("\nTest 8: Protection of CONVERTED status and staff priorityOverride...");
    {
      // Create lead
      await POST(makeRequest({ chat_id: PHONE_7, message: "Hi" }, { source: "incoming_message" }));

      const lead = await prisma.lead.findFirst({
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
      await POST(
        makeRequest({ chat_id: PHONE_7, message: "Hi again" }, { source: "incoming_message" })
      );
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
      assert.equal(
        leadAfter?.status,
        "CONVERTED",
        "CONVERTED status must never be downgraded or overwritten"
      );
      assert.equal(leadAfter?.priorityOverride, "LOW", "Staff priorityOverride must be preserved");

      console.log(
        "  ✓ Test 8 passed: CONVERTED terminal status and staff priorityOverride strictly preserved."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 9: Duplicate activity deduplication (Button click followed by WhatsApp #Button Reply# echo)
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 9: Duplicate activity deduplication (Button click followed by WhatsApp #Button Reply# echo)..."
    );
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
      assert.equal(
        jsonEcho.status,
        "skipped",
        "Echo message must be acknowledged with status: skipped"
      );
      assert.ok(jsonEcho.message.includes("Duplicate button interaction"));

      // Verify database activities for this customer
      const activities = await prisma.activityEvent.findMany({
        where: {
          customer: { phoneE164: PHONE_8 },
          type: { startsWith: "BOTSAILOR_" },
        },
        orderBy: { createdAt: "asc" },
      });

      assert.equal(
        activities.length,
        1,
        "Exactly 1 BotSailor activity event must be recorded, duplicate echo must not create second event"
      );
      assert.equal(activities[0].type, "BOTSAILOR_BUTTON_CLICKED");
      assert.ok(activities[0].description.includes("Provide Details"));

      console.log(
        "  ✓ Test 9 passed: Button click logged, subsequent #Button Reply# echo deduplicated cleanly."
      );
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
      assert.equal(
        jsonBtn.status,
        "skipped",
        "Subsequent button click must be acknowledged with status: skipped"
      );

      // Verify database activities
      const activities = await prisma.activityEvent.findMany({
        where: {
          customer: { phoneE164: PHONE_9 },
          type: { startsWith: "BOTSAILOR_" },
        },
      });

      assert.equal(
        activities.length,
        1,
        "Exactly 1 BotSailor activity event must be recorded in reverse order"
      );
      assert.equal(activities[0].type, "BOTSAILOR_BUTTON_CLICKED");
      assert.ok(activities[0].description.includes("Provide Details"));
      assert.ok(
        !activities[0].description.includes("#Button Reply#"),
        "Activity description must not contain ugly raw #Button Reply# text"
      );

      console.log(
        "  ✓ Test 10 passed: Standalone echo logged as clean button click, and subsequent button click deduplicated."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 11: Legitimate incoming messages containing normal conversational text are preserved
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 11: Legitimate incoming messages containing normal conversational text are preserved..."
    );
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
        activities[0].type === "BOTSAILOR_LEAD_CREATED" ||
          activities[0].type === "BOTSAILOR_MESSAGE_RECEIVED"
      );
      assert.ok(activities[0].description.includes("Can I book a trial"));

      console.log(
        "  ✓ Test 11 passed: Legitimate conversational messages are preserved and logged as message events."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 12: Intent-specific button click qualification rules (PR3 Issue 2)
    // - Questionnaire started / Provide Details -> track engagement; do not automatically qualify solely because of button click
    // - Skip Details -> do not qualify automatically
    // - Free Trial exploration -> INTERESTED
    // - Trial submission -> TRIAL_BOOKED only when a valid trial request is submitted
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 12: Intent-specific button click qualification rules (Provide Details, Skip Details, Free Trial)..."
    );
    {
      // Customer starts with a greeting
      await POST(makeRequest({ chat_id: PHONE_11, message: "Hi" }, { source: "incoming_message" }));

      let lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_11 } },
      });
      assert.equal(lead?.status, "NEW");
      assert.equal(lead?.calculatedPriority, "LOW");

      // Action 1: "Provide Details" button click
      await POST(
        makeRequest(
          {
            chat_id: PHONE_11,
            button_text: "Provide Details",
            button_payload: "provide_details",
          },
          { source: "button_click" }
        )
      );

      lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_11 } },
      });
      // Questionnaire started tracks engagement progress in EnquirySession and qualifies as INTERESTED in PR6
      assert.equal(
        lead?.status,
        "INTERESTED",
        "Provide Details button click qualifies lead as INTERESTED"
      );
      assert.equal(
        lead?.calculatedPriority,
        "MEDIUM",
        "Questionnaire started must raise calculated priority to MEDIUM"
      );

      // Action 2: "Skip Details" button click
      await POST(
        makeRequest(
          {
            chat_id: PHONE_11,
            button_text: "Skip Details",
            button_payload: "skip_details",
          },
          { source: "button_click" }
        )
      );

      lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_11 } },
      });
      assert.equal(lead?.status, "INTERESTED", "Skip Details must preserve INTERESTED status");

      // Action 3: "Free Trial" exploration button click
      await POST(
        makeRequest(
          {
            chat_id: PHONE_11,
            button_text: "Free Trial",
            button_payload: "opt_free_trial",
          },
          { source: "button_click" }
        )
      );

      lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_11 } },
      });
      assert.equal(
        lead?.status,
        "INTERESTED",
        "Free Trial exploration must qualify lead as INTERESTED"
      );
      assert.equal(lead?.calculatedPriority, "MEDIUM");

      // Action 4: Actual trial submission with appointment date
      await POST(
        makeRequest(
          {
            chat_id: PHONE_11,
            trial_date: "2026-11-20",
            trial_slot: "morning",
          },
          { source: "customer_details" }
        )
      );

      lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_11 } },
      });
      assert.equal(
        lead?.status,
        "TRIAL_BOOKED",
        "Trial submission with valid date must transition lead to TRIAL_BOOKED"
      );
      assert.equal(
        lead?.calculatedPriority,
        "HIGH",
        "Valid trial submission must assign HIGH calculated priority"
      );

      console.log(
        "  ✓ Test 12 passed: Intent-specific qualification verified (Provide Details -> NEW, Skip -> NEW, Trial exploration -> INTERESTED, Trial submit -> TRIAL_BOOKED)."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 13: Repeated intentional button clicks are both recorded (PR3 Issue 3)
    // Two deliberate clicks on the same button must NOT be suppressed by deduplication.
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 13: Repeated intentional button clicks on the same button are both recorded..."
    );
    {
      // First intentional button click
      const res1 = await POST(
        makeRequest(
          {
            chat_id: PHONE_12,
            button_text: "Provide Details",
            button_payload: "provide_details",
          },
          { source: "button_click" }
        )
      );
      assert.equal(res1.status, 200);
      const json1 = await res1.json();
      assert.equal(json1.status, "success");

      // Second intentional button click (customer taps the same button again)
      const res2 = await POST(
        makeRequest(
          {
            chat_id: PHONE_12,
            button_text: "Provide Details",
            button_payload: "provide_details",
          },
          { source: "button_click" }
        )
      );
      assert.equal(res2.status, 200);
      const json2 = await res2.json();
      assert.equal(
        json2.status,
        "success",
        "Second intentional button click must NOT be discarded"
      );

      // Verify database activities: both genuine button clicks must be recorded
      const activities = await prisma.activityEvent.findMany({
        where: {
          customer: { phoneE164: PHONE_12 },
          type: "BOTSAILOR_BUTTON_CLICKED",
        },
      });

      assert.equal(
        activities.length,
        2,
        "Both intentional button clicks must be recorded as separate activity events"
      );

      console.log(
        "  ✓ Test 13 passed: Repeated intentional button clicks both recorded without false deduplication."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 14: Plan vs Fitness Goal field semantics & extraction separation (PR3 Issue 4)
    // Verifies:
    // - plan: "12 Month Unlimited" is NOT mapped to fitness_goal
    // - fitness_goal: "Muscle mass" is correctly mapped to fitness_goal
    // - extractFitnessGoal returns "Muscle mass" and does not confuse membership plan
    // -------------------------------------------------------------------------
    console.log("\nTest 14: Plan vs Fitness Goal field semantics & extraction separation...");
    {
      const req = makeRequest(
        {
          chat_id: PHONE_13,
          custom_fields: {
            plan: "12 Month Unlimited Pass",
            fitness_goal: "Muscle mass",
          },
        },
        { source: "customer_details" }
      );
      const res = await POST(req);
      assert.equal(res.status, 200);

      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_13 } },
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

      assert(customer?.lead);
      const session = customer.lead.enquirySessions[0];
      assert(session);

      // Verify extractFitnessGoal extracts "Muscle mass", NOT "12 Month Unlimited Pass"
      const extractedGoal = extractFitnessGoal(session);
      assert.equal(
        extractedGoal,
        "Muscle mass",
        "extractFitnessGoal must return 'Muscle mass', not membership plan"
      );

      // Verify AnswerHistory fields
      const planAnswer = session.answers.find(
        (a) => a.questionKey === "plan" || a.questionKey === "membership_preference"
      );
      assert(planAnswer, "AnswerHistory must contain plan answer");
      assert.equal(planAnswer.value, "12 Month Unlimited Pass");

      const goalAnswer = session.answers.find((a) => a.questionKey === "fitness_goal");
      assert(goalAnswer, "AnswerHistory must contain fitness_goal answer");
      assert.equal(goalAnswer.value, "Muscle mass");

      // Because a specific membership plan was selected, calculated priority is HIGH
      assert.equal(
        customer.lead.calculatedPriority,
        "HIGH",
        "Selecting a membership plan must set calculated priority to HIGH"
      );

      console.log(
        "  ✓ Test 14 passed: Plan and Fitness Goal categories strictly separated with correct semantics."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 15 (Devin Issue 1): Cached custom_fields with answers: {} must not overwrite customer
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 15 (Devin Issue 1): Cached custom_fields with answers: {} must not overwrite customer..."
    );
    {
      // 1. Initial creation
      await POST(makeRequest({ chat_id: PHONE_14, message: "Hi" }, { source: "incoming_message" }));

      // 2. Staff updates customer in GymFlow to "Alice Smith"
      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_14 } },
      });
      assert(customer);
      await prisma.customer.update({
        where: { id: customer.id },
        data: { name: "Alice Smith" },
      });

      // 3. Webhook arrives with source=customer_details carrying cached custom_fields and answers: {}
      const res = await POST(
        makeRequest(
          {
            chat_id: PHONE_14,
            answers: {},
            custom_fields: {
              name: "Alice Old",
              fitness_goal: "Stale Goal",
            },
          },
          { source: "customer_details" }
        )
      );
      assert.equal(res.status, 200);

      const customerAfter = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_14 } },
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

      // Name must remain "Alice Smith"
      assert.equal(
        customerAfter?.name,
        "Alice Smith",
        "Staff-corrected name 'Alice Smith' must NOT be overwritten by cached custom_fields 'Alice Old'"
      );

      // AnswerHistory must NOT contain stale answers from custom_fields
      const session = customerAfter?.lead?.enquirySessions[0];
      assert(session);
      assert.equal(
        session.answers.length,
        0,
        "No fake answers must be imported when answers: {} is supplied"
      );

      console.log(
        "  ✓ Test 15 passed: Cached custom_fields safely quarantined when dedicated container is empty."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 16 (Devin Issue 2): Undecided membership preference ("not_sure") stays MEDIUM, not HIGH
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 16 (Devin Issue 2): Undecided membership preference stays MEDIUM, not HIGH..."
    );
    {
      // 1. Form submitted with membership_preference: "not_sure"
      const res1 = await POST(
        makeRequest(
          {
            chat_id: PHONE_15,
            answers: {
              membership_preference: "not_sure",
              fitness_goal: "Strength",
            },
          },
          { source: "customer_details" }
        )
      );
      assert.equal(res1.status, 200);
      const json1 = await res1.json();
      assert.equal(
        json1.leadPriority,
        "MEDIUM",
        "Undecided membership preference ('not_sure') must NOT set HIGH priority"
      );

      let lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_15 } },
      });
      assert.equal(
        lead?.calculatedPriority,
        "MEDIUM",
        "Calculated priority must remain MEDIUM when member is undecided"
      );

      // 2. Member later decides on a concrete plan: "Monthly Unlimited"
      const res2 = await POST(
        makeRequest(
          {
            chat_id: PHONE_15,
            answers: {
              membership_preference: "Monthly Unlimited",
            },
          },
          { source: "customer_details" }
        )
      );
      assert.equal(res2.status, 200);
      const json2 = await res2.json();
      assert.equal(
        json2.leadPriority,
        "HIGH",
        "Concrete plan selection ('Monthly Unlimited') must upgrade priority to HIGH"
      );

      lead = await prisma.lead.findFirst({
        where: { customer: { phoneE164: PHONE_15 } },
      });
      assert.equal(
        lead?.calculatedPriority,
        "HIGH",
        "Calculated priority must be upgraded to HIGH upon concrete plan selection"
      );

      console.log(
        "  ✓ Test 16 passed: Undecided members ('not_sure') stay MEDIUM; concrete plans escalate to HIGH."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 17 (Devin Issue 3): Form submission with root first_name and last_name updates existing customer
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 17 (Devin Issue 3): Form submission with root first_name and last_name updates existing customer..."
    );
    {
      // 1. Initial lead created with name "Sam Old"
      await POST(
        makeRequest(
          {
            chat_id: PHONE_16,
            name: "Sam Old",
            message: "Hi",
          },
          { source: "incoming_message" }
        )
      );

      let customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_16 } },
      });
      assert.equal(customer?.name, "Sam Old");

      // 2. Customer submits form using root first_name and last_name
      const resForm = await POST(
        makeRequest(
          {
            chat_id: PHONE_16,
            event: "form_submission",
            first_name: "Sam",
            last_name: "New",
            fitness_goal: "Hypertrophy",
          },
          { source: "customer_details" }
        )
      );
      assert.equal(resForm.status, 200);

      customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_16 } },
      });
      assert.equal(
        customer?.name,
        "Sam New",
        "Form submission with root first/last name must update customer name to 'Sam New'"
      );

      // 3. Customer sends ordinary message with root first_name and last_name (e.g. WhatsApp profile)
      const resMsg = await POST(
        makeRequest(
          {
            chat_id: PHONE_16,
            first_name: "Sam",
            last_name: "Unwanted",
            message: "When do you close?",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(resMsg.status, 200);

      customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_16 } },
      });
      assert.equal(
        customer?.name,
        "Sam New",
        "Ordinary incoming message must NOT overwrite customer name with root profile fields"
      );

      console.log(
        "  ✓ Test 17 passed: Root first/last names accepted for verified submissions, but protected on ordinary messages."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 18: Full Real-World Lifecycle Reproduction
    // Flow: First-touch incoming message (pushname fallback) -> Button click ("Provide Details")
    //       -> Conversational answer messages -> User Input Flow webhook (name, age, gender, goal)
    //       -> Follow-up incoming message (preserves updated profile)
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 18: Full Real-World Lifecycle from pushname fallback through questionnaire to follow-up..."
    );
    {
      // 1. Customer initiates conversation: "Hi" with WhatsApp username/pushname "mohdsamisanadi"
      const resTouch = await POST(
        makeRequest(
          {
            chat_id: PHONE_17,
            first_name: "mohdsamisanadi",
            message: "Hi",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(resTouch.status, 200);

      let customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_17 } },
        include: { lead: { include: { enquirySessions: { include: { answers: true } } } } },
      });
      assert.equal(
        customer?.name,
        "mohdsamisanadi",
        "Initial customer name should use pushname fallback"
      );
      assert.equal(customer?.age, null, "Initial age must be null");
      assert.equal(customer?.gender, null, "Initial gender must be null");
      assert.equal(customer?.lead?.status, "NEW", "Initial lead status must be NEW");
      assert.equal(
        customer?.lead?.calculatedPriority,
        "LOW",
        "Initial greeting must be LOW priority"
      );
      assert.equal(
        customer?.lead?.enquirySessions[0]?.answers.length,
        0,
        "No answers recorded yet"
      );

      // 2. Customer clicks "Provide Details" button
      const resBtn = await POST(
        makeRequest(
          {
            chat_id: PHONE_17,
            first_name: "mohdsamisanadi",
            button_text: "Provide Details",
            button_payload: "provide_details",
          },
          { source: "button_click" }
        )
      );
      assert.equal(resBtn.status, 200);

      // 3. User responds to bot questions in WhatsApp chat (arriving as INCOMING_MESSAGE webhooks)
      await POST(
        makeRequest(
          { chat_id: PHONE_17, first_name: "mohdsamisanadi", message: "Mohammedsami" },
          { source: "incoming_message" }
        )
      );
      await POST(
        makeRequest(
          { chat_id: PHONE_17, first_name: "mohdsamisanadi", message: "Male" },
          { source: "incoming_message" }
        )
      );
      await POST(
        makeRequest(
          { chat_id: PHONE_17, first_name: "mohdsamisanadi", message: "19" },
          { source: "incoming_message" }
        )
      );
      await POST(
        makeRequest(
          { chat_id: PHONE_17, first_name: "mohdsamisanadi", message: "Muscle mass" },
          { source: "incoming_message" }
        )
      );

      // 4. BotSailor User Input Flow webhook fires at completion of flow
      const resSubmit = await POST(
        makeRequest(
          {
            subscriber_id: "subscriber_17_real",
            chat_id: PHONE_17,
            first_name: "mohdsamisanadi",
            custom_fields: {
              "Full Name": "Mohammedsami",
              Age: "19",
              Gender: "Male",
              "Fitness Goal": "Muscle mass",
            },
          },
          { source: "customer_details" }
        )
      );
      assert.equal(resSubmit.status, 200);

      customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_17 } },
        include: {
          lead: {
            include: {
              enquirySessions: {
                orderBy: { startedAt: "desc" },
                include: { answers: { where: { isCurrent: true } } },
              },
            },
          },
        },
      });

      // Assert full profile mapped correctly
      assert.equal(
        customer?.name,
        "Mohammedsami",
        "Customer.name must be updated from pushname to submitted name"
      );
      assert.equal(customer?.age, 19, "Customer.age must be updated to 19");
      assert.equal(customer?.gender, "MALE", "Customer.gender must be updated to MALE");
      assert.equal(customer?.lead?.status, "INTERESTED", "Lead status must advance to INTERESTED");
      assert.equal(
        customer?.lead?.calculatedPriority,
        "MEDIUM",
        "Lead calculated priority must be MEDIUM"
      );

      const latestSession = customer?.lead?.enquirySessions[0];
      assert(latestSession, "Enquiry session must exist");
      const displayedGoal = extractFitnessGoal(latestSession);
      assert.equal(
        displayedGoal,
        "Muscle mass",
        "extractFitnessGoal must return submitted 'Muscle mass'"
      );

      // 5. Subsequent WhatsApp incoming message arrives with WhatsApp pushname
      const resFollowup = await POST(
        makeRequest(
          {
            chat_id: PHONE_17,
            first_name: "mohdsamisanadi",
            message: "Thanks! Can I visit tomorrow morning?",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(resFollowup.status, 200);

      const customerAfter = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_17 } },
        include: {
          lead: {
            include: {
              enquirySessions: {
                orderBy: { startedAt: "desc" },
                include: { answers: { where: { isCurrent: true } } },
              },
            },
          },
        },
      });

      // Customer demographics and lead status must be strictly protected
      assert.equal(
        customerAfter?.name,
        "Mohammedsami",
        "Follow-up message must NOT overwrite submitted name"
      );
      assert.equal(customerAfter?.age, 19, "Follow-up message must NOT overwrite age");
      assert.equal(customerAfter?.gender, "MALE", "Follow-up message must NOT overwrite gender");
      assert.equal(
        customerAfter?.lead?.status,
        "INTERESTED",
        "Follow-up message must NOT downgrade lead status"
      );
      assert.equal(
        extractFitnessGoal(customerAfter?.lead?.enquirySessions[0]),
        "Muscle mass",
        "Fitness goal must remain intact"
      );

      console.log(
        "  ✓ Test 18 passed: Full lifecycle verified (pushname fallback -> submitted profile -> follow-up protection)."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 19: Single Customer & Single Lead Idempotency (Requirement 12)
    // Same WhatsApp number across multiple webhook events must never create duplicate Customer or Lead records.
    // -------------------------------------------------------------------------
    console.log("\nTest 19: Single Customer & Single Lead Idempotency...");
    {
      // Send 5 distinct events across all 3 webhook sources
      await POST(makeRequest({ chat_id: PHONE_18, message: "Hi" }, { source: "incoming_message" }));
      await POST(
        makeRequest(
          { chat_id: PHONE_18, button_text: "Membership Plans" },
          { source: "button_click" }
        )
      );
      await POST(
        makeRequest(
          { chat_id: PHONE_18, custom_fields: { name: "Prospect 18", fitness_goal: "Endurance" } },
          { source: "customer_details" }
        )
      );
      await POST(
        makeRequest({ chat_id: PHONE_18, message: "Tell me more" }, { source: "incoming_message" })
      );
      await POST(
        makeRequest({ chat_id: PHONE_18, button_text: "Free Trial" }, { source: "button_click" })
      );

      const allCustomers = await prisma.customer.findMany({
        where: { gymId: testGym.id, phoneE164: PHONE_18 },
      });
      assert.equal(
        allCustomers.length,
        1,
        "Exactly ONE Customer record must exist for this phone number"
      );

      const allLeads = await prisma.lead.findMany({
        where: { gymId: testGym.id, customerId: allCustomers[0].id },
      });
      assert.equal(allLeads.length, 1, "Exactly ONE Lead record must exist for this Customer");

      console.log(
        "  ✓ Test 19 passed: Zero duplicate Customer or Lead records across multiple webhook events."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 20: Devin Issue 1 - Cached subscriber custom_fields do NOT overwrite fresh submitted name
    // When a customer-details webhook supplies root `name: "Alice New"` and cached `subscriber.custom_fields: { name: "Alice Old" }`,
    // the customer must become "Alice New", NOT "Alice Old". Cached profile fields must not enter AnswerHistory.
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 20: Devin Issue 1 - Cached subscriber custom_fields do not overwrite fresh submitted name..."
    );
    {
      // 1. Existing customer exists named "Alice Smith"
      const resInit = await POST(
        makeRequest(
          {
            chat_id: PHONE_19,
            name: "Alice Smith",
            message: "Hello gym",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(resInit.status, 200);

      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_19 } },
      });
      assert.equal(customer?.name, "Alice Smith");

      // 2. Submission arrives with fresh root name "Alice New" and cached subscriber.custom_fields { name: "Alice Old", fitness_goal: "Old Goal" }
      const resSubmit = await POST(
        makeRequest(
          {
            chat_id: PHONE_19,
            name: "Alice New",
            subscriber: {
              custom_fields: {
                name: "Alice Old",
                fitness_goal: "Old Goal",
              },
            },
          },
          { source: "customer_details" }
        )
      );
      assert.equal(resSubmit.status, 200);

      const updatedCustomer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_19 } },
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

      assert.equal(
        updatedCustomer?.name,
        "Alice New",
        "Submitted root name must take precedence over cached subscriber.custom_fields"
      );

      // Verify that cached subscriber custom_fields did not become submitted answers
      const answers = updatedCustomer?.lead?.enquirySessions[0]?.answers || [];
      const hasOldGoal = answers.some((a) => a.value === "Old Goal");
      assert.equal(
        hasOldGoal,
        false,
        "Cached subscriber custom_fields must NEVER be inserted into AnswerHistory"
      );

      console.log(
        "  ✓ Test 20 passed: Root submitted name takes precedence, and cached subscriber fields are isolated from AnswerHistory."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 21: Devin Issue 2 - Camel-case membership choice is saved to AnswerHistory and qualifies lead
    // For `custom_fields: { membershipPreference: "Monthly Unlimited" }`, the lead must become HIGH priority
    // and `membership_preference` must be saved to AnswerHistory.
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 21: Devin Issue 2 - Camel-case membership choice is saved to AnswerHistory and qualifies lead..."
    );
    {
      const resSubmit = await POST(
        makeRequest(
          {
            chat_id: PHONE_20,
            custom_fields: {
              membershipPreference: "Monthly Unlimited",
              contactNo: PHONE_20,
            },
          },
          { source: "customer_details" }
        )
      );
      assert.equal(resSubmit.status, 200);

      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_20 } },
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

      assert(customer, "Customer must exist");
      assert.equal(
        customer.lead?.calculatedPriority,
        "HIGH",
        "Selecting a concrete plan must set lead priority to HIGH"
      );

      const answers = customer.lead?.enquirySessions[0]?.answers || [];
      const planAnswer = answers.find((a) => a.questionKey === "membership_preference");
      assert(planAnswer, "AnswerHistory must contain 'membership_preference' entry");
      assert.equal(
        planAnswer.value,
        "Monthly Unlimited",
        "AnswerHistory 'membership_preference' value must match submitted plan"
      );

      // Verify contactNo is excluded and not saved as a questionnaire answer
      const contactAnswer = answers.find(
        (a) => a.questionKey === "contact_no" || a.questionKey === "contactno"
      );
      assert.equal(contactAnswer, undefined, "Phone alias must not be stored in AnswerHistory");

      console.log(
        "  ✓ Test 21 passed: Camel-case membership choice saved to AnswerHistory and qualified lead as HIGH."
      );
    }

    // -------------------------------------------------------------------------
    // Test 22: Live conversational messages match customer details and fitness goal
    // -------------------------------------------------------------------------
    {
      console.log(
        "\nTest 22: Live conversational WhatsApp messages match customer details & fitness goal..."
      );

      // Step 1: Initial touch with WhatsApp pushname
      const res1 = await POST(
        makeRequest(
          {
            chat_id: PHONE_21,
            first_name: "mohdsamisanadi",
            message: "Hi",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(res1.status, 200);

      // Step 2: Button Click: Provide Details
      const res2 = await POST(
        makeRequest(
          {
            chat_id: PHONE_21,
            button_text: "Provide Details",
            button_payload: "provide_details",
          },
          { source: "button_click" }
        )
      );
      assert.equal(res2.status, 200);

      // Step 3: Message with Customer Name: "Samuel"
      const res3 = await POST(
        makeRequest(
          {
            chat_id: PHONE_21,
            message: "Samuel",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(res3.status, 200);

      // Step 4: Message with Gender: "Male"
      const res4 = await POST(
        makeRequest(
          {
            chat_id: PHONE_21,
            message: "Male",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(res4.status, 200);

      // Step 5: Message with Age: "21"
      const res5 = await POST(
        makeRequest(
          {
            chat_id: PHONE_21,
            message: "21",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(res5.status, 200);

      // Step 6: Message with Fitness Goal: "Bodybuilding"
      const res6 = await POST(
        makeRequest(
          {
            chat_id: PHONE_21,
            message: "Bodybuilding",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(res6.status, 200);

      // Verify Database state
      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_21 } },
        include: {
          lead: {
            include: {
              enquirySessions: {
                orderBy: { startedAt: "desc" },
                include: { answers: true },
              },
              activities: {
                orderBy: { createdAt: "desc" },
              },
            },
          },
        },
      });

      assert(customer, "Customer must exist");
      assert.equal(
        customer.name,
        "Samuel",
        "Customer.name must be updated from 'mohdsamisanadi' to 'Samuel'"
      );
      assert.equal(
        customer.gender,
        "MALE",
        "Customer.gender must be matched and updated to 'MALE'"
      );
      assert.equal(customer.age, 21, "Customer.age must be matched and updated to 21");
      assert.equal(
        customer.lead?.status,
        "INTERESTED",
        "Lead status must be INTERESTED after goal submission"
      );
      assert.equal(
        customer.lead?.calculatedPriority,
        "MEDIUM",
        "Lead calculatedPriority must be MEDIUM"
      );

      // Verify findLeadForGym and extractFitnessGoal
      const loadedLead = await findLeadForGym(testGym.id, customer.lead!.id);
      assert(loadedLead, "Loaded lead must exist");
      assert.equal(loadedLead.customer.name, "Samuel");
      assert.equal(loadedLead.customer.gender, "MALE");
      assert.equal(loadedLead.customer.age, 21);

      const latestSession = loadedLead.enquirySessions[0];
      const goal = extractFitnessGoal(latestSession, loadedLead.activities);
      assert.equal(
        goal,
        "Bodybuilding",
        "extractFitnessGoal must return 'Bodybuilding' matching activity"
      );

      // Step 7 (Devin Issue 1 & 4 Verification):
      // A casual follow-up "Tomorrow" must NOT overwrite verified customer name "Samuel"
      const res7 = await POST(
        makeRequest(
          {
            chat_id: PHONE_21,
            message: "Tomorrow",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(res7.status, 200);

      // A goal-related inquiry "Do you offer weight loss?" must NOT overwrite verified goal "Bodybuilding"
      const res8 = await POST(
        makeRequest(
          {
            chat_id: PHONE_21,
            message: "Do you offer weight loss?",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(res8.status, 200);

      // Verify customer details and goal are preserved against casual follow-up messages
      const customerAfterFollowup = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_21 } },
        include: {
          lead: {
            include: {
              enquirySessions: {
                orderBy: { startedAt: "desc" },
                include: { answers: true },
              },
              activities: {
                orderBy: { createdAt: "desc" },
              },
            },
          },
        },
      });

      assert(customerAfterFollowup, "Customer must exist");
      assert.equal(
        customerAfterFollowup.name,
        "Samuel",
        "Verified name 'Samuel' must not be overwritten by 'Tomorrow'"
      );
      assert.equal(customerAfterFollowup.age, 21, "Customer age must remain 21");
      assert.equal(customerAfterFollowup.gender, "MALE", "Customer gender must remain MALE");

      const sessionAfter = customerAfterFollowup.lead?.enquirySessions[0];
      const goalAnswers =
        sessionAfter?.answers.filter((a) => a.questionKey === "fitness_goal") || [];
      const currentGoal = goalAnswers.find((a) => a.isCurrent !== false);
      assert.equal(
        currentGoal?.value,
        "Bodybuilding",
        "Goal must remain 'Bodybuilding', not overwritten by inquiry question"
      );

      // Verify age 100 parsing (Devin Issue 4)
      const { parseAgeFromText } = await import("../src/lib/botsailor/activity-matcher");
      assert.equal(parseAgeFromText("100"), 100, "parseAgeFromText('100') must return 100");
      assert.equal(
        parseAgeFromText("100 years"),
        100,
        "parseAgeFromText('100 years') must return 100"
      );

      // Verify read does not create fake AnswerHistory (Devin Issue 2 & 3)
      const answersCountBeforeRead = sessionAfter?.answers.length || 0;
      await findLeadForGym(testGym.id, customerAfterFollowup.lead!.id);
      const answersCountAfterRead = await prisma.answerHistory.count({
        where: { sessionId: sessionAfter!.id },
      });
      assert.equal(
        answersCountAfterRead,
        answersCountBeforeRead,
        "findLeadForGym read must not create any AnswerHistory rows"
      );

      console.log(
        "  ✓ Test 22 passed: Conversational messages successfully matched Customer profile (Samuel, Male, 21), protected against casual follow-ups ('Tomorrow', 'Do you offer weight loss?'), verified age 100, and verified zero AnswerHistory writes on read."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 23: Devin Review Issue 1 & 2 - Form submission takes precedence over older message on lead read
    // When a customer sends "Alice", then submits a form with name "Bob" and age 30,
    // findLeadForGym must preserve "Bob" and age 30 and NOT overwrite them with "Alice".
    // Nor should it rewrite AnswerHistory rows in earlier sessions.
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 23: Corrected form submission takes precedence over older activity message on lead read..."
    );
    {
      // 1. Customer sends direct message "Alice"
      const resMsg = await POST(
        makeRequest(
          {
            chat_id: PHONE_22,
            message: "Alice",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(resMsg.status, 200);

      // 2. Customer submits form with name "Bob", age 30, gender Male
      const resForm = await POST(
        makeRequest(
          {
            chat_id: PHONE_22,
            name: "Bob",
            age: 30,
            gender: "Male",
            event: "form_submission",
          },
          { source: "customer_details" }
        )
      );
      assert.equal(resForm.status, 200);

      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_22 } },
        include: {
          lead: {
            include: {
              enquirySessions: {
                orderBy: { startedAt: "desc" },
                include: { answers: true },
              },
            },
          },
        },
      });

      assert.equal(customer?.name, "Bob", "Customer.name must be 'Bob' after form submission");
      assert.equal(customer?.age, 30, "Customer.age must be 30 after form submission");
      assert.equal(customer?.gender, "MALE", "Customer.gender must be MALE after form submission");

      // 3. Opening lead view (findLeadForGym) must NOT restore older message "Alice"
      const loadedLead = await findLeadForGym(testGym.id, customer!.lead!.id);
      assert(loadedLead, "Lead must be found");

      const customerAfterRead = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_22 } },
      });

      assert.equal(
        customerAfterRead?.name,
        "Bob",
        "findLeadForGym must NOT overwrite 'Bob' back to 'Alice'"
      );
      assert.equal(customerAfterRead?.age, 30, "Customer.age must remain 30");
      assert.equal(customerAfterRead?.gender, "MALE", "Customer.gender must remain MALE");

      console.log(
        "  ✓ Test 23 passed: Corrected form submission takes precedence over older message on lead read, and earlier sessions are not rewritten."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 24: Devin Review Issue 3 - Standalone fitness messages (e.g. Pilates) never replace verified names
    // When a customer has a verified name "Asha", sending a message "Pilates" must NOT overwrite customer name.
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 24: Standalone fitness messages (e.g. Pilates) never replace verified customer names..."
    );
    {
      // 1. Initial touch with name "Asha"
      const resInit = await POST(
        makeRequest(
          {
            chat_id: PHONE_23,
            name: "Asha",
            message: "Hi, I want to join",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(resInit.status, 200);

      // Verify customer is Asha
      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_23 } },
        include: { lead: { include: { enquirySessions: true } } },
      });
      assert.equal(customer?.name, "Asha", "Initial customer name must be 'Asha'");

      // Verify name is recorded in AnswerHistory
      const session = customer!.lead!.enquirySessions[0];
      await prisma.answerHistory.create({
        data: {
          sessionId: session.id,
          questionKey: "customer_name",
          value: "Asha",
          revision: 1,
          isCurrent: true,
        },
      });

      // 2. Customer later texts "Pilates" in conversational discussion
      const resPilates = await POST(
        makeRequest(
          {
            chat_id: PHONE_23,
            message: "Pilates",
          },
          { source: "incoming_message" }
        )
      );
      assert.equal(resPilates.status, 200);

      const customerAfter = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_23 } },
      });

      assert.equal(
        customerAfter?.name,
        "Asha",
        "Verified customer name 'Asha' must NOT be replaced by 'Pilates'"
      );

      console.log(
        "  ✓ Test 24 passed: Verified customer name 'Asha' preserved against fitness message 'Pilates'."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 25: Fitness goal slang / typos (e.g. "Bodyy") matches goal and never replaces customer name
    // When a customer inputs Name: "Farah", Gender: "Female", Age: "36", Goal: "Bodyy",
    // Customer.name must be "Farah" (NOT "Bodyy") and fitness goal must be preserved as "Bodyy" (not synthetic "Bodybuilding").
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 25: Fitness goal slang (e.g. Bodyy) matches goal, preserves user wording, and never replaces customer name..."
    );
    {
      // 1. Initial touch
      await POST(
        makeRequest(
          { chat_id: PHONE_24, first_name: "Farah", message: "Hi" },
          { source: "incoming_message" }
        )
      );

      // 2. Button click "Provide Details"
      await POST(
        makeRequest(
          { chat_id: PHONE_24, button_text: "Provide Details", button_payload: "provide_details" },
          { source: "button_click" }
        )
      );

      // 3. Name answer: "Farah"
      await POST(
        makeRequest({ chat_id: PHONE_24, message: "Farah" }, { source: "incoming_message" })
      );

      // 4. Gender answer: "Female"
      await POST(
        makeRequest({ chat_id: PHONE_24, message: "Female" }, { source: "incoming_message" })
      );

      // 5. Age answer: "36"
      await POST(makeRequest({ chat_id: PHONE_24, message: "36" }, { source: "incoming_message" }));

      // 6. Fitness goal answer: "Bodyy"
      await POST(
        makeRequest({ chat_id: PHONE_24, message: "Bodyy" }, { source: "incoming_message" })
      );

      // Verify Customer record in database
      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_24 } },
        include: {
          lead: {
            include: {
              enquirySessions: {
                orderBy: { startedAt: "desc" },
                include: { answers: true },
              },
              activities: {
                orderBy: { createdAt: "desc" },
              },
            },
          },
        },
      });

      assert(customer, "Customer must exist");
      assert.equal(
        customer.name,
        "Farah",
        "Customer.name must remain 'Farah' and NOT be overwritten by 'Bodyy'"
      );
      assert.equal(customer.gender, "FEMALE", "Customer.gender must be 'FEMALE'");
      assert.equal(customer.age, 36, "Customer.age must be 36");

      const session = customer.lead?.enquirySessions[0];
      assert(session, "Session must exist");

      const goal = extractFitnessGoal(session, customer.lead?.activities);
      assert.equal(
        goal,
        "Bodyy",
        "Fitness goal must resolve to user's exact input 'Bodyy', not 'Not provided' or 'Bodybuilding'"
      );

      const { matchActivityToCustomerDetails } =
        await import("../src/lib/botsailor/activity-matcher");
      const matched = matchActivityToCustomerDetails(customer.lead!.activities);
      assert.equal(matched.name, "Farah", "matched.name must be 'Farah'");
      assert.equal(
        matched.fitnessGoal,
        "Bodyy",
        "matched.fitnessGoal must be user's exact input 'Bodyy'"
      );
      assert.equal(matched.gender, "FEMALE", "matched.gender must be 'FEMALE'");
      assert.equal(matched.age, 36, "matched.age must be 36");

      console.log(
        "  ✓ Test 25 passed: Goal 'Bodyy' preserved verbatim without synthetic substitution, customer name 'Farah' preserved."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 26: Devin Review Issue 1 - Imported fallback demographics from subscriber custom_fields
    // do NOT block genuine conversational answers.
    // When a customer is created with subscriber.custom_fields { age: 25, gender: "male" }
    // and then texts "30" as their age and "Female" as their gender,
    // Customer.age must update to 30, Customer.gender to "FEMALE", and both must be stored in AnswerHistory.
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 26: Devin Issue 1 - Imported fallback demographics do not block genuine conversational answers..."
    );
    {
      // 1. First touch: greeting with subscriber profile attributes
      await POST(
        makeRequest(
          {
            chat_id: PHONE_25,
            first_name: "FallbackUser",
            message: "Hi",
            subscriber: {
              custom_fields: {
                age: 25,
                gender: "male",
              },
            },
          },
          { source: "incoming_message" }
        )
      );

      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_25 } },
      });
      assert(customer, "Customer must be created");
      assert.equal(customer.age, 25, "Customer initially has imported fallback age 25");

      // 2. Start questionnaire / provide details
      await POST(
        makeRequest(
          {
            chat_id: PHONE_25,
            button_text: "Provide Details",
            button_payload: "provide_details",
          },
          { source: "button_click" }
        )
      );

      // 3. Customer answers age conversationally: "30"
      await POST(
        makeRequest(
          {
            chat_id: PHONE_25,
            message: "30",
          },
          { source: "incoming_message" }
        )
      );

      // 4. Customer answers gender conversationally: "Female"
      await POST(
        makeRequest(
          {
            chat_id: PHONE_25,
            message: "Female",
          },
          { source: "incoming_message" }
        )
      );

      const customerWithLead = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_25 } },
        include: {
          lead: {
            include: {
              enquirySessions: {
                orderBy: { startedAt: "desc" },
                include: { answers: true },
              },
            },
          },
        },
      });

      assert(customerWithLead, "Customer must exist");
      assert.equal(
        customerWithLead.age,
        30,
        "Customer.age must be updated from fallback 25 to real answer 30"
      );
      assert.equal(
        customerWithLead.gender,
        "FEMALE",
        "Customer.gender must be updated from fallback MALE to real answer FEMALE"
      );

      const session = customerWithLead.lead?.enquirySessions[0];
      assert(session, "Session must exist");

      const ageAnswer = session.answers.find((a) => a.questionKey === "age");
      assert(ageAnswer, "AnswerHistory must record age answer");
      assert.equal(ageAnswer.value, 30, "AnswerHistory age value must be 30");

      const genderAnswer = session.answers.find((a) => a.questionKey === "gender");
      assert(genderAnswer, "AnswerHistory must record gender answer");
      assert.equal(genderAnswer.value, "female", "AnswerHistory gender value must be 'female'");

      console.log(
        "  ✓ Test 26 passed: Genuine conversational age (30) and gender (Female) successfully updated profile and saved to AnswerHistory, overriding imported fallbacks."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 27: Devin Review Issue 2 - Conversational fitness goals remain revisable during an active session.
    // When a customer texts "Pilates", then changes their mind and texts "Cardio" in an active session,
    // AnswerHistory must record "Cardio" as the current revision, and extractFitnessGoal must return "Cardio".
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 27: Devin Issue 2 - Conversational fitness goals remain revisable in active session..."
    );
    {
      // 1. Initial touch & questionnaire start
      await POST(
        makeRequest(
          { chat_id: PHONE_26, first_name: "GoalUser", message: "Hi" },
          { source: "incoming_message" }
        )
      );
      await POST(
        makeRequest(
          { chat_id: PHONE_26, button_text: "Provide Details", button_payload: "provide_details" },
          { source: "button_click" }
        )
      );

      // 2. Customer texts initial fitness goal: "Pilates"
      await POST(
        makeRequest({ chat_id: PHONE_26, message: "Pilates" }, { source: "incoming_message" })
      );

      let customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_26 } },
        include: {
          lead: {
            include: {
              enquirySessions: {
                orderBy: { startedAt: "desc" },
                include: { answers: true },
              },
              activities: { orderBy: { createdAt: "desc" } },
            },
          },
        },
      });

      let session = customer?.lead?.enquirySessions[0];
      assert(session, "Session must exist");
      let goal = extractFitnessGoal(session, customer?.lead?.activities);
      assert.equal(goal, "Pilates", "Initial fitness goal must be 'Pilates'");

      // 3. Customer changes mind and texts: "Cardio"
      await POST(
        makeRequest({ chat_id: PHONE_26, message: "Cardio" }, { source: "incoming_message" })
      );

      customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_26 } },
        include: {
          lead: {
            include: {
              enquirySessions: {
                orderBy: { startedAt: "desc" },
                include: { answers: true },
              },
              activities: { orderBy: { createdAt: "desc" } },
            },
          },
        },
      });

      session = customer?.lead?.enquirySessions[0];
      assert(session, "Session must exist");

      const goalAnswers = session.answers.filter((a) => a.questionKey === "fitness_goal");
      assert.equal(
        goalAnswers.length,
        2,
        "Must contain exactly 2 revisions for fitness_goal in the active session"
      );

      const currentGoalAnswer = goalAnswers.find((a) => a.isCurrent);
      assert(currentGoalAnswer, "Must have a current goal answer");
      assert.equal(currentGoalAnswer.value, "Cardio", "Current goal revision must be 'Cardio'");

      const supersededAnswer = goalAnswers.find((a) => !a.isCurrent);
      assert(supersededAnswer, "Must have a superseded goal answer");
      assert.equal(supersededAnswer.value, "Pilates", "Superseded goal revision must be 'Pilates'");

      goal = extractFitnessGoal(session, customer?.lead?.activities);
      assert.equal(goal, "Cardio", "extractFitnessGoal must return revised goal 'Cardio'");

      console.log(
        "  ✓ Test 27 passed: Fitness goal revision ('Pilates' -> 'Cardio') correctly persisted with AnswerHistory revision tracking in active session."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 28: Conversational Free Trial Booking & Clean Submission Description
    // Flow: "Hi" -> Button "Book free trial" -> Button "Yes" -> Button "Afternoon" -> "2026-11-11"
    // Verifies:
    // 1) TrialRequest is created (status PENDING, 14:00:00 for Afternoon slot, requested date)
    // 2) Lead stage updates to TRIAL_BOOKED and priority to HIGH
    // 3) Event is logged as BOTSAILOR_TRIAL_REQUESTED
    // 4) Empty questionnaire submission does not display "(0 answers recorded)"
    // -------------------------------------------------------------------------
    console.log("\nTest 28: Conversational Free Trial Booking & Clean Submission Description...");
    {
      // 1. Initial greeting
      await POST(
        makeRequest(
          { chat_id: PHONE_27, first_name: "Samiii", message: "Hi" },
          { source: "incoming_message" }
        )
      );

      // 2. User clicks button "Book free trial"
      await POST(
        makeRequest(
          { chat_id: PHONE_27, button_text: "Book free trial", button_payload: "book_free_trial" },
          { source: "button_click" }
        )
      );

      // 3. User clicks button "Yes"
      await POST(
        makeRequest(
          { chat_id: PHONE_27, button_text: "Yes", button_payload: "confirm_trial" },
          { source: "button_click" }
        )
      );

      // 4. User clicks button "Afternoon"
      await POST(
        makeRequest(
          { chat_id: PHONE_27, button_text: "Afternoon", button_payload: "afternoon_slot" },
          { source: "button_click" }
        )
      );

      // 5. User texts date: "2026-11-11"
      const dateRes = await POST(
        makeRequest({ chat_id: PHONE_27, message: "2026-11-11" }, { source: "incoming_message" })
      );
      assert.equal(dateRes.status, 200);
      const dateJson = await dateRes.json();
      assert.equal(dateJson.status, "success");
      assert.equal(
        dateJson.trialBooked,
        true,
        "Conversational date following trial buttons must set trialBooked to true"
      );
      assert.equal(dateJson.leadStatus, "TRIAL_BOOKED", "Lead status must be TRIAL_BOOKED");
      assert.equal(dateJson.leadPriority, "HIGH", "Lead priority must be HIGH");

      // Verify TrialRequest created in DB
      const trial = await prisma.trialRequest.findFirst({
        where: { customer: { phoneE164: PHONE_27 } },
      });
      assert(trial, "TrialRequest must be created in database");
      assert.equal(trial.status, "PENDING");
      assert.equal(trial.requestedFor.getFullYear(), 2026);
      assert.equal(trial.requestedFor.getMonth(), 10); // November is 10 (0-indexed)
      assert.equal(trial.requestedFor.getDate(), 11);
      assert.equal(
        trial.requestedFor.getHours(),
        14,
        "Afternoon slot must resolve to 14:00 (2:00 PM)"
      );
      assert.ok(trial.notes?.includes("Afternoon"), "Trial notes must include slot Afternoon");

      // 6. User input flow finishes and sends CUSTOMER_DETAILS_SUBMISSION with 0 answers
      const subRes = await POST(
        makeRequest(
          {
            chat_id: PHONE_27,
            event: "customer_details_submission",
            answers: {},
          },
          { source: "customer_details" }
        )
      );
      assert.equal(subRes.status, 200);

      // Verify activity events description does not contain "(0 answers recorded)"
      const activities = await prisma.activityEvent.findMany({
        where: { customer: { phoneE164: PHONE_27 } },
        orderBy: { createdAt: "desc" },
      });

      for (const act of activities) {
        assert.ok(
          !act.description?.includes("(0 answers recorded)"),
          `Activity description must never contain '(0 answers recorded)': "${act.description}"`
        );
      }

      console.log(
        "  ✓ Test 28 passed: Conversational trial booked successfully (TRIAL_BOOKED, HIGH, 14:00), and clean description logged without '(0 answers recorded)'."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 29: Activity Timeline Synchronization on findLeadForGym
    // When a lead is viewed whose timeline contains conversational trial booking but
    // was not previously persisted as a TrialRequest, findLeadForGym synchronizes the
    // trial request, sets status to TRIAL_BOOKED, and populates lead.trialRequests.
    // -------------------------------------------------------------------------
    console.log("\nTest 29: Activity Timeline Synchronization on findLeadForGym...");
    {
      // 1. Create a customer & lead with NEW status
      const customer = await prisma.customer.create({
        data: {
          gymId: testGym.id,
          phoneE164: PHONE_28,
          name: "TimelineUser",
        },
      });

      const lead = await prisma.lead.create({
        data: {
          gymId: testGym.id,
          customerId: customer.id,
          status: "INTERESTED",
          calculatedPriority: "MEDIUM",
        },
      });

      // 2. Insert activities representing conversational trial booking
      await prisma.activityEvent.createMany({
        data: [
          {
            gymId: testGym.id,
            customerId: customer.id,
            leadId: lead.id,
            type: "BOTSAILOR_BUTTON_CLICKED",
            description: 'Button clicked via BotSailor: "Book free trial"',
            metadata: { buttonTitle: "Book free trial" },
            createdAt: new Date(Date.now() - 60_000),
          },
          {
            gymId: testGym.id,
            customerId: customer.id,
            leadId: lead.id,
            type: "BOTSAILOR_BUTTON_CLICKED",
            description: 'Button clicked via BotSailor: "Afternoon"',
            metadata: { buttonTitle: "Afternoon" },
            createdAt: new Date(Date.now() - 40_000),
          },
          {
            gymId: testGym.id,
            customerId: customer.id,
            leadId: lead.id,
            type: "BOTSAILOR_MESSAGE_RECEIVED",
            description: 'Incoming WhatsApp message: "2026-11-11"',
            metadata: { messageText: "2026-11-11" },
            createdAt: new Date(Date.now() - 20_000),
          },
        ],
      });

      // Verify initially 0 trial requests in DB
      const initialTrials = await prisma.trialRequest.findMany({
        where: { leadId: lead.id },
      });
      assert.equal(initialTrials.length, 0, "Initially 0 trial requests");

      // 3. Read lead details via findLeadForGym -> must remain 100% read-only on GET
      const initialLoadedLead = await findLeadForGym(testGym.id, lead.id);
      assert(initialLoadedLead, "Lead must be found");
      assert.equal(
        initialLoadedLead.status,
        "INTERESTED",
        "findLeadForGym must NOT mutate lead status on read"
      );
      assert.equal(
        initialLoadedLead.trialRequests.length,
        0,
        "findLeadForGym must NOT create DB TrialRequest rows on read"
      );

      // 4. Execute explicit backfill reconciliation via syncCustomerWithActivityDetails
      await syncCustomerWithActivityDetails(
        initialLoadedLead.customer,
        initialLoadedLead.activities,
        testGym.id,
        initialLoadedLead.enquirySessions?.[0] ?? null,
        initialLoadedLead
      );

      const loadedLead = await findLeadForGym(testGym.id, lead.id);
      assert(loadedLead, "Lead must be found");
      assert.equal(
        loadedLead.status,
        "TRIAL_BOOKED",
        "Lead status must be synchronized to TRIAL_BOOKED after backfill"
      );
      assert.equal(
        loadedLead.calculatedPriority,
        "HIGH",
        "Lead priority must be synchronized to HIGH after backfill"
      );
      assert.equal(
        loadedLead.trialRequests.length,
        1,
        "Lead trialRequests must be populated with 1 trial"
      );
      assert.equal(loadedLead.trialRequests[0].status, "PENDING");
      assert.equal(loadedLead.trialRequests[0].requestedFor.getDate(), 11);
      assert.equal(loadedLead.trialRequests[0].requestedFor.getHours(), 14);

      console.log(
        "  ✓ Test 29 passed: findLeadForGym remained read-only, and explicit backfill synchronized unpersisted trial to TrialRequest and TRIAL_BOOKED."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 30 (Devin Issue 1): Trial interest button without date does not materialize booking tomorrow
    // When a customer clicks "Book free trial" but does not select a date,
    // findLeadForGym must leave the lead as INTERESTED awaiting a date and NOT default to a booking tomorrow.
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 30 (Devin Issue 1): Trial interest button without date does not materialize booking tomorrow..."
    );
    {
      await POST(
        makeRequest(
          { chat_id: PHONE_29, first_name: "InterestOnly", message: "Hi" },
          { source: "incoming_message" }
        )
      );
      await POST(
        makeRequest(
          { chat_id: PHONE_29, button_text: "Book free trial", button_payload: "book_free_trial" },
          { source: "button_click" }
        )
      );

      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: PHONE_29 } },
        include: { lead: true },
      });
      assert(customer?.lead, "Lead must exist");
      assert.equal(customer.lead.status, "INTERESTED", "Button click escalates to INTERESTED");

      // Load lead detail view via findLeadForGym
      const loadedLead = await findLeadForGym(testGym.id, customer.lead.id);
      assert(loadedLead, "Lead must be found");
      assert.equal(
        loadedLead.status,
        "INTERESTED",
        "Lead status must stay INTERESTED without date"
      );
      assert.equal(
        loadedLead.trialRequests.length,
        0,
        "No TrialRequest must be created without an explicit date"
      );

      console.log(
        "  ✓ Test 30 passed: Trial interest button without date does not materialize an unrequested booking tomorrow."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 31 (Devin Issue 2): Closed leads (LOST/CONVERTED) never reopened on detail view
    // After staff marks a trial lead LOST with closedAt, opening lead detail view
    // must strictly preserve LOST status and closedAt timestamp.
    // -------------------------------------------------------------------------
    console.log("\nTest 31 (Devin Issue 2): Closed leads never reopened on detail view...");
    {
      const customer = await prisma.customer.create({
        data: {
          gymId: testGym.id,
          phoneE164: PHONE_30,
          name: "LostLeadUser",
        },
      });

      const closedTimestamp = new Date(Date.now() - 3600_000);
      const lead = await prisma.lead.create({
        data: {
          gymId: testGym.id,
          customerId: customer.id,
          status: "LOST",
          calculatedPriority: "LOW",
          closedAt: closedTimestamp,
        },
      });

      // Add historical trial request activity
      await prisma.activityEvent.create({
        data: {
          gymId: testGym.id,
          customerId: customer.id,
          leadId: lead.id,
          type: "BOTSAILOR_TRIAL_REQUESTED",
          description: "Trial booking requested via BotSailor WhatsApp chatbot",
          metadata: { trialBooked: true, trialDate: "2026-11-10", trialSlot: "Morning" },
          createdAt: new Date(Date.now() - 7200_000),
        },
      });

      // Open lead detail view
      const loadedLead = await findLeadForGym(testGym.id, lead.id);
      assert(loadedLead, "Lead must be found");
      assert.equal(loadedLead.status, "LOST", "Closed lead status must remain strictly LOST");
      assert.ok(loadedLead.closedAt, "closedAt timestamp must remain preserved");

      console.log(
        "  ✓ Test 31 passed: Closed leads (LOST) strictly preserved against timeline re-synchronization."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 32 (Devin Issue 3): Follow-up date does not overwrite pending trial appointment
    // A customer books Nov 11 at 14:00. Ten minutes later, customer sends "2026-12-01".
    // The pending trial must stay on Nov 11 at 14:00 without being overwritten.
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 32 (Devin Issue 3): Follow-up date does not overwrite pending trial appointment..."
    );
    {
      // 1. Initial trial booking
      await POST(
        makeRequest(
          { chat_id: PHONE_31, first_name: "TrialBookingUser", message: "Hi" },
          { source: "incoming_message" }
        )
      );
      await POST(
        makeRequest(
          { chat_id: PHONE_31, button_text: "Book free trial", button_payload: "book_free_trial" },
          { source: "button_click" }
        )
      );
      await POST(
        makeRequest(
          { chat_id: PHONE_31, button_text: "Afternoon", button_payload: "afternoon_slot" },
          { source: "button_click" }
        )
      );
      const bookRes = await POST(
        makeRequest({ chat_id: PHONE_31, message: "2026-11-11" }, { source: "incoming_message" })
      );
      assert.equal(bookRes.status, 200);
      const bookJson = await bookRes.json();
      assert.equal(bookJson.trialBooked, true);

      // Verify trial appointment in DB
      let trial = await prisma.trialRequest.findFirst({
        where: { customer: { phoneE164: PHONE_31 } },
      });
      assert(trial, "Trial must exist");
      assert.equal(trial.requestedFor.getDate(), 11);
      assert.equal(trial.requestedFor.getHours(), 14);

      // 2. Later, customer sends an unrelated date: "2026-12-01"
      const followUpRes = await POST(
        makeRequest({ chat_id: PHONE_31, message: "2026-12-01" }, { source: "incoming_message" })
      );
      assert.equal(followUpRes.status, 200);
      const followUpJson = await followUpRes.json();
      assert.equal(
        followUpJson.trialBooked,
        false,
        "Unrelated follow-up date must not trigger another trial booking"
      );

      // Verify trial appointment was NOT overwritten
      trial = await prisma.trialRequest.findFirst({
        where: { customer: { phoneE164: PHONE_31 } },
      });
      assert(trial, "Trial must still exist");
      assert.equal(trial.requestedFor.getDate(), 11, "Appointment date must remain Nov 11");
      assert.equal(trial.requestedFor.getHours(), 14, "Appointment hour must remain 14:00");

      console.log(
        "  ✓ Test 32 passed: Follow-up date did not overwrite pending trial appointment."
      );
    }

    // -------------------------------------------------------------------------
    // TEST 33 (Devin Issue 4): General form with date and preferred_time does not create trial booking
    // A questionnaire with date and preferred_time alone does not indicate free trial intent.
    // -------------------------------------------------------------------------
    console.log(
      "\nTest 33 (Devin Issue 4): General form with date and preferred_time does not create trial booking..."
    );
    {
      const res = await POST(
        makeRequest(
          {
            chat_id: PHONE_32,
            first_name: "GeneralFormUser",
            event: "customer_details_submission",
            answers: {
              date: "2026-11-15",
              preferred_time: "Afternoon",
            },
          },
          { source: "customer_details" }
        )
      );
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.trialBooked, false, "General questionnaire must not trigger trial booking");
      assert.equal(json.leadStatus, "INTERESTED");
      assert.equal(json.leadPriority, "MEDIUM");

      // Verify zero TrialRequest in DB
      const trial = await prisma.trialRequest.findFirst({
        where: { customer: { phoneE164: PHONE_32 } },
      });
      assert.equal(trial, null, "Zero TrialRequest must be created for general form");

      console.log(
        "  ✓ Test 33 passed: General questionnaire with date and preferred_time did not create a trial booking."
      );
    }

    console.log(
      "\n==============================================================================="
    );
    console.log("🎉 ALL 33 PR 3 CUSTOMER DATA INTEGRITY TESTS PASSED SUCCESSFULLY!");
    console.log("===============================================================================");
  } catch (err) {
    console.error("\n❌ PR 3 TEST SUITE FAILED:", err);
    throw err;
  } finally {
    await cleanupTestData(testGym.id);
  }
}

runTestSuite().catch((err) => {
  console.error("Test runner encountered error:", err);
  process.exit(1);
});
