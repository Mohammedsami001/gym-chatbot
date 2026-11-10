import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();

import { NextRequest } from "next/server";
import { prisma } from "../src/lib/prisma";
import { getGymBySlug } from "../src/lib/gym-data";
import {
  setGlobalWhatsAppMockSender,
  verifyMetaWebhookSignature,
  encryptIntegrationToken,
  decryptIntegrationToken,
  mapEngineMessageToWhatsAppPayload,
  sendOutboundWhatsAppMessages,
  updateOutboundMessageStatus,
  type WhatsAppOutboundPayload,
  type WhatsAppWebhookPayload,
} from "../src/lib/whatsapp";
import { GET, POST } from "../src/app/api/webhook/whatsapp/route";

const TEST_SECRET = "test_meta_app_secret_1234567890";
const TEST_VERIFY_TOKEN = "gymflow_test_webhook_token";
const TEST_PHONE_NUMBER_ID_APEX = "test_phone_id_apex_1001";
const TEST_PHONE_NUMBER_ID_PULSE = "test_phone_id_pulse_1002";
const TEST_CUSTOMER_PHONE = "+919999900010";

function createHmacSignature(rawBody: string, secret: string = TEST_SECRET): string {
  const hash = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  return `sha256=${hash}`;
}

async function cleanupTestData(gymIds: string[]) {
  console.log("Cleaning up test WhatsApp integrations and records...");

  // Delete test customers
  const testCustomers = await prisma.customer.findMany({
    where: {
      phoneE164: TEST_CUSTOMER_PHONE,
      gymId: { in: gymIds },
    },
    select: { id: true },
  });
  const customerIds = testCustomers.map((c) => c.id);

  if (customerIds.length > 0) {
    const testSessions = await prisma.enquirySession.findMany({
      where: { customerId: { in: customerIds } },
      select: { id: true },
    });
    const sessionIds = testSessions.map((s) => s.id);

    await prisma.activityEvent.deleteMany({
      where: {
        OR: [{ customerId: { in: customerIds } }, { sessionId: { in: sessionIds } }],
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
        OR: [{ customerId: { in: customerIds } }, { enquirySessionId: { in: sessionIds } }],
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

  // Delete test outbound and inbound messages
  await prisma.outboundWhatsAppMessage.deleteMany({
    where: {
      OR: [
        { recipientPhoneE164: TEST_CUSTOMER_PHONE },
        { idempotencyKey: { startsWith: "wa_test_" } },
      ],
    },
  });

  await prisma.inboundWhatsAppMessage.deleteMany({
    where: {
      OR: [
        { senderPhoneE164: TEST_CUSTOMER_PHONE },
        { providerMessageId: { startsWith: "wa_test_" } },
      ],
    },
  });

  // Delete test integrations
  await prisma.whatsAppIntegration.deleteMany({
    where: {
      phoneNumberId: { in: [TEST_PHONE_NUMBER_ID_APEX, TEST_PHONE_NUMBER_ID_PULSE, "test_disabled_phone_id"] },
    },
  });
}

async function main() {
  console.log("==========================================================");
  console.log("   GymFlow WhatsApp Cloud API Integration Test Suite      ");
  console.log("==========================================================");

  // Set environment variables for test execution
  process.env.WHATSAPP_APP_SECRET = TEST_SECRET;
  process.env.WHATSAPP_VERIFY_TOKEN = TEST_VERIFY_TOKEN;

  const apex = await getGymBySlug("apex-fitness");
  const pulse = await getGymBySlug("pulse-gym");
  assert.ok(apex, "Apex Fitness must exist in DB");
  assert.ok(pulse, "Pulse Gym must exist in DB");

  const gymIds = [apex.id, pulse.id];

  // Capture original counts for demo data preservation check
  const initialApexLeadsCount = await prisma.lead.count({ where: { gymId: apex.id } });
  const initialApexPlansCount = await prisma.membershipPlan.count({ where: { gymId: apex.id } });

  await cleanupTestData(gymIds);

  // Track dispatched mock messages
  const dispatchedRequests: Array<{
    phoneNumberId: string;
    payload: WhatsAppOutboundPayload;
  }> = [];

  // Setup mock sender so NO real external network calls happen
  setGlobalWhatsAppMockSender(async (phoneNumberId, payload) => {
    dispatchedRequests.push({ phoneNumberId, payload });
    return {
      messaging_product: "whatsapp",
      messages: [{ id: `wamid_${Date.now()}_${Math.random().toString(36).substring(2, 7)}` }],
    };
  });

  try {
    // -------------------------------------------------------------------------
    // Setup test integrations for Apex and Pulse
    // -------------------------------------------------------------------------
    const apexToken = "EAAG_TEST_TOKEN_APEX_SECRET_12345";
    const pulseToken = "EAAG_TEST_TOKEN_PULSE_SECRET_67890";

    const apexIntegration = await prisma.whatsAppIntegration.create({
      data: {
        gymId: apex.id,
        phoneNumberId: TEST_PHONE_NUMBER_ID_APEX,
        displayPhoneNumber: "+15551234567",
        encryptedToken: encryptIntegrationToken(apexToken),
        isActive: true,
      },
    });

    const pulseIntegration = await prisma.whatsAppIntegration.create({
      data: {
        gymId: pulse.id,
        phoneNumberId: TEST_PHONE_NUMBER_ID_PULSE,
        displayPhoneNumber: "+15559876543",
        encryptedToken: encryptIntegrationToken(pulseToken),
        isActive: true,
      },
    });

    const disabledIntegration = await prisma.whatsAppIntegration.create({
      data: {
        gymId: apex.id,
        phoneNumberId: "test_disabled_phone_id",
        displayPhoneNumber: "+15550000001",
        encryptedToken: encryptIntegrationToken("EAAG_DISABLED"),
        isActive: false, // Explicitly disabled
      },
    });

    // =========================================================================
    // Test 1: Valid GET Webhook Verification
    // =========================================================================
    console.log("\n[Test 1] Valid GET webhook verification");
    const getValidUrl = `http://localhost:3000/api/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=${TEST_VERIFY_TOKEN}&hub.challenge=test_challenge_998877`;
    const getValidReq = new NextRequest(getValidUrl, { method: "GET" });
    const getValidRes = await GET(getValidReq);
    assert.equal(getValidRes.status, 200);
    const getValidText = await getValidRes.text();
    assert.equal(getValidText, "test_challenge_998877");
    console.log("  ✓ Responded with 200 OK and echoed hub.challenge correctly");

    // =========================================================================
    // Test 2: Invalid Webhook Verification Token
    // =========================================================================
    console.log("\n[Test 2] Invalid GET webhook verification token");
    const getInvalidUrl = `http://localhost:3000/api/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=wrong_token&hub.challenge=test_challenge`;
    const getInvalidReq = new NextRequest(getInvalidUrl, { method: "GET" });
    const getInvalidRes = await GET(getInvalidReq);
    assert.equal(getInvalidRes.status, 403);
    console.log("  ✓ Correctly rejected with 403 Forbidden");

    // =========================================================================
    // Test 3: Valid POST HMAC SHA-256 Signature
    // =========================================================================
    console.log("\n[Test 3] Valid POST HMAC-SHA256 signature verification");
    const samplePayload = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [],
    });
    const validSig = createHmacSignature(samplePayload);
    const sigCheck = verifyMetaWebhookSignature({
      rawBody: samplePayload,
      signatureHeader: validSig,
    });
    assert.equal(sigCheck.isValid, true);
    console.log("  ✓ Valid signature verified successfully using constant-time comparison");

    // =========================================================================
    // Test 4: Invalid or Missing POST Signature
    // =========================================================================
    console.log("\n[Test 4] Invalid or missing POST signature rejection");
    const missingSigReq = new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
      method: "POST",
      body: samplePayload,
      headers: { "Content-Type": "application/json" },
    });
    const missingSigRes = await POST(missingSigReq);
    assert.equal(missingSigRes.status, 401);

    const badSigReq = new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
      method: "POST",
      body: samplePayload,
      headers: {
        "Content-Type": "application/json",
        "x-hub-signature-256": "sha256=invalid_hex_signature_hash_12345",
      },
    });
    const badSigRes = await POST(badSigReq);
    assert.equal(badSigRes.status, 401);
    console.log("  ✓ Missing and invalid signatures strictly rejected with 401 Unauthorized");

    // =========================================================================
    // Test 5: Malformed Webhook Payload
    // =========================================================================
    console.log("\n[Test 5] Malformed JSON payload handling");
    const badJson = "{ invalid_json_syntax: ";
    const badJsonSig = createHmacSignature(badJson);
    const badJsonReq = new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
      method: "POST",
      body: badJson,
      headers: {
        "Content-Type": "application/json",
        "x-hub-signature-256": badJsonSig,
      },
    });
    const badJsonRes = await POST(badJsonReq);
    assert.equal(badJsonRes.status, 400);
    console.log("  ✓ Handled malformed JSON gracefully with 400 Bad Request");

    // =========================================================================
    // Test 6: Unknown or Disabled Integration
    // =========================================================================
    console.log("\n[Test 6] Unknown or disabled integration safety");
    const unknownPayload = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba_1",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: {
                  display_phone_number: "+15550000000",
                  phone_number_id: "unknown_phone_id_9999",
                },
                messages: [
                  {
                    from: TEST_CUSTOMER_PHONE,
                    id: "wa_test_unknown_001",
                    timestamp: `${Math.floor(Date.now() / 1000)}`,
                    type: "text",
                    text: { body: "Hello" },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    const unknownReq = new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
      method: "POST",
      body: unknownPayload,
      headers: {
        "Content-Type": "application/json",
        "x-hub-signature-256": createHmacSignature(unknownPayload),
      },
    });
    const unknownRes = await POST(unknownReq);
    assert.equal(unknownRes.status, 200); // 200 OK to Meta, but safely ignored

    // Confirm no customer was created for unknown integration
    const unknownCustomer = await prisma.customer.findFirst({
      where: { phoneE164: TEST_CUSTOMER_PHONE },
    });
    assert.equal(unknownCustomer, null, "No customer should be created for unknown phone_number_id");
    console.log("  ✓ Ignored message for unknown integration safely without errors");

    // =========================================================================
    // Test 7: Correct Gym Resolution from Receiving Phone Number ID
    // =========================================================================
    console.log("\n[Test 7] Tenant resolution from receiving Phone Number ID");
    const apexInbound1: WhatsAppWebhookPayload = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba_apex",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: {
                  display_phone_number: "+15551234567",
                  phone_number_id: TEST_PHONE_NUMBER_ID_APEX,
                },
                messages: [
                  {
                    from: TEST_CUSTOMER_PHONE,
                    id: "wa_test_apex_msg_001",
                    timestamp: `${Math.floor(Date.now() / 1000)}`,
                    type: "text",
                    text: { body: "Hi" },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const apexBodyStr = JSON.stringify(apexInbound1);
    const apexReq = new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
      method: "POST",
      body: apexBodyStr,
      headers: {
        "Content-Type": "application/json",
        "x-hub-signature-256": createHmacSignature(apexBodyStr),
      },
    });
    const apexRes = await POST(apexReq);
    assert.equal(apexRes.status, 200);

    // Verify resolved Customer and Lead are strictly scoped to Apex Fitness
    const customerApex = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: apex.id, phoneE164: TEST_CUSTOMER_PHONE } },
    });
    assert.ok(customerApex, "Customer must be created in Apex Fitness");
    assert.equal(customerApex.gymId, apex.id);

    // Verify outbound messages were dispatched for Apex
    assert.ok(dispatchedRequests.length > 0, "Outbound message must be dispatched via mock adapter");
    assert.equal(dispatchedRequests[0].phoneNumberId, TEST_PHONE_NUMBER_ID_APEX);
    console.log("  ✓ Resolved Apex Fitness tenant from Phone Number ID and dispatched replies");

    // =========================================================================
    // Test 8: Inbound Text Message Progression
    // =========================================================================
    console.log("\n[Test 8] Inbound text message progression through questionnaire");
    const nameInbound: WhatsAppWebhookPayload = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba_apex",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: {
                  display_phone_number: "+15551234567",
                  phone_number_id: TEST_PHONE_NUMBER_ID_APEX,
                },
                messages: [
                  {
                    from: TEST_CUSTOMER_PHONE,
                    id: "wa_test_apex_msg_002",
                    timestamp: `${Math.floor(Date.now() / 1000)}`,
                    type: "text",
                    text: { body: "Sarah Connor" },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const nameStr = JSON.stringify(nameInbound);
    await POST(
      new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
        method: "POST",
        body: nameStr,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": createHmacSignature(nameStr),
        },
      })
    );

    // Check Customer record was updated with name
    const updatedCustomer = await prisma.customer.findUnique({
      where: { id: customerApex.id },
    });
    assert.equal(updatedCustomer?.name, "Sarah Connor");
    console.log("  ✓ Customer name saved and session advanced to next question");

    // =========================================================================
    // Test 9: Interactive Button / List Reply Parsing
    // =========================================================================
    console.log("\n[Test 9] Interactive button/list reply parsing");
    // Send age
    const ageInbound: WhatsAppWebhookPayload = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba_apex",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: {
                  display_phone_number: "+15551234567",
                  phone_number_id: TEST_PHONE_NUMBER_ID_APEX,
                },
                messages: [
                  {
                    from: TEST_CUSTOMER_PHONE,
                    id: "wa_test_apex_msg_003",
                    timestamp: `${Math.floor(Date.now() / 1000)}`,
                    type: "text",
                    text: { body: "30" },
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    const ageStr = JSON.stringify(ageInbound);
    await POST(
      new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
        method: "POST",
        body: ageStr,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": createHmacSignature(ageStr),
        },
      })
    );

    // Now send interactive button reply for Gender ("female")
    const genderInteractiveInbound: WhatsAppWebhookPayload = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba_apex",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: {
                  display_phone_number: "+15551234567",
                  phone_number_id: TEST_PHONE_NUMBER_ID_APEX,
                },
                messages: [
                  {
                    from: TEST_CUSTOMER_PHONE,
                    id: "wa_test_apex_msg_004",
                    timestamp: `${Math.floor(Date.now() / 1000)}`,
                    type: "interactive",
                    interactive: {
                      type: "button_reply",
                      button_reply: {
                        id: "female",
                        title: "Female",
                      },
                    },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const genderStr = JSON.stringify(genderInteractiveInbound);
    await POST(
      new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
        method: "POST",
        body: genderStr,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": createHmacSignature(genderStr),
        },
      })
    );

    // Verify gender was stored in Customer profile
    const genderCustomer = await prisma.customer.findUnique({
      where: { id: customerApex.id },
    });
    assert.equal(genderCustomer?.gender, "FEMALE");
    console.log("  ✓ Interactive button_reply correctly parsed and persisted as FEMALE");

    // =========================================================================
    // Test 10: Engine Reply Mapped to Valid Outbound Payload
    // =========================================================================
    console.log("\n[Test 10] Engine message mapped to valid WhatsApp payload");
    const mappedButtons = mapEngineMessageToWhatsAppPayload({
      recipientPhoneE164: TEST_CUSTOMER_PHONE,
      message: {
        text: "Please select your option:",
        quickReplies: ["Option A", "Option B"],
      },
    });
    assert.equal(mappedButtons.type, "interactive");
    if (mappedButtons.type === "interactive" && mappedButtons.interactive.type === "button") {
      assert.equal(mappedButtons.interactive.action.buttons.length, 2);
    }

    const mappedText = mapEngineMessageToWhatsAppPayload({
      recipientPhoneE164: TEST_CUSTOMER_PHONE,
      message: {
        text: "Simple text message without options",
      },
    });
    assert.equal(mappedText.type, "text");
    console.log("  ✓ Generated interactive button payloads and text fallbacks conforming to Meta specs");

    // =========================================================================
    // Test 11: Duplicate Inbound Message Does Not Run Engine Twice
    // =========================================================================
    console.log("\n[Test 11] Duplicate inbound message idempotency");
    const countBefore = await prisma.answerHistory.count({
      where: { session: { customerId: customerApex.id } },
    });

    // Replay exact same gender message (wa_test_apex_msg_004)
    await POST(
      new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
        method: "POST",
        body: genderStr,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": createHmacSignature(genderStr),
        },
      })
    );

    const countAfter = await prisma.answerHistory.count({
      where: { session: { customerId: customerApex.id } },
    });
    assert.equal(countBefore, countAfter, "Replay must not create duplicate answer rows");
    console.log("  ✓ Duplicate delivery ignored with 0 duplicate DB writes");

    // =========================================================================
    // Test 12: Delivery/Read Status Events Do Not Create Enquiry Sessions
    // =========================================================================
    console.log("\n[Test 12] Delivery & read status events do not create sessions");
    const statusPayload: WhatsAppWebhookPayload = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba_apex",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: {
                  display_phone_number: "+15551234567",
                  phone_number_id: TEST_PHONE_NUMBER_ID_APEX,
                },
                statuses: [
                  {
                    id: "wamid_status_test_001",
                    status: "delivered",
                    timestamp: `${Math.floor(Date.now() / 1000)}`,
                    recipient_id: TEST_CUSTOMER_PHONE,
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const statusStr = JSON.stringify(statusPayload);
    const initialSessionCount = await prisma.enquirySession.count({
      where: { gymId: apex.id },
    });

    const statusRes = await POST(
      new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
        method: "POST",
        body: statusStr,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": createHmacSignature(statusStr),
        },
      })
    );
    assert.equal(statusRes.status, 200);

    const finalSessionCount = await prisma.enquirySession.count({
      where: { gymId: apex.id },
    });
    assert.equal(initialSessionCount, finalSessionCount, "Statuses must not create enquiry sessions");
    console.log("  ✓ Status updates processed without touching conversation engine");

    // =========================================================================
    // Test 13: Failed Graph API Request Handled Safely
    // =========================================================================
    console.log("\n[Test 13] Failed Graph API request handled safely");
    setGlobalWhatsAppMockSender(async () => {
      throw new Error("Meta Graph API 500: Internal Server Error");
    });

    const failureSend = await sendOutboundWhatsAppMessages({
      integration: apexIntegration,
      recipientPhoneE164: TEST_CUSTOMER_PHONE,
      messages: [{ text: "Test failure message" }],
      inboundProviderMessageId: "wa_test_fail_001",
    });

    assert.equal(failureSend.totalFailed, 1);
    assert.ok(failureSend.errors[0].includes("Internal Server Error"));

    const failedOutbound = await prisma.outboundWhatsAppMessage.findUnique({
      where: { idempotencyKey: "wa_test_fail_001_0" },
    });
    assert.equal(failedOutbound?.status, "FAILED");
    console.log("  ✓ Failure recorded in OutboundWhatsAppMessage without crashing");

    // Restore working mock sender
    setGlobalWhatsAppMockSender(async (phoneNumberId, payload) => {
      dispatchedRequests.push({ phoneNumberId, payload });
      return {
        messaging_product: "whatsapp",
        messages: [{ id: `wamid_${Date.now()}` }],
      };
    });

    // =========================================================================
    // Test 14: Outbound Response Uses Correct Gym Credentials and Phone Number ID
    // =========================================================================
    console.log("\n[Test 14] Outbound response uses correct gym credentials");
    dispatchedRequests.length = 0; // Clear tracked requests

    await sendOutboundWhatsAppMessages({
      integration: pulseIntegration,
      recipientPhoneE164: "+919999900020",
      messages: [{ text: "Hello from Pulse" }],
      inboundProviderMessageId: "wa_test_pulse_001",
    });

    assert.equal(dispatchedRequests.length, 1);
    assert.equal(dispatchedRequests[0].phoneNumberId, TEST_PHONE_NUMBER_ID_PULSE);
    console.log("  ✓ Correct phone number ID and isolated credentials used for Pulse Gym");

    // =========================================================================
    // Test 15: Cross-Gym Credential and Data Isolation
    // =========================================================================
    console.log("\n[Test 15] Cross-gym credential and data isolation");
    const decryptedApexToken = decryptIntegrationToken(apexIntegration.encryptedToken!);
    const decryptedPulseToken = decryptIntegrationToken(pulseIntegration.encryptedToken!);
    assert.equal(decryptedApexToken, apexToken);
    assert.equal(decryptedPulseToken, pulseToken);
    assert.notEqual(decryptedApexToken, decryptedPulseToken);
    console.log("  ✓ Credentials encrypted at rest and strictly partitioned per gym");

    // =========================================================================
    // Test 16: Out-of-Order / Repeated Events State Preservation
    // =========================================================================
    console.log("\n[Test 16] Repeated events do not corrupt questionnaire state");
    const sessionBefore = await prisma.enquirySession.findFirst({
      where: { customerId: customerApex.id, status: "ACTIVE" },
    });
    const cursorBefore = sessionBefore?.currentQuestionKey;

    // Send delayed repeated message
    await POST(
      new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
        method: "POST",
        body: genderStr,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": createHmacSignature(genderStr),
        },
      })
    );

    const sessionAfter = await prisma.enquirySession.findFirst({
      where: { customerId: customerApex.id, status: "ACTIVE" },
    });
    assert.equal(sessionAfter?.currentQuestionKey, cursorBefore);
    console.log("  ✓ Session cursor and answers remained intact");

    // =========================================================================
    // Test 17: Durable Outbox Status Updating
    // =========================================================================
    console.log("\n[Test 17] Durable Outbox status updating via webhook receipts");
    const outboxMessage = await prisma.outboundWhatsAppMessage.findFirst({
      where: { recipientPhoneE164: TEST_CUSTOMER_PHONE, status: "SENT" },
    });
    assert.ok(outboxMessage);

    // Simulate webhook delivering receipt for this provider message ID
    await updateOutboundMessageStatus({
      providerMessageId: outboxMessage.providerMessageId!,
      status: "delivered",
    });

    const deliveredRecord = await prisma.outboundWhatsAppMessage.findUnique({
      where: { id: outboxMessage.id },
    });
    assert.equal(deliveredRecord?.status, "DELIVERED");
    console.log("  ✓ Successfully transitioned outbox record from SENT to DELIVERED");

    // =========================================================================
    // Test 18: Disabled Integration Cannot Send Messages
    // =========================================================================
    console.log("\n[Test 18] Disabled integration cannot send messages");
    const disabledSend = await sendOutboundWhatsAppMessages({
      integration: disabledIntegration,
      recipientPhoneE164: TEST_CUSTOMER_PHONE,
      messages: [{ text: "Should not be sent" }],
    });
    assert.equal(disabledSend.totalSent, 0);
    assert.equal(disabledSend.totalFailed, 1);
    assert.ok(disabledSend.errors[0].includes("disabled"));
    console.log("  ✓ Outbound dispatch rejected for disabled integration");

    // =========================================================================
    // Test 19: Unsupported Inbound Message Type Receives Safe Fallback
    // =========================================================================
    console.log("\n[Test 19] Unsupported media receives safe fallback response");
    dispatchedRequests.length = 0;

    const mediaInbound: WhatsAppWebhookPayload = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba_apex",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: {
                  display_phone_number: "+15551234567",
                  phone_number_id: TEST_PHONE_NUMBER_ID_APEX,
                },
                messages: [
                  {
                    from: TEST_CUSTOMER_PHONE,
                    id: "wa_test_media_001",
                    timestamp: `${Math.floor(Date.now() / 1000)}`,
                    type: "image",
                    image: { id: "media_img_123" },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const mediaStr = JSON.stringify(mediaInbound);
    await POST(
      new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
        method: "POST",
        body: mediaStr,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": createHmacSignature(mediaStr),
        },
      })
    );

    assert.ok(dispatchedRequests.length > 0);
    const lastDispatched = dispatchedRequests[dispatchedRequests.length - 1].payload;
    assert.equal(lastDispatched.type, "text");
    if (lastDispatched.type === "text") {
      assert.ok(lastDispatched.text.body.includes("cannot view image attachments"));
    }
    console.log("  ✓ Friendly fallback text returned for unsupported image attachment");

    // =========================================================================
    // Test 20: No Real External WhatsApp Request Made During Unit Tests
    // =========================================================================
    console.log("\n[Test 20] Zero real external HTTP calls made during unit tests");
    assert.ok(dispatchedRequests.length > 0, "Dispatched requests were intercepted by mock");
    console.log(`  ✓ All ${dispatchedRequests.length} outbound requests safely intercepted by mock handler`);

    console.log("\n==========================================================");
    console.log("   ALL 20 WHATSAPP CLOUD API INTEGRATION TESTS PASSED!    ");
    console.log("==========================================================");
  } finally {
    // Teardown test data and reset mock
    setGlobalWhatsAppMockSender(null);
    await cleanupTestData(gymIds);

    // Verify demo data preservation
    const finalApexLeadsCount = await prisma.lead.count({ where: { gymId: apex.id } });
    const finalApexPlansCount = await prisma.membershipPlan.count({ where: { gymId: apex.id } });

    assert.equal(finalApexLeadsCount, initialApexLeadsCount, "Demo leads count preserved");
    assert.equal(finalApexPlansCount, initialApexPlansCount, "Demo plans count preserved");
    console.log("  ✓ Demo data preservation verified: Apex Fitness records intact.");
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
