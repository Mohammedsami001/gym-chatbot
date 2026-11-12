import { prisma } from "@/lib/prisma";
import type { InboundMessagePayload, ConversationEngineResult, OutboundMessage } from "./types";
import { normalizePhoneE164 } from "./phone";
import { resolveCustomerAndLead } from "./customer-lead";
import { getOrCreateActiveSession, updateSessionCurrentQuestion } from "./session-manager";
import {
  findNextApplicableQuestion,
  formatQuestionPrompt,
  parseAndValidateAnswer,
  getApplicableQuestions,
  isNameQuestion,
} from "./question-flow";
import { persistAnswer } from "./answer-store";
import {
  detectCommand,
  handleGlobalCommand,
  handleQuestionnaireCompletion,
} from "./intent-handler";
import {
  checkAndRecordInboundMessage,
  markInboundMessageProcessed,
  markInboundMessageFailed,
} from "./idempotency";

/**
 * Master Server-Side Conversation Engine entry point.
 *
 * Receives a normalized inbound message payload from a customer,
 * enforces multi-tenant boundaries and idempotency, progresses
 * through the gym's published questionnaire, validates answers,
 * persists answers and state, and generates structured outbound responses.
 *
 * Provider-agnostic: directly callable from Local Simulator, Tests,
 * or future Meta WhatsApp Cloud API webhooks.
 */
