import "dotenv/config";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { ensureSafeTestDatabase, validateSyntheticTestPhones } from "./test-db-safety";

// Verify test database safety before connecting or executing destructive operations
ensureSafeTestDatabase();
process.env.BOTSAILOR_GYM_SLUG ||= "fitnessclub-test-gym";

import { prisma } from "../src/lib/prisma";
import { POST, GET } from "../src/app/api/webhook/botsailor/route";
import { listLeadsForGym, extractFitnessGoal } from "../src/lib/gym-data";

const TEST_SECRET = process.env.BOTSAILOR_WEBHOOK_SECRET || "botsailor_gymflow_secret_key_2026";
const TEST_PHONE = "+919876500099";
const GREETING_PHONE = "+919876500088";
const NESTED_PHONE = "+919876500077";
const PREF_GENDER_PHONE = "+919876500044";

const ALL_LEGACY_TEST_PHONES = [
  TEST_PHONE,
  GREETING_PHONE,
  NESTED_PHONE,
  PREF_GENDER_PHONE,
  "+919876500066",
];

async function cleanupTestData() {
  console.log("Cleaning up any existing test records...");
  validateSyntheticTestPhones(ALL_LEGACY_TEST_PHONES);

  const existingCustomers = await prisma.customer.findMany({
    where: { phoneE164: { in: ALL_LEGACY_TEST_PHONES } },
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

  await prisma.gym.deleteMany({
    where: { slug: "unauthorized-external-gym" },
  });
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
    assert.equal(
      missingPhoneRes.status,
      400,
      "Missing phone number must return HTTP 400 Bad Request"
    );
    const missingPhoneData = await missingPhoneRes.json();
    assert.ok(missingPhoneData.error.includes("phone"), "Error must specify phone requirement");
    console.log("  ✔ Missing phone rejected with 400 Bad Request.\n");

    // ------------------------------------------------------------------------
    // Test 3b: Casual "HI" Greeting Message (PR 1: Creates Customer and Lead)
    // ------------------------------------------------------------------------
    console.log("[Test 3b] Casual 'HI' greeting message first-touch lead creation (PR 1)...");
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
    assert.equal(greetingData.action, "created");
    assert.equal(greetingData.leadStatus, "NEW");
    assert.ok(
      greetingData.leadPriority === "LOW" || greetingData.leadPriority === "MEDIUM",
      "Greeting priority should be LOW under PR3 rules (or default MEDIUM)"
    );

    // Verify customer and lead were created in DB with status NEW
    const greetingCustomer = await prisma.customer.findFirst({
      where: { phoneE164: "+919876500088" },
      include: { lead: true, enquirySessions: true },
    });
    assert.ok(greetingCustomer, "Casual greeting must create a Customer");
    assert.ok(greetingCustomer.lead, "Casual greeting must create a Lead");
    assert.equal(greetingCustomer.lead.status, "NEW");
    assert.equal(greetingCustomer.enquirySessions[0].status, "ACTIVE");
    console.log("  ✔ Casual 'HI' message creates Customer and Lead on first touch (PR 1).\n");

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

    // ------------------------------------------------------------------------
    // Test 3e: Nested phone in custom_fields extracts phone properly
    // ------------------------------------------------------------------------
    console.log("[Test 3e] Verify nested phone in custom_fields extracts phone properly...");
    const nestedPhonePayload = {
      custom_fields: { phone: "+919876500077" },
      message: "Hi",
    };
    const nestedPhoneReq = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify(nestedPhonePayload),
    });
    const nestedPhoneRes = await POST(nestedPhoneReq);
    assert.equal(nestedPhoneRes.status, 200);
    const nestedPhoneData = await nestedPhoneRes.json();
    assert.equal(nestedPhoneData.success, true);
    assert.equal(nestedPhoneData.customerPhone, "+919876500077");
    console.log("  ✔ Nested phone in custom_fields correctly parsed and processed.\n");

    // ------------------------------------------------------------------------
    // Test 3f: Cross-tenant unauthorized write rejection (Devin Issue 5)
    // ------------------------------------------------------------------------
    console.log("[Test 3f] Verify cross-tenant unauthorized writes rejected with 403 (Issue 5)...");
    const otherGym = await prisma.gym.upsert({
      where: { slug: "unauthorized-external-gym" },
      create: {
        name: "Unauthorized External Gym",
        slug: "unauthorized-external-gym",
        status: "ACTIVE",
      },
      update: {
        status: "ACTIVE",
      },
    });

    const crossTenantPayload = {
      phone: TEST_PHONE,
      name: "Cross Tenant Hacker",
      gym_slug: otherGym.slug,
      fitness_goal: "Weight Loss",
    };
    const crossTenantReq = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify(crossTenantPayload),
    });
    const crossTenantRes = await POST(crossTenantReq);
    assert.equal(
      crossTenantRes.status,
      403,
      "Cross-tenant unauthorized request must return 403 Forbidden"
    );
    console.log(`  ✔ Cross-tenant write to '${otherGym.slug}' blocked with HTTP 403.\n`);

    // ------------------------------------------------------------------------
    // Test 3g: Workout preferences alone do not create false trials (Devin Issue 1)
    // ------------------------------------------------------------------------
    console.log("[Test 3g] Verify preferred_time alone does NOT create false trial (Issue 1)...");
    const prefOnlyPayload = {
      phone: "+919876500066",
      name: "Preference User",
      fitness_goal: "Strength",
      preferred_time: "evening",
    };
    const prefReq = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify(prefOnlyPayload),
    });
    const prefRes = await POST(prefReq);
    assert.equal(prefRes.status, 200);
    const prefData = await prefRes.json();
    assert.equal(prefData.trialBooked, false, "Workout preference must NOT trigger trial booking");
    assert.ok(
      prefData.leadStatus === "NEW" || prefData.leadStatus === "INTERESTED",
      "Lead status must not be TRIAL_BOOKED"
    );
    console.log("  ✔ Workout preferences do not trigger false trial bookings.\n");

    // Clean up preference user
    await prisma.customer.deleteMany({ where: { phoneE164: "+919876500066" } });

    // ------------------------------------------------------------------------
    // Test 3h: Dated trials preserve selected slots (Devin Issue 3)
    // ------------------------------------------------------------------------
    console.log("[Test 3h] Verify trial date and slot time are properly combined (Issue 3)...");
    const { resolveTrialDateTime } = await import("../src/lib/botsailor/service");
    const combinedDate = resolveTrialDateTime("2026-11-20", "evening");
    assert.equal(combinedDate.getFullYear(), 2026);
    assert.equal(combinedDate.getMonth(), 10); // Nov is 10
    assert.equal(combinedDate.getDate(), 20);
    assert.equal(combinedDate.getHours(), 18, "Evening slot must set hour to 18:00");
    console.log("  ✔ Trial date and evening slot accurately combined to 18:00 on November 20.\n");

    // ------------------------------------------------------------------------
    // Test 3i: Resource bounds on unbounded answers & custom fields (PR 1.1 decoupling)
    // ------------------------------------------------------------------------
    console.log("[Test 3i] Verify answer bounding and key/value limits (Issue 7 & PR 1.1)...");
    const { parseBotSailorPayload, MAX_ANSWERS_COUNT } =
      await import("../src/lib/botsailor/service");

    // Part A: Verify that historical custom_fields are kept in subscriberCustomFields and NOT merged into answers (PR 1.1)
    const oversizedCustomFields: Record<string, string> = {};
    for (let i = 0; i < 50; i++) {
      oversizedCustomFields[`custom_field_${i}`] = `value_${i}_${"x".repeat(1200)}`;
    }
    const parsedCustomOnly = parseBotSailorPayload({
      phone: "+919876543210",
      event: "form_submission",
      custom_fields: oversizedCustomFields,
    });
    assert.equal(
      Object.keys(parsedCustomOnly.answers).length,
      0,
      "Historical custom_fields must never automatically become newly submitted questionnaire answers"
    );
    assert.ok(
      Object.keys(parsedCustomOnly.subscriberCustomFields || {}).length <= MAX_ANSWERS_COUNT,
      "Subscriber custom fields must be capped at MAX_ANSWERS_COUNT"
    );
    const firstCustomVal = Object.values(
      parsedCustomOnly.subscriberCustomFields || {}
    )[0] as string;
    assert.ok(
      firstCustomVal.length <= 1000,
      "Subscriber custom field value must be truncated to 1000 characters"
    );

    // Part B: Verify resource bounds on actual submitted answers from dedicated answer containers
    const oversizedAnswers: Record<string, string> = {};
    for (let i = 0; i < 60; i++) {
      oversizedAnswers[`question_${i}`] = `answer_${i}_${"y".repeat(1200)}`;
    }
    const parsedDedicated = parseBotSailorPayload({
      phone: "+919876543210",
      event: "form_submission",
      answers: oversizedAnswers,
    });
    assert.ok(
      Object.keys(parsedDedicated.answers).length <= MAX_ANSWERS_COUNT,
      "Submitted answers must be capped at MAX_ANSWERS_COUNT"
    );
    const firstAnsVal = Object.values(parsedDedicated.answers)[0] as string;
    assert.ok(firstAnsVal.length <= 1000, "Answer value must be truncated to 1000 characters");
    console.log("  ✔ Custom fields decoupling and oversized answer truncation verified safely.\n");

    // ------------------------------------------------------------------------
    // Test 3j: Concurrent deliveries handle atomic upsert safely (Devin Issue 2)
    // ------------------------------------------------------------------------
    console.log(
      "[Test 3j] Verify concurrent deliveries for same new phone succeed atomically (Issue 2)..."
    );
    const concurrentPhone = "+919876500055";
    const concurrentReq1 = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: concurrentPhone,
        name: "Concurrent User A",
        fitness_goal: "Strength",
      }),
    });
    const concurrentReq2 = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: concurrentPhone,
        name: "Concurrent User B",
        age: 30,
      }),
    });

    const [resA, resB] = await Promise.all([POST(concurrentReq1), POST(concurrentReq2)]);
    assert.equal(resA.status, 200, "First concurrent request must succeed with 200");
    assert.equal(
      resB.status,
      200,
      "Second concurrent request must succeed with 200 without uniqueness error"
    );
    const concurrentCustomers = await prisma.customer.findMany({
      where: { phoneE164: concurrentPhone },
    });
    assert.equal(concurrentCustomers.length, 1, "Must strictly create 1 customer record");
    console.log("  ✔ Concurrent deliveries handled atomically without unique constraint errors.\n");

    // Clean up concurrent user
    await prisma.customer.deleteMany({ where: { phoneE164: concurrentPhone } });

    console.log("[Test 4] Ingest brand new lead from BotSailor...");
    const newLeadPayload = {
      phone: TEST_PHONE,
      first_name: "Aarav",
      last_name: "Mehta",
      age: 26,
      gender: "male",
      fitness_goal: "Muscle Building",
      answers: {
        workout_frequency: "4-5 days/week",
        experience_level: "Intermediate",
        preferred_time: "Evening",
        target_weight: "75kg",
      },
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
    assert.ok(
      newLeadData.leadStatus === "INTERESTED" || newLeadData.leadStatus === "NEW",
      "Lead status should be INTERESTED under PR3 rules (or legacy NEW)"
    );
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
    console.log(
      "  ✔ Clients page queries correctly surface new lead, demographic data, and fitness goal.\n"
    );

    // ------------------------------------------------------------------------
    // Test 5: Duplicate Handling — Updating Existing Lead
    // ------------------------------------------------------------------------
    console.log("[Test 5] Ingest updated responses for existing customer (Duplicate-Check Key)...");
    const updatedPayload = {
      phone_number: TEST_PHONE, // using alternative field name
      name: "Aarav S. Mehta", // updated name
      age: 27, // updated age
      fitness_goal: "Strength & Powerlifting", // updated goal
      answers: {
        fitness_goal: "Strength & Powerlifting", // updated goal
        workout_frequency: "5-6 days/week",
        experience_level: "Advanced",
        new_custom_field: "Requires personal trainer",
      },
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
    assert.equal(
      updateData.customerId,
      newLeadData.customerId,
      "Customer ID must remain identical"
    );
    assert.equal(updateData.leadId, newLeadData.leadId, "Lead ID must remain identical");

    // Verify Customer record was updated and NOT duplicated
    const customersForPhone = await prisma.customer.findMany({
      where: { phoneE164: TEST_PHONE },
    });
    assert.equal(
      customersForPhone.length,
      1,
      "There must strictly be 1 customer record for this phone"
    );
    assert.equal(customersForPhone[0].name, "Aarav S. Mehta", "Customer name should be updated");
    assert.equal(customersForPhone[0].age, 27, "Customer age should be updated");

    // Verify AnswerHistory has new revisions
    const updatedLeads = await listLeadsForGym(newLeadData.gymId);
    const updatedLeadRecord = updatedLeads.find((l) => l.customer.phoneE164 === TEST_PHONE);
    assert.ok(updatedLeadRecord);
    const updatedGoal = extractFitnessGoal(updatedLeadRecord.enquirySessions[0]);
    assert.equal(
      updatedGoal,
      "Strength & Powerlifting",
      "Fitness goal should reflect updated answer"
    );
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
    console.log(
      "  ✔ Free trial appointment properly booked and lead status escalated to TRIAL_BOOKED.\n"
    );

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
    console.log(
      `  ✔ Integration stats verified: Total=${stats.totalSubmissions}, Success=${stats.totalSuccess}, Skipped=${stats.totalSkipped}, Failed=${stats.totalFailed}\n`
    );

    // ------------------------------------------------------------------------
    // Test 8: Preference sentence must NOT overwrite customer gender
    // ------------------------------------------------------------------------
    console.log(
      "[Test 8] Preference message ('I prefer evenings') preserves existing customer gender..."
    );
    const initialGenderReq = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PREF_GENDER_PHONE,
        message: "Hi",
        subscriber: { custom_fields: { gender: "Female" } },
      }),
    });
    assert.equal((await POST(initialGenderReq)).status, 200);

    const prefSentenceReq = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: JSON.stringify({
        phone: PREF_GENDER_PHONE,
        message: "I prefer evenings",
      }),
    });
    assert.equal((await POST(prefSentenceReq)).status, 200);

    const preservedCustomer = await prisma.customer.findUnique({
      where: {
        gymId_phoneE164: { gymId: newLeadData.gymId, phoneE164: PREF_GENDER_PHONE },
      },
      select: { gender: true },
    });
    assert.equal(
      preservedCustomer?.gender,
      "FEMALE",
      "Free-form preference sentence must not overwrite unverified FEMALE gender with PREFER_NOT_TO_SAY"
    );
    console.log("  ✔ Preference sentence preserved customer gender as FEMALE.\n");

    // ------------------------------------------------------------------------
    // Test 9: Reject oversized Unicode payloads (>512KB UTF-8 bytes) with 413
    // ------------------------------------------------------------------------
    console.log(
      "[Test 9] Reject oversized multi-byte Unicode payload (>512KB UTF-8) with HTTP 413..."
    );
    const unicodeText = "中".repeat(200_000);
    const oversizedUnicodeBody = JSON.stringify({
      phone: PREF_GENDER_PHONE,
      message: unicodeText,
    });
    assert.ok(
      oversizedUnicodeBody.length < 512 * 1024,
      "Test fixture must remain below 512K UTF-16 code units"
    );
    assert.ok(
      Buffer.byteLength(oversizedUnicodeBody, "utf8") > 512 * 1024,
      "Test fixture must exceed 512KB in UTF-8 bytes"
    );
    const oversizedReq = new NextRequest("http://localhost:3000/api/webhook/botsailor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": TEST_SECRET,
      },
      body: oversizedUnicodeBody,
    });
    const oversizedRes = await POST(oversizedReq);
    assert.equal(
      oversizedRes.status,
      413,
      "Oversized multi-byte Unicode body exceeding 512KB UTF-8 bytes must return HTTP 413"
    );
    console.log("  ✔ Oversized multi-byte Unicode payload rejected cleanly with HTTP 413.\n");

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
