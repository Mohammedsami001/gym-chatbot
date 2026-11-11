import { prisma } from "@/lib/prisma";
import type { Prisma, QuestionnaireVersion } from "@/generated/prisma/client";
import type { ActiveSessionContext } from "./types";
import type { QuestionnaireConfig } from "@/lib/chatbot-schema";
import { ensureDraftExistsForGym } from "@/lib/chatbot-config";
import {
  resolveActiveSessionForCustomerTx,
  runWithSessionConcurrencyRetry,
} from "@/service/sessions/lifecycle";
import { validateCustomerName } from "./question-flow";

/**
 * Resolves the latest PUBLISHED questionnaire version (falling back to latest DRAFT,
 * or initializing a default DRAFT if none exist).
 */
export async function resolveTargetQuestionnaireVersion(
  gymId: string,
  txOrPrisma: Prisma.TransactionClient | typeof prisma = prisma
): Promise<QuestionnaireVersion> {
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

  return targetVersion;
}

/**
 * Resolves the currently active EnquirySession for the customer, enforcing 24h inactivity
 * abandonment, concurrency-safe creation, and questionnaire version invariance.
 */
export async function getOrCreateActiveSession(
  gymId: string,
  customerId: string,
  leadId: string,
  txOrPrisma: Prisma.TransactionClient | typeof prisma = prisma,
  options?: {
    now?: Date;
    inactivityTimeoutMs?: number;
    touchCustomerActivity?: boolean;
  }
): Promise<ActiveSessionContext> {
  const executeInTx = async (tx: Prisma.TransactionClient): Promise<ActiveSessionContext> => {
    const existingActive = await tx.enquirySession.findFirst({
      where: { gymId, customerId, status: "ACTIVE" },
      orderBy: [{ startedAt: "desc" }, { id: "desc" }],
      select: { questionnaireVersionId: true },
    });

    const fallbackVersion = existingActive?.questionnaireVersionId
      ? null
      : await resolveTargetQuestionnaireVersion(gymId, tx);

    const resolved = await resolveActiveSessionForCustomerTx({
      tx,
      gymId,
      customerId,
      leadId,
      questionnaireVersionId: existingActive?.questionnaireVersionId ?? fallbackVersion?.id ?? null,
      now: options?.now,
      inactivityTimeoutMs: options?.inactivityTimeoutMs,
      allowCompletedReuse: false,
      touchCustomerActivity: options?.touchCustomerActivity ?? true,
    });

    const sessionRecord = await tx.enquirySession.findUniqueOrThrow({
      where: { id: resolved.session.id },
      include: {
        questionnaireVersion: true,
        answers: {
          where: { isCurrent: true },
          orderBy: { answeredAt: "asc" },
        },
      },
    });

    const targetVersion =
      sessionRecord.questionnaireVersion ??
      (await resolveTargetQuestionnaireVersion(gymId, tx));

    const config = targetVersion.config as unknown as QuestionnaireConfig;
    const currentAnswers: Record<string, unknown> = {};
    for (const ans of sessionRecord.answers) {
      if (ans.questionKey === "customer_name") {
        const check = validateCustomerName(
          typeof ans.value === "string" ? ans.value : String(ans.value)
        );
        if (!check.isValid) {
          continue;
        }
      }
      currentAnswers[ans.questionKey] = ans.value;
    }

    let activeQuestionKey = sessionRecord.currentQuestionKey;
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
      await updateSessionCurrentQuestion(sessionRecord.id, "customer_name", tx);
    }

    return {
      session: {
        id: sessionRecord.id,
        gymId: sessionRecord.gymId,
        customerId: sessionRecord.customerId,
        leadId: sessionRecord.leadId,
        questionnaireVersionId: sessionRecord.questionnaireVersionId,
        status: sessionRecord.status,
        currentQuestionKey: activeQuestionKey,
        startedAt: sessionRecord.startedAt,
        completedAt: sessionRecord.completedAt,
      },
      config,
      versionNumber: targetVersion.version,
      currentAnswers,
      isNewSession: resolved.isNewSession,
      restartedAfterAbandonment: resolved.restartedAfterAbandonment,
    };
  };

  if (txOrPrisma !== prisma) {
    return executeInTx(txOrPrisma as Prisma.TransactionClient);
  }

  return runWithSessionConcurrencyRetry(() =>
    prisma.$transaction(async (tx) => executeInTx(tx), { maxWait: 15000, timeout: 30000 })
  );
}

/**
 * Updates the currentQuestionKey on an active session without modifying customer inactivity timestamps.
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
 * Marks current active session as ABANDONED, preserving all answers and lastCustomerActivityAt,
 * and starts a fresh new session using latest published questionnaire.
 */
export async function restartEnquirySession(
  gymId: string,
  customerId: string,
  leadId: string,
  currentSessionId: string,
  txOrPrisma: Prisma.TransactionClient | typeof prisma = prisma
): Promise<ActiveSessionContext> {
  const now = new Date();

  await txOrPrisma.enquirySession.update({
    where: { id: currentSessionId },
    data: {
      status: "ABANDONED",
      abandonedAt: now,
    },
  });

  await txOrPrisma.activityEvent.create({
    data: {
      gymId,
      customerId,
      leadId,
      sessionId: currentSessionId,
      type: "ENQUIRY_SESSION_ABANDONED",
      createdAt: now,
      description: "Enquiry session abandoned by customer (Restart requested)",
      metadata: { previousSessionId: currentSessionId, reason: "RESTART_COMMAND" },
    },
  });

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

  return getOrCreateActiveSession(gymId, customerId, leadId, txOrPrisma, {
    now: new Date(now.getTime() + 1),
  });
}
