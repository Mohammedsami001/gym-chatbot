import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();

import { NextRequest } from "next/server";
import { prisma } from "../src/lib/prisma";
import {
  getGymBySlug,
  getLeadMetricsForGym,
  listLeadsForGym,
  extractFitnessGoal,
} from "../src/lib/gym-data";
import {
  setGlobalWhatsAppMockSender,
  encryptIntegrationToken,
  type WhatsAppOutboundPayload,
  type WhatsAppWebhookPayload,
  type WhatsAppInboundMessage,
} from "../src/lib/whatsapp";
import { POST } from "../src/app/api/webhook/whatsapp/route";
import { confirmTrialInDb } from "../src/lib/trial-mutations";
import { ensureDraftExistsForGym, publishQuestionnaireInDb } from "../src/lib/chatbot-config";

// Dedicated test constants
const TEST_SECRET = "phase6_audit_secret_0123456789";
const TEST_VERIFY_TOKEN = "phase6_verify_token_secure";

const TEST_PHONES = {
  journeyA: "+919999800001",
  journeyB: "+919999800002",
  journeyC: "+919999800003",
  journeyD: "+919999800004",
  journeyE_apex: "+919999800005",
  journeyE_pulse: "+919999800006",
  journeyE_urban: "+919999800007",
};

const PHONE_NUMBER_IDS = {
  apex: "test_phase6_phone_apex",
  pulse: "test_phase6_phone_pulse",
  urban: "test_phase6_phone_urban",
};

function createHmacSignature(body: string, secret = TEST_SECRET): string {
  const hash = crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex");
  return `sha256=${hash}`;
}

function buildMetaWebhookPayload(params: {
  phoneNumberId: string;
  senderPhone: string;
  messageId: string;
  text?: string;
  buttonReply?: { id: string; title: string };
  listReply?: { id: string; title: string };
  timestamp?: string;
}): WhatsAppWebhookPayload {
  const {
    phoneNumberId,
    senderPhone,
    messageId,
    text,
    buttonReply,
    listReply,
    timestamp = `${Math.floor(Date.now() / 1000)}`,
  } = params;

  let messageObj: WhatsAppInboundMessage;
  if (buttonReply) {
    messageObj = {
      from: senderPhone,
      id: messageId,
      timestamp,
      type: "interactive",
      interactive: {
        type: "button_reply",
        button_reply: buttonReply,
      },
    };
  } else if (listReply) {
    messageObj = {
      from: senderPhone,
      id: messageId,
      timestamp,
      type: "interactive",
      interactive: {
        type: "list_reply",
        list_reply: listReply,
      },
    };
  } else {
    messageObj = {
      from: senderPhone,
      id: messageId,
      timestamp,
      type: "text",
      text: { body: text || "Hi" },
    };
  }

  return {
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
              phone_number_id: phoneNumberId,
            },
            messages: [messageObj],
          },
        },
      ],
    },
  ],
};
}

async function dispatchWebhookPost(payload: WhatsAppWebhookPayload, secret = TEST_SECRET) {
  const bodyStr = JSON.stringify(payload);
  const req = new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
    method: "POST",
    body: bodyStr,
    headers: {
      "Content-Type": "application/json",
      "x-hub-signature-256": createHmacSignature(bodyStr, secret),
    },
  });
  return await POST(req);
}