export async function processInboundMessage(
  payload: InboundMessagePayload
): Promise<ConversationEngineResult> {
  const { gymId, fromPhone, text, providerMessageId, providerTimestamp, integrationId } = payload;

  if (!gymId) {
    throw new Error("gymId is required to process conversation.");
  }

  // 1. Resolve Gym and verify active status
  const gym = await prisma.gym.findUnique({
    where: { id: gymId },
    select: { id: true, name: true, slug: true, status: true },
  });

  if (!gym || gym.status !== "ACTIVE") {
    throw new Error(`Gym "${gymId}" not found or inactive.`);
  }

  // 2. Normalize customer phone
  const phoneE164 = normalizePhoneE164(fromPhone);

  // 3. Idempotency Check & Inbound Message Lock
  const inboundCheck = await checkAndRecordInboundMessage({
    gymId: gym.id,
    senderPhoneE164: phoneE164,
    inboundText: text,
    providerMessageId,
    providerTimestamp,
    integrationId,
  });

  if (inboundCheck.isDuplicate && inboundCheck.cachedResult) {
    return inboundCheck.cachedResult;
  }

  const messageRecord = inboundCheck.messageRecord;

  try {
    // 4. Resolve or create Customer and primary Lead (scoped to gym)
    const { customer, lead } = await resolveCustomerAndLead(gym.id, phoneE164);

    // 5. Resolve or create Active EnquirySession (scoped to gym & customer)
    const context = await getOrCreateActiveSession(gym.id, customer.id, lead.id);

    // 6. Check for Global Commands (BACK, START OVER, DELETE, PLANS, JOIN, TRIAL)
    const detected = detectCommand(text);
    if (detected !== "NONE") {
      const commandResult = await handleGlobalCommand({
        command: detected,
        context,
        gymId: gym.id,
        gymName: gym.name,
        customerId: customer.id,
        leadId: lead.id,
      });

      if (commandResult) {
        if (messageRecord) {
          await markInboundMessageProcessed({
            messageRecordId: messageRecord.id,
            result: commandResult,
          });
        }
        return commandResult;
      }
    }

    // 7. Session State: Is session already completed or abandoned?
    if (context.session.status === "COMPLETED") {
      // Completed session: provide menu or offer START OVER
      const result: ConversationEngineResult = {
        success: true,
        messages: [
          {
            text: `You have already completed your fitness questionnaire with ${gym.name}.\n\n• Reply *JOIN* to express interest\n• Reply *TRIAL* to book a free trial\n• Reply *PLANS* to view membership plans\n• Reply *START OVER* to start a fresh assessment`,
            quickReplies: ["JOIN", "TRIAL", "PLANS", "START OVER"],
          },
        ],
        customerId: customer.id,
        leadId: lead.id,
        leadStatus: lead.status,
        calculatedPriority: lead.calculatedPriority,
        sessionId: context.session.id,
        sessionStatus: "COMPLETED",
        currentQuestionKey: null,
        isCompleted: true,
      };

      if (messageRecord) {
        await markInboundMessageProcessed({
          messageRecordId: messageRecord.id,
          result,
        });
      }
      return result;
    }

    // 8. Questionnaire Flow Execution
    const outMessages: OutboundMessage[] = [];
    let updatedAnswers = { ...context.currentAnswers };

    // Case A: Fresh Session (currentQuestionKey is null and no answers yet)
    if (!context.session.currentQuestionKey && Object.keys(updatedAnswers).length === 0) {
      const firstApplicable = findNextApplicableQuestion(context.config, updatedAnswers);

      if (!firstApplicable) {
        // No enabled questions configured
        const result: ConversationEngineResult = {
          success: true,
          messages: [
            {
              text: `${context.config.settings.welcomeMessage}\n\nOur fitness questionnaire is currently being updated. Reply *PLANS* to view our membership options.`,
              quickReplies: ["PLANS", "TRIAL"],
            },
          ],
          customerId: customer.id,
          leadId: lead.id,
          leadStatus: lead.status,
          calculatedPriority: lead.calculatedPriority,
          sessionId: context.session.id,
          sessionStatus: "ACTIVE",
          currentQuestionKey: null,
          isCompleted: false,
        };

        if (messageRecord) {
          await markInboundMessageProcessed({
            messageRecordId: messageRecord.id,
            result,
          });
        }
        return result;
      }

      // Fresh Session: Always send Welcome greeting + intro description + first question
      const welcomeText = `${context.config.settings.welcomeMessage}\n\n_${context.config.settings.introDescription}_`;
      outMessages.push({ text: welcomeText });

      await updateSessionCurrentQuestion(context.session.id, firstApplicable.key);

      const applicableList = getApplicableQuestions(context.config, updatedAnswers);
      const qPrompt = formatQuestionPrompt(firstApplicable, 1, applicableList.length);
      outMessages.push(qPrompt);

      const result: ConversationEngineResult = {
        success: true,
        messages: outMessages,
        customerId: customer.id,
        leadId: lead.id,
        leadStatus: lead.status,
        calculatedPriority: lead.calculatedPriority,
        sessionId: context.session.id,
        sessionStatus: "ACTIVE",
        currentQuestionKey: firstApplicable.key,
        isCompleted: false,
      };

      if (messageRecord) {
        await markInboundMessageProcessed({
          messageRecordId: messageRecord.id,
          result,
        });
      }
      return result;
    }

    // Case B: Processing answer to current question
    const currentQKey = context.session.currentQuestionKey;
    const currentQ = context.config.questions.find((q) => q.key === currentQKey);

    if (!currentQ) {
      // Fallback: cursor somehow points to invalid key, reset to next unanswered
      const nextQ = findNextApplicableQuestion(context.config, updatedAnswers);
      if (nextQ) {
        await updateSessionCurrentQuestion(context.session.id, nextQ.key);
        const prompt = formatQuestionPrompt(nextQ);
        const result: ConversationEngineResult = {
          success: true,
          messages: [prompt],
          customerId: customer.id,
          leadId: lead.id,
          leadStatus: lead.status,
          calculatedPriority: lead.calculatedPriority,
          sessionId: context.session.id,
          sessionStatus: "ACTIVE",
          currentQuestionKey: nextQ.key,
          isCompleted: false,
        };
        if (messageRecord) {
          await markInboundMessageProcessed({
            messageRecordId: messageRecord.id,
            result,
          });
        }
        return result;
      }
    }

    if (currentQ) {
      // Validate incoming answer
      const valResult = parseAndValidateAnswer(currentQ, text);

      if (!valResult.isValid) {
        // Invalid answer: return helpful validation message and re-prompt question
        let errorMsg: OutboundMessage;
        if (isNameQuestion(currentQ)) {
          errorMsg = {
            text:
              valResult.errorMessage ||
              "Please enter your name so we can personalize your experience.",
          };
        } else {
          const prompt = formatQuestionPrompt(currentQ);
          errorMsg = {
            text: `⚠️ ${valResult.errorMessage}\n\n${prompt.text}`,
            quickReplies: prompt.quickReplies,
          };
        }

        const result: ConversationEngineResult = {
          success: true,
          messages: [errorMsg],
          customerId: customer.id,
          leadId: lead.id,
          leadStatus: lead.status,
          calculatedPriority: lead.calculatedPriority,
          sessionId: context.session.id,
          sessionStatus: "ACTIVE",
          currentQuestionKey: currentQ.key,
          isCompleted: false,
        };

        if (messageRecord) {
          await markInboundMessageProcessed({
            messageRecordId: messageRecord.id,
            result,
          });
        }
        return result;
      }

      // Valid answer: persist to AnswerHistory & update customer
      updatedAnswers = await persistAnswer({
        gymId: gym.id,
        customerId: customer.id,
        leadId: lead.id,
        sessionId: context.session.id,
        questionKey: currentQ.key,
        value: valResult.parsedValue,
        config: context.config,
        allCurrentAnswers: updatedAnswers,
      });

      // Find next question
      const nextQ = findNextApplicableQuestion(context.config, updatedAnswers, currentQ.key);

      if (nextQ) {
        // Advance cursor to next question
        await updateSessionCurrentQuestion(context.session.id, nextQ.key);
        await prisma.enquirySession.update({
          where: { id: context.session.id },
          data: { progress: "DETAILS_PENDING" },
        });

        if (
          lead.status === "NEW" ||
          lead.calculatedPriority === "LOW" ||
          lead.enquiryProgress === "GREETING_ONLY" ||
          lead.enquiryProgress === "EXPLORING_MEMBERSHIP"
        ) {
          await prisma.lead.update({
            where: { id: lead.id },
            data: {
              ...(lead.status === "NEW" ? { status: "INTERESTED" } : {}),
              ...(lead.calculatedPriority === "LOW" ? { calculatedPriority: "MEDIUM" } : {}),
              enquiryProgress: "DETAILS_PENDING",
            },
          });
        }

        const applicableList = getApplicableQuestions(context.config, updatedAnswers);
        const nextIdx = applicableList.findIndex((q) => q.key === nextQ.key) + 1;

        const nextPrompt = formatQuestionPrompt(
          nextQ,
          nextIdx > 0 ? nextIdx : undefined,
          applicableList.length
        );

        if (isNameQuestion(currentQ)) {
          const firstName = String(valResult.parsedValue).trim().split(/\s+/)[0];
          outMessages.push({
            text: `Nice to meet you, ${firstName}!\n\n${nextPrompt.text}`,
            quickReplies: nextPrompt.quickReplies,
          });
        } else {
          outMessages.push(nextPrompt);
        }

        const currentLead = await prisma.lead.findUniqueOrThrow({
          where: { id: lead.id },
        });

        const result: ConversationEngineResult = {
          success: true,
          messages: outMessages,
          customerId: customer.id,
          leadId: lead.id,
          leadStatus: currentLead.status,
          calculatedPriority: currentLead.calculatedPriority,
          sessionId: context.session.id,
          sessionStatus: "ACTIVE",
          currentQuestionKey: nextQ.key,
          isCompleted: false,
        };

        if (messageRecord) {
          await markInboundMessageProcessed({
            messageRecordId: messageRecord.id,
            result,
          });
        }
        return result;
      } else {
        // Questionnaire Finished!
        context.currentAnswers = updatedAnswers;
        const completionResult = await handleQuestionnaireCompletion({
          context,
          gymId: gym.id,
          gymName: gym.name,
          customerId: customer.id,
          leadId: lead.id,
        });

        if (messageRecord) {
          await markInboundMessageProcessed({
            messageRecordId: messageRecord.id,
            result: completionResult,
          });
        }
        return completionResult;
      }
    }

    // Default fallback
    const defaultResult: ConversationEngineResult = {
      success: true,
      messages: [
        {
          text: `Welcome to ${gym.name}! Reply *START OVER* to begin your enquiry or *PLANS* to view membership options.`,
          quickReplies: ["START OVER", "PLANS"],
        },
      ],
      customerId: customer.id,
      leadId: lead.id,
      leadStatus: lead.status,
      calculatedPriority: lead.calculatedPriority,
      sessionId: context.session.id,
      sessionStatus: context.session.status,
      currentQuestionKey: context.session.currentQuestionKey,
      isCompleted: false,
    };

    if (messageRecord) {
      await markInboundMessageProcessed({
        messageRecordId: messageRecord.id,
        result: defaultResult,
      });
    }
    return defaultResult;
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Internal conversation engine error";
    if (messageRecord) {
      await markInboundMessageFailed({
        messageRecordId: messageRecord.id,
        error: errorMsg,
      });
    }
    throw err;
  }
}
