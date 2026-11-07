import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { ActiveSessionContext } from "./types";
import type { QuestionnaireConfig } from "@/lib/chatbot-schema";
import { ensureDraftExistsForGym } from "@/lib/chatbot-config";
import { validateCustomerName } from "./question-flow";

/**
 * Resolves the currently active EnquirySession for the customer,
 * or starts a new one linked to the gym's latest published questionnaire version.
 * Guarantees that only ONE active session exists per customer per gym.
 * Preserves questionnaire version invariance across session lifecycle.
 */
export async function getOrCreateActiveSession(
  gymId: string,
  customerId: string,
  leadId: string,
  txOrPrisma: Prisma.TransactionClient | typeof prisma = prisma
): Promise<ActiveSessionContext> {
  // 1. Look for existing ACTIVE session (deterministic ordering, most recent first)
  let existingActive = await txOrPrisma.enquirySession.findFirst({
    where: {
      gymId,
      customerId,
      status: "ACTIVE",
    },
    orderBy: { startedAt: "desc" },
    include: {
      questionnaireVersion: true,
      answers: {
        where: { isCurrent: true },
        orderBy: { answeredAt: "asc" },
      },
    },
  });

  // If an active session exists but lacks a questionnaireVersion, attach targetVersion to heal it
  // Resolves Devin Issue 1 (First-touch leads acquire duplicate active sessions)
  if (existingActive && !existingActive.questionnaireVersion) {
    let targetVersion = await txOrPrisma.questionnaireVersion.findFirst({
      where: {
        gymId,
        status: "PUBLISHED",
      },
      orderBy: { version: "desc" },
    });

    if (!targetVersion) {
      targetVersion = await txOrPrisma.questionnaireVersion.findFirst({
        where: {
          gymId,
          status: "DRAFT",
        },
        orderBy: { version: "desc" },
      });
    }

    if (!targetVersion) {
      const init = await ensureDraftExistsForGym(gymId);
      targetVersion = await txOrPrisma.questionnaireVersion.findUniqueOrThrow({
        where: { id: init.draft.id },
      });
    }

    const updated = await txOrPrisma.enquirySession.update({
      where: { id: existingActive.id },
      data: { questionnaireVersionId: targetVersion.id },
      include: {
        questionnaireVersion: true,
        answers: {
          where: { isCurrent: true },
          orderBy: { answeredAt: "asc" },
        },
      },
    });
    existingActive = updated;
  }

  if (existingActive && existingActive.questionnaireVersion) {
    const config = existingActive.questionnaireVersion
      .config as unknown as QuestionnaireConfig;
    const currentAnswers: Record<string, unknown> = {};
    for (const ans of existingActive.answers) {
      if (ans.questionKey === "customer_name") {
        const check = validateCustomerName(typeof ans.value === "string" ? ans.value : String(ans.value));
        if (!check.isValid) {
          continue; // skip invalid stored name answer
        }
      }
      currentAnswers[ans.questionKey] = ans.value;
    }

    let activeQuestionKey = existingActive.currentQuestionKey;
    const nameQuestionConfigured = config.questions.some(
      (q) => q.key === "customer_name" && q.isEnabled
    );
    if (
      activeQuestionKey &&
      activeQuestionKey !== "customer_name" &&
      !("customer_name" in currentAnswers) &&
      nameQuestionConfigured
    ) {
      activeQuestionKey = "customer_name";
      await updateSessionCurrentQuestion(existingActive.id, "customer_name", txOrPrisma);
    }

    return {
      session: {
        id: existingActive.id,
        gymId: existingActive.gymId,
        customerId: existingActive.customerId,
        leadId: existingActive.leadId,
        questionnaireVersionId: existingActive.questionnaireVersionId,
        status: existingActive.status,
        currentQuestionKey: activeQuestionKey,
        startedAt: existingActive.startedAt,
        completedAt: existingActive.completedAt,
      },
      config,
      versionNumber: existingActive.questionnaireVersion.version,
      currentAnswers,
    };
  }

  // 2. Resolve target questionnaire version for new session
  // Rule: Prefer latest PUBLISHED version. Fallback to active DRAFT if no published version.
  let targetVersion = await txOrPrisma.questionnaireVersion.findFirst({
    where: {
      gymId,
      status: "PUBLISHED",
    },
    orderBy: { version: "desc" },
  });

  if (!targetVersion) {
    targetVersion = await txOrPrisma.questionnaireVersion.findFirst({
      where: {
        gymId,
        status: "DRAFT",
      },
      orderBy: { version: "desc" },
    });
  }

  if (!targetVersion) {
    // If no version exists in DB at all, ensure draft exists
    const init = await ensureDraftExistsForGym(gymId);
    targetVersion = await txOrPrisma.questionnaireVersion.findUniqueOrThrow({
      where: { id: init.draft.id },
    });
  }

  const config = targetVersion.config as unknown as QuestionnaireConfig;

  // 3. Create fresh EnquirySession
  const newSession = await txOrPrisma.enquirySession.create({
    data: {
      gymId,
      customerId,
      leadId,
      questionnaireVersionId: targetVersion.id,
      status: "ACTIVE",
      currentQuestionKey: null,
    },
  });

  await txOrPrisma.activityEvent.create({
    data: {
      gymId,
      customerId,
      leadId,
      sessionId: newSession.id,
      type: "ENQUIRY_SESSION_STARTED",
      description: `New enquiry session started using Questionnaire Version ${targetVersion.version}`,
      metadata: {
        sessionId: newSession.id,
        version: targetVersion.version,
        status: targetVersion.status,
      },
    },
  });

  return {
    session: {
      id: newSession.id,
      gymId: newSession.gymId,
      customerId: newSession.customerId,
      leadId: newSession.leadId,
      questionnaireVersionId: newSession.questionnaireVersionId,
      status: newSession.status,
      currentQuestionKey: newSession.currentQuestionKey,
      startedAt: newSession.startedAt,
      completedAt: newSession.completedAt,
    },
    config,
    versionNumber: targetVersion.version,
    currentAnswers: {},
  };
}

