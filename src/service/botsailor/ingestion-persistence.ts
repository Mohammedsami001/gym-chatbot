import type { Gender, Lead, Prisma } from "@/generated/prisma/client";
import type { ParsedBotSailorData } from "@/lib/botsailor/types";
import { resolveTargetQuestionnaireVersion } from "@/lib/conversation/session-manager";
import { computeSessionInactivityCutoff } from "@/config/session";
import {
  isSessionInactivityExpired,
  resolveActiveSessionForCustomerTx,
  type ResolvedActiveSessionTxResult,
} from "@/service/sessions/lifecycle";
import {
  isCustomerNameText,
  isFitnessGoalText,
  normalizeFitnessGoal,
} from "@/lib/botsailor/activity-matcher";
import { parseAgeFromText, parseGender } from "@/service/parsers/customer-fields";

export async function inspectCustomerVerificationState(
  tx: Prisma.TransactionClient,
  customerId: string | undefined,
  now: Date = new Date()
) {
  if (!customerId) {
    return {
      hasVerifiedCustomerName: false,
      hasVerifiedFormGoal: false,
      hasVerifiedFormAge: false,
      hasVerifiedFormGender: false,
    };
  }

  const cutoff = computeSessionInactivityCutoff(now);

  // Scope form protection strictly to the current non-abandoned, non-expired session
  // so abandoned or >24h-old completed sessions never lock out fresh returning answers.
  const latestCurrentSession = await tx.enquirySession.findFirst({
    where: {
      customerId,
      status: { not: "ABANDONED" },
      NOT: {
        status: "ACTIVE",
        lastCustomerActivityAt: { lte: cutoff },
      },
    },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      status: true,
      completedAt: true,
      lastCustomerActivityAt: true,
    },
  });

  if (
    !latestCurrentSession ||
    (latestCurrentSession.status === "COMPLETED" &&
      isSessionInactivityExpired(
        latestCurrentSession.completedAt ?? latestCurrentSession.lastCustomerActivityAt,
        now
      ))
  ) {
    return {
      hasVerifiedCustomerName: false,
      hasVerifiedFormGoal: false,
      hasVerifiedFormAge: false,
      hasVerifiedFormGender: false,
    };
  }

  const verifiedFormSessionFilter = {
    sessionId: latestCurrentSession.id,
    session: {
      OR: [
        { status: "COMPLETED" as const },
        {
          activities: {
            some: {
              type: {
                in: ["BOTSAILOR_QUESTIONNAIRE_SUBMISSION", "BOTSAILOR_QUESTIONNAIRE_COMPLETED"],
              },
            },
          },
        },
      ],
    },
    isCurrent: true,
  };

  const [existingNameAnswer, verifiedFormGoal, verifiedFormAge, verifiedFormGender] =
    await Promise.all([
      tx.answerHistory.findFirst({
        where: {
          sessionId: latestCurrentSession.id,
          questionKey: "customer_name",
          isCurrent: true,
        },
      }),
      tx.answerHistory.findFirst({
        where: {
          ...verifiedFormSessionFilter,
          questionKey: { in: ["fitness_goal", "primary_goal", "goal"] },
        },
      }),
      tx.answerHistory.findFirst({
        where: { ...verifiedFormSessionFilter, questionKey: "age" },
      }),
      tx.answerHistory.findFirst({
        where: { ...verifiedFormSessionFilter, questionKey: "gender" },
      }),
    ]);

  return {
    hasVerifiedCustomerName: Boolean(existingNameAnswer),
    hasVerifiedFormGoal: Boolean(verifiedFormGoal),
    hasVerifiedFormAge: Boolean(verifiedFormAge),
    hasVerifiedFormGender: Boolean(verifiedFormGender),
  };
}

export function extractConversationalInputs(params: {
  parsed: ParsedBotSailorData;
  verification: Awaited<ReturnType<typeof inspectCustomerVerificationState>>;
}) {
  const { parsed, verification } = params;
  const isNotForm = parsed.eventType !== "CUSTOMER_DETAILS_SUBMISSION";
  const messageText = parsed.messageText;

  const incomingGender =
    isNotForm && !parsed.submittedGender && !verification.hasVerifiedFormGender
      ? parseGender(messageText)
      : null;
  const incomingAge =
    isNotForm && !parsed.submittedAge && !verification.hasVerifiedFormAge
      ? parseAgeFromText(messageText)
      : null;
  const incomingGoal =
    isNotForm &&
    !parsed.submittedFitnessGoal &&
    !verification.hasVerifiedFormGoal &&
    isFitnessGoalText(messageText)
      ? normalizeFitnessGoal(messageText!)
      : null;
  const incomingName =
    isNotForm && !parsed.submittedName && !verification.hasVerifiedCustomerName
      ? isCustomerNameText(messageText)
      : null;

  return { incomingGender, incomingAge, incomingGoal, incomingName };
}

