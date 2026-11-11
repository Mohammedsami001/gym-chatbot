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
import { MAX_WEBHOOK_BODY_BYTES, readBoundedUtf8Body } from "@/runtime/http/read-bounded-body";
import {
  beginWebhookEventProcessing,
  markWebhookEventFailed,
  markWebhookEventSuccess,
  recordImmediateFailedWebhookEvent,
  TransientWebhookError,
} from "@/service/webhooks/lifecycle";
import { sanitizeErrorMessage } from "@/service/webhooks/fingerprint";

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

  if (mode === "subscribe" && token && challenge) {
    if (config.verifyToken && token === config.verifyToken) {
      return new Response(challenge, {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }

    return new Response("Forbidden: Invalid verification token", {
      status: 403,
    });
  }

  return new Response("Bad Request: Missing hub parameters", {
    status: 400,
  });
}

/**
 * POST /api/webhook/whatsapp
 * Inbound WhatsApp Event Notification Receiver with idempotency, failure tracking & retry recovery.
 */
export async function POST(request: NextRequest) {
  const bodyRead = await readBoundedUtf8Body(request, MAX_WEBHOOK_BODY_BYTES);
  if (!bodyRead.ok) {
    await recordImmediateFailedWebhookEvent({
      gymId: null,
      provider: "META_CLOUD",
      sourceType: "whatsapp_webhook",
      eventType: "PAYLOAD_TOO_LARGE",
      error: new Error(bodyRead.error),
      failureCategory: "VALIDATION",
    });
    return NextResponse.json({ error: bodyRead.error }, { status: bodyRead.status });
  }
  const rawBody = bodyRead.rawText;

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

  let payload: WhatsAppWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WhatsAppWebhookPayload;
  } catch {
    await recordImmediateFailedWebhookEvent({
      gymId: null,
      provider: "META_CLOUD",
      sourceType: "whatsapp_webhook",
      eventType: "MALFORMED_JSON",
      error: new Error("Malformed JSON payload received from Meta Cloud API."),
      failureCategory: "VALIDATION",
    });
    return NextResponse.json({ error: "Bad Request: Malformed JSON payload" }, { status: 400 });
  }

  if (payload.object !== "whatsapp_business_account" || !Array.isArray(payload.entry)) {
    return NextResponse.json({ status: "ignored" }, { status: 200 });
  }

  for (const entry of payload.entry) {
    if (!Array.isArray(entry.changes)) continue;

    for (const change of entry.changes) {
      if (change.field !== "messages" || !change.value) continue;

      const value = change.value;
      const receivingPhoneNumberId = value.metadata?.phone_number_id;
      const integration = receivingPhoneNumberId
        ? await findWhatsAppIntegrationByPhoneNumberId(receivingPhoneNumberId)
        : null;

      // -----------------------------------------------------------------------
      // Case A: Delivery & Read Status Updates
      // -----------------------------------------------------------------------
      if (Array.isArray(value.statuses) && value.statuses.length > 0) {
        const statusGymId = integration?.gymId ?? null;
        for (const status of value.statuses) {
          let statusEventId: string | null = null;
          let statusAttempts = 1;
          try {
            const errDetail = status.errors?.[0]?.message || status.errors?.[0]?.title;
            const statusProviderEventId = `${status.id}:${status.status}:${status.timestamp || ""}`;
            const statusLock = await beginWebhookEventProcessing({
              gymId: statusGymId,
              provider: "META_CLOUD",
              sourceType: "whatsapp_status",
              eventType: "WHATSAPP_STATUS",
              providerEventId: statusProviderEventId,
              eventTimestamp: status.timestamp ? new Date(Number(status.timestamp) * 1000) : null,
              semanticPayload: {
                providerMessageId: status.id,
                status: status.status,
                recipientId: status.recipient_id,
              },
              replayPayload: statusGymId
                ? {
                    kind: "meta_status_v1",
                    gymId: statusGymId,
                    providerMessageId: status.id,
                    status: status.status,
                    recipientPhone: status.recipient_id,
                    timestamp: status.timestamp,
                    errorMessage: errDetail,
                  }
                : undefined,
            });

            if (statusLock.decision !== "ACQUIRED") {
              continue;
            }

            statusEventId = statusLock.event.id;
            statusAttempts = statusLock.event.attemptCount;

            await updateOutboundMessageStatus({
              providerMessageId: status.id,
              status: status.status,
              recipientPhone: status.recipient_id,
              timestamp: status.timestamp,
              errorMessage: errDetail,
            });

            await markWebhookEventSuccess({ eventId: statusEventId });
          } catch (err: unknown) {
            console.error("Failed to update outbound message status:", sanitizeErrorMessage(err instanceof Error ? err.message : String(err)));
            if (statusEventId) {
              await markWebhookEventFailed({
                eventId: statusEventId,
                attemptCount: statusAttempts,
                error: err,
              });
            }
          }
        }
      }

      // -----------------------------------------------------------------------
      // Case B: Inbound Customer Messages
      // -----------------------------------------------------------------------
      if (Array.isArray(value.messages) && value.messages.length > 0) {
        if (!receivingPhoneNumberId || !integration || !integration.isActive || integration.gym.status !== "ACTIVE") {
          continue;
        }

        for (const message of value.messages) {
          let messageEventId: string | null = null;
          let messageAttemptCount = 1;
          let senderPhone: string | undefined;

          try {
            senderPhone = normalizePhoneE164(message.from);
            const providerTimestamp = message.timestamp
              ? new Date(Number(message.timestamp) * 1000)
              : new Date();
            const parsedContent = parseInboundMessageContent(message);
            const fallbackText = parsedContent.isUnsupportedMedia
              ? getUnsupportedMediaFallbackText(parsedContent.mediaType)
              : null;

            const lockResult = await beginWebhookEventProcessing({
              gymId: integration.gymId,
              provider: "META_CLOUD",
              sourceType: parsedContent.isUnsupportedMedia
                ? "whatsapp_unsupported_media"
                : "whatsapp_message",
              eventType: "WHATSAPP_INBOUND",
              providerEventId: message.id,
              phoneE164: senderPhone,
              eventTimestamp: providerTimestamp,
              semanticPayload: {
                messageType: message.type,
                text: parsedContent.text,
                mediaType: parsedContent.mediaType,
              },
              replayPayload: {
                kind: "meta_inbound_message_v1",
                gymId: integration.gymId,
                integrationId: integration.id,
                fromPhone: senderPhone,
                text: parsedContent.text,
                providerMessageId: message.id,
                providerTimestampIso: providerTimestamp.toISOString(),
                isUnsupportedMedia: parsedContent.isUnsupportedMedia,
                mediaType: parsedContent.mediaType,
                fallbackText,
              },
            });

            if (lockResult.decision !== "ACQUIRED") {
              continue;
            }

            messageEventId = lockResult.event.id;
            messageAttemptCount = lockResult.event.attemptCount;

            if (parsedContent.isUnsupportedMedia && fallbackText) {
              const sendRes = await sendOutboundWhatsAppMessages({
                integration,
                recipientPhoneE164: senderPhone,
                messages: [{ text: fallbackText }],
                inboundProviderMessageId: message.id,
              });
              if (sendRes.hasTransientFailure) {
                throw new TransientWebhookError(
                  sendRes.errors[0] || "Transient WhatsApp Cloud API error sending fallback reply."
                );
              }
              if (sendRes.totalFailed > 0) {
                throw new Error(sendRes.errors[0] || "Failed to dispatch WhatsApp fallback reply.");
              }
              await markWebhookEventSuccess({
                eventId: messageEventId,
                phoneE164: senderPhone,
              });
              continue;
            }

            const engineResult = await processInboundMessage({
              gymId: integration.gymId,
              integrationId: integration.id,
              fromPhone: senderPhone,
              text: parsedContent.text,
              providerMessageId: message.id,
              providerTimestamp,
            });

            if (!engineResult.isIdempotentReplay && engineResult.messages.length > 0) {
              const sendRes = await sendOutboundWhatsAppMessages({
                integration,
                recipientPhoneE164: senderPhone,
                messages: engineResult.messages,
                inboundProviderMessageId: message.id,
              });

              if (sendRes.hasTransientFailure) {
                throw new TransientWebhookError(
                  sendRes.errors[0] || "Transient WhatsApp Cloud API error dispatching reply."
                );
              }
              if (sendRes.totalFailed > 0) {
                throw new Error(sendRes.errors[0] || "Permanent WhatsApp Cloud API error dispatching reply.");
              }
            }

            if (!engineResult.isIdempotentReplay) {
              invalidateGymCache(integration.gymId);
            }

            await markWebhookEventSuccess({
              eventId: messageEventId,
              customerId: engineResult.customerId || null,
              leadId: engineResult.leadId || null,
              sessionId: engineResult.sessionId || null,
              phoneE164: senderPhone,
            });
          } catch (msgErr: unknown) {
            const safeMsg = sanitizeErrorMessage(
              msgErr instanceof Error ? msgErr.message : String(msgErr ?? "")
            );
            console.error(
              `[WhatsApp Webhook] Processing failure [gymId=${integration.gymId}]: ${safeMsg}`
            );

            if (messageEventId) {
              await markWebhookEventFailed({
                eventId: messageEventId,
                attemptCount: messageAttemptCount,
                error: msgErr,
              });
            } else {
              await recordImmediateFailedWebhookEvent({
                gymId: integration.gymId,
                provider: "META_CLOUD",
                sourceType: "whatsapp_message",
                eventType: "WHATSAPP_INBOUND_VALIDATION",
                providerEventId: message.id,
                phoneE164: senderPhone,
                error: msgErr,
                failureCategory: "VALIDATION",
              });
            }
          }
        }
      }
    }
  }

  return NextResponse.json({ status: "ok" }, { status: 200 });
}
