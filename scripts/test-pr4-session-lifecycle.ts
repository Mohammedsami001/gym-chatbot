import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { ensureSafeTestDatabase, validateSyntheticTestPhones } from "./test-db-safety";

// Verify test database safety BEFORE importing Prisma client
ensureSafeTestDatabase();

const TEST_GYM_SLUG = "pr4-session-lifecycle-test-gym";
const TEST_BOTSAILOR_SECRET = "pr4_botsailor_test_secret_2026";
const TEST_CRON_SECRET = "pr4_cron_test_secret_2026";
const TEST_WHATSAPP_APP_SECRET = "pr4_whatsapp_app_secret_2026";

process.env.BOTSAILOR_WEBHOOK_SECRET_PR4_SESSION_LIFECYCLE_TEST_GYM = TEST_BOTSAILOR_SECRET;
process.env.BOTSAILOR_AUTHORIZED_GYMS = [process.env.BOTSAILOR_AUTHORIZED_GYMS || "", TEST_GYM_SLUG]
  .filter(Boolean)
  .join(",");
process.env.CRON_SECRET ||= TEST_CRON_SECRET;
process.env.WHATSAPP_APP_SECRET ||= TEST_WHATSAPP_APP_SECRET;

import { prisma } from "../src/lib/prisma";
import { POST as botsailorPost } from "../src/app/api/webhook/botsailor/route";
import { POST as whatsappPost } from "../src/app/api/webhook/whatsapp/route";
import { GET as cronAbandonGet } from "../src/app/api/cron/abandon-sessions/route";
import { abandonInactiveSessions } from "../src/service/sessions/abandonment";
import { processInboundMessage } from "../src/lib/conversation/engine";
import { updateSessionCurrentQuestion } from "../src/lib/conversation/session-manager";
import {
  extractFitnessGoal,
  findLeadForGym,
  getDashboardOverviewData,
  listLeadsForGym,
} from "../src/lib/gym-data";
import { getInitialQuestionnaireConfig } from "../src/lib/chatbot-schema";

const P_SC1_BS = "+919876507001";
const P_SC1_META = "+919876507002";
const P_SC2 = "+919876507003";
const P_SC3 = "+919876507004";
const P_SC4_5_6 = "+919876507005";
const P_SC5_META = "+919876507006";
const P_SC7_8_9 = "+919876507007";
const P_SC7_META = "+919876507008";
const P_SC10_NEW = "+919876507009";
const P_SC10_ACT = "+919876507010";
const P_SC11_NEW = "+919876507011";
const P_SC11_ACT = "+919876507012";
const P_SC12_UNK = "+919876507013";
const P_SC12_RETRY = "+919876507014";
const P_SC13 = "+919876507015";
const P_SC15 = "+919876507016";
const P_SC16_BS = "+919876507017";
const P_SC16_META = "+919876507018";
const P_SC17_RACE = "+919876507019";

const ALL_TEST_PHONES = [
  P_SC1_BS,
  P_SC1_META,
  P_SC2,
  P_SC3,
  P_SC4_5_6,
  P_SC5_META,
  P_SC7_8_9,
  P_SC7_META,
  P_SC10_NEW,
  P_SC10_ACT,
  P_SC11_NEW,
  P_SC11_ACT,
  P_SC12_UNK,
  P_SC12_RETRY,
  P_SC13,
  P_SC15,
  P_SC16_BS,
  P_SC16_META,
  P_SC17_RACE,
];

function makeBotSailorReq(payload: Record<string, unknown>, query = ""): NextRequest {
  const url = `http://localhost:3000/api/webhook/botsailor?gym=${TEST_GYM_SLUG}${query ? `&${query}` : ""}`;
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-BotSailor-Secret": TEST_BOTSAILOR_SECRET,
    },
    body: JSON.stringify(payload),
  });
}

function makeCronReq(secret: string | null): NextRequest {
  const headers: Record<string, string> = {};
  if (secret !== null) {
    headers["Authorization"] = `Bearer ${secret}`;
  }
  return new NextRequest("http://localhost:3000/api/cron/abandon-sessions", {
    method: "GET",
    headers,
  });
}