/**
 * Updates the currentQuestionKey on an active session.
 */
export async function updateSessionCurrentQuestion(
  sessionId: string,
  questionKey: string | null,
  txOrPrisma: Prisma.TransactionClient | typeof prisma = prisma
): Promise<void> {
  await txOrPrisma.enquirySession.update({
    where: { id: sessionId },
    data: { currentQuestionKey: questionKey },
  });
}

/**
 * Marks an active enquiry session as COMPLETED.
 */
export async function markSessionCompleted(
  sessionId: string,
  gymId: string,
  customerId: string,
  leadId: string,
  txOrPrisma: Prisma.TransactionClient | typeof prisma = prisma
): Promise<void> {
  await txOrPrisma.enquirySession.update({
    where: { id: sessionId },
    data: {
      status: "COMPLETED",
      completedAt: new Date(),
    },
  });

  await txOrPrisma.activityEvent.create({
    data: {
      gymId,
      customerId,
      leadId,
      sessionId,
      type: "ENQUIRY_SESSION_COMPLETED",
      description: "Customer completed the fitness enquiry questionnaire",
      metadata: { sessionId },
    },
  });
}

/**
 * Handles the START OVER command:
 * Marks current active session as ABANDONED, preserving all answers,
 * and starts a fresh new session using latest published questionnaire.
 */
export async function restartEnquirySession(
  gymId: string,
  customerId: string,
  leadId: string,
  currentSessionId: string,
  txOrPrisma: Prisma.TransactionClient | typeof prisma = prisma
): Promise<ActiveSessionContext> {
  // 1. Mark existing session ABANDONED
  await txOrPrisma.enquirySession.update({
    where: { id: currentSessionId },
    data: {
      status: "ABANDONED",
      abandonedAt: new Date(),
    },
  });

  await txOrPrisma.activityEvent.create({
    data: {
      gymId,
      customerId,
      leadId,
      sessionId: currentSessionId,
      type: "ENQUIRY_SESSION_ABANDONED",
      description: "Enquiry session abandoned by customer (Restart requested)",
      metadata: { previousSessionId: currentSessionId },
    },
  });

  // Sanitize customer name if it was previously set to an invalid name
  const customer = await txOrPrisma.customer.findUnique({
    where: { id: customerId },
    select: { name: true },
  });
  if (customer?.name && !validateCustomerName(customer.name).isValid) {
    await txOrPrisma.customer.update({
      where: { id: customerId },
      data: { name: null },
    });
  }

  // 2. Start a fresh session
  return getOrCreateActiveSession(gymId, customerId, leadId, txOrPrisma);
}
