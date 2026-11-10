import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { BotSailorIngestResult, ParsedBotSailorData } from "@/lib/botsailor/types";
import { invalidateGymCache } from "@/lib/gym-data";
import { parseButtonReplyEcho } from "@/service/parsers/customer-fields";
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

function buildSkippedQualificationResult(
  gymId: string,
  gymName: string,
  phoneE164: string,
  reason?: string
): BotSailorIngestResult {
  return {
    success: true,
    status: "skipped",
    action: "skipped",
    message:
      "Webhook event acknowledged; no lead created because payload did not contain qualification data.",
    reason,
    gymId,
    gymName,
    customerPhone: phoneE164,
  };
}

/**
 * Core business ingestion:
 * - Resolves tenant Gym with authorization enforcement
 * - Validates minimal qualification (Phone E.164)
 * - Upserts Customer, Lead, EnquirySession, AnswerHistory revisions, TrialRequest
 * - Deduplicates button reply echoes and invalidates tenant cache
 */
export async function ingestBotSailorSubmission(
  parsed: ParsedBotSailorData,
  providedSecret?: string | null
): Promise<BotSailorIngestResult> {
  const gym = await resolveGym(parsed.targetGymIdentifier, providedSecret);
  const { phoneE164, messageText, subscriberId, answers } = parsed;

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
    invalidateGymCache(gym.id);
    return buildSkippedQualificationResult(gym.id, gym.name, phoneE164, qualification.reason);
  }

  const MAX_RETRIES = 3;
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const existingCustomer = await tx.customer.findUnique({
            where: { gymId_phoneE164: { gymId: gym.id, phoneE164 } },
            include: { lead: true },
          });

          const isExisting = Boolean(existingCustomer);
          const action: "created" | "updated" = isExisting ? "updated" : "created";

          const verification = await inspectCustomerVerificationState(tx, existingCustomer?.id);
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
          const effectiveTrialBooking = await resolveConversationalTrialBooking({
            tx,
            parsed,
            existingCustomerId: existingCustomer?.id,
          });
          const isTrialBooking = Boolean(effectiveTrialBooking);

          const { createStatus, createPriority, leadUpdateData } = computeLeadQualificationUpdates({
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
            },
            update: leadUpdateData,
          });

          const leadId = lead.id;
          const leadStatus = lead.status;
          const leadPriority = lead.calculatedPriority;

          const session = await resolveOrCreateSessionInTx({
            tx,
            gymId: gym.id,
            customerId,
            leadId,
            eventType: parsed.eventType,
          });

          if (parsed.eventType === "UNKNOWN" && !effectiveTrialBooking) {
            const boundedSubscriberId = subscriberId
              ? subscriberId.slice(0, MAX_SUBSCRIBER_ID_LENGTH)
              : undefined;
            const safeRawKeys = Object.keys(parsed.rawPayload || {}).slice(0, 20);

            await tx.activityEvent.create({
              data: {
                gymId: gym.id,
                customerId,
                leadId,
                sessionId: session.id,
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

            invalidateGymCache(gym.id);
            return {
              success: true,
              status: "skipped",
              action: "skipped",
              message: `Payload received and logged as unclassified event for ${phoneE164} at ${gym.name}.`,
              reason: "Unrecognized event type or payload structure.",
              gymId: gym.id,
              gymName: gym.name,
              customerId,
              leadId,
              customerPhone: phoneE164,
              customerName,
              leadStatus,
              leadPriority,
              answersCount: 0,
              eventType: "UNKNOWN",
              sourceType: parsed.sourceType,
            };
          }

          const completionRawEvent = (
            parsed.rawPayload?.event ||
            parsed.rawPayload?.event_type ||
            ""
          )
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
            await tx.enquirySession.update({
              where: { id: session.id },
              data: { status: "COMPLETED", completedAt: new Date() },
            });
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

          const buttonReplyEchoTitle = parseButtonReplyEcho(messageText);
          if (
            await isButtonEchoDuplicate({
              tx,
              gymId: gym.id,
              customerId,
              eventType: parsed.eventType,
              buttonTitle: parsed.buttonTitle,
              buttonReplyEchoTitle,
            })
          ) {
            invalidateGymCache(gym.id);
            return {
              success: true,
              status: "skipped",
              action: "skipped",
              message: `Duplicate button interaction for "${
                buttonReplyEchoTitle || parsed.buttonTitle
              }" acknowledged and deduplicated.`,
              reason: "Duplicate button interaction already recorded.",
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
            };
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
          };
        },
        { maxWait: 15000, timeout: 35000 }
      );
    } catch (err: unknown) {
      lastError = err;
      const errObj =
        err && typeof err === "object"
          ? (err as {
              code?: string;
              message?: string;
              meta?: { driverAdapterError?: { message?: string; cause?: { message?: string } } };
            })
          : null;
      const isUniqueConflict =
        errObj?.code === "P2002" ||
        errObj?.message?.includes("Unique constraint failed") ||
        errObj?.meta?.driverAdapterError?.cause?.message?.includes("duplicate key") ||
        errObj?.meta?.driverAdapterError?.message?.includes("UniqueConstraintViolation");

      if (isUniqueConflict && attempt < MAX_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, 50 * attempt));
        continue;
      }

      throw err;
    }
  }

  throw lastError;
}
