import "dotenv/config";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { prisma } from "../src/lib/prisma";
import { POST, GET } from "../src/app/api/webhook/botsailor/route";
import { listLeadsForGym, extractFitnessGoal } from "../src/lib/gym-data";

const TEST_SECRET = process.env.BOTSAILOR_WEBHOOK_SECRET || "botsailor_gymflow_secret_key_2026";
const TEST_PHONE = "+919876500099";
const GREETING_PHONE = "+919876500088";

async function cleanupTestData() {
  console.log("Cleaning up any existing test records...");

  const existingCustomers = await prisma.customer.findMany({
    where: { phoneE164: { in: [TEST_PHONE, GREETING_PHONE] } },
    select: { id: true, gymId: true },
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

async function runTestSuite() {
  console.log("============================================================");
  console.log("   GymFlow: BotSailor Webhook Integration Test Suite        ");
  console.log("============================================================\n");

  await cleanupTestData();

  try {
    // ------------------------------------------------------------------------
    // Test 1: GET Probe Endpoint
    // ------------------------------------------------------------------------
    console.log("[Test 1] GET /api/webhook/botsailor probe verification...");
    const getRes = await GET();
    assert.equal(getRes.status, 200, "GET probe should return HTTP 200");
    const getData = await getRes.json();
    assert.equal(getData.status, "active", "GET status should be 'active'");
    console.log("  ✔ GET probe returned active status.\n");

    // ------------------------------------------------------------------------
    // Test 2: Unauthorized Request (Missing or Wrong Secret)
    // ------------------------------------------------------------------------
    console.log("[Test 2] Reject request with missing or incorrect secret...");
    const unauthReq = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: TEST_PHONE, name: "Test User" }),
    });

    const unauthRes = await POST(unauthReq);
    assert.equal(unauthRes.status, 401, "Missing secret must return HTTP 401 Unauthorized");

    const badSecretReq = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": "wrong_secret_123",
      },
      body: JSON.stringify({ phone: TEST_PHONE, name: "Test User" }),
    });

    const badSecretRes = await POST(badSecretReq);
    assert.equal(badSecretRes.status, 401, "Wrong secret must return HTTP 401 Unauthorized");
    console.log("  ✔ Unauthorized requests properly rejected with 401.\n");

    // ------------------------------------------------------------------------
    // Test 3: Validation Error (Missing Phone Number)
    // ------------------------------------------------------------------------
    console.log("[Test 3] Reject request with missing phone number...");
    const missingPhoneReq = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({ name: "Alex Turner", fitness_goal: "Weight Loss" }),
    });

    const missingPhoneRes = await POST(missingPhoneReq);
    assert.equal(missingPhoneRes.status, 400, "Missing phone number must return HTTP 400 Bad Request");
    const missingPhoneData = await missingPhoneRes.json();
    assert.ok(missingPhoneData.error.includes("phone"), "Error must specify phone requirement");
    console.log("  ✔ Missing phone rejected with 400 Bad Request.\n");

    // ------------------------------------------------------------------------
    // Test 3b: Casual "HI" Greeting Message (Must be skipped, no fake lead)
    // ------------------------------------------------------------------------
    console.log("[Test 3b] Casual 'HI' greeting message skipping...");
    const greetingPayload = {
      phone: "+919876500088",
      message: "Hi",
      text: "Hi there!",
    };

    const greetingReq = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify(greetingPayload),
    });

    const greetingRes = await POST(greetingReq);
    assert.equal(greetingRes.status, 200, "Greeting request must return HTTP 200 OK");
    const greetingData = await greetingRes.json();
    assert.equal(greetingData.success, true);
    assert.equal(greetingData.status, "skipped");
    assert.ok(greetingData.reason.includes("no lead submission data"));

    // Verify no customer or lead was created in DB
    const greetingCustomer = await prisma.customer.findFirst({
      where: { phoneE164: "+919876500088" },
    });
    assert.equal(greetingCustomer, null, "Casual greeting must NOT create a customer or lead");
    console.log("  ✔ Casual 'HI' message safely skipped without creating fake lead.\n");

    // ------------------------------------------------------------------------
    // Test 3c: Invalid Gym Identifier Rejection
    // ------------------------------------------------------------------------
    console.log("[Test 3c] Reject invalid gym identifier with HTTP 400...");
    const badGymPayload = {
      phone: TEST_PHONE,
      name: "Bad Gym Test",
      gym_slug: "non-existent-gym-slug-12345",
      fitness_goal: "Weight Loss",
    };

    const badGymReq = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify(badGymPayload),
    });

    const badGymRes = await POST(badGymReq);
    assert.equal(badGymRes.status, 400, "Invalid gym must return HTTP 400 Bad Request");
    const badGymData = await badGymRes.json();
    assert.ok(badGymData.error.includes("Invalid gym"), "Error must state invalid gym identifier");
    console.log("  ✔ Invalid gym identifier rejected with HTTP 400.\n");

    // ------------------------------------------------------------------------
    // Test 3d: BotSailor Compound Phone Number (e.g. 919967337892-484383)
    // ------------------------------------------------------------------------
    console.log("[Test 3d] Normalize BotSailor compound phone (e.g. 919967337892-484383)...");
    const { normalizePhoneE164 } = await import("../src/lib/conversation/phone");
    assert.equal(normalizePhoneE164("919967337892-484383"), "+919967337892");
    assert.equal(normalizePhoneE164("+919967337892-484383"), "+919967337892");
    assert.equal(normalizePhoneE164("484383-919967337892"), "+919967337892");
    assert.equal(normalizePhoneE164("919967337892@s.whatsapp.net"), "+919967337892");
    console.log("  ✔ Compound phone numbers properly normalized to E.164.\n");

    console.log("[Test 4] Ingest brand new lead from BotSailor...");
    const newLeadPayload = {
      phone: TEST_PHONE,
      first_name: "Aarav",
      last_name: "Mehta",
      age: 26,
      gender: "male",
      fitness_goal: "Muscle Building",
      custom_fields: {
        workout_frequency: "4-5 days/week",
        experience_level: "Intermediate",
        preferred_time: "Evening",
        target_weight: "75kg",
      },
    };

    const newLeadReq = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify(newLeadPayload),
    });

    const newLeadRes = await POST(newLeadReq);
    assert.equal(newLeadRes.status, 200, "Valid lead submission must return HTTP 200 OK");
    const newLeadData = await newLeadRes.json();

    assert.equal(newLeadData.success, true, "Response must indicate success: true");
    assert.equal(newLeadData.action, "created", "Action must be 'created' for fresh lead");
    assert.equal(newLeadData.customerPhone, TEST_PHONE);
    assert.equal(newLeadData.customerName, "Aarav Mehta");
    assert.equal(newLeadData.leadStatus, "NEW");
    assert.ok(newLeadData.answersCount >= 5, "Should record at least 5 answers");
    console.log("  ✔ New lead successfully created in database (ID:", newLeadData.leadId, ")\n");

    // Verify in database and gym-data
    const leadsInGym = await listLeadsForGym(newLeadData.gymId);
    const createdLead = leadsInGym.find((l) => l.customer.phoneE164 === TEST_PHONE);
    assert.ok(createdLead, "Created lead must appear in listLeadsForGym");
    assert.equal(createdLead.customer.name, "Aarav Mehta");
    assert.equal(createdLead.customer.age, 26);
    assert.equal(createdLead.customer.gender, "MALE");

    const goal = extractFitnessGoal(createdLead.enquirySessions[0]);
    assert.equal(goal, "Muscle Building", "extractFitnessGoal must find 'Muscle Building'");
    console.log("  ✔ Clients page queries correctly surface new lead, demographic data, and fitness goal.\n");

    // ------------------------------------------------------------------------
    // Test 5: Duplicate Handling — Updating Existing Lead
    // ------------------------------------------------------------------------
    console.log("[Test 5] Ingest updated responses for existing customer (Duplicate-Check Key)...");
    const updatedPayload = {
      phone_number: TEST_PHONE, // using alternative field name
      name: "Aarav S. Mehta", // updated name
      age: 27, // updated age
      custom_fields: {
        fitness_goal: "Strength & Powerlifting", // updated goal
        workout_frequency: "5-6 days/week",
        experience_level: "Advanced",
        new_custom_field: "Requires personal trainer",
      },
    };

    // Authenticate via Bearer token this time
    const updateReq = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${TEST_SECRET}`,
      },
      body: JSON.stringify(updatedPayload),
    });

    const updateRes = await POST(updateReq);
    assert.equal(updateRes.status, 200, "Update submission must return HTTP 200 OK");
    const updateData = await updateRes.json();

    assert.equal(updateData.success, true);
    assert.equal(updateData.action, "updated", "Action must be 'updated' for existing phone");
    assert.equal(updateData.customerId, newLeadData.customerId, "Customer ID must remain identical");
    assert.equal(updateData.leadId, newLeadData.leadId, "Lead ID must remain identical");

    // Verify Customer record was updated and NOT duplicated
    const customersForPhone = await prisma.customer.findMany({
      where: { phoneE164: TEST_PHONE },
    });
    assert.equal(customersForPhone.length, 1, "There must strictly be 1 customer record for this phone");
    assert.equal(customersForPhone[0].name, "Aarav S. Mehta", "Customer name should be updated");
    assert.equal(customersForPhone[0].age, 27, "Customer age should be updated");

    // Verify AnswerHistory has new revisions
    const updatedLeads = await listLeadsForGym(newLeadData.gymId);
    const updatedLeadRecord = updatedLeads.find((l) => l.customer.phoneE164 === TEST_PHONE);
    assert.ok(updatedLeadRecord);
    const updatedGoal = extractFitnessGoal(updatedLeadRecord.enquirySessions[0]);
    assert.equal(updatedGoal, "Strength & Powerlifting", "Fitness goal should reflect updated answer");
    console.log("  ✔ Existing lead successfully updated without creating duplicate records.\n");

    // ------------------------------------------------------------------------
    // Test 6: Free Trial Booking Mapping
    // ------------------------------------------------------------------------
    console.log("[Test 6] Submit trial booking with appointment slot...");
    const trialPayload = {
      phone: TEST_PHONE,
      trial_date: "2026-11-15",
      slot: "morning",
      notes: "Interested in morning strength session with coach",
    };

    // Authenticate via query parameter ?secret=...
    const trialReq = new NextRequest(
      `http://localhost:3000/api/webhook/botsailor?secret=${TEST_SECRET}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(trialPayload),
      }
    );

    const trialRes = await POST(trialReq);
    assert.equal(trialRes.status, 200);
    const trialData = await trialRes.json();

    assert.equal(trialData.trialBooked, true, "Response should confirm trial was booked");
    assert.equal(trialData.leadStatus, "TRIAL_BOOKED", "Lead status must escalate to TRIAL_BOOKED");
    assert.equal(trialData.leadPriority, "HIGH", "Lead priority must be HIGH when trial is booked");

    const finalLeads = await listLeadsForGym(newLeadData.gymId);
    const finalLead = finalLeads.find((l) => l.customer.phoneE164 === TEST_PHONE);
    assert.ok(finalLead);
    assert.equal(finalLead.status, "TRIAL_BOOKED");
    assert.ok(finalLead.trialRequests.length > 0, "Lead must have associated TrialRequest");
    assert.equal(finalLead.trialRequests[0].status, "PENDING");
    console.log("  ✔ Free trial appointment properly booked and lead status escalated to TRIAL_BOOKED.\n");

    // ------------------------------------------------------------------------
    // Test 7: Diagnostics Stats & Activity Events Verification
    // ------------------------------------------------------------------------
    console.log("[Test 7] Verify BotSailor integration stats and activity events...");
    const { getBotSailorIntegrationStats } = await import("../src/lib/botsailor/service");
    const stats = await getBotSailorIntegrationStats(newLeadData.gymId);

    console.log("Stats retrieved:", JSON.stringify(stats, null, 2));

    assert.ok(stats.totalSubmissions >= 1, "Total submissions count should be at least 1");
    assert.ok(stats.totalSuccess >= 1, "Total success count should be at least 1");
    assert.ok(stats.recentEvents.length > 0, "Recent events list should not be empty");
    assert.equal(stats.isConfigured, true, "isConfigured should be true");
    console.log(`  ✔ Integration stats verified: Total=${stats.totalSubmissions}, Success=${stats.totalSuccess}, Skipped=${stats.totalSkipped}, Failed=${stats.totalFailed}\n`);

    console.log("============================================================");
    console.log("  ✔ ALL BOTSAILOR WEBHOOK TESTS PASSED SUCCESSFULLY!        ");
    console.log("============================================================\n");
  } finally {
    await cleanupTestData();
    await prisma.$disconnect();
  }
}

runTestSuite().catch((err) => {
  console.error("Test suite failed:", err);
  process.exit(1);
});

