import { prisma } from "@/lib/prisma";
import type { WebhookEvent } from "@/generated/prisma/client";
import { parseBotSailorPayload } from "@/service/botsailor/payload-parser";
import { ingestBotSailorSubmission } from "@/service/botsailor/ingestion";
import { processInboundMessage } from "@/lib/conversation/engine";
import { sendOutboundWhatsAppMessages, updateOutboundMessageStatus } from "@/lib/whatsapp/outbound";
import { invalidateGymCache } from "@/lib/gym-data";
import { TransientWebhookError } from "./lifecycle";

export interface BotSailorReplayEnvelope {
  kind: "botsailor_webhook_v1";
  gymId: string;
  queryParams?: Record<string, string>;
  headerSource?: string | null;
  rawBody: Record<string, unknown>;
}

export interface MetaInboundReplayEnvelope {
  kind: "meta_inbound_message_v1";
  gymId: string;
  integrationId: string;
  fromPhone: string;
  text: string;
  providerMessageId: string;
  providerTimestampIso?: string | null;
  isUnsupportedMedia?: boolean;
  mediaType?: string | null;
  fallbackText?: string | null;
}

export interface MetaStatusReplayEnvelope {
  kind: "meta_status_v1";
  gymId: string;
  providerMessageId: string;
  status: "sent" | "delivered" | "read" | "failed";
  recipientPhone?: string;
  timestamp?: string;
  errorMessage?: string;
}

export type StoredWebhookReplayEnvelope =
  BotSailorReplayEnvelope | MetaInboundReplayEnvelope | MetaStatusReplayEnvelope;

export interface ExecutedWebhookResult {
  customerId?: string | null;
  leadId?: string | null;
  sessionId?: string | null;
  phoneE164?: string | null;
}

/**
 * Re-executes a persisted sanitized WebhookEvent payload safely during automated retry
 * or authorized manual staff recovery without trusting unverified external gym IDs.
 */
export async function executeStoredWebhookEnvelope(
  event: WebhookEvent
): Promise<ExecutedWebhookResult> {
  if (!event.gymId) {
    throw new Error("WebhookEvent cannot be replayed without a verified tenant gymId.");
  }

  const envelope = event.sanitizedPayload as StoredWebhookReplayEnvelope | null;
  if (!envelope || typeof envelope !== "object" || typeof envelope.kind !== "string") {
    throw new Error("WebhookEvent is missing a recoverable replay payload.");
  }

  if (envelope.kind === "botsailor_webhook_v1") {
    const searchParams = new URLSearchParams(envelope.queryParams || {});
    const headers = new Headers();
    if (envelope.headerSource) {
      headers.set("x-botsailor-source", envelope.headerSource);
    }
    const parsedData = parseBotSailorPayload(envelope.rawBody, searchParams, headers);
    const result = await ingestBotSailorSubmission(parsedData, undefined, {
      verifiedGymId: event.gymId,
    });
    return {
      customerId: result.customerId,
      leadId: result.leadId,
      sessionId: result.sessionId,
      phoneE164: result.customerPhone,
    };
  }

  if (envelope.kind === "meta_inbound_message_v1") {
    const integration = await prisma.whatsAppIntegration.findFirst({
      where: {
        id: envelope.integrationId,
        gymId: event.gymId,
        isActive: true,
        gym: { status: "ACTIVE" },
      },
    });

    if (!integration) {
      throw new Error("Target WhatsAppIntegration is missing or inactive.");
    }

    if (envelope.isUnsupportedMedia && envelope.fallbackText) {
      const sendRes = await sendOutboundWhatsAppMessages({
        integration,
        recipientPhoneE164: envelope.fromPhone,
        messages: [{ text: envelope.fallbackText }],
        inboundProviderMessageId: envelope.providerMessageId,
      });
      if (sendRes.hasTransientFailure) {
        throw new TransientWebhookError(
          sendRes.errors[0] || "Transient outbound WhatsApp API dispatch failure."
        );
      }
      if (sendRes.totalFailed > 0) {
        throw new Error(sendRes.errors[0] || "Permanent outbound WhatsApp API dispatch failure.");
      }
      return { phoneE164: envelope.fromPhone };
    }

    const engineResult = await processInboundMessage({
      gymId: event.gymId,
      integrationId: integration.id,
      fromPhone: envelope.fromPhone,
      text: envelope.text,
      providerMessageId: envelope.providerMessageId,
      providerTimestamp: envelope.providerTimestampIso || undefined,
    });

    if (!engineResult.isIdempotentReplay && engineResult.messages.length > 0) {
      const sendRes = await sendOutboundWhatsAppMessages({
        integration,
        recipientPhoneE164: envelope.fromPhone,
        messages: engineResult.messages,
        inboundProviderMessageId: envelope.providerMessageId,
      });
      if (sendRes.hasTransientFailure) {
        throw new TransientWebhookError(
          sendRes.errors[0] || "Transient outbound WhatsApp API dispatch failure."
        );
      }
      if (sendRes.totalFailed > 0) {
        throw new Error(sendRes.errors[0] || "Permanent outbound WhatsApp API dispatch failure.");
      }
    }

    invalidateGymCache(event.gymId);

    return {
      customerId: engineResult.customerId || null,
      leadId: engineResult.leadId || null,
      sessionId: engineResult.sessionId || null,
      phoneE164: envelope.fromPhone,
    };
  }

  if (envelope.kind === "meta_status_v1") {
    await updateOutboundMessageStatus({
      providerMessageId: envelope.providerMessageId,
      status: envelope.status,
      recipientPhone: envelope.recipientPhone,
      timestamp: envelope.timestamp,
      errorMessage: envelope.errorMessage,
    });
    return {};
  }

  throw new Error("Unsupported replay payload kind.");
}
