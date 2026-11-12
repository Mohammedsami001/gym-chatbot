import type { EnquiryProgress, LeadStatus, Priority, Prisma } from "@/generated/prisma/client";
import type { ParsedBotSailorData } from "@/lib/botsailor/types";
import {
  isTrialIntentText,
  matchActivityToCustomerDetails,
  parseDateFromText,
  parseSlotFromText,
  resolveTrialDateTime,
} from "@/lib/botsailor/activity-matcher";
import { parseButtonReplyEcho } from "@/service/parsers/customer-fields";
import { advanceEnquiryProgress } from "@/service/leads/progress-resolver";
import { isConcreteMembershipPlan } from "./constants-and-errors";

export async function resolveConversationalTrialBooking(params: {
  tx: Prisma.TransactionClient;
  parsed: ParsedBotSailorData;
  existingCustomerId?: string;
}): Promise<ParsedBotSailorData["trialBooking"]> {
  const { tx, parsed, existingCustomerId } = params;
  let effectiveTrialBooking = parsed.trialBooking ?? null;

  const incomingDate = parseDateFromText(parsed.messageText);
  const incomingSlot = parseSlotFromText(parsed.messageText);

  if (!effectiveTrialBooking && incomingDate && existingCustomerId) {
    const recentActivities = await tx.activityEvent.findMany({
      where: {
        customerId: existingCustomerId,
        createdAt: { gte: new Date(Date.now() - 15 * 60 * 1000) },
        OR: [{ sessionId: null }, { session: { is: { status: { not: "ABANDONED" } } } }],
      },
      orderBy: { createdAt: "desc" },
      take: 15,
    });

    const lastBookingIndex = recentActivities.findIndex(
      (a) =>
        a.type === "BOTSAILOR_TRIAL_REQUESTED" ||
        (a.metadata as { trialBooked?: unknown } | null)?.trialBooked === true
    );

    const unconsumedActivities =
      lastBookingIndex === -1 ? recentActivities : recentActivities.slice(0, lastBookingIndex);

    const matchedUnconsumed = matchActivityToCustomerDetails(unconsumedActivities);
    const hasUnconsumedTrialIntent =
      matchedUnconsumed.trialInterest ||
      isTrialIntentText(parsed.messageText) ||
      isTrialIntentText(parsed.buttonTitle) ||
      isTrialIntentText(parsed.buttonPayload);

    if (hasUnconsumedTrialIntent) {
      const effectiveSlot = incomingSlot || matchedUnconsumed.trialSlot || null;
      const requestedFor = resolveTrialDateTime(incomingDate, effectiveSlot);
      effectiveTrialBooking = {
        requestedFor,
        slot: effectiveSlot || undefined,
        notes: effectiveSlot ? `Slot: ${effectiveSlot}` : "Booked via WhatsApp",
      };
    }
  }

  return effectiveTrialBooking;
}

