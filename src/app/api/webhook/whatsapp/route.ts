import { NextRequest, NextResponse } from "next/server";
import "@/runtime/cache";
import { findWhatsAppIntegrationByPhoneNumberId } from "@/repo/whatsapp-repo";
import {
  getWhatsAppConfig,
  verifyMetaWebhookSignature,
  parseInboundMessageContent,
  getUnsupportedMediaFallbackText,
  sendOutboundWhatsAppMessages,
  updateOutboundMessageStatus,
  type WhatsAppWebhookPayload,
} from "@/lib/whatsapp";
import { processInboundMessage } from "@/lib/conversation";
import { normalizePhoneE164 } from "@/lib/conversation/phone";
import { invalidateGymCache } from "@/lib/gym-data";

const MAX_BODY_BYTES = 512 * 1024; // 512KB payload ceiling

/**
 * GET /api/webhook/whatsapp
 * Meta WhatsApp Webhook Verification Handshake
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const config = getWhatsAppConfig();

  // Validate verification handshake
  if (mode === "subscribe" && token && challenge) {
    if (config.verifyToken && token === config.verifyToken) {
      // Verification succeeded: respond with the challenge string
      return new Response(challenge, {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }

    // Invalid verify token
    return new Response("Forbidden: Invalid verification token", {
      status: 403,
    });
  }

  // Missing required verification query parameters
  return new Response("Bad Request: Missing hub parameters", {
    status: 400,
  });
}

/**
 * POST /api/webhook/whatsapp
 * Inbound WhatsApp Event Notification Receiver
 */
export async function POST(request: NextRequest) {
  // 1. Enforce payload size limit
  const contentLength = request.headers.get("content-length");
  if (contentLength && parseInt(contentLength, 10) > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Payload too large" },
      { status: 413 }
    );
  }

  // 2. Extract exact raw body for signature verification
  const rawBody = await request.text();

  if (rawBody.length > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Payload too large" },
      { status: 413 }
    );
  }

  // 3. Security: Verify Meta X-Hub-Signature-256 HMAC SHA-256
  const signatureHeader = request.headers.get("x-hub-signature-256");
  const signatureCheck = verifyMetaWebhookSignature({
    rawBody,
    signatureHeader,
  });

  if (!signatureCheck.isValid) {
    return NextResponse.json(
      { error: "Unauthorized: Invalid or missing webhook signature" },
      { status: 401 }
    );
  }

  // 4. Defensive JSON parsing
  let payload: WhatsAppWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WhatsAppWebhookPayload;
  } catch {
    return NextResponse.json(
      { error: "Bad Request: Malformed JSON payload" },
      { status: 400 }
    );
  }

  // Check object type
  if (payload.object !== "whatsapp_business_account" || !Array.isArray(payload.entry)) {
    // Acknowledge non-WhatsApp events safely without error
    return NextResponse.json({ status: "ignored" }, { status: 200 });
  }

  // 5. Process entries and changes
  for (const entry of payload.entry) {
    if (!Array.isArray(entry.changes)) continue;

    for (const change of entry.changes) {
      if (change.field !== "messages" || !change.value) continue;

      const value = change.value;

      // -----------------------------------------------------------------------
      // Case A: Delivery & Read Status Updates
      // -----------------------------------------------------------------------
      if (Array.isArray(value.statuses) && value.statuses.length > 0) {
        for (const status of value.statuses) {
          const errDetail = status.errors?.[0]?.message || status.errors?.[0]?.title;
          await updateOutboundMessageStatus({
            providerMessageId: status.id,
            status: status.status,
            recipientPhone: status.recipient_id,
            timestamp: status.timestamp,
            errorMessage: errDetail,
          }).catch((err) => {
            console.error("Failed to update outbound message status:", err);
          });
        }
      }

      // -----------------------------------------------------------------------
      // Case B: Inbound Customer Messages
      // -----------------------------------------------------------------------
      if (Array.isArray(value.messages) && value.messages.length > 0) {
        const receivingPhoneNumberId = value.metadata?.phone_number_id;

        if (!receivingPhoneNumberId) {
          continue;
        }

        // Tenant Resolution: Look up active WhatsAppIntegration by phone_number_id
        const integration = await findWhatsAppIntegrationByPhoneNumberId(
          receivingPhoneNumberId
        );

        // Unknown or disabled integration: safely ignore
        if (!integration || !integration.isActive || integration.gym.status !== "ACTIVE") {
          continue;
        }

        for (const message of value.messages) {
          try {
            const senderPhone = normalizePhoneE164(message.from);
            const providerTimestamp = message.timestamp
              ? new Date(Number(message.timestamp) * 1000)
              : new Date();

            const parsedContent = parseInboundMessageContent(message);

            // Handle unsupported media attachments with a helpful text reply
            if (parsedContent.isUnsupportedMedia) {
              const fallbackText = getUnsupportedMediaFallbackText(
                parsedContent.mediaType
              );
              await sendOutboundWhatsAppMessages({
                integration,
                recipientPhoneE164: senderPhone,
                messages: [{ text: fallbackText }],
                inboundProviderMessageId: message.id,
              });
              continue;
            }

            // Route customer message to Phase 4 conversation engine
            const engineResult = await processInboundMessage({
              gymId: integration.gymId,
              integrationId: integration.id,
              fromPhone: senderPhone,
              text: parsedContent.text,
              providerMessageId: message.id,
              providerTimestamp,
            });

            // If new responses were generated and not an idempotent replay, dispatch to WhatsApp
            if (!engineResult.isIdempotentReplay && engineResult.messages.length > 0) {
              await sendOutboundWhatsAppMessages({
                integration,
                recipientPhoneE164: senderPhone,
                messages: engineResult.messages,
                inboundProviderMessageId: message.id,
              });
            }

            // Invalidate gym cached analytics and recent leads on inbound activity
            if (!engineResult.isIdempotentReplay) {
              invalidateGymCache(integration.gymId);
            }
          } catch (msgErr) {
            console.error(`Error processing inbound WhatsApp message ${message.id}:`, msgErr);
          }
        }
      }
    }
  }

  // 6. Prompt 200 OK acknowledgment to Meta
  return NextResponse.json({ status: "ok" }, { status: 200 });
}
