import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { ensureSafeTestDatabase, validateSyntheticTestPhones } from "./test-db-safety";

// Guard database access BEFORE importing Prisma client
ensureSafeTestDatabase();

const GYM_A_SLUG = "pr8-e2e-production-gym-a";
const GYM_B_SLUG = "pr8-e2e-isolation-gym-b";
const SECRET_GYM_A = "pr8_botsailor_secret_gym_a_2026";
const SECRET_GYM_B = "pr8_botsailor_secret_gym_b_2026";
const TEST_WHATSAPP_SECRET = "pr8_whatsapp_app_secret_2026";
const TEST_CRON_SECRET = "pr8_cron_secret_secure_2026";

process.env.BOTSAILOR_WEBHOOK_SECRET_PR8_E2E_PRODUCTION_GYM_A = SECRET_GYM_A;
process.env.BOTSAILOR_WEBHOOK_SECRET_PR8_E2E_ISOLATION_GYM_B = SECRET_GYM_B;
process.env.BOTSAILOR_AUTHORIZED_GYMS = [
  process.env.BOTSAILOR_AUTHORIZED_GYMS || "",
  GYM_A_SLUG,
  GYM_B_SLUG,
]
  .filter(Boolean)
  .join(",");
process.env.WHATSAPP_APP_SECRET = TEST_WHATSAPP_SECRET;
process.env.WHATSAPP_VERIFY_TOKEN = "pr8_test_verify_token";
process.env.CRON_SECRET = TEST_CRON_SECRET;

import { prisma } from "../src/lib/prisma";
import { POST as botsailorPost } from "../src/app/api/webhook/botsailor/route";
import { POST as whatsappPost, GET as whatsappGet } from "../src/app/api/webhook/whatsapp/route";
import { setGlobalWhatsAppMockSender } from "../src/lib/whatsapp/adapter";
import { getInitialQuestionnaireConfig } from "../src/lib/chatbot-schema";
import { listLeadsForGym, getClientsSummaryMetricsForGym } from "../src/lib/gym-data";
import {
  createFollowUpInDb,
  completeFollowUpInDb,
  recordLeadConversionInDb,
  updateLeadStatusInDb,
  updatePriorityOverrideInDb,
} from "../src/lib/lead-mutations";
import { abandonInactiveSessions } from "../src/service/sessions/abandonment";

// Synthetic phone numbers starting strictly with permitted prefix +91987650
const PHONES = {
  journeyA_firstTouch: "+919876508001",
  journeyD_trialClick: "+919876508002",
  journeyF_abandonIncomplete: "+919876508003",
  journeyF_abandonComplete: "+919876508004",
  journeyG_followUpStaff: "+919876508005",
  journeyH_priorityOverride: "+919876508006",
  journeyH_lostReopen: "+919876508007",
  journeyI_metaInbound: "+919876508008",
  gymB_isolation: "+919876508009",
};

const ALL_PHONES = Object.values(PHONES);

function createHmacSignature(body: string, secret = TEST_WHATSAPP_SECRET): string {
  const hash = crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex");
  return `sha256=${hash}`;
}

