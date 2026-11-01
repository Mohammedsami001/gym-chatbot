import { prisma } from "@/lib/prisma";
import type { Prisma, Gender } from "@/generated/prisma/client";
import type {
  QuestionnaireConfig,
} from "@/lib/chatbot-schema";
import { isQuestionVisibleInPreview } from "@/lib/chatbot-schema";
import { validateCustomerName } from "./question-flow";

/**
 * Persists an answer to AnswerHistory with revision incrementation.
 * Updates Customer core profile attributes (name, age, gender) if applicable.
 * Invalidates downstream answers that are no longer applicable.
 */
export async function persistAnswer(params: {
  gymId: string;
  customerId: string;
  leadId: string;
  sessionId: string;
  questionKey: string;
  value: unknown;
  config: QuestionnaireConfig;
  allCurrentAnswers: Record<string, unknown>;
  txOrPrisma?: Prisma.TransactionClient | typeof prisma;
}): Promise<Record<string, unknown>> {
  const {
    gymId,
    customerId,
    leadId,
    sessionId,
    questionKey,
    value,
    config,
    allCurrentAnswers,
    txOrPrisma = prisma,
  } = params;

  // 1. Determine revision
  const existingAnswers = await txOrPrisma.answerHistory.findMany({
    where: {
      sessionId,
      questionKey,
    },
    orderBy: { revision: "desc" },
  });

  const maxRevision =
    existingAnswers.length > 0 ? existingAnswers[0].revision : 0;
  const isUpdate = existingAnswers.length > 0;

  // 2. Mark previous current answers as false
  if (isUpdate) {
    await txOrPrisma.answerHistory.updateMany({
      where: {
        sessionId,
        questionKey,
        isCurrent: true,
      },
      data: { isCurrent: false },
    });
  }

  // 3. Create new current AnswerHistory
  await txOrPrisma.answerHistory.create({
    data: {
      sessionId,
      questionKey,
      value: value as unknown as Prisma.InputJsonValue,
      revision: maxRevision + 1,
      isCurrent: true,
    },
  });

  // 4. Update working answer map
  const updatedAnswers = { ...allCurrentAnswers, [questionKey]: value };

  // 5. Update Customer profile if relevant
  if (questionKey === "customer_name" && typeof value === "string") {
    const valCheck = validateCustomerName(value);
    if (valCheck.isValid && valCheck.name) {
      await txOrPrisma.customer.update({
        where: { id: customerId },
        data: { name: valCheck.name },
      });
    }
  } else if (questionKey === "age" && typeof value === "number") {
    await txOrPrisma.customer.update({
      where: { id: customerId },
      data: { age: value },
    });
  } else if (questionKey === "gender" && typeof value === "string") {
    let genderEnum: Gender | null = null;
    const lower = value.toLowerCase();
    if (lower === "male") genderEnum = "MALE";
    else if (lower === "female") genderEnum = "FEMALE";
    else if (lower === "other") genderEnum = "OTHER";
    else if (lower === "prefer_not_to_say") genderEnum = "PREFER_NOT_TO_SAY";

    if (genderEnum) {
      await txOrPrisma.customer.update({
        where: { id: customerId },
        data: { gender: genderEnum },
      });
    }
  }

  // 6. Dependent Answer Invalidation:
  // Check any questions that depend on this questionKey
  const dependentQuestions = config.questions.filter(
    (q) => q.conditionalRule?.dependsOnQuestionKey === questionKey
  );

  for (const depQ of dependentQuestions) {
    const check = isQuestionVisibleInPreview(depQ, updatedAnswers);
    if (!check.isVisible && depQ.key in updatedAnswers) {
      // Invalidate downstream answer
      await txOrPrisma.answerHistory.updateMany({
        where: {
          sessionId,
          questionKey: depQ.key,
          isCurrent: true,
        },
        data: { isCurrent: false },
      });
      delete updatedAnswers[depQ.key];
    }
  }

  // 7. Record activity event
  await txOrPrisma.activityEvent.create({
    data: {
      gymId,
      customerId,
      leadId,
      sessionId,
      type: isUpdate
        ? "QUESTIONNAIRE_ANSWER_UPDATED"
        : "QUESTIONNAIRE_ANSWER_RECORDED",
      description: isUpdate
        ? `Customer updated answer for "${questionKey}" (revision ${maxRevision + 1})`
        : `Customer answered "${questionKey}"`,
      metadata: {
        sessionId,
        questionKey,
        revision: maxRevision + 1,
        value: value as unknown as Prisma.InputJsonValue,
      },
    },
  });

  return updatedAnswers;
}