async function cleanupTestRecords() {
  const allTestPhones = Object.values(TEST_PHONES);

  const testCustomers = await prisma.customer.findMany({
    where: {
      OR: [
        { phoneE164: { in: allTestPhones } },
        { phoneE164: { startsWith: "+9199998" } },
      ],
    },
    select: { id: true },
  });
  const customerIds = testCustomers.map((c) => c.id);

  if (customerIds.length > 0) {
    const sessions = await prisma.enquirySession.findMany({
      where: { customerId: { in: customerIds } },
      select: { id: true },
    });
    const sessionIds = sessions.map((s) => s.id);

    await prisma.activityEvent.deleteMany({
      where: {
        OR: [
          { customerId: { in: customerIds } },
          { sessionId: { in: sessionIds } },
        ],
      },
    });

    await prisma.recommendationSnapshot.deleteMany({
      where: { sessionId: { in: sessionIds } },
    });

    await prisma.answerHistory.deleteMany({
      where: { sessionId: { in: sessionIds } },
    });

    await prisma.trialRequest.deleteMany({
      where: {
        OR: [
          { customerId: { in: customerIds } },
          { enquirySessionId: { in: sessionIds } },
        ],
      },
    });

    await prisma.enquirySession.deleteMany({
      where: { id: { in: sessionIds } },
    });

    await prisma.lead.deleteMany({
      where: { customerId: { in: customerIds } },
    });

    await prisma.customer.deleteMany({
      where: { id: { in: customerIds } },
    });
  }

  // Delete test WhatsApp integration and message records
  await prisma.outboundWhatsAppMessage.deleteMany({
    where: {
      OR: [
        { recipientPhoneE164: { in: allTestPhones } },
        { id: { startsWith: "test_phase6_" } },
      ],
    },
  });

  await prisma.inboundWhatsAppMessage.deleteMany({
    where: {
      OR: [
        { senderPhoneE164: { in: allTestPhones } },
        { providerMessageId: { startsWith: "wa_p6_" } },
      ],
    },
  });

  await prisma.whatsAppIntegration.deleteMany({
    where: {
      phoneNumberId: { in: Object.values(PHONE_NUMBER_IDS) },
    },
  });
}

