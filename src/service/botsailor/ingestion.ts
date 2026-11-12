import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { BotSailorIngestResult, ParsedBotSailorData } from "@/lib/botsailor/types";
import { invalidateGymCache } from "@/lib/gym-data";
import { parseButtonReplyEcho } from "@/service/parsers/customer-fields";
import { runWithSessionConcurrencyRetry } from "@/service/sessions/lifecycle";
import { MAX_METADATA_MESSAGE_LENGTH, MAX_SUBSCRIBER_ID_LENGTH } from "./constants-and-errors";
import { isLeadSubmission, resolveGym } from "./tenant-resolver";
import { persistSessionAnswers } from "./answer-persistence";
import {
  computeLeadQualificationUpdates,
  describeIngestedActivity,
  isButtonEchoDuplicate,
  resolveConversationalTrialBooking,
} from "./ingestion-helpers";
import {
  extractConversationalInputs,
  inspectCustomerVerificationState,
  resolveOrCreateSessionInTx,
  upsertBotSailorCustomer,
  upsertPendingTrialInTx,
} from "./ingestion-persistence";

function buildSkippedResult(params: {
  gymId: string;
  gymName: string;
  phoneE164: string;
  message: string;
  reason?: string;
  parsed?: ParsedBotSailorData;
  existingCustomer?: {
    id: string;
    name: string | null;
    lead: { id: string; status: string; calculatedPriority: string } | null;
  } | null;
}): BotSailorIngestResult {
  const { gymId, gymName, phoneE164, message, reason, parsed, existingCustomer } = params;
  return {
    success: true,
    status: "skipped",
    action: "skipped",
    message,
    reason,
    gymId,
    gymName,
    customerId: existingCustomer?.id,
    leadId: existingCustomer?.lead?.id,
    customerPhone: phoneE164,
    customerName: existingCustomer?.name,
    leadStatus: existingCustomer?.lead?.status,
    leadPriority: existingCustomer?.lead?.calculatedPriority,
    answersCount: 0,
    eventType: parsed?.eventType,
    sourceType: parsed?.sourceType,
  };
}

/**
 * Core business ingestion:
 * - Resolves tenant Gym with authorization enforcement
 * - Filters out non-customer events (outbound bot messages, delivery/read receipts, retries, UNKNOWN)
 *   before creating or bumping EnquirySession activity timestamps
 * - Upserts Customer, permanent Lead, EnquirySession (with 24h expiry), AnswerHistory, TrialRequest
 */
