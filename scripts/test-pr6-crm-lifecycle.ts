import "dotenv/config";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { ensureSafeTestDatabase, validateSyntheticTestPhones } from "./test-db-safety";

// Guard database access BEFORE importing Prisma client
ensureSafeTestDatabase();

const GYM_A_SLUG = "pr6-crm-lifecycle-gym-a";
const GYM_B_SLUG = "pr6-crm-lifecycle-gym-b";
const SECRET_GYM_A = "pr6_botsailor_secret_gym_a_2026";
const SECRET_GYM_B = "pr6_botsailor_secret_gym_b_2026";
const TEST_WHATSAPP_SECRET = "pr6_whatsapp_app_secret_2026";

process.env.BOTSAILOR_WEBHOOK_SECRET_PR6_CRM_LIFECYCLE_GYM_A = SECRET_GYM_A;
process.env.BOTSAILOR_WEBHOOK_SECRET_PR6_CRM_LIFECYCLE_GYM_B = SECRET_GYM_B;
process.env.BOTSAILOR_AUTHORIZED_GYMS = [
  process.env.BOTSAILOR_AUTHORIZED_GYMS || "",
  GYM_A_SLUG,
  GYM_B_SLUG,
]
  .filter(Boolean)
  .join(",");
process.env.WHATSAPP_APP_SECRET ||= TEST_WHATSAPP_SECRET;

import { prisma } from "../src/lib/prisma";
import { POST as botsailorPost } from "../src/app/api/webhook/botsailor/route";
import { setGlobalWhatsAppMockSender } from "../src/lib/whatsapp/adapter";
import { getInitialQuestionnaireConfig } from "../src/lib/chatbot-schema";
import {
  expireSessionIfInactiveInTx,
  runWithSessionConcurrencyRetry,
} from "../src/service/sessions/lifecycle";
import {
  createFollowUpInDb,
  completeFollowUpInDb,
  recordLeadConversionInDb,
  updateLeadStatusInDb,
  updatePriorityOverrideInDb,
} from "../src/lib/lead-mutations";
import { listFollowUpsForLead } from "../src/service/leads/followup-service";

const P01_NEW = "+919876509001";
const P02_EXPLORE_STATUS = "+919876509002";
const P03_EXPLORE_PRIORITY = "+919876509003";
const P04_Q_START = "+919876509004";
const P05_Q_SUBMIT = "+919876509005";
const P06_PLAN_SELECT = "+919876509006";
const P07_TRIAL_SUBMIT = "+919876509007";
const P08_TRIAL_BUTTON = "+919876509008";
const P09_STAFF_CONVERT = "+919876509009";
const P10_CONVERT_PROTECT = "+919876509010";
const P11_LOST_PROTECT = "+919876509011";
const P12_LOST_REOPEN = "+919876509012";
const P13_PRIORITY_OVERRIDE = "+919876509013";
const P14_ABANDON_FOLLOWUP = "+919876509014";
const P15_COMPLETE_NO_FOLLOWUP = "+919876509015";
const P16_TRIAL_NO_FOLLOWUP = "+919876509016";
const P17_IDEMPOTENT_CRON = "+919876509017";
const P18_MSG_NO_COMPLETE = "+919876509018";
const P19_MANUAL_COMPLETE = "+919876509019";
const P20_FOLLOWUP_HISTORY = "+919876509020";
const P21_RETURNING_CUSTOMER = "+919876509021";
const P22_OLD_SESSION_PROGRESS = "+919876509022";
const P23_DUP_WEBHOOK_CRM = "+919876509023";
const P24_TENANT_ISOLATION = "+919876509024";

const ALL_TEST_PHONES = [
  P01_NEW,
  P02_EXPLORE_STATUS,
  P03_EXPLORE_PRIORITY,
  P04_Q_START,
  P05_Q_SUBMIT,
  P06_PLAN_SELECT,
  P07_TRIAL_SUBMIT,
  P08_TRIAL_BUTTON,
  P09_STAFF_CONVERT,
  P10_CONVERT_PROTECT,
  P11_LOST_PROTECT,
  P12_LOST_REOPEN,
  P13_PRIORITY_OVERRIDE,
  P14_ABANDON_FOLLOWUP,
  P15_COMPLETE_NO_FOLLOWUP,
  P16_TRIAL_NO_FOLLOWUP,
  P17_IDEMPOTENT_CRON,
  P18_MSG_NO_COMPLETE,
  P19_MANUAL_COMPLETE,
  P20_FOLLOWUP_HISTORY,
  P21_RETURNING_CUSTOMER,
  P22_OLD_SESSION_PROGRESS,
  P23_DUP_WEBHOOK_CRM,
  P24_TENANT_ISOLATION,
];