async function main() {
  console.log("==========================================================");
  console.log("   GymFlow Phase 6: End-to-End Customer Journeys Test     ");
  console.log("==========================================================");

  // Set test environment configuration
  process.env.WHATSAPP_APP_SECRET = TEST_SECRET;
  process.env.WHATSAPP_VERIFY_TOKEN = TEST_VERIFY_TOKEN;

  // 1. Resolve Gyms
  const apex = await getGymBySlug("apex-fitness");
  const pulse = await getGymBySlug("pulse-gym");
  const urban = await getGymBySlug("urban-strength");

  assert.ok(apex, "Apex Fitness must exist in DB");
  assert.ok(pulse, "Pulse Gym must exist in DB");
  assert.ok(urban, "Urban Strength must exist in DB");

  // Purge test records from previous runs
  await cleanupTestRecords();

  // Guarantee published questionnaire versions exist for all 3 gyms
  for (const g of [apex, pulse, urban]) {
    const pub = await prisma.questionnaireVersion.findFirst({
      where: { gymId: g.id, status: "PUBLISHED" },
    });
    if (!pub) {
      await ensureDraftExistsForGym(g.id, g.name);
      await publishQuestionnaireInDb({ gymId: g.id });
    }
  }

  // Record pristine demo counts
  const initialApexLeads = await prisma.lead.count({ where: { gymId: apex.id } });
  const initialPulseLeads = await prisma.lead.count({ where: { gymId: pulse.id } });
  const initialUrbanLeads = await prisma.lead.count({ where: { gymId: urban.id } });

  // Track dispatched mock requests
  const dispatchedRequests: Array<{ phoneNumberId: string; payload: WhatsAppOutboundPayload }> = [];
  setGlobalWhatsAppMockSender(async (phoneNumberId, payload) => {
    dispatchedRequests.push({ phoneNumberId, payload });
    return {
      messaging_product: "whatsapp",
      messages: [{ id: `wamid_p6_${Date.now()}_${Math.random().toString(36).substring(2, 6)}` }],
    };
  });

  try {
    // -------------------------------------------------------------------------
    // Setup Gym Integrations
    // -------------------------------------------------------------------------
    const apexIntegration = await prisma.whatsAppIntegration.create({
      data: {
        gymId: apex.id,
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        displayPhoneNumber: "+15551000001",
        encryptedToken: encryptIntegrationToken("test_token_apex"),
        isActive: true,
      },
    });

    await prisma.whatsAppIntegration.create({
      data: {
        gymId: pulse.id,
        phoneNumberId: PHONE_NUMBER_IDS.pulse,
        displayPhoneNumber: "+15551000002",
        encryptedToken: encryptIntegrationToken("test_token_pulse"),
        isActive: true,
      },
    });

    await prisma.whatsAppIntegration.create({
      data: {
        gymId: urban.id,
        phoneNumberId: PHONE_NUMBER_IDS.urban,
        displayPhoneNumber: "+15551000003",
        encryptedToken: encryptIntegrationToken("test_token_urban"),
        isActive: true,
      },
    });

    // =========================================================================
    // JOURNEY A: New Customer Complete Flow
    // =========================================================================
    console.log("\n[Journey A] New Customer: Inbound Message -> Questionnaire -> Recommendation -> Dashboard");
    dispatchedRequests.length = 0;

    // A.1 Greeting
    const jaGreeting = await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyA,
        messageId: "wa_p6_ja_001",
        text: "Hello! I want to join.",
      })
    );
    assert.equal(jaGreeting.status, 200);

    // Verify Customer & Lead created only once
    const customerA = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: apex.id, phoneE164: TEST_PHONES.journeyA } },
      include: { lead: true },
    });
    assert.ok(customerA, "Customer A must be created in Apex");
    assert.ok(customerA.lead, "Lead A must be created in Apex");
    assert.equal(customerA.lead.status, "NEW");
    assert.ok(dispatchedRequests.length > 0, "Welcome greeting & question 1 dispatched");

    // A.2 Answer Name (customer_name)
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyA,
        messageId: "wa_p6_ja_002",
        text: "Samantha Reed",
      })
    );

    // A.3 Answer Age (age)
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyA,
        messageId: "wa_p6_ja_003",
        text: "27",
      })
    );

    // A.4 Answer Gender (gender - button reply)
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyA,
        messageId: "wa_p6_ja_004",
        buttonReply: { id: "female", title: "Female" },
      })
    );

    // A.5 Answer Fitness Goal (primary_goal = 1: Weight loss)
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyA,
        messageId: "wa_p6_ja_005",
        text: "1",
      })
    );

    // A.6 Answer Conditional Goal Followup (goal_followup)
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyA,
        messageId: "wa_p6_ja_006",
        text: "Lose 5kg lean mass",
      })
    );

    // A.7 Answer Membership Preference (membership_preference = 4: Annual)
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyA,
        messageId: "wa_p6_ja_007",
        text: "4",
      })
    );

    // A.8 Answer Budget (budget = 2: 2000_to_4000)
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyA,
        messageId: "wa_p6_ja_008",
        text: "2",
      })
    );

    // A.9 Answer Joining Timeline (joining_timeline = 1: Immediately / Today)
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyA,
        messageId: "wa_p6_ja_009",
        text: "1",
      })
    );

    // A.10 Answer Trial Interest (trial_interest = 2: No thanks)
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyA,
        messageId: "wa_p6_ja_010",
        text: "2",
      })
    );

    // A.11 Answer Preferred Contact Time (preferred_contact_time = 1: Morning) - completes questionnaire!
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyA,
        messageId: "wa_p6_ja_011",
        text: "1",
      })
    );

    // Verify session completion and recommendation snapshot
    const completedSession = await prisma.enquirySession.findFirst({
      where: { customerId: customerA.id },
      include: { recommendations: true, answers: true },
    });
    assert.ok(completedSession, "Session must exist");
    assert.equal(completedSession.status, "COMPLETED");
    assert.ok(completedSession.recommendations.length > 0, "RecommendationSnapshot persisted");

    // Verify Dashboard Reflects Lead & Timeline
    const apexMetrics = await getLeadMetricsForGym(apex.id);
    assert.ok(apexMetrics.totalLeads > initialApexLeads, "Dashboard total leads incremented");

    const apexLeadsList = await listLeadsForGym(apex.id);
    const samanthaLead = apexLeadsList.find((l) => l.customerId === customerA.id);
    assert.ok(samanthaLead, "Samantha Reed lead appears on Apex dashboard");
    const goal = extractFitnessGoal(samanthaLead.enquirySessions[0]);
    assert.ok(goal && goal !== "Not provided", "Fitness goal extracted for lead");

    console.log("  ✓ Journey A verified: New customer successfully completed enquiry and appears on dashboard");

    // =========================================================================
    // JOURNEY B: Returning Customer Lifecycle
    // =========================================================================
    console.log("\n[Journey B] Returning Customer: Reopen Closed Lead & Session Versioning");

    // Create a returning customer with a previously LOST lead
    const customerB = await prisma.customer.create({
      data: {
        gymId: apex.id,
        phoneE164: TEST_PHONES.journeyB,
        name: "Marcus Brody",
      },
    });

    const leadB = await prisma.lead.create({
      data: {
        gymId: apex.id,
        customerId: customerB.id,
        status: "LOST",
        closedAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), // 7 days ago
      },
    });

    // Old completed session
    await prisma.enquirySession.create({
      data: {
        gymId: apex.id,
        customerId: customerB.id,
        leadId: leadB.id,
        status: "COMPLETED",
        completedAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      },
    });

    // Marcus sends START OVER to start a fresh enquiry
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyB,
        messageId: "wa_p6_jb_001",
        text: "START OVER",
      })
    );

    // Verify:
    // 1. Same customer and primary lead reused
    const updatedLeadB = await prisma.lead.findUniqueOrThrow({ where: { id: leadB.id } });
    assert.equal(updatedLeadB.status, "NEW", "Lead status must be reopened to NEW");
    assert.equal(updatedLeadB.closedAt, null, "closedAt must be cleared on reopen");

    // 2. LEAD_REOPENED event recorded in timeline
    const reopenEvent = await prisma.activityEvent.findFirst({
      where: { leadId: leadB.id, type: "LEAD_REOPENED" },
    });
    assert.ok(reopenEvent, "LEAD_REOPENED activity event must be recorded in timeline");

    // 3. New ACTIVE session created
    const activeSessionB = await prisma.enquirySession.findFirst({
      where: { customerId: customerB.id, status: "ACTIVE" },
    });
    assert.ok(activeSessionB, "Fresh ACTIVE session created for returning customer");

    console.log("  ✓ Journey B verified: Returning customer reused existing lead, reopened LOST status to NEW with audit timeline event");

    // =========================================================================
    // JOURNEY C: Trial Request Booking & Staff Confirmation
    // =========================================================================
    console.log("\n[Journey C] Free Trial Request: Booking -> Dashboard -> Staff Confirmation");

    // Customer C sends TRIAL command
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyC,
        messageId: "wa_p6_jc_001",
        text: "Hi",
      })
    );

    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyC,
        messageId: "wa_p6_jc_002",
        text: "TRIAL",
      })
    );

    const customerC = await prisma.customer.findUniqueOrThrow({
      where: { gymId_phoneE164: { gymId: apex.id, phoneE164: TEST_PHONES.journeyC } },
      include: { lead: true, trialRequests: true },
    });

    // 1. Trial request is created in PENDING status
    assert.ok(customerC.trialRequests.length > 0, "TrialRequest created in database");
    const trialC = customerC.trialRequests[0];
    assert.equal(trialC.status, "PENDING", "Trial request must start as PENDING, NOT confirmed");

    // 2. Lead status updated to TRIAL_BOOKED
    assert.equal(customerC.lead?.status, "TRIAL_BOOKED");

    // 3. Staff performs staff confirmation via server action
    const confirmResult = await confirmTrialInDb({
      trialId: trialC.id,
      gymId: apex.id,
      staffConfirmedAvailability: true,
      notes: "Slot confirmed with trainer",
    });
    assert.equal(confirmResult.success, true);

    const confirmedTrial = await prisma.trialRequest.findUniqueOrThrow({ where: { id: trialC.id } });
    assert.equal(confirmedTrial.status, "CONFIRMED", "Trial transitioned to CONFIRMED only after staff action");

    // 4. Audit activity event exists
    const trialEvent = await prisma.activityEvent.findFirst({
      where: { trialRequestId: trialC.id, type: "TRIAL_CONFIRMED" },
    });
    assert.ok(trialEvent, "TRIAL_CONFIRMED event logged with staff availability check");

    console.log("  ✓ Journey C verified: Trial request created as PENDING and confirmed only via staff authorization");

    // =========================================================================
    // JOURNEY D: Duplicate & Out-of-Order Events Hardening
    // =========================================================================
    console.log("\n[Journey D] Idempotency & State Machine Hardening: Repeated and Out-of-Order Webhooks");

    // D.1 Send initial message
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.apex,
        senderPhone: TEST_PHONES.journeyD,
        messageId: "wa_p6_jd_001",
        text: "Hello Journey D",
      })
    );

    const customerD = await prisma.customer.findUniqueOrThrow({
      where: { gymId_phoneE164: { gymId: apex.id, phoneE164: TEST_PHONES.journeyD } },
    });

    const answersBeforeReplay = await prisma.answerHistory.count({
      where: { session: { customerId: customerD.id } },
    });

    // Deliver exact same provider message ID 3 times
    for (let r = 0; r < 3; r++) {
      const replayRes = await dispatchWebhookPost(
        buildMetaWebhookPayload({
          phoneNumberId: PHONE_NUMBER_IDS.apex,
          senderPhone: TEST_PHONES.journeyD,
          messageId: "wa_p6_jd_001",
          text: "Hello Journey D",
        })
      );
      assert.equal(replayRes.status, 200);
    }

    const answersAfterReplay = await prisma.answerHistory.count({
      where: { session: { customerId: customerD.id } },
    });
    assert.equal(answersBeforeReplay, answersAfterReplay, "Duplicate deliveries must produce 0 duplicate DB writes");

    // D.2 State Machine Hardening: Out-of-Order Delivery Status Receipts
    // Create an outbound record in SENT status
    const testOutbound = await prisma.outboundWhatsAppMessage.create({
      data: {
        gymId: apex.id,
        integrationId: apexIntegration.id,
        recipientPhoneE164: TEST_PHONES.journeyD,
        idempotencyKey: "test_p6_outbound_status_001",
        providerMessageId: "wamid_status_hardening_001",
        content: { text: "Testing delivery status monotonic transition" },
        status: "SENT",
        attempts: 1,
      },
    });

    // Status receipt arrives: READ
    const readWebhook: WhatsAppWebhookPayload = {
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
                  phone_number_id: PHONE_NUMBER_IDS.apex,
                },
                statuses: [
                  {
                    id: "wamid_status_hardening_001",
                    status: "read",
                    timestamp: `${Math.floor(Date.now() / 1000)}`,
                    recipient_id: TEST_PHONES.journeyD,
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    await dispatchWebhookPost(readWebhook);

    const recordAfterRead = await prisma.outboundWhatsAppMessage.findUniqueOrThrow({
      where: { id: testOutbound.id },
    });
    assert.equal(recordAfterRead.status, "READ");

    // Delayed status receipt arrives out-of-order: DELIVERED
    const delayedDeliveredWebhook: WhatsAppWebhookPayload = {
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
                  phone_number_id: PHONE_NUMBER_IDS.apex,
                },
                statuses: [
                  {
                    id: "wamid_status_hardening_001",
                    status: "delivered",
                    timestamp: `${Math.floor(Date.now() / 1000) - 10}`,
                    recipient_id: TEST_PHONES.journeyD,
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    await dispatchWebhookPost(delayedDeliveredWebhook);

    const recordAfterDelayed = await prisma.outboundWhatsAppMessage.findUniqueOrThrow({
      where: { id: testOutbound.id },
    });
    // Status MUST NOT be regressed back to DELIVERED
    assert.equal(recordAfterDelayed.status, "READ", "State machine hardening: READ status was NOT downgraded to DELIVERED");

    console.log("  ✓ Journey D verified: Duplicate webhook payloads deduplicated; out-of-order delivery receipts safely handled without status regression");

    // =========================================================================
    // JOURNEY E: Multi-Tenant Complete Isolation (Apex, Pulse, Urban Strength)
    // =========================================================================
    console.log("\n[Journey E] Multi-Tenant Strict Isolation across 3 Gyms");

    // E.1 Send message to Pulse Gym
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.pulse,
        senderPhone: TEST_PHONES.journeyE_pulse,
        messageId: "wa_p6_pulse_001",
        text: "Pulse Gym enquiry",
      })
    );

    // E.2 Send message to Urban Strength
    await dispatchWebhookPost(
      buildMetaWebhookPayload({
        phoneNumberId: PHONE_NUMBER_IDS.urban,
        senderPhone: TEST_PHONES.journeyE_urban,
        messageId: "wa_p6_urban_001",
        text: "Urban Strength enquiry",
      })
    );

    // Verify Pulse customer is strictly isolated
    const customerPulse = await prisma.customer.findFirst({
      where: { phoneE164: TEST_PHONES.journeyE_pulse },
    });
    assert.ok(customerPulse);
    assert.equal(customerPulse.gymId, pulse.id);

    // Attempt cross-gym read: Apex cannot see Pulse customer
    const crossGymCheck = await prisma.customer.findFirst({
      where: { gymId: apex.id, phoneE164: TEST_PHONES.journeyE_pulse },
    });
    assert.equal(crossGymCheck, null, "Apex Fitness must not have access to Pulse Gym customer");

    // Verify Urban Strength customer is strictly isolated
    const customerUrban = await prisma.customer.findFirst({
      where: { phoneE164: TEST_PHONES.journeyE_urban },
    });
    assert.ok(customerUrban);
    assert.equal(customerUrban.gymId, urban.id);

    // Verify cross-gym plan scoping
    const pulsePlans = await prisma.membershipPlan.findMany({ where: { gymId: pulse.id } });
    const urbanPlans = await prisma.membershipPlan.findMany({ where: { gymId: urban.id } });
    assert.ok(pulsePlans.every((p) => p.gymId === pulse.id));
    assert.ok(urbanPlans.every((p) => p.gymId === urban.id));

    console.log("  ✓ Journey E verified: Complete tenant isolation maintained across Apex Fitness, Pulse Gym, and Urban Strength");

    console.log("\n==========================================================");
    console.log("   ALL PHASE 6 CUSTOMER JOURNEYS COMPLETED SUCCESSFULLY!  ");
    console.log("==========================================================");
  } finally {
    // Teardown test records and restore mock
    setGlobalWhatsAppMockSender(null);
    await cleanupTestRecords();

    // Verify pristine demo data preservation
    const finalApexLeads = await prisma.lead.count({ where: { gymId: apex.id } });
    const finalPulseLeads = await prisma.lead.count({ where: { gymId: pulse.id } });
    const finalUrbanLeads = await prisma.lead.count({ where: { gymId: urban.id } });

    assert.equal(finalApexLeads, initialApexLeads, "Demo leads count for Apex Fitness must be preserved");
    assert.equal(finalPulseLeads, initialPulseLeads, "Demo leads count for Pulse Gym must be preserved");
    assert.equal(finalUrbanLeads, initialUrbanLeads, "Demo leads count for Urban Strength must be preserved");

    console.log("  ✓ Demo data preservation verified across all 3 gyms.");
  }
}

main()
  .catch((err) => {
    console.error("Test execution failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