export async function ingestBotSailorSubmission(
  parsed: ParsedBotSailorData,
  providedSecret?: string | null,
  options?: { verifiedGymId?: string }
): Promise<BotSailorIngestResult> {
  const gym = await resolveGym(parsed.targetGymIdentifier, providedSecret, options);
  const { phoneE164, messageText, subscriberId } = parsed;

  const qualification = isLeadSubmission(parsed);
  if (!qualification.isLead) {
    await prisma.activityEvent.create({
      data: {
        gymId: gym.id,
        type: "BOTSAILOR_WEBHOOK_SKIPPED",
        description: qualification.reason || "Message received; no lead submission data.",
        metadata: {
          source: "BOTSAILOR",
          status: "SKIPPED",
          phoneE164,
          reason: qualification.reason,
          messagePreview: messageText ? messageText.slice(0, 80) : undefined,
        },
      },
    });
    return buildSkippedResult({
      gymId: gym.id,
      gymName: gym.name,
      phoneE164,
      message:
        "Webhook event acknowledged; no lead created because payload did not contain qualification data.",
      reason: qualification.reason,
    });
  }

  if (parsed.eventType === "NON_CUSTOMER_EVENT") {
    const existingCustomer = await prisma.customer.findUnique({
      where: { gymId_phoneE164: { gymId: gym.id, phoneE164 } },
      include: { lead: true },
    });

    await prisma.activityEvent.create({
      data: {
        gymId: gym.id,
        customerId: existingCustomer?.id,
        leadId: existingCustomer?.lead?.id,
        type: "BOTSAILOR_WEBHOOK_SKIPPED",
        description:
          "Non-customer BotSailor webhook (outbound bot message or status receipt) ignored",
        metadata: {
          source: "BOTSAILOR",
          status: "SKIPPED",
          action: "skipped",
          sourceType: parsed.sourceType,
          eventType: parsed.eventType,
          phoneE164,
          eventId: parsed.eventId || undefined,
          rawKeys: Object.keys(parsed.rawPayload || {}).slice(0, 20),
        },
      },
    });

    return buildSkippedResult({
      gymId: gym.id,
      gymName: gym.name,
      phoneE164,
      message: `Non-customer webhook event ignored for ${phoneE164} at ${gym.name} without altering session lifecycle.`,
      reason:
        "Outgoing bot messages and delivery/read receipts do not start or extend customer sessions.",
      parsed,
      existingCustomer,
    });
  }

  return runWithSessionConcurrencyRetry(() =>
    prisma.$transaction(
      async (tx) => {
        const now = new Date();
        const existingCustomer = await tx.customer.findUnique({
          where: { gymId_phoneE164: { gymId: gym.id, phoneE164 } },
          include: { lead: true },
        });

        // Deduplicate internal webhook retries by eventId BEFORE touching session inactivity timers
        if (parsed.eventId && existingCustomer) {
          const duplicateByEventId = await tx.activityEvent.findFirst({
            where: {
              gymId: gym.id,
              customerId: existingCustomer.id,
              metadata: { path: ["eventId"], equals: parsed.eventId },
            },
          });

          if (duplicateByEventId) {
            return buildSkippedResult({
              gymId: gym.id,
              gymName: gym.name,
              phoneE164,
              message: `Duplicate BotSailor webhook event "${parsed.eventId}" acknowledged and deduplicated.`,
              reason: "Internal webhook retry ignored without extending session activity.",
              parsed,
              existingCustomer,
            });
          }
        }

        const effectiveTrialBooking = await resolveConversationalTrialBooking({
          tx,
          parsed,
          existingCustomerId: existingCustomer?.id,
        });

        // Unclassified UNKNOWN payloads (without trial booking) must NOT create or extend sessions
        if (parsed.eventType === "UNKNOWN" && !effectiveTrialBooking) {
          const boundedSubscriberId = subscriberId
            ? subscriberId.slice(0, MAX_SUBSCRIBER_ID_LENGTH)
            : undefined;
          const safeRawKeys = Object.keys(parsed.rawPayload || {}).slice(0, 20);

          await tx.activityEvent.create({
            data: {
              gymId: gym.id,
              customerId: existingCustomer?.id,
              leadId: existingCustomer?.lead?.id,
              type: "BOTSAILOR_UNKNOWN_EVENT",
              description: "Unclassified BotSailor webhook payload received",
              metadata: {
                source: "BOTSAILOR",
                status: "SKIPPED",
                action: "skipped",
                sourceType: parsed.sourceType,
                eventType: "UNKNOWN",
                phoneE164,
                subscriberId: boundedSubscriberId,
                eventId: parsed.eventId || undefined,
                conversationId: parsed.conversationId || undefined,
                rawKeys: safeRawKeys,
              },
            },
          });

          return buildSkippedResult({
            gymId: gym.id,
            gymName: gym.name,
            phoneE164,
            message: `Payload received and logged as unclassified event for ${phoneE164} at ${gym.name}.`,
            reason: "Unrecognized event type or payload structure.",
            parsed,
            existingCustomer,
          });
        }

        const buttonReplyEchoTitle = parseButtonReplyEcho(messageText);
        if (
          existingCustomer &&
          (await isButtonEchoDuplicate({
            tx,
            gymId: gym.id,
            customerId: existingCustomer.id,
            eventType: parsed.eventType,
            buttonTitle: parsed.buttonTitle,
            buttonReplyEchoTitle,
          }))
        ) {
          return buildSkippedResult({
            gymId: gym.id,
            gymName: gym.name,
            phoneE164,
            message: `Duplicate button interaction for "${
              buttonReplyEchoTitle || parsed.buttonTitle
            }" acknowledged and deduplicated.`,
            reason: "Duplicate button interaction already recorded.",
            parsed,
            existingCustomer,
          });
        }

        const isExisting = Boolean(existingCustomer);
        const action: "created" | "updated" = isExisting ? "updated" : "created";
        const answers = { ...parsed.answers };

        const verification = await inspectCustomerVerificationState(tx, existingCustomer?.id, now);
        const incoming = extractConversationalInputs({ parsed, verification });

        if (incoming.incomingGender) answers["gender"] = incoming.incomingGender.toLowerCase();
        if (incoming.incomingAge) answers["age"] = incoming.incomingAge;
        if (incoming.incomingGoal) {
          answers["fitness_goal"] = incoming.incomingGoal;
          answers["primary_goal"] = incoming.incomingGoal;
        }
        if (incoming.incomingName) answers["customer_name"] = incoming.incomingName;

        const customer = await upsertBotSailorCustomer({
          tx,
          gymId: gym.id,
          parsed,
          existingCustomer,
          incoming,
          verification,
        });

        const customerId = customer.id;
        const customerName = customer.name;
        const isTrialBooking = Boolean(effectiveTrialBooking);

        const { createStatus, createPriority, createProgress, leadUpdateData } =
          computeLeadQualificationUpdates({
            parsed,
            answers,
            isTrialBooking,
            incomingSignals: incoming,
            existingLead: customer.lead,
          });

        const lead = await tx.lead.upsert({
          where: { customerId },
          create: {
            gymId: gym.id,
            customerId,
            status: createStatus,
            calculatedPriority: createPriority,
            enquiryProgress: createProgress,
          },
          update: leadUpdateData,
        });

        const leadId = lead.id;
        const leadStatus = lead.status;
        const leadPriority = lead.calculatedPriority;

        const sessionResult = await resolveOrCreateSessionInTx({
          tx,
          gymId: gym.id,
          customerId,
          leadId,
          eventType: parsed.eventType,
          now,
        });
        const session = sessionResult.session;

        await tx.enquirySession.update({
          where: { id: session.id },
          data: { progress: createProgress },
        });

        const completionRawEvent = (parsed.rawPayload?.event || parsed.rawPayload?.event_type || "")
          .toString()
          .toLowerCase()
          .trim();
        const completionRawAction = (parsed.rawPayload?.action || "")
          .toString()
          .toLowerCase()
          .trim();

        const isFlowCompleted =
          parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION" &&
          Boolean(
            completionRawEvent === "flow_completed" ||
            completionRawEvent === "questionnaire_completed" ||
            completionRawAction === "flow_completed" ||
            completionRawAction === "questionnaire_completed" ||
            completionRawAction === "completed" ||
            parsed.rawPayload?.status === "completed"
          );

        if (isFlowCompleted && session.status === "ACTIVE") {
          const completedAt = new Date(
            Math.max(Date.now(), sessionResult.eventBaseTimestamp.getTime())
          );
          await tx.enquirySession.update({
            where: { id: session.id },
            data: { status: "COMPLETED", completedAt },
          });
          session.status = "COMPLETED";
        }

        const answersCount = await persistSessionAnswers({
          tx,
          sessionId: session.id,
          sessionStatus: session.status,
          eventType: parsed.eventType,
          submissionAnswers: answers,
          conversationalInputs: {
            ...incoming,
            hasVerifiedCustomerName: verification.hasVerifiedCustomerName,
          },
        });

        let trialBooked = false;
        let trialRequestId: string | null = null;
        if (effectiveTrialBooking) {
          trialRequestId = await upsertPendingTrialInTx({
            tx,
            gymId: gym.id,
            customerId,
            leadId,
            sessionId: session.id,
            trialBooking: effectiveTrialBooking,
          });
          trialBooked = true;
        }

        const { eventType, eventDescription } = describeIngestedActivity({
          parsed,
          trialBooked,
          isFlowCompleted,
          answersCount,
          buttonReplyEchoTitle,
          isExisting,
        });

        const boundedSubscriberId = subscriberId
          ? subscriberId.slice(0, MAX_SUBSCRIBER_ID_LENGTH)
          : undefined;
        const boundedMessageText = messageText
          ? messageText.slice(0, MAX_METADATA_MESSAGE_LENGTH)
          : undefined;
        const importedProfile =
          !isExisting &&
          parsed.subscriberCustomFields &&
          Object.keys(parsed.subscriberCustomFields).length > 0
            ? parsed.subscriberCustomFields
            : undefined;

        await tx.activityEvent.create({
          data: {
            gymId: gym.id,
            customerId,
            leadId,
            sessionId: session.id,
            trialRequestId: trialRequestId || undefined,
            type: eventType,
            description: eventDescription,
            createdAt: sessionResult.eventBaseTimestamp,
            metadata: {
              source: "BOTSAILOR",
              status: "SUCCESS",
              action,
              sourceType: parsed.sourceType,
              eventType: parsed.eventType,
              phoneE164,
              subscriberId: boundedSubscriberId,
              conversationId: parsed.conversationId || undefined,
              eventId: parsed.eventId || undefined,
              messageText: boundedMessageText,
              buttonTitle: parsed.buttonTitle || buttonReplyEchoTitle || undefined,
              buttonPayload: parsed.buttonPayload || undefined,
              isButtonEcho: Boolean(buttonReplyEchoTitle),
              isMenuSelection: parsed.isMenuSelection || undefined,
              menuTitle: parsed.menuTitle || undefined,
              eventTimestamp: parsed.eventTimestamp
                ? parsed.eventTimestamp.toISOString()
                : undefined,
              answersCount,
              trialBooked,
              sessionAction: sessionResult.action,
              restartedAfterAbandonment: sessionResult.restartedAfterAbandonment || undefined,
              importedProfile: importedProfile
                ? (importedProfile as Prisma.InputJsonValue)
                : undefined,
            },
          },
        });

        invalidateGymCache(gym.id);
        return {
          success: true,
          status: "success",
          action,
          message: isExisting
            ? `Successfully updated existing lead for ${phoneE164} at ${gym.name}.`
            : `Successfully created new lead for ${phoneE164} at ${gym.name}.`,
          gymId: gym.id,
          gymName: gym.name,
          customerId,
          leadId,
          customerPhone: phoneE164,
          customerName,
          leadStatus,
          leadPriority,
          trialBooked,
          answersCount,
          eventType: parsed.eventType,
          sourceType: parsed.sourceType,
          sessionId: session.id,
          sessionStatus: session.status,
          isNewSession: sessionResult.isNewSession,
          restartedAfterAbandonment: sessionResult.restartedAfterAbandonment,
        };
      },
      { maxWait: 15000, timeout: 35000 }
    )
  );
}