validateSyntheticTestPhones(ALL_TEST_PHONES);

function makeBotSailorReq(
  payload: unknown,
  options?: { gymSlug?: string; secret?: string }
): NextRequest {
  const gymSlug = options?.gymSlug ?? GYM_A_SLUG;
  const secret = options?.secret ?? SECRET_GYM_A;
  const url = `http://localhost:3000/api/webhook/botsailor?gym=${gymSlug}`;
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-BotSailor-Secret": secret,
    },
    body: JSON.stringify(payload),
  });
}

async function cleanupTestGyms() {
  validateSyntheticTestPhones(ALL_TEST_PHONES);
  const gyms = await prisma.gym.findMany({
    where: { slug: { in: [GYM_A_SLUG, GYM_B_SLUG] } },
    select: { id: true },
  });
  for (const g of gyms) {
    await prisma.dashboardSession.deleteMany({ where: { gymId: g.id } });
    await prisma.gymAccount.deleteMany({ where: { gymId: g.id } });
    await prisma.followUp.deleteMany({ where: { gymId: g.id } });
    await prisma.webhookRecoveryAttempt.deleteMany({ where: { gymId: g.id } });
    await prisma.webhookEvent.deleteMany({ where: { gymId: g.id } });
    await prisma.activityEvent.deleteMany({ where: { gymId: g.id } });
    await prisma.trialRequest.deleteMany({ where: { gymId: g.id } });
    await prisma.outboundWhatsAppMessage.deleteMany({ where: { gymId: g.id } });
    await prisma.inboundWhatsAppMessage.deleteMany({ where: { gymId: g.id } });
    await prisma.answerHistory.deleteMany({ where: { session: { gymId: g.id } } });
    await prisma.enquirySession.deleteMany({ where: { gymId: g.id } });
    await prisma.lead.deleteMany({ where: { gymId: g.id } });
    await prisma.customer.deleteMany({ where: { gymId: g.id } });
    await prisma.whatsAppIntegration.deleteMany({ where: { gymId: g.id } });
    await prisma.membershipPlan.deleteMany({ where: { gymId: g.id } });
    await prisma.questionnaireVersion.deleteMany({ where: { gymId: g.id } });
    await prisma.gym.delete({ where: { id: g.id } });
  }
}

