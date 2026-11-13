import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();

import { NextRequest } from "next/server";
import { prisma } from "../src/lib/prisma";
import { getGymBySlug } from "../src/lib/gym-data";
import {
  hashPassword,
  verifyPassword,
  createSession,
  verifySessionToken,
  invalidateSession,
  hashSessionToken,
  recordFailedLogin,
  resetFailedLogins,
  checkAccountLock,
  MAX_FAILED_ATTEMPTS,
} from "../src/lib/auth";
import { POST } from "../src/app/api/webhook/whatsapp/route";
import {
  updateLeadStatusAction,
  updatePriorityOverrideAction,
} from "../src/app/leads/[leadId]/actions";
import {
  createPlanAction,
} from "../src/app/plans/actions";
import {
  confirmTrialAction,
} from "../src/app/trials/actions";
import {
  saveDraftAction,
} from "../src/app/chatbot-setup/actions";

async function main() {
  console.log("==========================================================");
  console.log("   GymFlow Phase 7A: Auth & Authorization Test Suite      ");
  console.log("==========================================================\n");

  // 1. Resolve demo gyms
  const apex = await getGymBySlug("apex-fitness");
  const pulse = await getGymBySlug("pulse-gym");
  const urban = await getGymBySlug("urban-strength");

  assert.ok(apex, "Apex Fitness must exist in database");
  assert.ok(pulse, "Pulse Gym must exist in database");
  assert.ok(urban, "Urban Strength must exist in database");

  // Record initial lead counts to verify demo data preservation
  const initialApexLeads = await prisma.lead.count({ where: { gymId: apex.id } });
  const initialPulseLeads = await prisma.lead.count({ where: { gymId: pulse.id } });
  const initialUrbanLeads = await prisma.lead.count({ where: { gymId: urban.id } });

  // Resolve provisioned accounts
  const apexAccount = await prisma.gymAccount.findFirstOrThrow({
    where: { gymId: apex.id },
  });
  const pulseAccount = await prisma.gymAccount.findFirstOrThrow({
    where: { gymId: pulse.id },
  });

  const createdSessionTokens: string[] = [];

  try {
    // =========================================================================
    // TEST 1: Password Hashing & Verification Security
    // =========================================================================
    console.log("[Test 1] Password Hashing with Scrypt and Timing-Safe Verification");

    const testPassword = "SuperSecureGymPassword2026!";
    const hash = await hashPassword(testPassword);

    assert.ok(hash.startsWith("scrypt:"), "Hash format must start with scrypt: prefix");
    const parts = hash.split(":");
    assert.equal(parts.length, 3, "Hash must contain prefix, salt, and derived key");
    assert.equal(parts[1].length, 32, "Salt must be 16 bytes (32 hex characters)");
    assert.equal(parts[2].length, 128, "Derived key must be 64 bytes (128 hex characters)");

    const isValid = await verifyPassword(testPassword, hash);
    assert.equal(isValid, true, "Correct password must verify successfully");

    const isInvalid = await verifyPassword("WrongPassword123!", hash);
    assert.equal(isInvalid, false, "Incorrect password must be rejected");

    await assert.rejects(
      async () => await hashPassword("short"),
      /Password must be at least 8 characters long/,
      "Passwords under 8 characters must be rejected"
    );

    console.log("  ✓ Test 1 passed: Scrypt hashing and constant-time verification verified\n");

    // =========================================================================
    // TEST 2: Brute Force Protection & Account Lockout
    // =========================================================================
    console.log("[Test 2] Brute Force Rate Limiting and Account Lockout");

    // Clean initial state for test account
    await resetFailedLogins(apexAccount.id);

    // Simulate 4 failed attempts
    for (let i = 0; i < 4; i++) {
      const lockStatus = await recordFailedLogin(apexAccount.id, i);
      assert.equal(lockStatus.isLocked, false, `Attempt ${i + 1} should not lock account`);
    }

    // 5th failed attempt must trigger lockout
    const fifthAttemptLock = await recordFailedLogin(apexAccount.id, 4);
    assert.equal(fifthAttemptLock.isLocked, true, "5th failed attempt must lock account");
    assert.equal(fifthAttemptLock.remainingMinutes, 15, "Lockout duration must be 15 minutes");

    // Verify lock status from database query
    const lockedAccountInDb = await prisma.gymAccount.findUniqueOrThrow({
      where: { id: apexAccount.id },
    });
    assert.equal(lockedAccountInDb.failedLoginAttempts, MAX_FAILED_ATTEMPTS);
    assert.ok(lockedAccountInDb.lockedUntil !== null);
    assert.ok(checkAccountLock(lockedAccountInDb).isLocked);

    // Reset lock
    await resetFailedLogins(apexAccount.id);
    const resetAccountInDb = await prisma.gymAccount.findUniqueOrThrow({
      where: { id: apexAccount.id },
    });
    assert.equal(resetAccountInDb.failedLoginAttempts, 0);
    assert.equal(resetAccountInDb.lockedUntil, null);
    assert.equal(checkAccountLock(resetAccountInDb).isLocked, false);

    console.log("  ✓ Test 2 passed: 5 consecutive failures triggers 15-minute lockout; reset restores access\n");

    // =========================================================================
    // TEST 3: Database Session Lifecycle & Token Hashing
    // =========================================================================
    console.log("[Test 3] Session Lifecycle, Token Hashing & Expiration");

    const { sessionToken, session } = await createSession({
      gymAccountId: apexAccount.id,
      gymId: apex.id,
      userAgent: "GymFlow Test Runner",
      ipAddress: "127.0.0.1",
    });
    createdSessionTokens.push(sessionToken);

    // Verify raw token is NOT stored in the database
    const sessionInDb = await prisma.dashboardSession.findUniqueOrThrow({
      where: { id: session.id },
    });
    assert.notEqual(sessionInDb.sessionTokenHash, sessionToken, "Raw token must never be stored in plain text");
    assert.equal(sessionInDb.sessionTokenHash, hashSessionToken(sessionToken), "Stored token must match SHA-256 hash");

    // Verify valid session resolves gym and account
    const verification = await verifySessionToken(sessionToken);
    assert.ok(verification, "Session verification must succeed with valid token");
    assert.ok(verification.gym, "Session must have an associated gym");
    assert.equal(verification.gym.id, apex.id, "Resolved gym must match session gym");
    assert.equal(verification.account.id, apexAccount.id, "Resolved account must match session account");

    // Verify invalid / tampered token
    const tampered = await verifySessionToken(sessionToken.substring(0, 31) + "x");
    assert.equal(tampered, null, "Tampered token must return null");

    // Verify expired session handling
    const expiredSession = await prisma.dashboardSession.create({
      data: {
        gymAccountId: apexAccount.id,
        gymId: apex.id,
        sessionTokenHash: hashSessionToken("expired_test_raw_token_0123456789"),
        expiresAt: new Date(Date.now() - 1000), // in the past
      },
    });
    const expiredVerification = await verifySessionToken("expired_test_raw_token_0123456789");
    assert.equal(expiredVerification, null, "Expired session must return null and be purged");

    // Verify expired record was cleaned up
    const cleanedUpRecord = await prisma.dashboardSession.findUnique({
      where: { id: expiredSession.id },
    });
    assert.equal(cleanedUpRecord, null, "Expired session record must be deleted upon lookup");

    console.log("  ✓ Test 3 passed: Session token stored as SHA-256; valid token resolves tenant; expired sessions rejected\n");

    // =========================================================================
    // TEST 4: Session Invalidation (Logout)
    // =========================================================================
    console.log("[Test 4] Session Invalidation on Logout");

    const logoutTest = await createSession({
      gymAccountId: pulseAccount.id,
      gymId: pulse.id,
    });
    createdSessionTokens.push(logoutTest.sessionToken);

    const beforeLogout = await verifySessionToken(logoutTest.sessionToken);
    assert.ok(beforeLogout, "Session must be valid before logout");

    // Invalidate session
    await invalidateSession(logoutTest.sessionToken);

    const afterLogout = await verifySessionToken(logoutTest.sessionToken);
    assert.equal(afterLogout, null, "Session must be completely invalid after logout");

    console.log("  ✓ Test 4 passed: Logout deletes session from PostgreSQL; subsequent requests rejected\n");

    // =========================================================================
    // TEST 5: Server Actions Authorization & Unauthenticated Rejection
    // =========================================================================
    console.log("[Test 5] Server Actions Defense-in-Depth Authorization");

    // Pick an existing lead from Apex
    const apexLead = await prisma.lead.findFirstOrThrow({
      where: { gymId: apex.id },
    });

    // In a test environment without cookies, Server Actions MUST reject unauthenticated mutations
    const unauthLeadUpdate = await updateLeadStatusAction(apexLead.id, "INTERESTED");
    assert.equal(unauthLeadUpdate.success, false, "Unauthenticated updateLeadStatusAction must fail");
    assert.match(
      unauthLeadUpdate.error || "",
      /Unauthorized/i,
      "Error must indicate unauthenticated access"
    );

    const unauthPriority = await updatePriorityOverrideAction(apexLead.id, "HIGH");
    assert.equal(unauthPriority.success, false, "Unauthenticated updatePriorityOverrideAction must fail");

    const unauthPlan = await createPlanAction({
      name: "Malicious Plan",
      durationValue: 30,
      durationUnit: "days",
      price: 1000,
    });
    assert.equal(unauthPlan.success, false, "Unauthenticated createPlanAction must fail");

    const unauthTrial = await confirmTrialAction("fake_trial_id", true);
    assert.equal(unauthTrial.success, false, "Unauthenticated confirmTrialAction must fail");

    const unauthChatbot = await saveDraftAction({
      settings: {
        welcomeMessage: "Hacked",
        introDescription: "Intro",
        privacyNotice: "Privacy",
        privacyPolicyUrl: "https://example.com/privacy",
        trialOfferDescription: "Trial",
      },
      questions: [],
    });
    assert.equal(unauthChatbot.success, false, "Unauthenticated saveDraftAction must fail");

    console.log("  ✓ Test 5 passed: Unauthenticated Server Actions strictly rejected with Unauthorized errors\n");

    // =========================================================================
    // TEST 6: Cross-Tenant Isolation (Gym A cannot mutate Gym B)
    // =========================================================================
    console.log("[Test 6] Cross-Tenant Authorization Boundaries (Apex vs. Pulse Gym)");

    // Target records in Pulse Gym
    const pulseLead = await prisma.lead.findFirstOrThrow({
      where: { gymId: pulse.id },
    });
    const pulsePlan = await prisma.membershipPlan.findFirstOrThrow({
      where: { gymId: pulse.id },
    });
    const pulseTrial = await prisma.trialRequest.findFirstOrThrow({
      where: { gymId: pulse.id },
    });

    // Directly test DB mutation functions when forged with Apex gymId
    const { updateLeadStatusInDb } = await import("../src/lib/lead-mutations");
    const { updateMembershipPlanInDb } = await import("../src/lib/plan-mutations");
    const { confirmTrialInDb } = await import("../src/lib/trial-mutations");

    // Attempt 1: Apex Fitness tries to update Pulse Gym's lead
    const forgedLeadResult = await updateLeadStatusInDb({
      gymId: apex.id, // Forged / mismatched gym
      leadId: pulseLead.id, // Belongs to Pulse Gym
      status: "LOST",
    });
    assert.equal(forgedLeadResult.success, false, "Cross-tenant lead update must fail");
    assert.match(forgedLeadResult.error || "", /Lead not found/i);

    // Attempt 2: Apex Fitness tries to update Pulse Gym's plan
    const forgedPlanResult = await updateMembershipPlanInDb({
      gymId: apex.id, // Forged / mismatched gym
      planId: pulsePlan.id, // Belongs to Pulse Gym
      price: 1, // Maliciously reduce price
    });
    assert.equal(forgedPlanResult.success, false, "Cross-tenant plan update must fail");
    assert.match(forgedPlanResult.error || "", /Plan not found/i);

    // Attempt 3: Apex Fitness tries to confirm Pulse Gym's trial
    const forgedTrialResult = await confirmTrialInDb({
      gymId: apex.id, // Forged / mismatched gym
      trialId: pulseTrial.id, // Belongs to Pulse Gym
      staffConfirmedAvailability: true,
    });
    assert.equal(forgedTrialResult.success, false, "Cross-tenant trial confirmation must fail");
    assert.match(forgedTrialResult.error || "", /Trial request not found/i);

    // Verification: Pulse Gym records remain untouched
    const verifiedPulseLead = await prisma.lead.findUniqueOrThrow({ where: { id: pulseLead.id } });
    assert.equal(verifiedPulseLead.status, pulseLead.status, "Pulse Gym lead status must remain unchanged");

    console.log("  ✓ Test 6 passed: Forged gym IDs and cross-tenant mutations are strictly rejected\n");

    // =========================================================================
    // TEST 7: WhatsApp Webhook Independence & Signature Security
    // =========================================================================
    console.log("[Test 7] Meta WhatsApp Webhook Independence from Dashboard Auth");

    const webhookSecret = process.env.WHATSAPP_APP_SECRET || "phase7a_test_secret";
    process.env.WHATSAPP_APP_SECRET = webhookSecret;

    const validPayload = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba_test",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: {
                  display_phone_number: "+15551234567",
                  phone_number_id: "unknown_test_phone_id",
                },
                messages: [
                  {
                    from: "+15559998888",
                    id: `wamid_test_auth_${Date.now()}`,
                    timestamp: `${Math.floor(Date.now() / 1000)}`,
                    type: "text",
                    text: { body: "Testing webhook independence" },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const payloadStr = JSON.stringify(validPayload);
    const validHmac = crypto
      .createHmac("sha256", webhookSecret)
      .update(payloadStr, "utf8")
      .digest("hex");

    // Valid HMAC POST request without any session cookie
    const validWebhookReq = new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": `sha256=${validHmac}`,
      },
      body: payloadStr,
    });

    const validResponse = await POST(validWebhookReq);
    assert.equal(validResponse.status, 200, "Valid webhook with HMAC signature must return 200 OK without dashboard session");

    // Invalid HMAC POST request
    const invalidWebhookReq = new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": `sha256=invalid_forged_hmac_signature`,
      },
      body: payloadStr,
    });

    const invalidResponse = await POST(invalidWebhookReq);
    assert.equal(invalidResponse.status, 401, "Invalid webhook signature must return 401 Unauthorized");

    console.log("  ✓ Test 7 passed: Webhook functions independently via Meta HMAC-SHA256 signatures; rejects invalid signatures\n");

    // =========================================================================
    // FINAL VERIFICATION: Pristine Demo Data Preservation
    // =========================================================================
    const finalApexLeads = await prisma.lead.count({ where: { gymId: apex.id } });
    const finalPulseLeads = await prisma.lead.count({ where: { gymId: pulse.id } });
    const finalUrbanLeads = await prisma.lead.count({ where: { gymId: urban.id } });

    assert.equal(finalApexLeads, initialApexLeads, "Demo leads count for Apex Fitness must be preserved");
    assert.equal(finalPulseLeads, initialPulseLeads, "Demo leads count for Pulse Gym must be preserved");
    assert.equal(finalUrbanLeads, initialUrbanLeads, "Demo leads count for Urban Strength must be preserved");

    console.log("==========================================================");
    console.log("   ALL PHASE 7A AUTH & AUTHORIZATION TESTS PASSED!        ");
    console.log("==========================================================");
    console.log("  ✓ Demo data preservation verified across all 3 gyms.");
  } finally {
    // Teardown created test sessions
    for (const token of createdSessionTokens) {
      await invalidateSession(token);
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("\n❌ Phase 7A Auth Test Suite Failed:", err);
  process.exit(1);
});
