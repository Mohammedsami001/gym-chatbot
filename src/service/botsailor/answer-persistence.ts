import type { Prisma } from "@/generated/prisma/client";

/**
 * Inserts a new AnswerHistory revision for `(sessionId, questionKey)` while marking
 * prior current revisions `isCurrent = false` inside the active transaction.
 */
async function appendAnswerRevision(
  tx: Prisma.TransactionClient,
  sessionId: string,
  questionKey: string,
  value: unknown
): Promise<boolean> {
  if (value === undefined || value === null || value === "") {
    return false;
  }

  const existingAnswers = await tx.answerHistory.findMany({
    where: {
      sessionId,
      questionKey,
    },
    orderBy: { revision: "desc" },
  });

  const maxRevision = existingAnswers.length > 0 ? existingAnswers[0].revision : 0;

  if (existingAnswers.length > 0) {
    await tx.answerHistory.updateMany({
      where: {
        sessionId,
        questionKey,
        isCurrent: true,
      },
      data: { isCurrent: false },
    });
  }

  await tx.answerHistory.create({
    data: {
      sessionId,
      questionKey,
      value: value as Prisma.InputJsonValue,
      revision: maxRevision + 1,
      isCurrent: true,
    },
  });

  return true;
}

/**
 * Persists questionnaire submission or active conversational answers with versioned revision history.
 */
export async function persistSessionAnswers(params: {
  tx: Prisma.TransactionClient;
  sessionId: string;
  sessionStatus: string;
  eventType: string;
  submissionAnswers: Record<string, unknown>;
  conversationalInputs: {
    incomingName: string | null;
    hasVerifiedCustomerName: boolean;
    incomingAge: number | null;
    incomingGender: string | null;
    incomingGoal: string | null;
  };
}): Promise<number> {
  const { tx, sessionId, sessionStatus, eventType, submissionAnswers, conversationalInputs } =
    params;

  let answersCount = 0;

  if (eventType === "CUSTOMER_DETAILS_SUBMISSION") {
    for (const [key, val] of Object.entries(submissionAnswers)) {
      if (await appendAnswerRevision(tx, sessionId, key, val)) {
        answersCount++;
      }
    }
    return answersCount;
  }

  if (sessionStatus === "ACTIVE") {
    const entriesToPersist: Array<[string, unknown]> = [];
    if (conversationalInputs.incomingName && !conversationalInputs.hasVerifiedCustomerName) {
      entriesToPersist.push(["customer_name", conversationalInputs.incomingName]);
    }
    if (conversationalInputs.incomingAge) {
      entriesToPersist.push(["age", conversationalInputs.incomingAge]);
    }
    if (conversationalInputs.incomingGender) {
      entriesToPersist.push(["gender", conversationalInputs.incomingGender.toLowerCase()]);
    }
    if (conversationalInputs.incomingGoal) {
      entriesToPersist.push(["fitness_goal", conversationalInputs.incomingGoal]);
      entriesToPersist.push(["primary_goal", conversationalInputs.incomingGoal]);
    }

    for (const [key, val] of entriesToPersist) {
      if (await appendAnswerRevision(tx, sessionId, key, val)) {
        answersCount++;
      }
    }
  }

  return answersCount;
}