export function computeLeadQualificationUpdates(params: {
  parsed: ParsedBotSailorData;
  answers: Record<string, unknown>;
  isTrialBooking: boolean;
  incomingSignals: {
    incomingGoal: string | null;
    incomingAge: number | null;
    incomingGender: string | null;
    incomingName: string | null;
  };
  existingLead: {
    status: LeadStatus;
    calculatedPriority: Priority;
    enquiryProgress?: EnquiryProgress | null;
  } | null;
}): {
  createStatus: LeadStatus;
  createPriority: Priority;
  createProgress: EnquiryProgress;
  leadUpdateData: Prisma.LeadUpdateInput;
} {
  const { parsed, answers, isTrialBooking, incomingSignals, existingLead } = params;

  const buttonReplyEchoTitle = parseButtonReplyEcho(parsed.messageText);
  const effectiveButtonTitle = parsed.buttonTitle || buttonReplyEchoTitle || null;
  const effectiveButtonPayload = parsed.buttonPayload || "";
  const combinedButtonContext = (
    (effectiveButtonTitle || "") +
    " " +
    effectiveButtonPayload +
    " " +
    (parsed.menuTitle || "")
  ).toLowerCase();

  const candidatePlan =
    (typeof answers["membership_preference"] === "string"
      ? answers["membership_preference"]
      : null) ||
    (typeof answers["plan"] === "string" ? answers["plan"] : null) ||
    parsed.submittedPlan;

  const isMembershipPlanSelected = Boolean(
    (candidatePlan && isConcreteMembershipPlan(candidatePlan)) ||
    /(?:select_plan|join_plan|plan_monthly|plan_annual|plan_quarterly)/i.test(combinedButtonContext)
  );

  const isMembershipPlansExploration = Boolean(
    (parsed.eventType === "BUTTON_CLICK" || buttonReplyEchoTitle) &&
    !isMembershipPlanSelected &&
    /(?:membership\s*plans?|view\s*plans?|explore\s*plans?|plans?|pricing|packages)/i.test(
      combinedButtonContext
    ) &&
    !/(?:provide\s*details|start\s*questionnaire|skip\s*details)/i.test(combinedButtonContext)
  );

  const isFreeTrialExploration = Boolean(
    (parsed.eventType === "BUTTON_CLICK" || buttonReplyEchoTitle) &&
    !isTrialBooking &&
    /(?:free\s*trial|book\s*a\s*trial|opt_free_trial|trial_info|explore_trial)/i.test(
      combinedButtonContext
    )
  );

  const isQuestionnaireStart = Boolean(
    (parsed.eventType === "BUTTON_CLICK" || buttonReplyEchoTitle) &&
    /(?:provide\s*details|start\s*questionnaire|give\s*details|enter\s*details|begin\s*questionnaire)/i.test(
      combinedButtonContext
    )
  );

  const isQuestionnaireSubmission = Boolean(
    (parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION" &&
      (Object.keys(answers).length > 0 ||
        parsed.submittedName ||
        parsed.submittedAge ||
        parsed.submittedGender ||
        parsed.submittedFitnessGoal ||
        parsed.submittedPlan)) ||
    incomingSignals.incomingGoal ||
    incomingSignals.incomingAge ||
    incomingSignals.incomingGender ||
    incomingSignals.incomingName
  );

  let targetPriority: Priority;
  if (isTrialBooking || isMembershipPlanSelected) {
    targetPriority = "HIGH";
  } else if (
    isMembershipPlansExploration ||
    isFreeTrialExploration ||
    isQuestionnaireStart ||
    isQuestionnaireSubmission
  ) {
    targetPriority = "MEDIUM";
  } else {
    targetPriority = "LOW";
  }

  let targetProgress: EnquiryProgress = "GREETING_ONLY";
  if (isTrialBooking) {
    targetProgress = "TRIAL_REQUESTED";
  } else if (isQuestionnaireSubmission) {
    targetProgress = "DETAILS_SUBMITTED";
  } else if (isQuestionnaireStart) {
    targetProgress = "DETAILS_PENDING";
  } else if (isMembershipPlansExploration || isFreeTrialExploration || isMembershipPlanSelected) {
    targetProgress = "EXPLORING_MEMBERSHIP";
  }

  let createStatus: LeadStatus = "NEW";
  if (isTrialBooking) {
    createStatus = "TRIAL_BOOKED";
  } else if (
    isQuestionnaireSubmission ||
    isQuestionnaireStart ||
    isMembershipPlansExploration ||
    isFreeTrialExploration ||
    isMembershipPlanSelected
  ) {
    createStatus = "INTERESTED";
  }

  const effectiveProgress = existingLead
    ? advanceEnquiryProgress(existingLead.enquiryProgress, targetProgress)
    : targetProgress;

  const leadUpdateData: Prisma.LeadUpdateInput = {
    updatedAt: new Date(),
    enquiryProgress: effectiveProgress,
  };
  const priorityRank: Record<Priority, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 };

  if (existingLead) {
    const currentStatus = existingLead.status;
    const isTerminal = currentStatus === "LOST" || currentStatus === "CONVERTED";

    if (isTrialBooking) {
      leadUpdateData.status = "TRIAL_BOOKED";
      if (isTerminal) {
        leadUpdateData.closedAt = null;
      }
      leadUpdateData.calculatedPriority = "HIGH";
    } else if (currentStatus !== "CONVERTED" && currentStatus !== "LOST") {
      if (
        currentStatus === "NEW" &&
        (isMembershipPlansExploration ||
          isFreeTrialExploration ||
          isQuestionnaireStart ||
          isQuestionnaireSubmission)
      ) {
        leadUpdateData.status = "INTERESTED";
      }
      if (priorityRank[targetPriority] > priorityRank[existingLead.calculatedPriority]) {
        leadUpdateData.calculatedPriority = targetPriority;
      }
    }
  }

  return {
    createStatus,
    createPriority: targetPriority,
    createProgress: targetProgress,
    leadUpdateData,
  };
}

