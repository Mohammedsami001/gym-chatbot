import "dotenv/config";
import assert from "node:assert/strict";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();
process.env.BOTSAILOR_GYM_SLUG ||= "fitnessclub-test-gym";

import { NextRequest } from "next/server";
import { prisma } from "../src/lib/prisma";
import { POST } from "../src/app/api/webhook/botsailor/route";
import { listLeadsForGym } from "../src/lib/gym-data";
import { processInboundMessage } from "../src/lib/conversation/engine";

const TEST_SECRET = process.env.BOTSAILOR_WEBHOOK_SECRET || "botsailor_gymflow_secret_key_2026";

// Dedicated test numbers
const PHONE_CASE_1 = "+919876501101"; // New customer sends "Hi"
const PHONE_CASE_2 = "+919876501102"; // New customer sends ordinary text
const PHONE_CASE_3 = "+919876501103"; // Existing customer re-engages
const PHONE_CASE_4 = "+919876501104"; // Cross-tenant phone
const PHONE_CASE_7 = "+919876501107"; // Existing customer info preservation
const PHONE_CASE_8 = "+919876501108"; // Staff status preservation
const PHONE_CASE_9 = "+919876501109"; // ActivityEvent linking
const PHONE_CASE_10 = "+919876501110"; // Concurrency test
const PHONE_DEVIN_1 = "+919876501111"; // Devin Issue 1: Transition to conversation engine
const PHONE_DEVIN_2 = "+919876501112"; // Devin Issue 2: Terminal CONVERTED/LOST preservation
const PHONE_DEVIN_3 = "+919876501113"; // Devin Issue 3: Plain follow-up message classification
const PHONE_DEVIN_4 = "+919876501114"; // Devin Issue 4: Bounded metadata storage

const ALL_TEST_PHONES = [
  PHONE_CASE_1,
  PHONE_CASE_2,
  PHONE_CASE_3,
  PHONE_CASE_4,
  PHONE_CASE_7,
  PHONE_CASE_8,
  PHONE_CASE_9,
  PHONE_CASE_10,
  PHONE_DEVIN_1,
  PHONE_DEVIN_2,
  PHONE_DEVIN_3,
  PHONE_DEVIN_4,
];

async function cleanupTestData() {
  console.log("Cleaning up test records...");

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

    await prisma.lead.deleteMany({
      where: { customerId: customer.id },
    });

    await prisma.customer.delete({
      where: { id: customer.id },
    });
  }
}

