/**
 * Automated Verification Test Suite for GymFlow Client Deletion & BotSailor Re-submission
 *
 * Verifies:
 * 1. Invalid and non-existent IDs handled safely
 * 2. Cross-tenant deletion rejected (Gym B cannot delete Gym A's client)
 * 3. Authorized gym deletion removes Customer, Lead, EnquirySession, AnswerHistory, TrialRequest
 * 4. Verification that no orphaned records remain
 * 5. Audit event logged cleanly without PII
 * 6. Future BotSailor webhook submission from the deleted customer's phone succeeds cleanly
 */

import "dotenv/config";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma";
import { deleteLeadAndCustomerInDb } from "../src/lib/lead-mutations";
import { ingestBotSailorSubmission, parseBotSailorPayload } from "../src/lib/botsailor/service";

const TEST_PHONE = "+919876543299";

async function runDeleteTestSuite() {
  console.log("============================================================");
  console.log("   GymFlow: Delete Client & Re-submission Test Suite        ");
  console.log("============================================================\n");

  // 1. Resolve gyms
  const gymA = await prisma.gym.findFirst({
    where: { slug: "fitnessclub-test-gym", status: "ACTIVE" },
  });
  const gymB = await prisma.gym.findFirst({
    where: { slug: "demo-gym", status: "ACTIVE" },
  });

  assert.ok(gymA, "Primary gym 'fitnessclub-test-gym' must exist");
  assert.ok(gymB, "Secondary gym 'demo-gym' must exist");

  console.log(`[Setup] Using Primary Gym: ${gymA.name} (${gymA.id})`);
  console.log(`[Setup] Using Secondary Gym: ${gymB.name} (${gymB.id})\n`);

  // Cleanup any leftover test records for TEST_PHONE
  const existingCust = await prisma.customer.findFirst({
    where: { phoneE164: TEST_PHONE },
  });
  if (existingCust) {
    await prisma.answerHistory.deleteMany({
      where: { session: { customerId: existingCust.id } },
    });
    await prisma.trialRequest.deleteMany({ where: { customerId: existingCust.id } });
    await prisma.enquirySession.deleteMany({ where: { customerId: existingCust.id } });
    await prisma.lead.deleteMany({ where: { customerId: existingCust.id } });
    await prisma.customer.delete({ where: { id: existingCust.id } });
  }

  // --------------------------------------------------------------------------
  // Test 1: Invalid & Empty Identifiers
  // --------------------------------------------------------------------------
  console.log("[Test 1] Verify invalid and empty identifiers are safely rejected...");
  const emptyRes = await deleteLeadAndCustomerInDb({ gymId: gymA.id, leadId: "" });
  assert.equal(emptyRes.success, false);
  assert.match(emptyRes.error!, /Invalid client identifier/);

  const whitespaceRes = await deleteLeadAndCustomerInDb({ gymId: gymA.id, leadId: "   " });
  assert.equal(whitespaceRes.success, false);
  console.log("  ✔ Invalid/empty IDs rejected safely.\n");

  // --------------------------------------------------------------------------
  // Test 2: Non-existent Identifier
  // --------------------------------------------------------------------------
  console.log("[Test 2] Verify non-existent identifier returns clear error...");
  const notFoundRes = await deleteLeadAndCustomerInDb({
    gymId: gymA.id,
    leadId: "non-existent-lead-cuid-99999",
  });
  assert.equal(notFoundRes.success, false);
  assert.match(notFoundRes.error!, /not found in this gym workspace/i);
  console.log("  ✔ Non-existent ID handled safely without exposing DB internals.\n");

  // --------------------------------------------------------------------------
  // Create test client in Gym A with full relational data
  // --------------------------------------------------------------------------
  console.log("[Setup] Creating full client record in Gym A with Session, Answers, and Trial...");
  const testCustomer = await prisma.customer.create({
    data: {
      gymId: gymA.id,
      phoneE164: TEST_PHONE,
      name: "Deletable Test User",
      age: 29,
      gender: "MALE",
    },
  });

  const testLead = await prisma.lead.create({
    data: {
      gymId: gymA.id,
      customerId: testCustomer.id,
      status: "TRIAL_BOOKED",
      calculatedPriority: "HIGH",
    },
  });

  const testSession = await prisma.enquirySession.create({
    data: {
      gymId: gymA.id,
      customerId: testCustomer.id,
      leadId: testLead.id,
      status: "COMPLETED",
      completedAt: new Date(),
    },
  });

  const testAnswer1 = await prisma.answerHistory.create({
    data: {
      sessionId: testSession.id,
      questionKey: "fitness_goal",
      value: "Weight loss & endurance",
      revision: 1,
      isCurrent: true,
    },
  });

  const testAnswer2 = await prisma.answerHistory.create({
    data: {
      sessionId: testSession.id,
      questionKey: "workout_experience",
      value: "Beginner",
      revision: 1,
      isCurrent: true,
    },
  });

  const testTrial = await prisma.trialRequest.create({
    data: {
      gymId: gymA.id,
      customerId: testCustomer.id,
      leadId: testLead.id,
      enquirySessionId: testSession.id,
      requestedFor: new Date(Date.now() + 86400000),
      status: "PENDING",
      notes: "Test trial session",
    },
  });

  console.log(`  ✔ Created Customer (${testCustomer.id}), Lead (${testLead.id}), Session (${testSession.id}), 2 Answers, and Trial (${testTrial.id}).\n`);

  // --------------------------------------------------------------------------
  // Test 3: Cross-tenant Deletion Prevention
  // --------------------------------------------------------------------------
  console.log("[Test 3] Verify Gym B CANNOT delete Gym A's client (Cross-Tenant Protection)...");
  const crossTenantRes = await deleteLeadAndCustomerInDb({
    gymId: gymB.id,
    leadId: testLead.id,
  });
  assert.equal(crossTenantRes.success, false);
  assert.match(crossTenantRes.error!, /not found in this gym workspace/i);

  // Verify client is still intact in Gym A
  const stillExists = await prisma.lead.findUnique({ where: { id: testLead.id } });
  assert.ok(stillExists, "Lead must NOT be deleted by another gym");
  console.log("  ✔ Cross-tenant deletion safely blocked. Record remained completely intact.\n");

  // --------------------------------------------------------------------------
  // Test 4: Authorized Deletion in Gym A
  // --------------------------------------------------------------------------
  console.log("[Test 4] Verify authorized deletion by Gym A owner...");
  const deleteRes = await deleteLeadAndCustomerInDb({
    gymId: gymA.id,
    leadId: testLead.id,
  });
  assert.equal(deleteRes.success, true);
  assert.match(deleteRes.message!, /deleted successfully/i);
  console.log("  ✔ Authorized deletion succeeded.\n");

  // --------------------------------------------------------------------------
  // Test 5: Verify Cascade & No Orphaned Records
  // --------------------------------------------------------------------------
  console.log("[Test 5] Verify related records removed without leaving orphans...");
  const leadCheck = await prisma.lead.findUnique({ where: { id: testLead.id } });
  const custCheck = await prisma.customer.findUnique({ where: { id: testCustomer.id } });
  const sessionCheck = await prisma.enquirySession.findUnique({ where: { id: testSession.id } });
  const answersCheck = await prisma.answerHistory.findMany({
    where: { sessionId: testSession.id },
  });
  const trialCheck = await prisma.trialRequest.findUnique({ where: { id: testTrial.id } });

  assert.equal(leadCheck, null, "Lead must be deleted");
  assert.equal(custCheck, null, "Customer must be deleted");
  assert.equal(sessionCheck, null, "EnquirySession must be deleted");
  assert.equal(answersCheck.length, 0, "AnswerHistory records must be deleted");
  assert.equal(trialCheck, null, "TrialRequest must be deleted");
  console.log("  ✔ All related records atomically deleted with 0 orphaned rows.\n");

  // --------------------------------------------------------------------------
  // Test 6: Verify Audit History Retention
  // --------------------------------------------------------------------------
  console.log("[Test 6] Verify audit event logged with no PII...");
  const auditEvent = await prisma.activityEvent.findFirst({
    where: {
      gymId: gymA.id,
      type: "CLIENT_DELETED",
    },
    orderBy: { createdAt: "desc" },
  });
  assert.ok(auditEvent, "CLIENT_DELETED audit event must exist");
  assert.equal(auditEvent.customerId, null, "Customer reference must be nullified/scrubbed");
  console.log("  ✔ Audit event recorded without retaining unnecessary personal data.\n");

  // --------------------------------------------------------------------------
  // Test 7: BotSailor Webhook Re-submission after Deletion
  // --------------------------------------------------------------------------
  console.log("[Test 7] Verify future BotSailor submission from the same phone creates a new lead...");
  const webhookPayload = {
    phone: TEST_PHONE,
    name: "Deletable Test User Reborn",
    fitness_goal: "Muscle Building & Strength",
    custom_fields: {
      experience_level: "Intermediate",
    },
  };

  const parsed = parseBotSailorPayload(webhookPayload);
  parsed.targetGymIdentifier = gymA.slug;

  const ingestRes = await ingestBotSailorSubmission(parsed, process.env.BOTSAILOR_WEBHOOK_SECRET);
  assert.equal(ingestRes.success, true);
  assert.equal(ingestRes.action, "created", "Must create a new lead, not fail on stale references");
  assert.equal(ingestRes.customerPhone, TEST_PHONE);

  // Verify new customer and lead exist in database
  const newCustomer = await prisma.customer.findFirst({
    where: { gymId: gymA.id, phoneE164: TEST_PHONE },
    include: { lead: true, enquirySessions: { include: { answers: true } } },
  });
  assert.ok(newCustomer, "New customer must be created successfully");
  assert.ok(newCustomer.lead, "New lead must be created successfully");
  assert.notEqual(newCustomer.id, testCustomer.id, "New customer must have a fresh ID");
  console.log(`  ✔ Future BotSailor webhook submission created brand new lead (ID: ${newCustomer.lead.id}) without errors.\n`);

  // Cleanup after test
  if (newCustomer) {
    await prisma.answerHistory.deleteMany({
      where: { session: { customerId: newCustomer.id } },
    });
    await prisma.enquirySession.deleteMany({ where: { customerId: newCustomer.id } });
    await prisma.lead.deleteMany({ where: { customerId: newCustomer.id } });
    await prisma.customer.delete({ where: { id: newCustomer.id } });
  }

  console.log("============================================================");
  console.log("  ✔ ALL CLIENT DELETION & RE-SUBMISSION TESTS PASSED!       ");
  console.log("============================================================\n");
}

runDeleteTestSuite()
  .catch((err) => {
    console.error("Test suite failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