export async function isButtonEchoDuplicate(params: {
  tx: Prisma.TransactionClient;
  gymId: string;
  customerId: string;
  eventType: string;
  buttonTitle: string | null;
  buttonReplyEchoTitle: string | null;
}): Promise<boolean> {
  const { tx, gymId, customerId, eventType, buttonTitle, buttonReplyEchoTitle } = params;
  const ECHO_CORRELATION_WINDOW_MS = 15_000;

  if (buttonReplyEchoTitle) {
    const recent = await tx.activityEvent.findMany({
      where: {
        gymId,
        customerId,
        type: "BOTSAILOR_BUTTON_CLICKED",
        createdAt: { gte: new Date(Date.now() - ECHO_CORRELATION_WINDOW_MS) },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    return recent.some((act) => {
      const meta = act.metadata as { buttonTitle?: unknown; isButtonEcho?: boolean } | null;
      const matchesTitle =
        (typeof meta?.buttonTitle === "string" &&
          meta.buttonTitle.toLowerCase() === buttonReplyEchoTitle.toLowerCase()) ||
        (act.description &&
          act.description.toLowerCase().includes(buttonReplyEchoTitle.toLowerCase()));
      return matchesTitle && meta?.isButtonEcho !== true;
    });
  }

  if (eventType === "BUTTON_CLICK" && buttonTitle) {
    const recent = await tx.activityEvent.findMany({
      where: {
        gymId,
        customerId,
        type: "BOTSAILOR_BUTTON_CLICKED",
        createdAt: { gte: new Date(Date.now() - ECHO_CORRELATION_WINDOW_MS) },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    return recent.some((act) => {
      const meta = act.metadata as { buttonTitle?: unknown; isButtonEcho?: boolean } | null;
      const matchesTitle =
        (typeof meta?.buttonTitle === "string" &&
          meta.buttonTitle.toLowerCase() === buttonTitle.toLowerCase()) ||
        (act.description && act.description.toLowerCase().includes(buttonTitle.toLowerCase()));
      return matchesTitle && meta?.isButtonEcho === true;
    });
  }

  return false;
}

export function describeIngestedActivity(params: {
  parsed: ParsedBotSailorData;
  trialBooked: boolean;
  isFlowCompleted: boolean;
  answersCount: number;
  buttonReplyEchoTitle: string | null;
  isExisting: boolean;
}): { eventType: string; eventDescription: string } {
  const { parsed, trialBooked, isFlowCompleted, answersCount, buttonReplyEchoTitle, isExisting } =
    params;
  const messageText = parsed.messageText;

  if (trialBooked) {
    return {
      eventType: "BOTSAILOR_TRIAL_REQUESTED",
      eventDescription: "Trial booking requested via BotSailor WhatsApp chatbot",
    };
  }

  if (isFlowCompleted) {
    return {
      eventType: "BOTSAILOR_QUESTIONNAIRE_COMPLETED",
      eventDescription: `Questionnaire completed via BotSailor WhatsApp chatbot${
        answersCount > 0 ? ` (${answersCount} answers recorded)` : ""
      }`,
    };
  }

  if (parsed.eventType === "CUSTOMER_DETAILS_SUBMISSION") {
    return {
      eventType: "BOTSAILOR_LEAD_UPDATED",
      eventDescription:
        answersCount > 0
          ? `Lead updated via BotSailor questionnaire submission (${answersCount} answers recorded)`
          : "Lead updated via BotSailor questionnaire submission",
    };
  }

  if (parsed.eventType === "BUTTON_CLICK" || buttonReplyEchoTitle) {
    const effectiveButtonTitle = parsed.buttonTitle || buttonReplyEchoTitle;
    if (parsed.isMenuSelection) {
      return {
        eventType: "BOTSAILOR_MENU_SELECTED",
        eventDescription: effectiveButtonTitle
          ? `Menu item selected via BotSailor: "${effectiveButtonTitle}"${
              parsed.buttonPayload ? ` (id: ${parsed.buttonPayload})` : ""
            }`
          : "Menu selection made via BotSailor WhatsApp chatbot",
      };
    }
    return {
      eventType: "BOTSAILOR_BUTTON_CLICKED",
      eventDescription: effectiveButtonTitle
        ? `Button clicked via BotSailor: "${effectiveButtonTitle}"${
            parsed.buttonPayload ? ` (payload: ${parsed.buttonPayload})` : ""
          }`
        : "Button clicked via BotSailor WhatsApp chatbot",
    };
  }

  if (!isExisting) {
    return {
      eventType: "BOTSAILOR_LEAD_CREATED",
      eventDescription: messageText
        ? `New lead created from incoming WhatsApp message: "${messageText.slice(0, 50)}"`
        : "New lead created from BotSailor WhatsApp chatbot",
    };
  }

  return {
    eventType: "BOTSAILOR_MESSAGE_RECEIVED",
    eventDescription: messageText
      ? `Incoming WhatsApp message: "${messageText.slice(0, 50)}"`
      : "Incoming WhatsApp message received",
  };
}