async function main() {
  console.log("=== STARTING PR6 CRM BUSINESS LOGIC & FOLLOW-UP TEST SUITE ===");

  setGlobalWhatsAppMockSender(async () => ({
    messaging_product: "whatsapp",
    contacts: [],
    messages: [{ id: `mock_${Date.now()}` }],
  }));

  await cleanupTestGyms();

  try {
    // 1. Setup Test Gyms & Staff Accounts
    const gymA = await prisma.gym.create({
      data: {
        name: "PR6 LifeCycle Gym A",
        slug: GYM_A_SLUG,
        status: "ACTIVE",
      },
    });

    const gymB = await prisma.gym.create({
      data: {
        name: "PR6 LifeCycle Gym B",
        slug: GYM_B_SLUG,
        status: "ACTIVE",
      },
    });

    const staffA = await prisma.gymAccount.create({
      data: {
        gymId: gymA.id,
        email: "staff.a@pr6-test.local",
        passwordHash: "hash_pr6_a",
      },
    });

    const planA = await prisma.membershipPlan.create({
      data: {
        gymId: gymA.id,
        name: "Annual Elite Membership",
        price: 18000,
        currency: "INR",
        durationDays: 365,
        durationLabel: "12 Months",
        benefits: ["Gym floor access", "Locker"],
        isActive: true,
      },
    });

    await prisma.questionnaireVersion.create({
      data: {
        gymId: gymA.id,
        version: 1,
        status: "PUBLISHED",
        publishedAt: new Date(),
        config: getInitialQuestionnaireConfig() as never,
      },
    });

    await prisma.whatsAppIntegration.create({
      data: {
        gymId: gymA.id,
        phoneNumberId: `pr6_phone_${gymA.id}`,
        displayPhoneNumber: "+919876500222",
        encryptedToken: "mock_token_pr6",
        isActive: true,
      },
    });

    console.log("✓ Fixtures created for Gym A and Gym B.");

    // --- TEST 1: First interaction creates NEW lead with LOW priority and GREETING_ONLY progress ---
    console.log(
      "\n[Test 1] First interaction creates NEW lead, LOW priority, GREETING_ONLY progress..."
    );
    const res1 = await botsailorPost(
      makeBotSailorReq({
        phone: P01_NEW,
        message: "Hi there, I want to know about your gym timings",
        event: "MESSAGE",
      })
    );
    assert.equal(res1.status, 200);

    const lead1 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P01_NEW } },
      include: { customer: true, enquirySessions: true },
    });
    assert.equal(lead1.status, "NEW");
    assert.equal(lead1.calculatedPriority, "LOW");
    assert.equal(lead1.enquiryProgress, "GREETING_ONLY");
    assert.equal(lead1.enquirySessions[0]?.progress, "GREETING_ONLY");
    console.log("  ✓ Test 1 passed.");

    // --- TEST 2: Membership exploration sets status to INTERESTED and progress to EXPLORING_MEMBERSHIP ---
    console.log(
      "\n[Test 2] Membership exploration sets status to INTERESTED and progress to EXPLORING_MEMBERSHIP..."
    );
    const res2 = await botsailorPost(
      makeBotSailorReq({
        phone: P02_EXPLORE_STATUS,
        message: "Tell me about your membership plans",
        event: "BUTTON_CLICK",
        button_title: "Explore Plans",
      })
    );
    assert.equal(res2.status, 200);

    const lead2 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P02_EXPLORE_STATUS } },
    });
    assert.equal(lead2.status, "INTERESTED");
    assert.equal(lead2.enquiryProgress, "EXPLORING_MEMBERSHIP");
    console.log("  ✓ Test 2 passed.");

    // --- TEST 3: Membership exploration sets MEDIUM priority (never HIGH) ---
    console.log("\n[Test 3] Membership exploration sets MEDIUM priority (never HIGH)...");
    const res3 = await botsailorPost(
      makeBotSailorReq({
        phone: P03_EXPLORE_PRIORITY,
        message: "View Membership Packages",
        event: "BUTTON_CLICK",
        button_title: "View Plans",
      })
    );
    assert.equal(res3.status, 200);

    const lead3 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P03_EXPLORE_PRIORITY } },
    });
    assert.equal(lead3.calculatedPriority, "MEDIUM");
    assert.notEqual(lead3.calculatedPriority, "HIGH");
    console.log("  ✓ Test 3 passed.");

    // --- TEST 4: Questionnaire start sets MEDIUM priority and DETAILS_PENDING progress ---
    console.log(
      "\n[Test 4] Questionnaire start sets MEDIUM priority and DETAILS_PENDING progress..."
    );
    const res4 = await botsailorPost(
      makeBotSailorReq({
        phone: P04_Q_START,
        message: "Start Questionnaire",
        event: "BUTTON_CLICK",
        button_title: "Provide Details",
      })
    );
    assert.equal(res4.status, 200);

    const lead4 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P04_Q_START } },
      include: { enquirySessions: true },
    });
    assert.equal(lead4.status, "INTERESTED");
    assert.equal(lead4.calculatedPriority, "MEDIUM");
    assert.equal(lead4.enquiryProgress, "DETAILS_PENDING");
    assert.equal(lead4.enquirySessions[0]?.progress, "DETAILS_PENDING");
    console.log("  ✓ Test 4 passed.");

    // --- TEST 5: Valid questionnaire submission updates progress to DETAILS_SUBMITTED and status to INTERESTED ---
    console.log(
      "\n[Test 5] Questionnaire submission updates progress to DETAILS_SUBMITTED and status to INTERESTED..."
    );
    const res5 = await botsailorPost(
      makeBotSailorReq({
        phone: P05_Q_SUBMIT,
        message: "Here are my fitness details",
        event: "CUSTOMER_DETAILS_SUBMISSION",
        name: "Rahul Verma",
        age: "28",
        gender: "Male",
        fitness_goal: "Weight Loss",
      })
    );
    assert.equal(res5.status, 200);

    const lead5 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P05_Q_SUBMIT } },
      include: { enquirySessions: true },
    });
    assert.equal(lead5.status, "INTERESTED");
    assert.equal(lead5.calculatedPriority, "MEDIUM");
    assert.equal(lead5.enquiryProgress, "DETAILS_SUBMITTED");
    assert.equal(lead5.enquirySessions[0]?.progress, "DETAILS_SUBMITTED");
    console.log("  ✓ Test 5 passed.");

    // --- TEST 6: Membership plan selection sets HIGH priority ---
    console.log("\n[Test 6] Membership plan selection sets HIGH priority...");
    const res6 = await botsailorPost(
      makeBotSailorReq({
        phone: P06_PLAN_SELECT,
        message: "I want the Annual Membership",
        event: "BUTTON_CLICK",
        button_title: "Select Annual Membership",
        button_payload: "plan_annual",
      })
    );
    assert.equal(res6.status, 200);

    const lead6 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P06_PLAN_SELECT } },
    });
    assert.equal(lead6.calculatedPriority, "HIGH");
    console.log("  ✓ Test 6 passed.");

    // --- TEST 7: Valid trial submission produces TRIAL_BOOKED, HIGH priority, and TRIAL_REQUESTED progress ---
    console.log(
      "\n[Test 7] Valid trial submission produces TRIAL_BOOKED, HIGH priority, TRIAL_REQUESTED progress..."
    );
    const trialDateStr = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
    const res7 = await botsailorPost(
      makeBotSailorReq({
        phone: P07_TRIAL_SUBMIT,
        message: `I'd like to book a free trial for ${trialDateStr} at 6pm`,
        event: "FREE_TRIAL_BOOKING",
        trial_date: trialDateStr,
        trial_slot: "evening",
      })
    );
    assert.equal(res7.status, 200);

    const lead7 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P07_TRIAL_SUBMIT } },
      include: { trialRequests: true, enquirySessions: true },
    });
    assert.equal(lead7.status, "TRIAL_BOOKED");
    assert.equal(lead7.calculatedPriority, "HIGH");
    assert.equal(lead7.enquiryProgress, "TRIAL_REQUESTED");
    assert.ok(lead7.trialRequests.length >= 1);
    console.log("  ✓ Test 7 passed.");

    // --- TEST 8: Viewing Free Trial button does not produce TRIAL_BOOKED ---
    console.log("\n[Test 8] Viewing Free Trial button does NOT produce TRIAL_BOOKED...");
    const res8 = await botsailorPost(
      makeBotSailorReq({
        phone: P08_TRIAL_BUTTON,
        message: "Free Trial Info",
        event: "BUTTON_CLICK",
        button_title: "Free Trial",
      })
    );
    assert.equal(res8.status, 200);

    const lead8 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P08_TRIAL_BUTTON } },
    });
    assert.notEqual(lead8.status, "TRIAL_BOOKED");
    assert.equal(lead8.status, "INTERESTED");
    console.log("  ✓ Test 8 passed.");

    // --- TEST 9: Staff conversion produces CONVERTED with plan details and clears followUpRequired ---
    console.log("\n[Test 9] Staff conversion produces CONVERTED and clears followUpRequired...");
    // First set followUpRequired on lead
    await prisma.lead.update({
      where: { id: lead8.id },
      data: { followUpRequired: true, followUpStatus: "PENDING" },
    });

    const convResult = await recordLeadConversionInDb({
      gymId: gymA.id,
      leadId: lead8.id,
      planId: planA.id,
      conversionDate: new Date(),
      notes: "Customer signed annual contract in person",
    });
    assert.equal(convResult.success, true);

    const convertedLead = await prisma.lead.findUniqueOrThrow({
      where: { id: lead8.id },
    });
    assert.equal(convertedLead.status, "CONVERTED");
    assert.equal(convertedLead.convertedPlanId, planA.id);
    assert.equal(convertedLead.followUpRequired, false);
    assert.equal(convertedLead.followUpStatus, "COMPLETED");
    console.log("  ✓ Test 9 passed.");

    // --- TEST 10: Automatic events do not downgrade CONVERTED ---
    console.log("\n[Test 10] Automatic events do not downgrade CONVERTED...");
    const res10 = await botsailorPost(
      makeBotSailorReq({
        phone: P08_TRIAL_BUTTON, // already CONVERTED
        message: "Hello gym, are you open today?",
        event: "MESSAGE",
      })
    );
    assert.equal(res10.status, 200);

    const lead10 = await prisma.lead.findUniqueOrThrow({
      where: { id: lead8.id },
    });
    assert.equal(lead10.status, "CONVERTED");
    console.log("  ✓ Test 10 passed.");

    // --- TEST 11: Staff-set LOST remains LOST after ordinary incoming messages ---
    console.log("\n[Test 11] Staff-set LOST remains LOST after ordinary incoming messages...");
    const res11_setup = await botsailorPost(
      makeBotSailorReq({
        phone: P11_LOST_PROTECT,
        message: "Hi, gym fee?",
        event: "MESSAGE",
      })
    );
    assert.equal(res11_setup.status, 200);

    const lead11_init = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P11_LOST_PROTECT } },
    });
    await updateLeadStatusInDb({
      gymId: gymA.id,
      leadId: lead11_init.id,
      status: "LOST",
      lostReason: "Budget too high for customer",
    });

    // Ordinary message arrives
    const res11_ordinary = await botsailorPost(
      makeBotSailorReq({
        phone: P11_LOST_PROTECT,
        message: "Thanks for information",
        event: "MESSAGE",
      })
    );
    assert.equal(res11_ordinary.status, 200);

    const lead11_after = await prisma.lead.findUniqueOrThrow({
      where: { id: lead11_init.id },
    });
    assert.equal(lead11_after.status, "LOST");
    assert.notEqual(lead11_after.closedAt, null);
    console.log("  ✓ Test 11 passed.");

    // --- TEST 12: Explicit trial booking reopens LOST lead to TRIAL_BOOKED ---
    console.log("\n[Test 12] Explicit trial booking reopens LOST lead to TRIAL_BOOKED...");
    const res12_setup = await botsailorPost(
      makeBotSailorReq({
        phone: P12_LOST_REOPEN,
        message: "Hi",
        event: "MESSAGE",
      })
    );
    assert.equal(res12_setup.status, 200);

    const lead12_init = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P12_LOST_REOPEN } },
    });
    await updateLeadStatusInDb({
      gymId: gymA.id,
      leadId: lead12_init.id,
      status: "LOST",
      lostReason: "Inactive customer",
    });

    // Explicit free trial booking arrives
    const res12_trial = await botsailorPost(
      makeBotSailorReq({
        phone: P12_LOST_REOPEN,
        message: `I changed my mind, booking free trial for ${trialDateStr}`,
        event: "FREE_TRIAL_BOOKING",
        trial_date: trialDateStr,
        trial_slot: "morning",
      })
    );
    assert.equal(res12_trial.status, 200);

    const lead12_after = await prisma.lead.findUniqueOrThrow({
      where: { id: lead12_init.id },
    });
    assert.equal(lead12_after.status, "TRIAL_BOOKED");
    assert.equal(lead12_after.closedAt, null);
    console.log("  ✓ Test 12 passed.");

    // --- TEST 13: Staff priority overrides are preserved against automatic recalculations ---
    console.log(
      "\n[Test 13] Staff priority overrides are preserved against automatic recalculations..."
    );
    const res13 = await botsailorPost(
      makeBotSailorReq({
        phone: P13_PRIORITY_OVERRIDE,
        message: "Hi",
        event: "MESSAGE",
      })
    );
    assert.equal(res13.status, 200);

    const lead13 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P13_PRIORITY_OVERRIDE } },
    });
    // Staff manually marks priority as LOW override
    const prioRes = await updatePriorityOverrideInDb({
      gymId: gymA.id,
      leadId: lead13.id,
      priority: "LOW",
    });
    assert.equal(prioRes.success, true);

    // Customer performs membership plan exploration (would normally set MEDIUM)
    await botsailorPost(
      makeBotSailorReq({
        phone: P13_PRIORITY_OVERRIDE,
        message: "Explore membership plans",
        event: "BUTTON_CLICK",
        button_title: "View Plans",
      })
    );

    const lead13_after = await prisma.lead.findUniqueOrThrow({
      where: { id: lead13.id },
    });
    assert.equal(lead13_after.priorityOverride, "LOW");
    console.log("  ✓ Test 13 passed.");

    // --- TEST 14: 24h session abandonment triggers follow-up eligibility (followUpRequired = true) for incomplete enquiries ---
    console.log(
      "\n[Test 14] 24h session abandonment triggers follow-up eligibility for incomplete enquiries..."
    );
    const res14 = await botsailorPost(
      makeBotSailorReq({
        phone: P14_ABANDON_FOLLOWUP,
        message: "Hi, thinking about gym membership",
        event: "MESSAGE",
      })
    );
    assert.equal(res14.status, 200);

    const lead14 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P14_ABANDON_FOLLOWUP } },
      include: { enquirySessions: true },
    });
    const session14 = lead14.enquirySessions[0]!;

    // Age session by 25 hours
    const past25h = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await prisma.enquirySession.update({
      where: { id: session14.id },
      data: {
        startedAt: past25h,
        lastCustomerActivityAt: past25h,
      },
    });

    // Run expiration logic in transaction
    await runWithSessionConcurrencyRetry(() =>
      prisma.$transaction(async (tx) => {
        const active = await tx.enquirySession.findUniqueOrThrow({ where: { id: session14.id } });
        return expireSessionIfInactiveInTx({
          tx,
          session: active,
          cutoff: new Date(),
          abandonedAt: new Date(),
          reasonSource: "CRON_INACTIVITY_SWEEP",
        });
      })
    );

    const lead14_after = await prisma.lead.findUniqueOrThrow({
      where: { id: lead14.id },
      include: { followUps: true, enquirySessions: true },
    });
    assert.equal(lead14_after.followUpRequired, true);
    assert.equal(lead14_after.followUpStatus, "PENDING");
    assert.equal(lead14_after.enquirySessions[0]?.status, "ABANDONED");
    assert.ok(lead14_after.followUps.length >= 1);
    assert.equal(lead14_after.followUps[0]?.isAutomatic, true);
    console.log("  ✓ Test 14 passed.");

    // --- TEST 15: Completed questionnaires do not trigger follow-ups on abandonment ---
    console.log("\n[Test 15] Completed questionnaires do not trigger follow-ups on abandonment...");
    const res15 = await botsailorPost(
      makeBotSailorReq({
        phone: P15_COMPLETE_NO_FOLLOWUP,
        message: "Full questionnaire completed",
        event: "CUSTOMER_DETAILS_SUBMISSION",
        name: "Aman Gupta",
        age: "30",
        gender: "Male",
        fitness_goal: "Muscle Gain",
      })
    );
    assert.equal(res15.status, 200);

    const lead15 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P15_COMPLETE_NO_FOLLOWUP } },
      include: { enquirySessions: true },
    });
    const session15 = lead15.enquirySessions[0]!;

    // Mark session as completed
    await prisma.enquirySession.update({
      where: { id: session15.id },
      data: {
        status: "COMPLETED",
        completedAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
        lastCustomerActivityAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      },
    });

    await runWithSessionConcurrencyRetry(() =>
      prisma.$transaction(async (tx) => {
        const active = await tx.enquirySession.findUniqueOrThrow({ where: { id: session15.id } });
        return expireSessionIfInactiveInTx({
          tx,
          session: active,
          cutoff: new Date(),
          abandonedAt: new Date(),
          reasonSource: "CRON_INACTIVITY_SWEEP",
        });
      })
    );

    const lead15_after = await prisma.lead.findUniqueOrThrow({
      where: { id: lead15.id },
      include: { followUps: true },
    });
    assert.equal(lead15_after.followUpRequired, false);
    assert.equal(lead15_after.followUps.length, 0);
    console.log("  ✓ Test 15 passed.");

    // --- TEST 16: Valid trial submissions do not trigger follow-ups on abandonment ---
    console.log("\n[Test 16] Valid trial submissions do not trigger follow-ups on abandonment...");
    const res16 = await botsailorPost(
      makeBotSailorReq({
        phone: P16_TRIAL_NO_FOLLOWUP,
        message: `Book trial for ${trialDateStr}`,
        event: "FREE_TRIAL_BOOKING",
        trial_date: trialDateStr,
      })
    );
    assert.equal(res16.status, 200);

    const lead16 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P16_TRIAL_NO_FOLLOWUP } },
      include: { enquirySessions: true },
    });
    const session16 = lead16.enquirySessions[0]!;

    await prisma.enquirySession.update({
      where: { id: session16.id },
      data: {
        lastCustomerActivityAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      },
    });

    await runWithSessionConcurrencyRetry(() =>
      prisma.$transaction(async (tx) => {
        const active = await tx.enquirySession.findUniqueOrThrow({ where: { id: session16.id } });
        return expireSessionIfInactiveInTx({
          tx,
          session: active,
          cutoff: new Date(),
          abandonedAt: new Date(),
          reasonSource: "CRON_INACTIVITY_SWEEP",
        });
      })
    );

    const lead16_after = await prisma.lead.findUniqueOrThrow({
      where: { id: lead16.id },
      include: { followUps: true },
    });
    assert.equal(lead16_after.followUpRequired, false);
    assert.equal(lead16_after.followUps.length, 0);
    console.log("  ✓ Test 16 passed.");

    // --- TEST 17: Repeated cron / expiration execution does not create duplicate follow-up records ---
    console.log(
      "\n[Test 17] Repeated cron execution does not create duplicate follow-up records..."
    );
    const res17 = await botsailorPost(
      makeBotSailorReq({
        phone: P17_IDEMPOTENT_CRON,
        message: "Hi gym",
        event: "MESSAGE",
      })
    );
    assert.equal(res17.status, 200);

    const lead17 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P17_IDEMPOTENT_CRON } },
      include: { enquirySessions: true },
    });
    const session17 = lead17.enquirySessions[0]!;

    await prisma.enquirySession.update({
      where: { id: session17.id },
      data: {
        startedAt: past25h,
        lastCustomerActivityAt: past25h,
      },
    });

    // Run expiration multiple times in loop
    for (let i = 0; i < 3; i++) {
      await runWithSessionConcurrencyRetry(() =>
        prisma.$transaction(async (tx) => {
          const s = await tx.enquirySession.findUniqueOrThrow({ where: { id: session17.id } });
          return expireSessionIfInactiveInTx({
            tx,
            session: s,
            cutoff: new Date(),
            abandonedAt: new Date(),
            reasonSource: "CRON_INACTIVITY_SWEEP",
          });
        })
      );
    }

    const lead17_after = await prisma.lead.findUniqueOrThrow({
      where: { id: lead17.id },
      include: { followUps: true },
    });
    assert.equal(
      lead17_after.followUps.length,
      1,
      "Must only have exactly 1 follow-up record created"
    );
    console.log("  ✓ Test 17 passed.");

    // --- TEST 18: Incoming messages do not automatically complete follow-ups ---
    console.log("\n[Test 18] Incoming messages do not automatically complete follow-ups...");
    // Lead 17 currently has followUpRequired = true and 1 pending follow-up
    const res18 = await botsailorPost(
      makeBotSailorReq({
        phone: P17_IDEMPOTENT_CRON,
        message: "Still thinking about it",
        event: "MESSAGE",
      })
    );
    assert.equal(res18.status, 200);

    const lead18_after = await prisma.lead.findUniqueOrThrow({
      where: { id: lead17.id },
      include: { followUps: true },
    });
    assert.equal(lead18_after.followUpRequired, true);
    assert.equal(lead18_after.followUps[0]?.status, "PENDING");
    console.log("  ✓ Test 18 passed.");

    // --- TEST 19: Staff can manually complete follow-ups with notes and timestamps ---
    console.log("\n[Test 19] Staff can manually complete follow-ups with notes and timestamps...");
    const compRes = await completeFollowUpInDb({
      gymId: gymA.id,
      leadId: lead17.id,
      notes: "Called customer on phone; decided to visit Saturday afternoon.",
      staffAccountId: staffA.id,
    });
    assert.equal(compRes.success, true);

    const lead19_after = await prisma.lead.findUniqueOrThrow({
      where: { id: lead17.id },
      include: { followUps: true },
    });
    assert.equal(lead19_after.followUpRequired, false);
    assert.equal(lead19_after.followUpStatus, "COMPLETED");
    assert.equal(lead19_after.followUps[0]?.status, "COMPLETED");
    assert.notEqual(lead19_after.followUps[0]?.completedAt, null);
    assert.equal(lead19_after.followUps[0]?.completedById, staffA.id);
    console.log("  ✓ Test 19 passed.");

    // --- TEST 20: Follow-up history is preserved across multiple follow-ups ---
    console.log("\n[Test 20] Follow-up history is preserved across multiple follow-ups...");
    // Schedule a 2nd follow-up for lead17
    const nextWeekIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const create2Res = await createFollowUpInDb({
      gymId: gymA.id,
      leadId: lead17.id,
      scheduledAt: nextWeekIso,
      notes: "Second check-in after free visit",
      staffAccountId: staffA.id,
    });
    assert.equal(create2Res.success, true);

    const allFollowUps = await listFollowUpsForLead(gymA.id, lead17.id);
    assert.equal(allFollowUps.length, 2, "Expected 2 follow-up entries in historical record");
    assert.equal(allFollowUps[0]?.status, "PENDING");
    assert.equal(allFollowUps[1]?.status, "COMPLETED");
    console.log("  ✓ Test 20 passed.");

    // --- TEST 21: Returning customers reuse Customer and Lead without duplication ---
    console.log("\n[Test 21] Returning customers reuse Customer and Lead without duplication...");
    const custCountBefore = await prisma.customer.count({ where: { gymId: gymA.id } });
    const leadCountBefore = await prisma.lead.count({ where: { gymId: gymA.id } });

    // Existing customer P17_IDEMPOTENT_CRON sends a new message after session abandonment
    const res21 = await botsailorPost(
      makeBotSailorReq({
        phone: P17_IDEMPOTENT_CRON,
        message: "Hello again gym",
        event: "MESSAGE",
      })
    );
    assert.equal(res21.status, 200);

    const custCountAfter = await prisma.customer.count({ where: { gymId: gymA.id } });
    const leadCountAfter = await prisma.lead.count({ where: { gymId: gymA.id } });
    assert.equal(custCountAfter, custCountBefore, "Must not create duplicate Customer row");
    assert.equal(leadCountAfter, leadCountBefore, "Must not create duplicate Lead row");
    console.log("  ✓ Test 21 passed.");

    // --- TEST 22: Older sessions cannot overwrite newer session progress ---
    console.log("\n[Test 22] Older sessions cannot overwrite newer session progress...");
    const res22 = await botsailorPost(
      makeBotSailorReq({
        phone: P22_OLD_SESSION_PROGRESS,
        message: "Details submitted first",
        event: "CUSTOMER_DETAILS_SUBMISSION",
        fitness_goal: "Strength",
      })
    );
    assert.equal(res22.status, 200);

    const lead22 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P22_OLD_SESSION_PROGRESS } },
    });
    assert.equal(lead22.enquiryProgress, "DETAILS_SUBMITTED");

    // Simulate an older greeting message arriving delayed
    const res22_old = await botsailorPost(
      makeBotSailorReq({
        phone: P22_OLD_SESSION_PROGRESS,
        message: "Hi gym",
        event: "MESSAGE",
      })
    );
    assert.equal(res22_old.status, 200);

    const lead22_after = await prisma.lead.findUniqueOrThrow({
      where: { id: lead22.id },
    });
    assert.equal(
      lead22_after.enquiryProgress,
      "DETAILS_SUBMITTED",
      "Must preserve higher progress rank"
    );
    console.log("  ✓ Test 22 passed.");

    // --- TEST 23: Duplicate webhook retries cannot duplicate CRM actions or follow-ups ---
    console.log(
      "\n[Test 23] Duplicate webhook retries cannot duplicate CRM actions or follow-ups..."
    );
    const dupPayload = {
      phone: P23_DUP_WEBHOOK_CRM,
      message: "Trial booking duplicate check",
      event: "FREE_TRIAL_BOOKING",
      trial_date: trialDateStr,
      subscriber: { id: "bs_sub_dup_23" },
    };

    const res23_1 = await botsailorPost(makeBotSailorReq(dupPayload));
    assert.equal(res23_1.status, 200);
    const res23_2 = await botsailorPost(makeBotSailorReq(dupPayload));
    assert.equal(res23_2.status, 200);

    const lead23 = await prisma.lead.findFirstOrThrow({
      where: { gymId: gymA.id, customer: { phoneE164: P23_DUP_WEBHOOK_CRM } },
      include: { trialRequests: true },
    });
    assert.equal(
      lead23.trialRequests.length,
      1,
      "Must not create duplicate trial requests on replay"
    );
    console.log("  ✓ Test 23 passed.");

    // --- TEST 24: Gym-level tenant isolation is strictly enforced across follow-ups and lead actions ---
    console.log(
      "\n[Test 24] Tenant isolation is strictly enforced across follow-ups and lead actions..."
    );
    // Attempt to access Gym A's lead17 from Gym B's scope
    const crossGymFollowUps = await listFollowUpsForLead(gymB.id, lead17.id);
    assert.equal(crossGymFollowUps.length, 0, "Gym B must never see Gym A's follow-up history");

    const crossComplete = await completeFollowUpInDb({
      gymId: gymB.id,
      leadId: lead17.id,
      notes: "Cross tenant attempt",
    });
    assert.equal(crossComplete.success, false, "Gym B must not complete Gym A's follow-ups");
    assert.ok(
      crossComplete.error?.includes("not found") || crossComplete.error?.includes("unauthorized")
    );

    const crossUpdate = await updatePriorityOverrideInDb({
      gymId: gymB.id,
      leadId: lead17.id,
      priority: "HIGH",
    });
    assert.equal(crossUpdate.success, false, "Gym B must not update Gym A's lead priority");

    console.log("  ✓ Test 24 passed.");

    console.log("\n=== ALL 24 PR6 CRM BUSINESS LOGIC & FOLLOW-UP TESTS PASSED SUCCESSFULLY! ===");
  } finally {
    setGlobalWhatsAppMockSender(null);
    await cleanupTestGyms();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("\n[test-pr6-crm-lifecycle] TEST RUN FAILED:", err);
  process.exit(1);
});