function signMetaPayload(rawBody: string): string {
  const appSecret = process.env.WHATSAPP_APP_SECRET || TEST_WHATSAPP_APP_SECRET;
  return "sha256=" + crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
}

async function cleanupTestGym(gymId: string | null) {
  validateSyntheticTestPhones(ALL_TEST_PHONES);
  if (!gymId) {
    const found = await prisma.gym.findUnique({
      where: { slug: TEST_GYM_SLUG },
      select: { id: true },
    });
    gymId = found?.id ?? null;
  }
  if (!gymId) return;

  await prisma.activityEvent.deleteMany({ where: { gymId } });
  await prisma.trialRequest.deleteMany({ where: { gymId } });
  await prisma.outboundWhatsAppMessage.deleteMany({ where: { gymId } });
  await prisma.inboundWhatsAppMessage.deleteMany({ where: { gymId } });
  await prisma.enquirySession.deleteMany({ where: { gymId } });
  await prisma.followUp.deleteMany({ where: { gymId } });
  await prisma.webhookEvent.deleteMany({ where: { gymId } });
  await prisma.lead.deleteMany({ where: { gymId } });
  await prisma.customer.deleteMany({ where: { gymId } });
  await prisma.whatsAppIntegration.deleteMany({ where: { gymId } });
  await prisma.membershipPlan.deleteMany({ where: { gymId } });
  await prisma.questionnaireVersion.deleteMany({ where: { gymId } });
  await prisma.gym.delete({ where: { id: gymId } });
}