async function dispatchBotSailorWebhook(
  payload: Record<string, unknown>,
  options?: { gymSlug?: string; secret?: string }
) {
  const gymSlug = options?.gymSlug ?? GYM_A_SLUG;
  const secret = options?.secret ?? (gymSlug === GYM_B_SLUG ? SECRET_GYM_B : SECRET_GYM_A);
  const body = JSON.stringify(payload);
  const req = new NextRequest(`http://localhost:3000/api/webhook/botsailor?gym=${gymSlug}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-BotSailor-Secret": secret,
    },
    body,
  });
  return await botsailorPost(req);
}

async function dispatchMetaWebhook(payload: Record<string, unknown>, secret = TEST_WHATSAPP_SECRET) {
  const body = JSON.stringify(payload);
  const req = new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-hub-signature-256": createHmacSignature(body, secret),
    },
    body,
  });
  return await whatsappPost(req);
}

async function cleanupTestData() {
  validateSyntheticTestPhones(ALL_PHONES);

  const gyms = await prisma.gym.findMany({
    where: { slug: { in: [GYM_A_SLUG, GYM_B_SLUG] } },
    select: { id: true },
  });
  const gymIds = gyms.map((g) => g.id);

  if (gymIds.length === 0) return;

  const customers = await prisma.customer.findMany({
    where: {
      OR: [
        { gymId: { in: gymIds } },
        { phoneE164: { in: ALL_PHONES } },
      ],
    },
    select: { id: true },
  });
  const customerIds = customers.map((c) => c.id);

  if (customerIds.length > 0) {
    const sessions = await prisma.enquirySession.findMany({
      where: { customerId: { in: customerIds } },
      select: { id: true },
    });
    const sessionIds = sessions.map((s) => s.id);

    const leads = await prisma.lead.findMany({
      where: { customerId: { in: customerIds } },
      select: { id: true },
    });
    const leadIds = leads.map((l) => l.id);

    await prisma.followUp.deleteMany({
      where: {
        OR: [
          { gymId: { in: gymIds } },
          { leadId: { in: leadIds } },
          { customerId: { in: customerIds } },
        ],
      },
    });

    await prisma.activityEvent.deleteMany({
      where: {
        OR: [
          { gymId: { in: gymIds } },
          { customerId: { in: customerIds } },
          { sessionId: { in: sessionIds } },
        ],
      },
    });

    await prisma.answerHistory.deleteMany({
      where: { sessionId: { in: sessionIds } },
    });

    await prisma.recommendationSnapshot.deleteMany({
      where: { sessionId: { in: sessionIds } },
    });

    await prisma.trialRequest.deleteMany({
      where: {
        OR: [
          { gymId: { in: gymIds } },
          { customerId: { in: customerIds } },
        ],
      },
    });

    await prisma.enquirySession.deleteMany({
      where: { customerId: { in: customerIds } },
    });

    await prisma.lead.deleteMany({
      where: { customerId: { in: customerIds } },
    });

    await prisma.customer.deleteMany({
      where: { id: { in: customerIds } },
    });
  }

  await prisma.webhookRecoveryAttempt.deleteMany({
    where: { gymId: { in: gymIds } },
  });

  await prisma.webhookEvent.deleteMany({
    where: {
      OR: [
        { gymId: { in: gymIds } },
        { phoneE164: { in: ALL_PHONES } },
      ],
    },
  });

  await prisma.inboundWhatsAppMessage.deleteMany({
    where: { gymId: { in: gymIds } },
  });

  await prisma.outboundWhatsAppMessage.deleteMany({
    where: { gymId: { in: gymIds } },
  });

  await prisma.questionnaireVersion.deleteMany({
    where: { gymId: { in: gymIds } },
  });

  await prisma.membershipPlan.deleteMany({
    where: { gymId: { in: gymIds } },
  });

  await prisma.whatsAppIntegration.deleteMany({
    where: { gymId: { in: gymIds } },
  });

  await prisma.dashboardSession.deleteMany({
    where: { gymId: { in: gymIds } },
  });

  await prisma.gymAccount.deleteMany({
    where: { gymId: { in: gymIds } },
  });

  await prisma.gym.deleteMany({
    where: { id: { in: gymIds } },
  });
}

async function setupFixtures() {
  await cleanupTestData();

  const gymA = await prisma.gym.create({
    data: {
      name: "PR8 Production Test Gym",
      slug: GYM_A_SLUG,
      status: "ACTIVE",
    },
  });

  const gymB = await prisma.gym.create({
    data: {
      name: "PR8 Isolation Test Gym",
      slug: GYM_B_SLUG,
      status: "ACTIVE",
    },
  });

  const accountA = await prisma.gymAccount.create({
    data: {
      gymId: gymA.id,
      email: "owner@pr8-gym-a.test",
      passwordHash: "dummy_scrypt_hash_for_test",
    },
  });

  // Questionnaire version
  const config = getInitialQuestionnaireConfig("PR8 Production Test Gym");
  await prisma.questionnaireVersion.create({
    data: {
      gymId: gymA.id,
      version: 1,
      status: "PUBLISHED",
      config: config as unknown as object,
      publishedAt: new Date(),
    },
  });

  // Membership Plan
  const plan = await prisma.membershipPlan.create({
    data: {
      gymId: gymA.id,
      name: "Annual Gold Membership",
      price: 15000,
      offerPrice: 12999,
      durationDays: 365,
      durationLabel: "12 Months",
      benefits: ["Gym Access", "Locker", "Sauna"],
      isActive: true,
    },
  });

  // WhatsApp Integration for Meta Cloud API
  await prisma.whatsAppIntegration.create({
    data: {
      gymId: gymA.id,
      phoneNumberId: "phone_id_pr8_e2e_a",
      displayPhoneNumber: "+15558880001",
      businessAccountId: "waba_pr8_e2e_a",
      isActive: true,
    },
  });

  // Mock outbound WhatsApp transport
  setGlobalWhatsAppMockSender(async () => {
    return {
      messaging_product: "whatsapp",
      messages: [{ id: `wamid_pr8_${Date.now()}` }],
    };
  });

  return { gymA, gymB, accountA, plan };
}

async function runTestSuite() {
  console.log("================================================================================");
  console.log("  PR8: GymFlow End-to-End Testing, Production Readiness & System Verification   ");
  console.log("================================================================================");

  let fixtures: Awaited<ReturnType<typeof setupFixtures>> | null = null;

  try {
    console.log("-> Initializing isolated test fixtures for Gym A and Gym B...");
    fixtures = await setupFixtures();
    const { gymA, gymB, accountA, plan } = fixtures;
    console.log(`✓ Fixtures created. Gym A ID: ${gymA.id}, Gym B ID: ${gymB.id}\n`);

    // =========================================================================
    // Scenario A: First-time customer greeting & CRM record creation
    // =========================================================================
    console.log("[Scenario A] First-time customer sends 'Hi'...");
    {
      const res = await dispatchBotSailorWebhook({
        phone: PHONES.journeyA_firstTouch,
        message: "Hi, I'm interested in joining GymFlow!",
        first_name: "Arjun",
        event_id: `bs_evt_a1_${Date.now()}`,
      });
      assert.equal(res.status, 200, "Webhook response should be 200 OK");

      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: gymA.id, phoneE164: PHONES.journeyA_firstTouch } },
        include: { lead: true, enquirySessions: true },
      });
      assert.ok(customer, "Customer must be created in DB");
      assert.ok(customer.lead, "Lead record must be created in DB");
      assert.equal(customer.lead.status, "NEW", "Initial lead status must be NEW");
      assert.equal(customer.lead.calculatedPriority, "LOW", "Initial priority must be LOW");
      assert.equal(customer.lead.enquiryProgress, "GREETING_ONLY", "Progress must be GREETING_ONLY");

      assert.equal(customer.enquirySessions.length, 1, "Exactly one ACTIVE session created");
      assert.equal(customer.enquirySessions[0].status, "ACTIVE", "Session must be ACTIVE");
      assert.equal(customer.enquirySessions[0].progress, "GREETING_ONLY", "Session progress must be GREETING_ONLY");

      // Verify dashboard queries
      const leads = await listLeadsForGym(gymA.id);
      const leadEntry = leads.find((l) => l.customerId === customer.id);
      assert.ok(leadEntry, "New customer must appear in dashboard lead list");
      assert.equal(leadEntry.status, "NEW");
      assert.equal(leadEntry.calculatedPriority, "LOW");
      assert.equal(leadEntry.enquiryProgress, "GREETING_ONLY");

      const metrics = await getClientsSummaryMetricsForGym(gymA.id);
      assert.ok(metrics.totalClients >= 1, "Metrics totalClients must increment");
      assert.ok(metrics.activePipeline >= 1, "Metrics activePipeline must include NEW lead");
      console.log("  ✓ Scenario A passed: Customer, Lead, ACTIVE session and Dashboard reflection verified.");
    }

    // =========================================================================
    // Scenario B: Membership enquiry & option exploration
    // =========================================================================
    console.log("\n[Scenario B] Customer explores membership options...");
    {
      const res = await dispatchBotSailorWebhook({
        phone: PHONES.journeyA_firstTouch,
        message: "Tell me about membership plans and options",
        event: "BUTTON_CLICK",
        button_title: "Explore Plans",
        button_payload: "flow_memberships",
        event_id: `bs_evt_b1_${Date.now()}`,
      });
      assert.equal(res.status, 200);

      const lead = await prisma.lead.findFirst({
        where: { gymId: gymA.id, customer: { phoneE164: PHONES.journeyA_firstTouch } },
        include: { enquirySessions: { where: { status: "ACTIVE" } } },
      });
      assert.ok(lead);
      assert.equal(lead.status, "INTERESTED", "Exploring memberships must elevate status to INTERESTED");
      assert.equal(lead.calculatedPriority, "MEDIUM", "Exploring memberships must elevate priority to MEDIUM");
      assert.equal(lead.enquiryProgress, "EXPLORING_MEMBERSHIP", "Progress must advance to EXPLORING_MEMBERSHIP");
      assert.equal(lead.enquirySessions[0].progress, "EXPLORING_MEMBERSHIP");

      const activity = await prisma.activityEvent.findFirst({
        where: { gymId: gymA.id, leadId: lead.id, type: "BOTSAILOR_BUTTON_CLICKED" },
      });
      assert.ok(activity, "ActivityEvent for button click must be logged");
      console.log("  ✓ Scenario B passed: INTERESTED status, MEDIUM priority, and progress advanced.");
    }

    // =========================================================================
    // Scenario C: Questionnaire submission & profile precedence
    // =========================================================================
    console.log("\n[Scenario C] Customer submits questionnaire profile details...");
    {
      const res = await dispatchBotSailorWebhook({
        phone: PHONES.journeyA_firstTouch,
        message: "Here are my details for joining",
        event: "customer_details",
        name: "Arjun Sharma",
        age: "28",
        gender: "Male",
        fitness_goal: "Weight loss and muscle gain",
        membership_preference: "Annual Gold Membership",
        answers: {
          name: "Arjun Sharma",
          age: "28",
          gender: "Male",
          fitness_goal: "Weight loss and muscle gain",
          membership_preference: "Annual Gold Membership",
        },
        event_id: `bs_evt_c1_${Date.now()}`,
      });
      assert.equal(res.status, 200);

      const customer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: gymA.id, phoneE164: PHONES.journeyA_firstTouch } },
        include: {
          lead: { include: { enquirySessions: { include: { answers: true } } } },
        },
      });
      assert.ok(customer);
      assert.equal(customer.name, "Arjun Sharma", "Customer name must be updated from questionnaire");
      assert.equal(customer.age, 28, "Customer age must be parsed as integer");
      assert.equal(customer.gender, "MALE", "Customer gender must be normalized enum MALE");

      assert.equal(customer.lead?.enquiryProgress, "DETAILS_SUBMITTED", "Progress must advance to DETAILS_SUBMITTED");
      const activeSession = customer.lead?.enquirySessions.find((s) => s.status === "ACTIVE");
      assert.ok(activeSession);
      assert.ok(activeSession.answers.length >= 3, "AnswerHistory must record individual questions");

      // Verify: A subsequent message with a temporary pushname or casual text does NOT overwrite verified profile
      await dispatchBotSailorWebhook({
        phone: PHONES.journeyA_firstTouch,
        message: "Thanks!",
        first_name: "TemporaryPushname",
        event_id: `bs_evt_c2_${Date.now()}`,
      });
      const customerAfter = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: gymA.id, phoneE164: PHONES.journeyA_firstTouch } },
      });
      assert.equal(customerAfter?.name, "Arjun Sharma", "Verified questionnaire name must NEVER be overwritten by pushname");
      console.log("  ✓ Scenario C passed: Full profile updated, AnswerHistory recorded, pushname protection verified.");
    }

    // =========================================================================
    // Scenario D: Trial request submission vs merely clicking trial button
    // =========================================================================
    console.log("\n[Scenario D] Free trial request submission & click distinction...");
    {
      // 1. Merely clicking free trial button without booking date
      const clickRes = await dispatchBotSailorWebhook({
        phone: PHONES.journeyD_trialClick,
        message: "Free Trial Information",
        button_title: "Free Trial",
        button_payload: "btn_free_trial",
        event_id: `bs_evt_d_click_${Date.now()}`,
      });
      assert.equal(clickRes.status, 200);

      const clickLead = await prisma.lead.findFirst({
        where: { gymId: gymA.id, customer: { phoneE164: PHONES.journeyD_trialClick } },
      });
      assert.ok(clickLead);
      assert.notEqual(clickLead.status, "TRIAL_BOOKED", "Merely clicking Free Trial button must NOT set TRIAL_BOOKED");

      // 2. Submitting a valid explicit trial request
      const trialRes = await dispatchBotSailorWebhook({
        phone: PHONES.journeyA_firstTouch,
        message: "Book my free trial for 2026-11-25 in the morning",
        trial_date: "2026-11-25",
        trial_slot: "morning",
        event_id: `bs_evt_d_booked_${Date.now()}`,
      });
      assert.equal(trialRes.status, 200);

      const bookedLead = await prisma.lead.findFirst({
        where: { gymId: gymA.id, customer: { phoneE164: PHONES.journeyA_firstTouch } },
        include: { trialRequests: true },
      });
      assert.ok(bookedLead);
      assert.equal(bookedLead.status, "TRIAL_BOOKED", "Explicit trial booking must set status to TRIAL_BOOKED");
      assert.equal(bookedLead.calculatedPriority, "HIGH", "Trial booking must set priority to HIGH");
      assert.equal(bookedLead.enquiryProgress, "TRIAL_REQUESTED", "Progress must advance to TRIAL_REQUESTED");
      assert.equal(bookedLead.trialRequests.length, 1, "TrialRequest row must be created in DB");
      assert.equal(bookedLead.trialRequests[0].status, "PENDING");

      const metrics = await getClientsSummaryMetricsForGym(gymA.id);
      assert.ok(metrics.trialBooked >= 1, "Free trials counter in dashboard metrics must reflect booking");
      console.log("  ✓ Scenario D passed: Button click does not trigger trial; valid date books TRIAL_BOOKED.");
    }

    // =========================================================================
    // Scenario E: Returning customer continuity & session isolation
    // =========================================================================
    console.log("\n[Scenario E] Returning customer continuity across sessions...");
    {
      const existingCustomer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: gymA.id, phoneE164: PHONES.journeyA_firstTouch } },
        include: { lead: true, enquirySessions: { where: { status: "ACTIVE" } } },
      });
      assert.ok(existingCustomer);
      const firstSessionId = existingCustomer.enquirySessions[0].id;

      // Complete / abandon the active session
      await prisma.enquirySession.update({
        where: { id: firstSessionId },
        data: { status: "ABANDONED", abandonedAt: new Date() },
      });

      // Customer returns with a fresh message
      const returnRes = await dispatchBotSailorWebhook({
        phone: PHONES.journeyA_firstTouch,
        message: "Hello again GymFlow, I'm back with another question!",
        event_id: `bs_evt_e_return_${Date.now()}`,
      });
      assert.equal(returnRes.status, 200);

      const customerAfterReturn = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: gymA.id, phoneE164: PHONES.journeyA_firstTouch } },
        include: { enquirySessions: { orderBy: { startedAt: "desc" } } },
      });
      assert.ok(customerAfterReturn);
      assert.equal(customerAfterReturn.id, existingCustomer.id, "Existing customer record must be reused");
      assert.equal(customerAfterReturn.enquirySessions.length, 2, "Customer must have 2 sessions in history");

      const [newSession, oldSession] = customerAfterReturn.enquirySessions;
      assert.equal(newSession.status, "ACTIVE", "New session must be ACTIVE");
      assert.equal(oldSession.status, "ABANDONED", "Old session must remain ABANDONED");
      assert.notEqual(newSession.id, oldSession.id, "Session IDs must be distinct");

      // Verify no duplicate leads were created
      const allLeads = await prisma.lead.findMany({
        where: { customerId: existingCustomer.id },
      });
      assert.equal(allLeads.length, 1, "Exactly one permanent Lead must exist for the returning customer");
      console.log("  ✓ Scenario E passed: Returning customer reuses Customer & Lead, fresh ACTIVE session isolated.");
    }

    // =========================================================================
    // Scenario F: Session abandonment & automatic follow-up trigger
    // =========================================================================
    console.log("\n[Scenario F] 24h session abandonment & automated follow-up scheduling...");
    {
      // 1. Incomplete enquiry customer
      await dispatchBotSailorWebhook({
        phone: PHONES.journeyF_abandonIncomplete,
        message: "Hi there, just browsing your prices",
        event_id: `bs_evt_f_incomp_${Date.now()}`,
      });

      // 2. Completed trial customer
      await dispatchBotSailorWebhook({
        phone: PHONES.journeyF_abandonComplete,
        message: "Book trial for 2026-11-26 morning",
        trial_date: "2026-11-26",
        event_id: `bs_evt_f_comp_${Date.now()}`,
      });

      // Simulate 25 hours of inactivity for both sessions
      const pastDate = new Date(Date.now() - 25 * 60 * 60 * 1000);
      await prisma.enquirySession.updateMany({
        where: {
          gymId: gymA.id,
          customer: { phoneE164: { in: [PHONES.journeyF_abandonIncomplete, PHONES.journeyF_abandonComplete] } },
        },
        data: { lastCustomerActivityAt: pastDate },
      });

      // Run session abandonment sweep
      const sweepResult = await abandonInactiveSessions();
      assert.ok(sweepResult.abandonedCount >= 2, "Both sessions must transition to ABANDONED");

      // Verify: Incomplete enquiry got follow-up required
      const incompleteLead = await prisma.lead.findFirst({
        where: { gymId: gymA.id, customer: { phoneE164: PHONES.journeyF_abandonIncomplete } },
        include: { followUps: true },
      });
      assert.ok(incompleteLead);
      assert.equal(incompleteLead.followUpRequired, true, "Incomplete lead must have followUpRequired: true");
      assert.equal(incompleteLead.followUpStatus, "PENDING", "Follow-up status must be PENDING");
      assert.equal(incompleteLead.followUps.length, 1, "Automated FollowUp row must be created");
      assert.equal(incompleteLead.followUps[0].isAutomatic, true);

      // Verify: Completed trial customer is EXEMPT from abandonment follow-up
      const completeLead = await prisma.lead.findFirst({
        where: { gymId: gymA.id, customer: { phoneE164: PHONES.journeyF_abandonComplete } },
        include: { followUps: true },
      });
      assert.ok(completeLead);
      assert.equal(completeLead.followUpRequired, false, "Completed trial lead must NOT have followUpRequired: true");
      assert.equal(completeLead.followUps.length, 0, "No automated FollowUp row for completed trial lead");
      console.log("  ✓ Scenario F passed: 24h abandonment triggers follow-up for incomplete enquiry; exempts booked trial.");
    }

    // =========================================================================
    // Scenario G: Staff follow-up management & incoming message isolation
    // =========================================================================
    console.log("\n[Scenario G] Staff manual follow-up management and lifecycle...");
    {
      await dispatchBotSailorWebhook({
        phone: PHONES.journeyG_followUpStaff,
        message: "Hi, I have a question about personal training",
        event_id: `bs_evt_g_staff_${Date.now()}`,
      });

      const lead = await prisma.lead.findFirst({
        where: { gymId: gymA.id, customer: { phoneE164: PHONES.journeyG_followUpStaff } },
      });
      assert.ok(lead);

      // 1. Staff manually creates follow-up
      const scheduledTime = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
      const createdRes = await createFollowUpInDb({
        gymId: gymA.id,
        leadId: lead.id,
        scheduledAt: scheduledTime,
        notes: "Call client to discuss personal training package",
        staffAccountId: accountA.id,
      });
      assert.equal(createdRes.success, true);
      const createdFollowUp = createdRes.data!;
      assert.equal(createdFollowUp.status, "PENDING");

      // 2. Customer sends ordinary message — must NOT auto-complete the follow-up
      await dispatchBotSailorWebhook({
        phone: PHONES.journeyG_followUpStaff,
        message: "Are you open on Sundays?",
        event_id: `bs_evt_g_msg_${Date.now()}`,
      });
      const followUpAfterMsg = await prisma.followUp.findUnique({
        where: { id: createdFollowUp.id },
      });
      assert.equal(followUpAfterMsg?.status, "PENDING", "Incoming message must NEVER auto-complete a follow-up");

      // 3. Staff completes follow-up
      const completedRes = await completeFollowUpInDb({
        gymId: gymA.id,
        leadId: lead.id,
        followUpId: createdFollowUp.id,
        notes: "Spoke with client, interested in 3-month PT plan",
        staffAccountId: accountA.id,
      });
      assert.equal(completedRes.success, true);
      assert.equal(completedRes.data?.status, "COMPLETED");
      assert.ok(completedRes.data?.completedAt);
      console.log("  ✓ Scenario G passed: Staff creation, notes update, completion, and incoming message safety verified.");
    }

    // =========================================================================
    // Scenario H: Lead management, staff overrides & trial reopening
    // =========================================================================
    console.log("\n[Scenario H] Lead lifecycle, priority overrides & trial reopening...");
    {
      // 1. Priority override preservation
      await dispatchBotSailorWebhook({
        phone: PHONES.journeyH_priorityOverride,
        message: "Hello!",
        event_id: `bs_evt_h_prio_${Date.now()}`,
      });
      const leadPrio = await prisma.lead.findFirst({
        where: { gymId: gymA.id, customer: { phoneE164: PHONES.journeyH_priorityOverride } },
      });
      assert.ok(leadPrio);

      // Staff sets priority override to HIGH
      await updatePriorityOverrideInDb({
        gymId: gymA.id,
        leadId: leadPrio.id,
        priority: "HIGH",
      });

      // Customer sends regular greeting — must NOT downgrade priority
      await dispatchBotSailorWebhook({
        phone: PHONES.journeyH_priorityOverride,
        message: "Good morning!",
        event_id: `bs_evt_h_prio2_${Date.now()}`,
      });
      const leadPrioAfter = await prisma.lead.findUnique({ where: { id: leadPrio.id } });
      assert.equal(leadPrioAfter?.priorityOverride, "HIGH", "Staff priority override must be preserved");

      // 2. Staff marks lead LOST
      await dispatchBotSailorWebhook({
        phone: PHONES.journeyH_lostReopen,
        message: "Hi, thinking about gym membership",
        event_id: `bs_evt_h_lost_${Date.now()}`,
      });
      const leadLost = await prisma.lead.findFirst({
        where: { gymId: gymA.id, customer: { phoneE164: PHONES.journeyH_lostReopen } },
      });
      assert.ok(leadLost);

      await updateLeadStatusInDb({
        gymId: gymA.id,
        leadId: leadLost.id,
        status: "LOST",
      });

      // Regular incoming message does NOT reopen LOST lead
      await dispatchBotSailorWebhook({
        phone: PHONES.journeyH_lostReopen,
        message: "What time do you close?",
        event_id: `bs_evt_h_lost_msg_${Date.now()}`,
      });
      const leadLostAfterMsg = await prisma.lead.findUnique({ where: { id: leadLost.id } });
      assert.equal(leadLostAfterMsg?.status, "LOST", "Regular message must NOT reopen a LOST lead");

      // Explicit valid new trial booking DOES reopen LOST lead to TRIAL_BOOKED
      await dispatchBotSailorWebhook({
        phone: PHONES.journeyH_lostReopen,
        message: "I've changed my mind, book my free trial for 2026-11-28 at 5 PM",
        event: "FREE_TRIAL_BOOKING",
        trial_date: "2026-11-28",
        trial_slot: "evening",
        event_id: `bs_evt_h_lost_reopen_${Date.now()}`,
      });
      const leadReopened = await prisma.lead.findUnique({
        where: { id: leadLost.id },
      });
      assert.equal(leadReopened?.status, "TRIAL_BOOKED", "Valid trial booking must reopen LOST lead to TRIAL_BOOKED");
      assert.equal(leadReopened?.closedAt, null, "closedAt must be cleared when lead is reopened by trial booking");

      // 3. Staff marks lead CONVERTED
      const convRes = await recordLeadConversionInDb({
        gymId: gymA.id,
        leadId: leadReopened!.id,
        planId: plan.id,
        conversionDate: new Date(),
        notes: "Purchased annual membership",
      });
      assert.equal(convRes.success, true, "Staff conversion must succeed");
      const leadConverted = await prisma.lead.findUnique({ where: { id: leadLost.id } });
      assert.equal(leadConverted?.status, "CONVERTED");

      // Incoming message never downgrades CONVERTED
      await dispatchBotSailorWebhook({
        phone: PHONES.journeyH_lostReopen,
        message: "When does my membership start?",
        event_id: `bs_evt_h_converted_msg_${Date.now()}`,
      });
      const leadConvertedAfter = await prisma.lead.findUnique({ where: { id: leadLost.id } });
      assert.equal(leadConvertedAfter?.status, "CONVERTED", "Incoming message must never downgrade CONVERTED status");
      console.log("  ✓ Scenario H passed: Staff overrides preserved, trial reopens LOST lead, CONVERTED protected.");
    }

    // =========================================================================
    // Scenario I: Webhook reliability, idempotency & Meta WhatsApp Cloud API
    // =========================================================================
    console.log("\n[Scenario I] Webhook reliability, idempotency & Meta Cloud API verification...");
    {
      // 1. Duplicate BotSailor event ID deduplication
      const duplicateEventId = `bs_dedupe_${Date.now()}`;
      const firstRes = await dispatchBotSailorWebhook({
        phone: PHONES.journeyA_firstTouch,
        message: "Duplicate message check",
        event_id: duplicateEventId,
      });
      assert.equal(firstRes.status, 200);

      const secondRes = await dispatchBotSailorWebhook({
        phone: PHONES.journeyA_firstTouch,
        message: "Duplicate message check",
        event_id: duplicateEventId,
      });
      assert.equal(secondRes.status, 200);

      // Verify only 1 WebhookEvent record exists for this event ID
      const events = await prisma.webhookEvent.findMany({
        where: { gymId: gymA.id, providerEventId: duplicateEventId },
      });
      assert.equal(events.length, 1, "Duplicate event ID must create exactly one WebhookEvent");

      // 2. Meta WhatsApp Cloud API verify challenge
      const verifyReq = new NextRequest(
        "http://localhost:3000/api/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=pr8_test_verify_token&hub.challenge=test_challenge_123"
      );
      process.env.WHATSAPP_VERIFY_TOKEN = "pr8_test_verify_token";
      const verifyRes = await whatsappGet(verifyReq);
      assert.equal(verifyRes.status, 200);
      assert.equal(await verifyRes.text(), "test_challenge_123", "Meta verify challenge must return challenge text");

      // 3. Meta Cloud API inbound text message
      const metaPayload = {
        object: "whatsapp_business_account",
        entry: [
          {
            id: "waba_pr8_e2e_a",
            changes: [
              {
                field: "messages",
                value: {
                  messaging_product: "whatsapp",
                  metadata: {
                    display_phone_number: "+15558880001",
                    phone_number_id: "phone_id_pr8_e2e_a",
                  },
                  messages: [
                    {
                      from: PHONES.journeyI_metaInbound,
                      id: `wamid_meta_pr8_${Date.now()}`,
                      timestamp: `${Math.floor(Date.now() / 1000)}`,
                      type: "text",
                      text: { body: "Hi from Meta WhatsApp Cloud API!" },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      const metaRes = await dispatchMetaWebhook(metaPayload);
      assert.equal(metaRes.status, 200, "Meta webhook should process cleanly");

      const metaCustomer = await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: gymA.id, phoneE164: PHONES.journeyI_metaInbound } },
        include: { lead: true },
      });
      assert.ok(metaCustomer, "Customer from Meta webhook must exist in DB");
      assert.equal(metaCustomer.lead?.status, "NEW");

      // 4. Invalid Meta HMAC signature rejection
      const invalidSigRes = await dispatchMetaWebhook(metaPayload, "wrong_secret");
      assert.equal(invalidSigRes.status, 401, "Invalid HMAC-SHA256 signature must return 401 Unauthorized");
      console.log("  ✓ Scenario I passed: Duplicate deduplication, Meta challenge, inbound message & HMAC auth verified.");
    }

    // =========================================================================
    // Scenario J: Clients CRM Dashboard queries & strict tenant isolation
    // =========================================================================
    console.log("\n[Scenario J] Clients CRM dashboard data retrieval & tenant isolation...");
    {
      // 1. Dashboard query returns full relation tree
      const leads = await listLeadsForGym(gymA.id);
      assert.ok(leads.length >= 5, "Gym A must have all created leads");

      for (const lead of leads) {
        assert.ok(lead.id, "Lead must have valid ID");
        assert.ok(lead.customer, "Customer must be present");
        assert.ok(lead.customer.phoneE164, "Phone must be present");
        assert.ok(lead.status, "Lead status must be present");
        assert.ok(lead.calculatedPriority, "Priority must be present");
        assert.ok(lead.enquiryProgress, "Enquiry progress must be present");
      }

      // 2. Summary metrics aggregated accurately
      const metrics = await getClientsSummaryMetricsForGym(gymA.id);
      assert.ok(metrics.totalClients >= 5);
      assert.ok(metrics.trialBooked >= 1);
      assert.ok(metrics.converted >= 1);

      // 3. Strict tenant isolation: Gym B must see ZERO leads from Gym A
      const gymBLeads = await listLeadsForGym(gymB.id);
      assert.equal(gymBLeads.length, 0, "Gym B must not see any leads belonging to Gym A");

      const gymBMetrics = await getClientsSummaryMetricsForGym(gymB.id);
      assert.equal(gymBMetrics.totalClients, 0, "Gym B metrics must be 0");
      console.log("  ✓ Scenario J passed: Full relation pre-fetching, summary counters & strict tenant isolation verified.");
    }

    console.log("\n================================================================================");
    console.log("  [PASS] ALL PR8 END-TO-END SCENARIOS (A THROUGH J) PASSED SUCCESSFULLY!        ");
    console.log("================================================================================");
  } finally {
    console.log("\n-> Executing synthetic test data teardown...");
    await cleanupTestData();
    console.log("✓ Teardown complete. All test entities safely removed.");
  }
}

runTestSuite()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("\n❌ PR8 E2E Test Suite FAILED:", err);
    process.exit(1);
  });