export async function upsertBotSailorCustomer(params: {
  tx: Prisma.TransactionClient;
  gymId: string;
  parsed: ParsedBotSailorData;
  existingCustomer: { id: string; name: string | null; lead: Lead | null } | null;
  incoming: ReturnType<typeof extractConversationalInputs>;
  verification: Awaited<ReturnType<typeof inspectCustomerVerificationState>>;
}) {
  const { tx, gymId, parsed, existingCustomer, incoming, verification } = params;

  if (!existingCustomer) {
    return tx.customer.create({
      data: {
        gymId,
        phoneE164: parsed.phoneE164,
        name: parsed.submittedName || incoming.incomingName || parsed.name || null,
        age: parsed.submittedAge ?? incoming.incomingAge ?? parsed.age ?? null,
        gender: parsed.submittedGender ?? incoming.incomingGender ?? parsed.gender ?? null,
      },
      include: { lead: true },
    });
  }

  const updateData: { name?: string; age?: number; gender?: Gender } = {};
  if (parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION") {
    if (parsed.submittedName) updateData.name = parsed.submittedName;
    if (parsed.submittedAge) updateData.age = parsed.submittedAge;
    if (parsed.submittedGender) updateData.gender = parsed.submittedGender;
  } else {
    if (incoming.incomingName && !verification.hasVerifiedCustomerName) {
      updateData.name = incoming.incomingName;
    }
    if (incoming.incomingAge && !verification.hasVerifiedFormAge) {
      updateData.age = incoming.incomingAge;
    }
    if (incoming.incomingGender && !verification.hasVerifiedFormGender) {
      updateData.gender = incoming.incomingGender;
    }
  }

  if (existingCustomer.name === null && parsed.name && !updateData.name) {
    updateData.name = parsed.name;
  }

  if (Object.keys(updateData).length > 0) {
    return tx.customer.update({
      where: { id: existingCustomer.id },
      data: updateData,
      include: { lead: true },
    });
  }

  return tx.customer.findUniqueOrThrow({
    where: { id: existingCustomer.id },
    include: { lead: true },
  });
}

export async function resolveOrCreateSessionInTx(params: {
  tx: Prisma.TransactionClient;
  gymId: string;
  customerId: string;
  leadId: string;
  eventType: string;
  now?: Date;
}): Promise<ResolvedActiveSessionTxResult> {
  const { tx, gymId, customerId, leadId, eventType, now = new Date() } = params;

  const existingActive = await tx.enquirySession.findFirst({
    where: { gymId, customerId, status: "ACTIVE" },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    select: { questionnaireVersionId: true },
  });

  const versionRecord = existingActive?.questionnaireVersionId
    ? null
    : await resolveTargetQuestionnaireVersion(gymId, tx);

  return resolveActiveSessionForCustomerTx({
    tx,
    gymId,
    customerId,
    leadId,
    questionnaireVersionId: existingActive?.questionnaireVersionId ?? versionRecord?.id ?? null,
    now,
    allowCompletedReuse: eventType !== "CUSTOMER_DETAILS_SUBMISSION",
    touchCustomerActivity: true,
  });
}

export async function upsertPendingTrialInTx(params: {
  tx: Prisma.TransactionClient;
  gymId: string;
  customerId: string;
  leadId: string;
  sessionId: string;
  trialBooking: NonNullable<ParsedBotSailorData["trialBooking"]>;
}): Promise<string> {
  const { tx, gymId, customerId, leadId, sessionId, trialBooking } = params;

  const existingTrial = await tx.trialRequest.findFirst({
    where: { gymId, customerId, leadId, status: "PENDING" },
    orderBy: { createdAt: "desc" },
  });

  if (existingTrial) {
    const updated = await tx.trialRequest.update({
      where: { id: existingTrial.id },
      data: {
        requestedFor: trialBooking.requestedFor,
        notes: trialBooking.notes ?? existingTrial.notes,
        updatedAt: new Date(),
      },
    });
    return updated.id;
  }

  const created = await tx.trialRequest.create({
    data: {
      gymId,
      customerId,
      leadId,
      enquirySessionId: sessionId,
      requestedFor: trialBooking.requestedFor,
      notes: trialBooking.notes,
      status: "PENDING",
    },
  });
  return created.id;
}