async function runTests() {
  console.log("===============================================================");
  console.log("  GymFlow: PR 1 First-Touch Lead Ingestion Test Suite (10 Cases)");
  console.log("===============================================================\n");

  await cleanupTestData();

  // Resolve primary gym (fitnessclub-test-gym) and secondary gym (demo-gym)
  const primaryGym = await prisma.gym.findFirst({
    where: { slug: "fitnessclub-test-gym" },
    select: { id: true, slug: true, name: true },
  });
  assert.ok(primaryGym, "Primary gym 'fitnessclub-test-gym' must exist in DB");

  const secondaryGym = await prisma.gym.findFirst({
    where: { slug: "demo-gym" },
    select: { id: true, slug: true, name: true },
  });
  assert.ok(secondaryGym, "Secondary gym 'demo-gym' must exist in DB");

  try {
    // ------------------------------------------------------------------------
    // Case 1: New customer sends "Hi" -> Customer and Lead created (NEW, MEDIUM)
    // ------------------------------------------------------------------------
    console.log("[Case 1] New customer sends 'Hi' greeting...");
    const req1 = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_CASE_1,
        message: "Hi",
        gym_slug: primaryGym.slug,
      }),
    });
    const res1 = await POST(req1);
    assert.equal(res1.status, 200, "Should return HTTP 200");
    const data1 = await res1.json();
    assert.equal(data1.success, true);
    assert.equal(data1.action, "created");
    assert.equal(data1.leadStatus, "NEW");
    assert.equal(data1.leadPriority, "MEDIUM");

    // Verify DB records
    const cust1 = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: primaryGym.id, phoneE164: PHONE_CASE_1 } },
      include: { lead: true, enquirySessions: true },
    });
    assert.ok(cust1, "Customer must exist in DB");
    assert.equal(cust1.name, null, "Name should be null for greeting");
    assert.ok(cust1.lead, "Lead must be created for new customer");
    assert.equal(cust1.lead.status, "NEW", "Lead status must be NEW");
    assert.equal(cust1.lead.calculatedPriority, "MEDIUM", "Lead priority must be MEDIUM");
    assert.equal(cust1.enquirySessions.length, 1, "EnquirySession must be created");
    assert.equal(cust1.enquirySessions[0].status, "ACTIVE", "Session must be ACTIVE, not COMPLETED");

    // Verify dashboard visibility (incomplete customers are visible)
    const dashboardLeads = await listLeadsForGym(primaryGym.id);
    const visibleLead = dashboardLeads.find((l) => l.customer.phoneE164 === PHONE_CASE_1);
    assert.ok(visibleLead, "Incomplete lead must be visible on the dashboard");
    console.log("  ✔ Customer and Lead created with status NEW, priority MEDIUM, session ACTIVE, visible on dashboard.\n");

    // ------------------------------------------------------------------------
    // Case 2: New customer sends ordinary text without personal details
    // ------------------------------------------------------------------------
    console.log("[Case 2] New customer sends ordinary text message without personal details...");
    const req2 = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_CASE_2,
        message: "How much is a monthly gym membership?",
        subscriber_id: "sub_12345",
        gym_slug: primaryGym.slug,
      }),
    });
    const res2 = await POST(req2);
    assert.equal(res2.status, 200);
    const data2 = await res2.json();
    assert.equal(data2.action, "created");
    assert.equal(data2.leadStatus, "NEW");
    assert.equal(data2.leadPriority, "MEDIUM");

    const cust2 = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: primaryGym.id, phoneE164: PHONE_CASE_2 } },
      include: { lead: true, enquirySessions: true },
    });
    assert.ok(cust2?.lead);
    assert.equal(cust2.enquirySessions[0].status, "ACTIVE");
    console.log("  ✔ Ordinary text creates Customer and Lead with status NEW, session ACTIVE.\n");

    // ------------------------------------------------------------------------
    // Case 3: Existing customer sends another message -> No duplicate Customer or Lead
    // ------------------------------------------------------------------------
    console.log("[Case 3] Existing customer sends another message (no duplicates)...");
    const req3a = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_CASE_3,
        message: "Hello",
        gym_slug: primaryGym.slug,
      }),
    });
    const res3a = await POST(req3a);
    const data3a = await res3a.json();
    assert.equal(data3a.action, "created");
    const originalCustomerId = data3a.customerId;
    const originalLeadId = data3a.leadId;

    // Second message from same customer
    const req3b = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_CASE_3,
        message: "Can I come in tomorrow morning?",
        gym_slug: primaryGym.slug,
      }),
    });
    const res3b = await POST(req3b);
    const data3b = await res3b.json();
    assert.equal(data3b.action, "updated");
    assert.equal(data3b.customerId, originalCustomerId, "Must reuse existing Customer ID");
    assert.equal(data3b.leadId, originalLeadId, "Must reuse existing Lead ID");

    const totalCustomers3 = await prisma.customer.count({
      where: { gymId: primaryGym.id, phoneE164: PHONE_CASE_3 },
    });
    assert.equal(totalCustomers3, 1, "Exactly one customer record must exist");

    const totalLeads3 = await prisma.lead.count({
      where: { gymId: primaryGym.id, customerId: originalCustomerId },
    });
    assert.equal(totalLeads3, 1, "Exactly one lead record must exist");
    console.log("  ✔ Existing customer and lead reused; zero duplicate records created.\n");

    // ------------------------------------------------------------------------
    // Case 4: Same phone interacting with another gym -> Independent Customer and Lead
    // ------------------------------------------------------------------------
    console.log("[Case 4] Same phone interacting with different gym (multi-tenant isolation)...");
    // Send to primary gym
    const req4a = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_CASE_4,
        message: "Hi FitnessClub",
        gym_slug: primaryGym.slug,
      }),
    });
    const res4a = await POST(req4a);
    const data4a = await res4a.json();

    // Send to secondary gym
    const req4b = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_CASE_4,
        message: "Hi Demo Club",
        gym_slug: secondaryGym.slug,
      }),
    });
    const res4b = await POST(req4b);
    const data4b = await res4b.json();

    assert.notEqual(data4a.customerId, data4b.customerId, "Customers must be independent across gyms");
    assert.notEqual(data4a.leadId, data4b.leadId, "Leads must be independent across gyms");
    assert.equal(data4a.gymId, primaryGym.id);
    assert.equal(data4b.gymId, secondaryGym.id);
    console.log("  ✔ Cross-tenant isolation verified: separate records for separate gyms.\n");

    // ------------------------------------------------------------------------
    // Case 5: Invalid or missing phone -> Rejected with HTTP 400
    // ------------------------------------------------------------------------
    console.log("[Case 5] Missing or invalid phone number rejection...");
    // Missing phone
    const req5a = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({ message: "Hello without phone" }),
    });
    const res5a = await POST(req5a);
    assert.equal(res5a.status, 400, "Missing phone must return HTTP 400");

    // Invalid format phone
    const req5b = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({ phone: "not-a-phone-number", message: "Hi" }),
    });
    const res5b = await POST(req5b);
    assert.equal(res5b.status, 400, "Invalid phone must return HTTP 400");
    console.log("  ✔ Missing and invalid phone numbers rejected with HTTP 400.\n");

    // ------------------------------------------------------------------------
    // Case 6: Invalid authentication -> Rejected with HTTP 401
    // ------------------------------------------------------------------------
    console.log("[Case 6] Missing or invalid authentication secret rejection...");
    const req6a = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "+919876500000", message: "Hi" }),
    });
    const res6a = await POST(req6a);
    assert.equal(res6a.status, 401, "Missing secret must return HTTP 401");

    const req6b = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": "invalid_wrong_secret",
      },
      body: JSON.stringify({ phone: "+919876500000", message: "Hi" }),
    });
    const res6b = await POST(req6b);
    assert.equal(res6b.status, 401, "Invalid secret must return HTTP 401");
    console.log("  ✔ Missing and invalid secret rejected with HTTP 401.\n");

    // ------------------------------------------------------------------------
    // Case 7: Existing customer info not erased by incomplete message
    // ------------------------------------------------------------------------
    console.log("[Case 7] Existing customer info preserved on incomplete message...");
    // 1st message with full details
    const req7a = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_CASE_7,
        name: "Vikram Malhotra",
        age: "29",
        gender: "male",
        fitness_goal: "Muscle Building",
        gym_slug: primaryGym.slug,
      }),
    });
    const res7a = await POST(req7a);
    assert.equal(res7a.status, 200);

    // 2nd message: casual "Hi" without name, age, or gender
    const req7b = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_CASE_7,
        message: "Hi again!",
        gym_slug: primaryGym.slug,
      }),
    });
    const res7b = await POST(req7b);
    assert.equal(res7b.status, 200);

    // Verify DB still holds original name, age, and gender
    const cust7 = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: primaryGym.id, phoneE164: PHONE_CASE_7 } },
    });
    assert.equal(cust7?.name, "Vikram Malhotra", "Name must NOT be erased");
    assert.equal(cust7?.age, 29, "Age must NOT be erased");
    assert.equal(cust7?.gender, "MALE", "Gender must NOT be erased");
    console.log("  ✔ Existing customer details (name, age, gender) safely preserved.\n");

    // ------------------------------------------------------------------------
    // Case 8: Existing staff-controlled lead status not downgraded
    // ------------------------------------------------------------------------
    console.log("[Case 8] Staff-controlled lead status preserved on incoming message...");
    // Create initial lead
    const req8 = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_CASE_8,
        name: "Staff Status Lead",
        gym_slug: primaryGym.slug,
      }),
    });
    const res8 = await POST(req8);
    const data8 = await res8.json();

    // Staff changes status to "INTERESTED" and sets priority override to "HIGH"
    await prisma.lead.update({
      where: { id: data8.leadId },
      data: {
        status: "INTERESTED",
        priorityOverride: "HIGH",
      },
    });

    // Customer sends an ordinary message
    const req8FollowUp = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_CASE_8,
        message: "Thanks for the info!",
        gym_slug: primaryGym.slug,
      }),
    });
    const res8FollowUp = await POST(req8FollowUp);
    assert.equal(res8FollowUp.status, 200);

    // Verify lead status and priority were NOT downgraded back to NEW / MEDIUM
    const lead8 = await prisma.lead.findUnique({
      where: { id: data8.leadId },
    });
    assert.equal(lead8?.status, "INTERESTED", "Lead status must remain INTERESTED");
    assert.equal(lead8?.priorityOverride, "HIGH", "Priority override must remain HIGH");
    console.log("  ✔ Staff-set status (INTERESTED) and priorityOverride (HIGH) preserved.\n");

    // ------------------------------------------------------------------------
    // Case 9: ActivityEvent correctly linked to Customer and Lead
    // ------------------------------------------------------------------------
    console.log("[Case 9] ActivityEvent linking and metadata verification...");
    const req9 = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_CASE_9,
        name: "Activity Test User",
        message: "I want to join your gym tomorrow",
        subscriber_id: "botsailor_sub_999",
        gym_slug: primaryGym.slug,
      }),
    });
    const res9 = await POST(req9);
    assert.equal(res9.status, 200);
    const data9 = await res9.json();

    // Query ActivityEvents for this customer
    const events9 = await prisma.activityEvent.findMany({
      where: { customerId: data9.customerId },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(events9.length > 0, "ActivityEvent must be recorded");

    const latestEvent = events9[0];
    assert.equal(latestEvent.gymId, primaryGym.id);
    assert.equal(latestEvent.customerId, data9.customerId);
    assert.equal(latestEvent.leadId, data9.leadId);
    assert.ok(latestEvent.sessionId, "Session ID must be linked");
    assert.equal(latestEvent.type, "BOTSAILOR_LEAD_CREATED");

    const meta = latestEvent.metadata as Record<string, unknown>;
    assert.equal(meta.source, "BOTSAILOR");
    assert.equal(meta.phoneE164, PHONE_CASE_9);
    assert.equal(meta.subscriberId, "botsailor_sub_999");
    assert.equal(meta.messageText, "I want to join your gym tomorrow");
    console.log("  ✔ ActivityEvent recorded with complete linkage (gymId, customerId, leadId, sessionId, metadata).\n");

    // ------------------------------------------------------------------------
    // Case 10: Concurrent first-touch requests do not duplicate records
    // ------------------------------------------------------------------------
    console.log("[Case 10] Concurrency safety: simultaneous first-touch requests...");
    const concurrentPayloads = [
      { phone: PHONE_CASE_10, message: "Concurrent Hi 1", gym_slug: primaryGym.slug },
      { phone: PHONE_CASE_10, message: "Concurrent Hi 2", gym_slug: primaryGym.slug },
      { phone: PHONE_CASE_10, message: "Concurrent Hi 3", gym_slug: primaryGym.slug },
    ];

    const responses = await Promise.all(
      concurrentPayloads.map((payload) =>
        POST(
          new NextRequest("http://localhost:3000/api/webhook/botsailor", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-BotSailor-Secret": TEST_SECRET,
            },
            body: JSON.stringify(payload),
          })
        )
      )
    );

    // All should succeed with 200
    for (const res of responses) {
      assert.equal(res.status, 200, "All concurrent requests must return HTTP 200");
    }

    // Verify DB has strictly 1 Customer and 1 Lead
    const cust10Count = await prisma.customer.count({
      where: { gymId: primaryGym.id, phoneE164: PHONE_CASE_10 },
    });
    assert.equal(cust10Count, 1, "Exactly 1 Customer must exist despite concurrent calls");

    const lead10Count = await prisma.lead.count({
      where: { gymId: primaryGym.id, customer: { phoneE164: PHONE_CASE_10 } },
    });
    assert.equal(lead10Count, 1, "Exactly 1 Lead must exist despite concurrent calls");
    console.log("  ✔ Concurrency safety verified: atomic transaction & retry loop prevented duplicates.\n");

    // ------------------------------------------------------------------------
    // Case 11 (Devin Issue 1): Webhook to Engine Transition (Single Active Session)
    // ------------------------------------------------------------------------
    console.log("[Case 11] Devin Issue 1: Webhook to conversation engine transition...");
    // 1. Webhook receives "Hi"
    const req11 = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_DEVIN_1,
        message: "Hi",
        gym_slug: primaryGym.slug,
      }),
    });
    const res11 = await POST(req11);
    assert.equal(res11.status, 200);

    const cust11 = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: primaryGym.id, phoneE164: PHONE_DEVIN_1 } },
      include: { enquirySessions: true },
    });
    assert.ok(cust11);
    assert.equal(cust11.enquirySessions.length, 1);
    assert.ok(cust11.enquirySessions[0].questionnaireVersionId, "Session must have questionnaireVersionId assigned");
    const initialSessionId = cust11.enquirySessions[0].id;

    // 2. Customer then sends message through WhatsApp conversation engine
    const engineResult = await processInboundMessage({
      gymId: primaryGym.id,
      fromPhone: PHONE_DEVIN_1,
      text: "Devin Test User",
    });
    assert.equal(engineResult.success, true);
    assert.equal(engineResult.sessionId, initialSessionId, "Engine must reuse existing webhook active session");

    // 3. Verify exactly 1 active session exists for this customer
    const allSessions11 = await prisma.enquirySession.findMany({
      where: { customerId: cust11.id },
    });
    assert.equal(allSessions11.length, 1, "Must NOT create duplicate active session");
    assert.equal(allSessions11[0].id, initialSessionId);
    console.log("  ✔ Transition from webhook to conversation engine reuses single active session (Issue 1 Resolved).\n");

    // ------------------------------------------------------------------------
    // Case 12 (Devin Issue 2): Terminal Status CONVERTED and LOST Preservation
    // ------------------------------------------------------------------------
    console.log("[Case 12] Devin Issue 2: Terminal CONVERTED and LOST status preservation...");
    // 1. Create lead
    const req12 = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_DEVIN_2,
        name: "Terminal Status Test",
        gym_slug: primaryGym.slug,
      }),
    });
    const res12 = await POST(req12);
    const data12 = await res12.json();

    // Staff marks lead as CONVERTED
    await prisma.lead.update({
      where: { id: data12.leadId },
      data: {
        status: "CONVERTED",
        closedAt: new Date(),
      },
    });

    // Customer sends casual greeting
    const req12Greeting = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_DEVIN_2,
        message: "Hi again!",
        gym_slug: primaryGym.slug,
      }),
    });
    const res12Greeting = await POST(req12Greeting);
    assert.equal(res12Greeting.status, 200);

    // Verify status remains CONVERTED
    const lead12Converted = await prisma.lead.findUnique({
      where: { id: data12.leadId },
    });
    assert.equal(lead12Converted?.status, "CONVERTED", "CONVERTED lead must NOT be reset to NEW on greeting");
    assert.ok(lead12Converted?.closedAt, "closedAt must remain set");

    // Staff marks lead as LOST
    await prisma.lead.update({
      where: { id: data12.leadId },
      data: { status: "LOST", closedAt: new Date() },
    });

    // Customer sends casual follow-up
    const req12LostGreeting = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_DEVIN_2,
        message: "Just checking in",
        gym_slug: primaryGym.slug,
      }),
    });
    await POST(req12LostGreeting);

    const lead12Lost = await prisma.lead.findUnique({
      where: { id: data12.leadId },
    });
    assert.equal(lead12Lost?.status, "LOST", "LOST lead must NOT be reset to NEW on ordinary message");

    // Explicit trial booking elevates to TRIAL_BOOKED
    const req12Trial = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_DEVIN_2,
        trial_date: "2026-11-20",
        slot: "evening",
        gym_slug: primaryGym.slug,
      }),
    });
    await POST(req12Trial);

    const lead12Trial = await prisma.lead.findUnique({
      where: { id: data12.leadId },
    });
    assert.equal(lead12Trial?.status, "TRIAL_BOOKED", "Trial booking advances status to TRIAL_BOOKED");
    console.log("  ✔ Terminal statuses CONVERTED and LOST preserved on ordinary messages (Issue 2 Resolved).\n");

    // ------------------------------------------------------------------------
    // Case 13 (Devin Issue 3): Plain Follow-Up Classified as MESSAGE_RECEIVED
    // ------------------------------------------------------------------------
    console.log("[Case 13] Devin Issue 3: Plain follow-up message classification...");
    // 1. Initial touch
    const req13Init = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_DEVIN_3,
        name: "Follow-up User",
        gym_slug: primaryGym.slug,
      }),
    });
    const res13Init = await POST(req13Init);
    const data13Init = await res13Init.json();

    // 2. Follow-up plain message (no questionnaire fields)
    const req13FollowUp = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_DEVIN_3,
        message: "Thanks!",
        gym_slug: primaryGym.slug,
      }),
    });
    const res13FollowUp = await POST(req13FollowUp);
    const data13FollowUp = await res13FollowUp.json();
    assert.equal(data13FollowUp.action, "updated");
    assert.equal(data13FollowUp.answersCount, 0, "Plain message must report 0 substantive questionnaire answers");

    const events13 = await prisma.activityEvent.findMany({
      where: { customerId: data13Init.customerId },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(
      events13[0].type,
      "BOTSAILOR_MESSAGE_RECEIVED",
      "Plain follow-up must be classified as BOTSAILOR_MESSAGE_RECEIVED"
    );

    // 3. Subsequent real questionnaire answer submission
    const req13Answer = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_DEVIN_3,
        fitness_goal: "Weight Loss",
        gym_slug: primaryGym.slug,
      }),
    });
    await POST(req13Answer);

    const events13AfterAnswer = await prisma.activityEvent.findMany({
      where: { customerId: data13Init.customerId },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(
      events13AfterAnswer[0].type,
      "BOTSAILOR_LEAD_UPDATED",
      "Real questionnaire submission must be classified as BOTSAILOR_LEAD_UPDATED"
    );
    console.log("  ✔ Plain follow-ups correctly classified as BOTSAILOR_MESSAGE_RECEIVED (Issue 3 Resolved).\n");

    // ------------------------------------------------------------------------
    // Case 14 (Devin Issue 4): Bounded Metadata Storage
    // ------------------------------------------------------------------------
    console.log("[Case 14] Devin Issue 4: Bounded metadata storage...");
    const massiveMessage = "A".repeat(5000);
    const massiveSubscriberId = "SUB_".repeat(100);

    const req14 = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PHONE_DEVIN_4,
        message: massiveMessage,
        subscriber_id: massiveSubscriberId,
        gym_slug: primaryGym.slug,
      }),
    });
    const res14 = await POST(req14);
    assert.equal(res14.status, 200);

    const cust14 = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: primaryGym.id, phoneE164: PHONE_DEVIN_4 } },
    });
    assert.ok(cust14);

    const event14 = await prisma.activityEvent.findFirst({
      where: { customerId: cust14.id },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(event14);
    const meta14 = event14.metadata as Record<string, unknown>;
    assert.ok(typeof meta14.messageText === "string");
    assert.ok(
      meta14.messageText.length <= 1000,
      `messageText in metadata must be <= 1000 chars, got ${meta14.messageText.length}`
    );
    assert.ok(typeof meta14.subscriberId === "string");
    assert.ok(
      meta14.subscriberId.length <= 128,
      `subscriberId in metadata must be <= 128 chars, got ${meta14.subscriberId.length}`
    );
    console.log("  ✔ Unbounded messages and subscriberId capped safely in metadata (Issue 4 Resolved).\n");

    console.log("===============================================================");
    console.log("  All 14 Test Cases Passed Successfully!                       ");
    console.log("===============================================================");
  } finally {
    await cleanupTestData();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});

