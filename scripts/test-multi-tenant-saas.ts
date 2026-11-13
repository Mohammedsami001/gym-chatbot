import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();

import { NextRequest } from "next/server";
import { prisma } from "../src/lib/prisma";
import { registerNewGym, inviteStaffAccount } from "../src/service/auth/registration-service";
import { createSession, verifySessionToken, invalidateSession } from "../src/lib/auth/session";
import { verifyPassword } from "../src/lib/auth/password";
import {
  findGymById,
  findGymBySlug,
  findGymAccountByEmail,
  updateGymProfile,
  updateGymStatus,
  listGymAccountsForGym,
} from "../src/repo/gym-repo";
import {
  findBotSailorIntegrationByTokenHash,
  updateBotSailorIntegration,
  updateBotSailorWebhookToken,
} from "../src/repo/botsailor-repo";
import { POST as botSailorWebhookPost } from "../src/app/api/webhook/botsailor/route";

async function main() {
  console.log("==========================================================");
  console.log("   GymFlow Multi-Tenant SaaS Integration Test Suite       ");
  console.log("==========================================================\n");

  const createdGymIds: string[] = [];
  const createdAccountIds: string[] = [];
  const createdSessionTokens: string[] = [];

  const SYNTHETIC_PHONE_OMEGA = "+919876509901";
  const SYNTHETIC_PHONE_TITAN = "+919876509902";
  const SYNTHETIC_CUSTOMER_SHARED = "+919876509903";

  try {
    // =========================================================================
    // TEST 1: Gym Owner Self-Service Registration
    // =========================================================================
    console.log("[Test 1] Self-Service Registration, Validation & Starter Asset Provisioning");

    // 1A. Validate password min length rejection
    await assert.rejects(
      async () => {
        await registerNewGym({
          ownerName: "Short Pass Owner",
          email: "shortpass@omegairon.com",
          password: "short",
          gymName: "Short Pass Gym",
        });
      },
      /Password must be at least 8 characters long/,
      "Registration must reject passwords under 8 characters"
    );

    // 1B. Successful registration of Gym A (Omega Iron Gym)
    const omegaReg = await registerNewGym({
      ownerName: "Vikram Singh",
      email: "vikram@omegairon.com",
      password: "OmegaOwner2026!Secure",
      gymName: "Omega Iron Gym",
      contactPhone: SYNTHETIC_PHONE_OMEGA,
      address: "Plot 42, HSR Layout, Sector 2, Bengaluru",
      description: "Elite powerlifting and strength training facility.",
    });

    createdGymIds.push(omegaReg.gym.id);
    createdAccountIds.push(omegaReg.account.id);

    assert.ok(omegaReg.gym.id, "Gym ID must be generated");
    assert.equal(omegaReg.gym.slug, "omega-iron-gym", "Slug must be generated from gym name");
    assert.equal(omegaReg.account.role, "OWNER", "Initial account role must be OWNER");
    assert.ok(
      omegaReg.rawWebhookToken.startsWith("whsec_"),
      "Webhook token must start with whsec_"
    );

    // 1C. Verify starter questionnaire and plans were created
    const omegaQuestions = await prisma.questionnaireVersion.findFirst({
      where: { gymId: omegaReg.gym.id, status: "PUBLISHED" },
    });
    assert.ok(omegaQuestions, "Starter questionnaire v1 must be published");
    assert.equal(omegaQuestions.version, 1, "Questionnaire version must be 1");

    const omegaPlans = await prisma.membershipPlan.findMany({
      where: { gymId: omegaReg.gym.id },
    });
    assert.equal(omegaPlans.length, 3, "Exactly 3 starter membership plans must be created");

    // 1D. Verify duplicate email rejection
    await assert.rejects(
      async () => {
        await registerNewGym({
          ownerName: "Imposter Vikram",
          email: "vikram@omegairon.com",
          password: "AnotherPassword2026!",
          gymName: "Omega Duplicate Gym",
        });
      },
      /An account with this email address already exists/,
      "Registration must reject duplicate emails"
    );

    console.log("  ✓ Gym owner registration, unique slug, and starter assets verified");

    // =========================================================================
    // TEST 2: Guided Onboarding Completion
    // =========================================================================
    console.log("\n[Test 2] Guided Onboarding Profile & Metadata Completion");

    const updatedGym = await updateGymProfile(omegaReg.gym.id, {
      operatingHours: "Mon-Sat: 5:30 AM - 10:30 PM | Sun: 7:00 AM - 1:00 PM",
      onboardingCompletedAt: new Date(),
    });
    assert.ok(updatedGym.onboardingCompletedAt, "onboardingCompletedAt must be populated");
    assert.equal(updatedGym.operatingHours, "Mon-Sat: 5:30 AM - 10:30 PM | Sun: 7:00 AM - 1:00 PM");

    console.log("  ✓ Onboarding completion timestamp and profile updates verified");

    // =========================================================================
    // TEST 3: Staff Member Invitation & Multi-Seat Support
    // =========================================================================
    console.log("\n[Test 3] Multi-Seat Staff Invitation and Role-Based Scoping");

    const poojaStaff = await inviteStaffAccount({
      gymId: omegaReg.gym.id,
      name: "Pooja Trainer",
      email: "pooja.trainer@omegairon.com",
      password: "PoojaStaff2026!Secure",
      role: "STAFF",
    });
    createdAccountIds.push(poojaStaff.id);

    assert.equal(poojaStaff.gymId, omegaReg.gym.id, "Staff account must be scoped to Omega Gym");
    assert.equal(poojaStaff.role, "STAFF", "Role must be STAFF");
    assert.equal(poojaStaff.status, "ACTIVE", "Staff status must be ACTIVE");

    const omegaAccounts = await listGymAccountsForGym(omegaReg.gym.id);
    assert.equal(omegaAccounts.length, 2, "Omega Gym must now have 2 accounts (Owner + Staff)");

    console.log("  ✓ Staff member creation, gym scoping, and account listing verified");

    // =========================================================================
    // TEST 4: Multi-Tenant Data Isolation (Same Phone Across Distinct Gyms)
    // =========================================================================
    console.log("\n[Test 4] Multi-Tenant Phone Scoping & Lead Isolation");

    // Register second gym (Titan Fitness)
    const titanReg = await registerNewGym({
      ownerName: "Ankit Sharma",
      email: "ankit@titanfitness.com",
      password: "TitanOwner2026!Secure",
      gymName: "Titan Fitness",
      contactPhone: SYNTHETIC_PHONE_TITAN,
    });
    createdGymIds.push(titanReg.gym.id);
    createdAccountIds.push(titanReg.account.id);

    // Create customer in Omega Iron Gym with SYNTHETIC_CUSTOMER_SHARED
    const omegaCustomer = await prisma.customer.create({
      data: {
        gymId: omegaReg.gym.id,
        phoneE164: SYNTHETIC_CUSTOMER_SHARED,
        name: "Shared Phone Prospect (Omega)",
      },
    });

    // Create customer in Titan Fitness with the EXACT SAME SYNTHETIC_CUSTOMER_SHARED
    const titanCustomer = await prisma.customer.create({
      data: {
        gymId: titanReg.gym.id,
        phoneE164: SYNTHETIC_CUSTOMER_SHARED,
        name: "Shared Phone Prospect (Titan)",
      },
    });

    assert.notEqual(omegaCustomer.id, titanCustomer.id, "Customers must be distinct records");
    assert.equal(omegaCustomer.phoneE164, titanCustomer.phoneE164, "Phones match across tenants");
    assert.equal(omegaCustomer.gymId, omegaReg.gym.id);
    assert.equal(titanCustomer.gymId, titanReg.gym.id);

    console.log("  ✓ Customer phone numbers scoped strictly per tenant [gymId, phoneE164]");

    // =========================================================================
    // TEST 5: Database-Driven Webhook Routing via Token Hash
    // =========================================================================
    console.log("\n[Test 5] BotSailor Database-Driven Webhook Routing & Security");

    // 5A. Webhook with Omega's token -> routes to Omega Iron Gym
    const omegaWebhookPayload = {
      phone: SYNTHETIC_PHONE_OMEGA,
      name: "Rahul Omega Inquirer",
      message: "Hi, I want membership details for Omega Iron Gym",
      source_type: "user_message",
      timestamp: new Date().toISOString(),
    };

    const omegaUrl = `http://localhost:3000/api/webhook/botsailor?token=${omegaReg.rawWebhookToken}`;
    const omegaReq = new NextRequest(omegaUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(omegaWebhookPayload),
    });

    const omegaRes = await botSailorWebhookPost(omegaReq);
    assert.equal(omegaRes.status, 200, "Webhook with valid Omega token must return 200");
    const omegaBody = await omegaRes.json();
    assert.equal(omegaBody.success, true);
    assert.equal(
      omegaBody.gymId,
      omegaReg.gym.id,
      "Webhook must be processed under Omega Iron Gym"
    );

    // Verify lastWebhookAt was touched
    const omegaIntegration = await prisma.botSailorIntegration.findUnique({
      where: { gymId: omegaReg.gym.id },
    });
    assert.ok(omegaIntegration?.lastWebhookAt, "lastWebhookAt must be recorded");

    // 5B. Webhook with Titan's token -> routes to Titan Fitness
    const titanWebhookPayload = {
      phone: SYNTHETIC_PHONE_TITAN,
      name: "Sonia Titan Inquirer",
      message: "Hello, looking for personal training at Titan",
      source_type: "user_message",
      timestamp: new Date().toISOString(),
    };

    const titanUrl = `http://localhost:3000/api/webhook/botsailor?token=${titanReg.rawWebhookToken}`;
    const titanReq = new NextRequest(titanUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(titanWebhookPayload),
    });

    const titanRes = await botSailorWebhookPost(titanReq);
    assert.equal(titanRes.status, 200, "Webhook with valid Titan token must return 200");
    const titanBody = await titanRes.json();
    assert.equal(titanBody.success, true);
    assert.equal(titanBody.gymId, titanReg.gym.id, "Webhook must be processed under Titan Fitness");

    // 5C. Webhook with invalid / fake token -> rejected 401
    const invalidReq = new NextRequest(
      "http://localhost:3000/api/webhook/botsailor?token=whsec_invalid_attacker_token_xyz123",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(omegaWebhookPayload),
      }
    );
    const invalidRes = await botSailorWebhookPost(invalidReq);
    assert.equal(invalidRes.status, 401, "Webhook with invalid token must return 401 Unauthorized");

    console.log("  ✓ Tokenized webhook routing and unauthorized token rejection verified");

    // =========================================================================
    // TEST 6: Super Admin Platform Operations & Tenant State Controls
    // =========================================================================
    console.log("\n[Test 6] Super Admin RBAC, Status Toggle & Token Lifecycle");

    // 6A. Verify superadmin account session
    const superAdminAccount = await findGymAccountByEmail("admin@gymflow.com");
    assert.ok(superAdminAccount, "Super Admin account must exist");
    assert.equal(superAdminAccount.role, "SUPERADMIN");

    const adminSession = await createSession({
      gymAccountId: superAdminAccount.id,
      gymId: null,
    });
    createdSessionTokens.push(adminSession.sessionToken);

    const verifiedAdmin = await verifySessionToken(adminSession.sessionToken);
    assert.ok(verifiedAdmin, "Super Admin session must verify successfully");
    assert.equal(verifiedAdmin.gym, null, "Super Admin session gym must be null");
    assert.equal(verifiedAdmin.account.role, "SUPERADMIN");

    // 6B. Super Admin toggles gym status to INACTIVE
    await updateGymStatus(titanReg.gym.id, "INACTIVE");
    const inactiveGym = await findGymById(titanReg.gym.id);
    assert.equal(inactiveGym?.status, "INACTIVE", "Titan Gym must now be INACTIVE");

    // Webhooks to inactive gym must be rejected
    const inactiveReq = new NextRequest(titanUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(titanWebhookPayload),
    });
    const inactiveRes = await botSailorWebhookPost(inactiveReq);
    assert.equal(
      inactiveRes.status,
      401,
      "Webhook to inactive gym must be rejected with 401 Unauthorized"
    );

    // Reactivate gym
    await updateGymStatus(titanReg.gym.id, "ACTIVE");

    // 6C. Super Admin updates BotSailor integration lifecycle status
    const updatedIntegration = await updateBotSailorIntegration({
      gymId: omegaReg.gym.id,
      status: "CONNECTED",
      botId: "botsailor_bot_99182",
      wabaId: "waba_meta_8829103",
      metaPortfolioId: "meta_port_110293",
      adminNotes: "Partner authorization verified by GymFlow Admin. Ready for production.",
      verifiedAt: new Date(),
    });

    assert.equal(updatedIntegration.status, "CONNECTED");
    assert.equal(updatedIntegration.botId, "botsailor_bot_99182");
    assert.equal(updatedIntegration.wabaId, "waba_meta_8829103");
    assert.ok(updatedIntegration.verifiedAt, "verifiedAt must be stamped on CONNECTED");

    // 6D. Super Admin regenerates webhook token
    const newRawToken = `whsec_${crypto.randomBytes(24).toString("hex")}`;
    const newHash = crypto.createHash("sha256").update(newRawToken).digest("hex");
    const newPrefix = newRawToken.slice(0, 10);
    await updateBotSailorWebhookToken(omegaReg.gym.id, newHash, newPrefix);

    // Old token should now fail
    const oldTokenReq = new NextRequest(omegaUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(omegaWebhookPayload),
    });
    const oldTokenRes = await botSailorWebhookPost(oldTokenReq);
    assert.equal(oldTokenRes.status, 401, "Old token must fail after regeneration");

    // New token should succeed
    const newUrl = `http://localhost:3000/api/webhook/botsailor?token=${newRawToken}`;
    const newTokenReq = new NextRequest(newUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(omegaWebhookPayload),
    });
    const newTokenRes = await botSailorWebhookPost(newTokenReq);
    assert.equal(newTokenRes.status, 200, "New regenerated token must succeed");

    console.log("  ✓ Super Admin status toggle, integration update, and token rotation verified");

    console.log("\n==========================================================");
    console.log("   ✓ ALL MULTI-TENANT SAAS INTEGRATION TESTS PASSED       ");
    console.log("==========================================================\n");
  } finally {
    console.log("[Cleanup] Safely removing temporary test records...");

    // Clean up sessions
    for (const token of createdSessionTokens) {
      await invalidateSession(token).catch(() => {});
    }

    // Clean up test gyms (cascades to accounts, integrations, plans, leads, sessions)
    for (const gymId of createdGymIds) {
      await prisma.gym.delete({ where: { id: gymId } }).catch(() => {});
    }

    console.log("[Cleanup] Complete.\n");
  }
}

main()
  .catch((err) => {
    console.error("Multi-tenant SaaS test suite failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