async function main() {
  console.log("=== PR4: Enquiry Session Lifecycle Comprehensive Integration Suite ===\n");
  validateSyntheticTestPhones(ALL_TEST_PHONES);

  await cleanupTestGym(null);

  const testGym = await prisma.gym.create({
    data: {
      name: "PR4 Lifecycle Test Gym",
      slug: TEST_GYM_SLUG,
      status: "ACTIVE",
    },
  });

  try {
    await prisma.questionnaireVersion.create({
      data: {
        gymId: testGym.id,
        version: 1,
        status: "PUBLISHED",
        publishedAt: new Date(),
        config: getInitialQuestionnaireConfig() as never,
      },
    });

    await prisma.membershipPlan.create({
      data: {
        gymId: testGym.id,
        name: "Annual Transformation",
        price: 12000,
        durationDays: 365,
        durationLabel: "Annual",
        benefits: ["Personal trainer check-in", "Unlimited gym floor"],
        isActive: true,
      },
    });

    const integration = await prisma.whatsAppIntegration.create({
      data: {
        gymId: testGym.id,
        phoneNumberId: `pr4_phone_id_${testGym.id}`,
        displayPhoneNumber: "+919876500000",
        isActive: true,
      },
    });

    const cronSecret = process.env.CRON_SECRET || TEST_CRON_SECRET;

    // -----------------------------------------------------------------------
    // Scenario 1: New customer sends "Hi" -> Customer + Lead + ACTIVE session
    // -----------------------------------------------------------------------
    console.log(
      "1. Scenario 1: First customer greeting creates Customer, Lead & ACTIVE session..."
    );
    const res1Bs = await botsailorPost(
      makeBotSailorReq({ phone: P_SC1_BS, message: "Hi", event_id: "evt_sc1_1" })
    );
    assert.equal(res1Bs.status, 200);
    const json1Bs = await res1Bs.json();
    assert.equal(json1Bs.status, "success");
    assert.equal(json1Bs.sessionStatus, "ACTIVE");
    assert.equal(json1Bs.isNewSession, true);

    const cust1Bs = await prisma.customer.findUniqueOrThrow({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: P_SC1_BS } },
      include: { lead: true, enquirySessions: true, activities: true },
    });
    assert(cust1Bs.lead, "Permanent Lead must be created");
    assert.equal(cust1Bs.enquirySessions.length, 1);
    assert.equal(cust1Bs.enquirySessions[0].status, "ACTIVE");
    assert(cust1Bs.enquirySessions[0].lastCustomerActivityAt, "lastCustomerActivityAt populated");
    assert.ok(
      cust1Bs.activities.some((a) => a.sessionId === cust1Bs.enquirySessions[0].id),
      "ActivityEvent linked to session"
    );

    const res1Meta = await processInboundMessage({
      gymId: testGym.id,
      fromPhone: P_SC1_META,
      text: "Hi",
      providerMessageId: "wamid_sc1_meta_1",
      integrationId: integration.id,
    });
    assert.equal(res1Meta.sessionStatus, "ACTIVE");
    const sess1Meta = await prisma.enquirySession.findUniqueOrThrow({
      where: { id: res1Meta.sessionId },
    });
    assert.equal(sess1Meta.status, "ACTIVE");
    console.log("  ✓ Scenario 1 passed.");

    // -----------------------------------------------------------------------
    // Scenario 2: Active session continuity & lastCustomerActivityAt update
    // -----------------------------------------------------------------------
    console.log("2. Scenario 2: Active session continuity extends lastCustomerActivityAt...");
    await botsailorPost(makeBotSailorReq({ phone: P_SC2, message: "Hi" }));
    const cust2Before = await prisma.customer.findUniqueOrThrow({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: P_SC2 } },
      include: { enquirySessions: true },
    });
    const sc2SessionId = cust2Before.enquirySessions[0].id;
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await prisma.enquirySession.update({
      where: { id: sc2SessionId },
      data: { lastCustomerActivityAt: twoHoursAgo },
    });

    await botsailorPost(
      makeBotSailorReq({ phone: P_SC2, button_text: "Membership plans", button_payload: "plans" })
    );
    const cust2After = await prisma.customer.findUniqueOrThrow({
      where: { id: cust2Before.id },
      include: { enquirySessions: true },
    });
    assert.equal(cust2After.enquirySessions.length, 1, "Same ACTIVE session reused");
    assert.equal(cust2After.enquirySessions[0].id, sc2SessionId);
    assert.ok(
      cust2After.enquirySessions[0].lastCustomerActivityAt.getTime() > twoHoursAgo.getTime(),
      "lastCustomerActivityAt advanced on genuine customer interaction"
    );
    console.log("  ✓ Scenario 2 passed.");

    // -----------------------------------------------------------------------
    // Scenario 3: Inactive < 24h (23h 59m) remains ACTIVE across cron sweep
    // -----------------------------------------------------------------------
    console.log("3. Scenario 3: Inactive < 24h stays ACTIVE after cron...");
    await botsailorPost(makeBotSailorReq({ phone: P_SC3, message: "Hi" }));
    const sc3Sess = await prisma.enquirySession.findFirstOrThrow({
      where: { customer: { gymId: testGym.id, phoneE164: P_SC3 } },
    });
    const under24h = new Date(Date.now() - (24 * 60 - 1) * 60 * 1000);
    await prisma.enquirySession.update({
      where: { id: sc3Sess.id },
      data: { lastCustomerActivityAt: under24h },
    });

    const cronRes3 = await cronAbandonGet(makeCronReq(cronSecret));
    assert.equal(cronRes3.status, 200);

    const sc3SessAfter = await prisma.enquirySession.findUniqueOrThrow({
      where: { id: sc3Sess.id },
    });
    assert.equal(sc3SessAfter.status, "ACTIVE", "Session < 24h must remain ACTIVE");
    assert.equal(sc3SessAfter.abandonedAt, null);
    console.log("  ✓ Scenario 3 passed.");

    // -----------------------------------------------------------------------
    // Scenario 4: Inactive >= 24h -> ABANDONED cleanly, preserving Lead/History
    // -----------------------------------------------------------------------
    console.log(
      "4. Scenario 4: Inactive >= 24h transitions to ABANDONED without mutating Lead or answers..."
    );
    await botsailorPost(makeBotSailorReq({ phone: P_SC4_5_6, message: "Hi" }));
    await botsailorPost(makeBotSailorReq({ phone: P_SC4_5_6, message: "Weight Loss" }));
    await botsailorPost(makeBotSailorReq({ phone: P_SC4_5_6, message: "26" }));
    await botsailorPost(makeBotSailorReq({ phone: P_SC4_5_6, button_text: "Membership plans" }));

    const cust4 = await prisma.customer.findUniqueOrThrow({
      where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: P_SC4_5_6 } },
      include: { lead: true, enquirySessions: { include: { answers: true } } },
    });
    const s1 = cust4.enquirySessions[0];
    assert.equal(cust4.lead!.status, "INTERESTED");
    const over24h = new Date(Date.now() - (24 * 60 + 10) * 60 * 1000);
    await prisma.enquirySession.update({
      where: { id: s1.id },
      data: { lastCustomerActivityAt: over24h },
    });

    const cronRes4 = await cronAbandonGet(makeCronReq(cronSecret));
    assert.equal(cronRes4.status, 200);
    const cronJson4 = await cronRes4.json();
    assert.equal(cronJson4.success, true);
    assert.ok(cronJson4.abandonedCount >= 1);

    const s1After = await prisma.enquirySession.findUniqueOrThrow({
      where: { id: s1.id },
      include: { answers: true, lead: true },
    });
    assert.equal(s1After.status, "ABANDONED");
    assert.ok(s1After.abandonedAt, "abandonedAt populated");
    assert.equal(
      s1After.lastCustomerActivityAt.getTime(),
      over24h.getTime(),
      "Abandoning must NOT overwrite lastCustomerActivityAt"
    );
    assert.equal(s1After.lead.status, "INTERESTED", "Lead MUST NOT be marked LOST");
    assert.ok(s1After.answers.length >= 2, "Historical answers preserved verbatim");
    const abandonEvt = await prisma.activityEvent.findFirst({
      where: { sessionId: s1.id, type: "ENQUIRY_SESSION_ABANDONED" },
    });
    assert.ok(abandonEvt, "ENQUIRY_SESSION_ABANDONED event recorded");
    console.log("  ✓ Scenario 4 passed.");

    // -----------------------------------------------------------------------
    // Scenario 5 & 6: Returning customer after ABANDONED (BotSailor + Meta) & fresh answers
    // -----------------------------------------------------------------------
    console.log(
      "5 & 6. Returning customer starts new ACTIVE session, reuses Customer/Lead, isolates answers..."
    );
    const res5 = await botsailorPost(
      makeBotSailorReq({
        phone: P_SC4_5_6,
        message: "Hi",
        subscriber: { custom_fields: { fitness_goal: "Strength", age: 20 } },
      })
    );
    assert.equal(res5.status, 200);
    const json5 = await res5.json();
    assert.equal(json5.sessionStatus, "ACTIVE");
    assert.equal(json5.isNewSession, true);
    assert.equal(json5.restartedAfterAbandonment, true);
    assert.equal(
      json5.answersCount,
      0,
      "Stale subscriber.custom_fields must NOT write answers to new session"
    );

    await botsailorPost(makeBotSailorReq({ phone: P_SC4_5_6, message: "Cardio" }));
    await botsailorPost(makeBotSailorReq({ phone: P_SC4_5_6, message: "29" }));

    const cust5After = await prisma.customer.findUniqueOrThrow({
      where: { id: cust4.id },
      include: {
        lead: true,
        enquirySessions: { orderBy: { startedAt: "asc" }, include: { answers: true } },
      },
    });
    assert.equal(cust5After.lead!.id, cust4.lead!.id, "Same permanent Lead reused");
    assert.equal(cust5After.enquirySessions.length, 2, "Old ABANDONED + new ACTIVE session exist");
    assert.equal(cust5After.enquirySessions[0].status, "ABANDONED");
    assert.equal(cust5After.enquirySessions[1].status, "ACTIVE");
    assert.equal(extractFitnessGoal(cust5After.enquirySessions[0]), "Weight Loss");
    assert.equal(extractFitnessGoal(cust5After.enquirySessions[1]), "Cardio");

    // Meta WhatsApp returning customer restarts welcome + Q1 cleanly
    const metaStart = await processInboundMessage({
      gymId: testGym.id,
      fromPhone: P_SC5_META,
      text: "Hi",
      providerMessageId: "wamid_sc5_meta_1",
      integrationId: integration.id,
    });
    await processInboundMessage({
      gymId: testGym.id,
      fromPhone: P_SC5_META,
      text: "Alice Wonder",
      providerMessageId: "wamid_sc5_meta_2",
      integrationId: integration.id,
    });
    await prisma.enquirySession.update({
      where: { id: metaStart.sessionId },
      data: { lastCustomerActivityAt: over24h },
    });
    const metaReturn = await processInboundMessage({
      gymId: testGym.id,
      fromPhone: P_SC5_META,
      text: "Hi",
      providerMessageId: "wamid_sc5_meta_3",
      integrationId: integration.id,
    });
    assert.notEqual(metaReturn.sessionId, metaStart.sessionId);
    assert.equal(metaReturn.sessionStatus, "ACTIVE");
    assert.equal(
      metaReturn.currentQuestionKey,
      "customer_name",
      "Meta engine restarts welcome + Q1"
    );
    const oldMetaSession = await prisma.enquirySession.findUniqueOrThrow({
      where: { id: metaStart.sessionId },
      include: { answers: true },
    });
    assert.equal(oldMetaSession.status, "ABANDONED");
    assert.equal(oldMetaSession.answers[0]?.value, "Alice Wonder");
    console.log("  ✓ Scenarios 5 & 6 passed.");

    // -----------------------------------------------------------------------
    // Scenario 7, 8 & 9: Genuine completion vs casual button/greeting & conversion separation
    // -----------------------------------------------------------------------
    console.log(
      "7, 8 & 9. Completion boundary, casual interactions stay ACTIVE & Lead conversion decoupling..."
    );
    await botsailorPost(makeBotSailorReq({ phone: P_SC7_8_9, message: "Hi" }));
    const res8Btn = await botsailorPost(
      makeBotSailorReq({ phone: P_SC7_8_9, button_text: "View Plans", button_payload: "plans" })
    );
    assert.equal((await res8Btn.json()).sessionStatus, "ACTIVE");

    const res7Done = await botsailorPost(
      makeBotSailorReq({
        phone: P_SC7_8_9,
        event: "form_submission",
        action: "completed",
        answers: { customer_name: "Kiran Rao", primary_goal: "Strength", age: 30 },
      })
    );
    const json7Done = await res7Done.json();
    assert.equal(json7Done.sessionStatus, "COMPLETED");
    assert.notEqual(json7Done.leadStatus, "CONVERTED", "Session completion must not convert Lead");

    await prisma.lead.update({
      where: { id: json7Done.leadId },
      data: { status: "CONVERTED", convertedAt: new Date() },
    });
    const cust7Check = await prisma.enquirySession.findUniqueOrThrow({
      where: { id: json7Done.sessionId },
      include: { answers: true },
    });
    assert.equal(cust7Check.status, "COMPLETED");
    assert.ok(cust7Check.answers.length >= 3);

    // Also test Meta non-completion on PLANS/BACK vs completion
    const meta7Start = await processInboundMessage({
      gymId: testGym.id,
      fromPhone: P_SC7_META,
      text: "Hi",
      providerMessageId: "wamid_sc7_meta_1",
      integrationId: integration.id,
    });
    const meta7Plans = await processInboundMessage({
      gymId: testGym.id,
      fromPhone: P_SC7_META,
      text: "PLANS",
      providerMessageId: "wamid_sc7_meta_2",
      integrationId: integration.id,
    });
    assert.equal(meta7Plans.sessionStatus, "ACTIVE");
    assert.equal(meta7Plans.isCompleted, false);
    assert.equal(meta7Plans.sessionId, meta7Start.sessionId);
    console.log("  ✓ Scenarios 7, 8 & 9 passed.");

    // -----------------------------------------------------------------------
    // Scenario 10, 11 & 12: Outgoing bot, receipts, UNKNOWN & webhook retries
    // -----------------------------------------------------------------------
    console.log(
      "10, 11 & 12. Outbound bot echoes, delivery/read receipts, UNKNOWN, and retries..."
    );
    const frozenTime = new Date(Date.now() - 3 * 60 * 60 * 1000);

    // Outgoing bot on brand new phone -> zero session
    const outBotNew = await botsailorPost(
      makeBotSailorReq({
        phone: P_SC10_NEW,
        event: "message_sent",
        from_me: true,
        direction: "outbound",
        message: "Welcome to GymFlow!",
      })
    );
    assert.equal((await outBotNew.json()).status, "skipped");
    assert.equal(
      await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: P_SC10_NEW } },
      }),
      null
    );

    // Outgoing bot on existing ACTIVE session -> does not advance timer
    await botsailorPost(makeBotSailorReq({ phone: P_SC10_ACT, message: "Hi" }));
    const sc10Sess = await prisma.enquirySession.findFirstOrThrow({
      where: { customer: { gymId: testGym.id, phoneE164: P_SC10_ACT } },
    });
    await prisma.enquirySession.update({
      where: { id: sc10Sess.id },
      data: { lastCustomerActivityAt: frozenTime },
    });
    await botsailorPost(
      makeBotSailorReq({ phone: P_SC10_ACT, sender_type: "bot", message: "Choose a plan" })
    );
    const sc10After = await prisma.enquirySession.findUniqueOrThrow({ where: { id: sc10Sess.id } });
    assert.equal(sc10After.lastCustomerActivityAt.getTime(), frozenTime.getTime());

    // Delivery / Read receipts (BotSailor + Meta statuses)
    const dlrNew = await botsailorPost(
      makeBotSailorReq({ phone: P_SC11_NEW, event: "message_status", status: "delivered" })
    );
    assert.equal((await dlrNew.json()).status, "skipped");
    assert.equal(
      await prisma.customer.findUnique({
        where: { gymId_phoneE164: { gymId: testGym.id, phoneE164: P_SC11_NEW } },
      }),
      null
    );

    await botsailorPost(makeBotSailorReq({ phone: P_SC11_ACT, message: "Hi" }));
    const sc11Sess = await prisma.enquirySession.findFirstOrThrow({
      where: { customer: { gymId: testGym.id, phoneE164: P_SC11_ACT } },
    });
    await prisma.enquirySession.update({
      where: { id: sc11Sess.id },
      data: { lastCustomerActivityAt: frozenTime },
    });
    await botsailorPost(
      makeBotSailorReq({ phone: P_SC11_ACT, status: "read", message: "Please reply" })
    );
    const metaStatusBody = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba_1",
          changes: [
            {
              field: "messages",
              value: {
                metadata: { phone_number_id: integration.phoneNumberId },
                statuses: [
                  {
                    id: "wamid_out_sc11",
                    status: "read",
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    recipient_id: P_SC11_ACT.slice(1),
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    await whatsappPost(
      new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Hub-Signature-256": signMetaPayload(metaStatusBody),
        },
        body: metaStatusBody,
      })
    );
    const sc11After = await prisma.enquirySession.findUniqueOrThrow({ where: { id: sc11Sess.id } });
    assert.equal(sc11After.lastCustomerActivityAt.getTime(), frozenTime.getTime());

    // UNKNOWN payload & duplicate eventId retry
    const unkRes = await botsailorPost(
      makeBotSailorReq({ phone: P_SC12_UNK, custom_fields: { noise: "abc" } })
    );
    assert.equal((await unkRes.json()).status, "skipped");
    assert.equal(
      await prisma.enquirySession.count({
        where: { customer: { gymId: testGym.id, phoneE164: P_SC12_UNK } },
      }),
      0
    );

    await botsailorPost(
      makeBotSailorReq({ phone: P_SC12_RETRY, message: "Hi", event_id: "evt_retry_unique_12" })
    );
    const sc12Sess = await prisma.enquirySession.findFirstOrThrow({
      where: { customer: { gymId: testGym.id, phoneE164: P_SC12_RETRY } },
    });
    await prisma.enquirySession.update({
      where: { id: sc12Sess.id },
      data: { lastCustomerActivityAt: frozenTime },
    });
    const retryRes = await botsailorPost(
      makeBotSailorReq({ phone: P_SC12_RETRY, message: "Hi", event_id: "evt_retry_unique_12" })
    );
    assert.equal((await retryRes.json()).status, "skipped");
    const sc12After = await prisma.enquirySession.findUniqueOrThrow({ where: { id: sc12Sess.id } });
    assert.equal(sc12After.lastCustomerActivityAt.getTime(), frozenTime.getTime());
    console.log("  ✓ Scenarios 10, 11 & 12 passed.");

    // -----------------------------------------------------------------------
    // Scenario 13: Dashboard reads & staff-only actions keep inactivity timer intact
    // -----------------------------------------------------------------------
    console.log(
      "13. Scenario 13: Dashboard visits & staff actions leave lastCustomerActivityAt intact..."
    );
    const sc13Res = await botsailorPost(makeBotSailorReq({ phone: P_SC13, message: "Hi" }));
    const sc13Json = await sc13Res.json();
    const sc13Sess = await prisma.enquirySession.findUniqueOrThrow({
      where: { id: sc13Json.sessionId },
    });
    await prisma.enquirySession.update({
      where: { id: sc13Sess.id },
      data: { lastCustomerActivityAt: frozenTime },
    });

    await listLeadsForGym(testGym.id);
    await findLeadForGym(testGym.id, sc13Json.leadId);
    await getDashboardOverviewData(testGym.id);
    await updateSessionCurrentQuestion(sc13Sess.id, "customer_name");
    await prisma.lead.update({
      where: { id: sc13Json.leadId },
      data: { priorityOverride: "HIGH" },
    });

    const sc13After = await prisma.enquirySession.findUniqueOrThrow({ where: { id: sc13Sess.id } });
    assert.equal(sc13After.lastCustomerActivityAt.getTime(), frozenTime.getTime());
    console.log("  ✓ Scenario 13 passed.");

    // -----------------------------------------------------------------------
    // Scenario 14: Cron auth enforcement + idempotent repeat runs
    // -----------------------------------------------------------------------
    console.log("14. Scenario 14: Cron auth (401) and idempotent repeated execution...");
    assert.equal((await cronAbandonGet(makeCronReq(null))).status, 401);
    assert.equal((await cronAbandonGet(makeCronReq("wrong_secret"))).status, 401);

    const cronPass1 = await cronAbandonGet(makeCronReq(cronSecret));
    assert.equal(cronPass1.status, 200);
    const cronPass2 = await cronAbandonGet(makeCronReq(cronSecret));
    assert.equal(cronPass2.status, 200);
    const cronPass2Json = await cronPass2.json();
    assert.equal(cronPass2Json.abandonedCount, 0, "Repeat cron run must abandon 0 sessions");
    const abandonEventsS1 = await prisma.activityEvent.count({
      where: { sessionId: s1.id, type: "ENQUIRY_SESSION_ABANDONED" },
    });
    assert.equal(abandonEventsS1, 1, "Zero duplicate ENQUIRY_SESSION_ABANDONED events");
    console.log("  ✓ Scenario 14 passed.");

    // -----------------------------------------------------------------------
    // Scenario 15: Multi-session history (3 sessions) & dashboard goal reuse
    // -----------------------------------------------------------------------
    console.log(
      "15. Scenario 15: Multiple sessions per Customer/Lead preserved cleanly in dashboard reads..."
    );
    await botsailorPost(makeBotSailorReq({ phone: P_SC15, message: "Hi" }));
    await botsailorPost(makeBotSailorReq({ phone: P_SC15, message: "Body building" }));
    const sc15S1 = await prisma.enquirySession.findFirstOrThrow({
      where: { customer: { gymId: testGym.id, phoneE164: P_SC15 }, status: "ACTIVE" },
    });
    await prisma.enquirySession.update({
      where: { id: sc15S1.id },
      data: { lastCustomerActivityAt: over24h },
    });
    await abandonInactiveSessions({ gymId: testGym.id });

    // Second journey abandoned too
    await botsailorPost(makeBotSailorReq({ phone: P_SC15, message: "Hi" }));
    const sc15S2 = await prisma.enquirySession.findFirstOrThrow({
      where: { customer: { gymId: testGym.id, phoneE164: P_SC15 }, status: "ACTIVE" },
    });
    await prisma.enquirySession.update({
      where: { id: sc15S2.id },
      data: { lastCustomerActivityAt: over24h },
    });
    await abandonInactiveSessions({ gymId: testGym.id });

    // Third journey starts fresh with "Hi" (no goal yet in Session 3!)
    const sc15S3Res = await botsailorPost(makeBotSailorReq({ phone: P_SC15, message: "Hi" }));
    const sc15S3Json = await sc15S3Res.json();
    const leadDetail15 = await findLeadForGym(testGym.id, sc15S3Json.leadId);
    assert(leadDetail15);
    assert.equal(leadDetail15.enquirySessions.length, 3, "All 3 sessions preserved in Lead Detail");
    assert.equal(
      extractFitnessGoal(leadDetail15.enquirySessions, leadDetail15.activities),
      "Body building",
      "Dashboard reuses valid prior goal cleanly across sessions"
    );
    assert.equal(
      leadDetail15.enquirySessions[0].answers.length,
      0,
      "New Session 3 does NOT clone old AnswerHistory rows"
    );
    console.log("  ✓ Scenario 15 passed.");

    // -----------------------------------------------------------------------
    // Scenario 16: Simultaneous incoming messages (BotSailor & Meta concurrency)
    // -----------------------------------------------------------------------
    console.log(
      "16. Scenario 16: Simultaneous incoming messages do not duplicate Customer, Lead or ACTIVE session..."
    );
    const bsBurst = await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        botsailorPost(makeBotSailorReq({ phone: P_SC16_BS, message: "Hi", event_id: `burst_${i}` }))
      )
    );
    for (const r of bsBurst) {
      assert.equal(r.status, 200);
    }
    const cust16Bs = await prisma.customer.findMany({
      where: { gymId: testGym.id, phoneE164: P_SC16_BS },
      include: { lead: true, enquirySessions: { where: { status: "ACTIVE" } } },
    });
    assert.equal(cust16Bs.length, 1);
    assert(cust16Bs[0].lead);
    assert.equal(
      cust16Bs[0].enquirySessions.length,
      1,
      "Partial unique index guarantees 1 ACTIVE session"
    );

    const metaBurst = await Promise.all(
      [1, 2, 3, 4].map((i) =>
        processInboundMessage({
          gymId: testGym.id,
          fromPhone: P_SC16_META,
          text: "Hi",
          providerMessageId: `wamid_burst_${i}`,
          integrationId: integration.id,
        })
      )
    );
    const active16MetaCount = await prisma.enquirySession.count({
      where: { customer: { gymId: testGym.id, phoneE164: P_SC16_META }, status: "ACTIVE" },
    });
    assert.equal(active16MetaCount, 1);
    assert.equal(new Set(metaBurst.map((m) => m.sessionId)).size, 1);
    console.log("  ✓ Scenario 16 passed.");

    // -----------------------------------------------------------------------
    // Scenario 17: Cron job vs concurrent returning customer message race
    // -----------------------------------------------------------------------
    console.log(
      "17. Scenario 17: Cron job vs concurrent returning customer webhook converge safely..."
    );
    const raceInit = await botsailorPost(makeBotSailorReq({ phone: P_SC17_RACE, message: "Hi" }));
    const raceS1Id = (await raceInit.json()).sessionId;
    await prisma.enquirySession.update({
      where: { id: raceS1Id },
      data: { lastCustomerActivityAt: over24h },
    });

    const [cronRaceRes, inboundRaceRes] = await Promise.all([
      abandonInactiveSessions({ gymId: testGym.id }),
      botsailorPost(makeBotSailorReq({ phone: P_SC17_RACE, message: "Hi" })),
    ]);
    assert.equal(cronRaceRes.success, true);
    assert.equal(inboundRaceRes.status, 200);
    const inboundRaceJson = await inboundRaceRes.json();
    assert.equal(inboundRaceJson.sessionStatus, "ACTIVE");
    assert.notEqual(inboundRaceJson.sessionId, raceS1Id);

    const raceS1Final = await prisma.enquirySession.findUniqueOrThrow({ where: { id: raceS1Id } });
    assert.equal(raceS1Final.status, "ABANDONED");
    const raceAbandonCount = await prisma.activityEvent.count({
      where: { sessionId: raceS1Id, type: "ENQUIRY_SESSION_ABANDONED" },
    });
    assert.equal(
      raceAbandonCount,
      1,
      "Exact 1 ENQUIRY_SESSION_ABANDONED event under cron/webhook race"
    );
    console.log("  ✓ Scenario 17 passed.");

    console.log("\n=== ALL 17 PR4 SESSION LIFECYCLE SCENARIOS PASSED ===");
  } finally {
    await cleanupTestGym(testGym.id);
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("[test-pr4-session-lifecycle] FAILED:", err);
  process.exit(1);
});
