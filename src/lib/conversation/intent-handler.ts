import { prisma } from "@/lib/prisma";
import type { Prisma, LeadStatus } from "@/generated/prisma/client";
import type { ActiveSessionContext, OutboundMessage, ConversationEngineResult } from "./types";
import {
  findPreviousApplicableQuestion,
  formatQuestionPrompt,
  isGreetingMessage,
} from "./question-flow";
export { isGreetingMessage };
import {
  updateSessionCurrentQuestion,
  restartEnquirySession,
  markSessionCompleted,
} from "./session-manager";
import { generateAndStoreRecommendation } from "./recommendations";
import { createTrialRequest } from "./trial-service";
import { listMembershipPlansForGym } from "@/lib/gym-data";

export type RecognizedCommand =
  "BACK" | "STARTOVER" | "DELETE" | "PLANS" | "JOIN" | "TRIAL" | "NONE";

/**
 * Detects whether the user's message is a global command.
 */
export function detectCommand(text: string): RecognizedCommand {
  const clean = text.trim().toLowerCase();

  if (clean === "back" || clean === "previous") {
    return "BACK";
  }
  if (clean === "start over" || clean === "startover" || clean === "restart" || clean === "reset") {
    return "STARTOVER";
  }
  if (clean === "delete" || clean === "delete my data" || clean === "privacy" || clean === "gdpr") {
    return "DELETE";
  }
  if (
    clean === "plans" ||
    clean === "view plans" ||
    clean === "membership plans" ||
    clean === "all plans" ||
    clean === "view membership plans" ||
    clean === "see plans" ||
    clean === "pricing" ||
    clean === "ask pricing" ||
    clean === "membership pricing" ||
    clean === "what are your membership pricing plans?" ||
    clean === "what are your membership plans?"
  ) {
    return "PLANS";
  }
  if (
    clean === "join" ||
    clean === "interested" ||
    clean === "sign up" ||
    clean === "i want to join" ||
    clean === "i am interested" ||
    clean === "sign me up"
  ) {
    return "JOIN";
  }
  if (
    clean === "trial" ||
    clean === "book trial" ||
    clean === "free trial" ||
    clean === "book a trial" ||
    clean === "book a free trial" ||
    clean === "book free trial" ||
    clean === "i want to book a free trial session" ||
    clean === "i want to book a trial" ||
    clean === "free trial booking" ||
    clean === "request trial"
  ) {
    return "TRIAL";
  }

  return "NONE";
}

/**
 * Executes a global command (BACK, START OVER, DELETE, PLANS, JOIN, TRIAL).
 */
export async function handleGlobalCommand(params: {
  command: RecognizedCommand;
  context: ActiveSessionContext;
  gymId: string;
  gymName: string;
  customerId: string;
  leadId: string;
  txOrPrisma?: Prisma.TransactionClient | typeof prisma;
}): Promise<ConversationEngineResult | null> {
  const { command, context, gymId, gymName, customerId, leadId, txOrPrisma = prisma } = params;

  const currentLead = await txOrPrisma.lead.findUniqueOrThrow({
    where: { id: leadId },
  });

  // 1. BACK Command
  if (command === "BACK") {
    const prevQ = findPreviousApplicableQuestion(
      context.config,
      context.currentAnswers,
      context.session.currentQuestionKey
    );

    if (!prevQ) {
      return {
        success: true,
        messages: [
          {
            text: "You are already at the beginning of the questionnaire.",
            quickReplies: ["START OVER", "View Plans"],
          },
        ],
        customerId,
        leadId,
        leadStatus: currentLead.status,
        calculatedPriority: currentLead.calculatedPriority,
        sessionId: context.session.id,
        sessionStatus: context.session.status,
        currentQuestionKey: context.session.currentQuestionKey,
        isCompleted: false,
      };
    }

    // Move session cursor back
    await updateSessionCurrentQuestion(context.session.id, prevQ.key, txOrPrisma);

    const prompt = formatQuestionPrompt(prevQ);
    return {
      success: true,
      messages: [
        {
          text: `Going back to previous question:\n\n${prompt.text}`,
          quickReplies: prompt.quickReplies,
        },
      ],
      customerId,
      leadId,
      leadStatus: currentLead.status,
      calculatedPriority: currentLead.calculatedPriority,
      sessionId: context.session.id,
      sessionStatus: context.session.status,
      currentQuestionKey: prevQ.key,
      isCompleted: false,
    };
  }

  // 2. START OVER Command
  if (command === "STARTOVER") {
    const freshSession = await restartEnquirySession(
      gymId,
      customerId,
      leadId,
      context.session.id,
      txOrPrisma
    );

    const welcome = freshSession.config.settings.welcomeMessage;
    const firstQ = freshSession.config.questions.find((q) => q.isEnabled);

    const msgs: OutboundMessage[] = [{ text: `_Session restarted._\n\n${welcome}` }];

    if (firstQ) {
      await updateSessionCurrentQuestion(freshSession.session.id, firstQ.key, txOrPrisma);
      msgs.push(formatQuestionPrompt(firstQ));
    }

    return {
      success: true,
      messages: msgs,
      customerId,
      leadId,
      leadStatus: currentLead.status,
      calculatedPriority: currentLead.calculatedPriority,
      sessionId: freshSession.session.id,
      sessionStatus: freshSession.session.status,
      currentQuestionKey: firstQ ? firstQ.key : null,
      isCompleted: false,
    };
  }

  // 3. DELETE (Privacy Deletion Request Procedure)
  if (command === "DELETE") {
    const privacyNotice =
      context.config.settings.privacyNotice ||
      "We respect your privacy. All your data is securely stored and handled according to our data retention policy.";
    const privacyUrl = context.config.settings.privacyPolicyUrl || "https://example.com/privacy";

    return {
      success: true,
      messages: [
        {
          text: `*Data Privacy & Deletion Request Procedure*\n\n${privacyNotice}\n\nTo request personal data deletion or request an export of your information, please contact our compliance desk or visit: ${privacyUrl}\n\nOur team will process verified requests within standard regulatory timelines.\n\n_(Reply with your answer to continue the questionnaire, or type START OVER)_`,
          quickReplies: ["START OVER", "BACK"],
        },
      ],
      customerId,
      leadId,
      leadStatus: currentLead.status,
      calculatedPriority: currentLead.calculatedPriority,
      sessionId: context.session.id,
      sessionStatus: context.session.status,
      currentQuestionKey: context.session.currentQuestionKey,
      isCompleted: false,
    };
  }

  // 4. PLANS (Browse Active Plans)
  if (command === "PLANS") {
    const plans = await listMembershipPlansForGym(gymId);
    let planText = `*Active Membership Plans at ${gymName}*\n\n`;

    if (plans.length === 0) {
      planText += "No active membership plans are currently listed.";
    } else {
      plans.forEach((p, idx) => {
        const priceStr = p.offerPrice
          ? `₹${Number(p.offerPrice)} (Regular: ₹${Number(p.price)})`
          : `₹${Number(p.price)}`;
        planText += `${idx + 1}. *${p.name}* — ${priceStr} / ${p.durationLabel || "Standard"}\n`;
        if (p.description) planText += `   _${p.description}_\n`;
        if (p.trialOffer) planText += `   🎁 _Includes: ${p.trialOffer}_\n`;
        planText += "\n";
      });
    }

    planText += "_(Reply to continue your questionnaire, or type JOIN to express interest)_";

    let updatedLeadStatus = currentLead.status;
    let updatedPriority = currentLead.calculatedPriority;

    if (currentLead.status !== "CONVERTED" && currentLead.status !== "LOST") {
      const newStatus = currentLead.status === "NEW" ? "INTERESTED" : currentLead.status;
      const newPriority =
        currentLead.calculatedPriority === "LOW" ? "MEDIUM" : currentLead.calculatedPriority;

      if (newStatus !== currentLead.status || newPriority !== currentLead.calculatedPriority) {
        const updated = await txOrPrisma.lead.update({
          where: { id: leadId },
          data: {
            status: newStatus,
            calculatedPriority: newPriority,
            enquiryProgress: "EXPLORING_MEMBERSHIP",
          },
        });
        updatedLeadStatus = updated.status;
        updatedPriority = updated.calculatedPriority;
      }
    }

    await txOrPrisma.enquirySession.update({
      where: { id: context.session.id },
      data: { progress: "EXPLORING_MEMBERSHIP" },
    });

    return {
      success: true,
      messages: [{ text: planText, quickReplies: ["JOIN", "TRIAL", "BACK"] }],
      customerId,
      leadId,
      leadStatus: updatedLeadStatus,
      calculatedPriority: updatedPriority,
      sessionId: context.session.id,
      sessionStatus: context.session.status,
      currentQuestionKey: context.session.currentQuestionKey,
      isCompleted: false,
    };
  }

  // 5. JOIN (Express Interest)
  if (command === "JOIN") {
    // Update lead status to INTERESTED if not CONVERTED
    let updatedLeadStatus = currentLead.status;
    let updatedPriority = currentLead.calculatedPriority;

    if (currentLead.status !== "CONVERTED") {
      const updated = await txOrPrisma.lead.update({
        where: { id: leadId },
        data: {
          status: "INTERESTED",
          calculatedPriority: "HIGH",
          enquiryProgress: "EXPLORING_MEMBERSHIP",
        },
      });
      updatedLeadStatus = updated.status;
      updatedPriority = updated.calculatedPriority;

      await txOrPrisma.activityEvent.create({
        data: {
          gymId,
          customerId,
          leadId,
          sessionId: context.session.id,
          type: "LEAD_INTEREST_EXPRESSED",
          description: "Customer expressed interest in joining via chatbot",
          metadata: {
            source: "WHATSAPP_CHATBOT",
            sessionId: context.session.id,
          },
        },
      });
    }

    return {
      success: true,
      messages: [
        {
          text: `🎉 *Thank you for your interest in joining ${gymName}!* \n\nWe have notified our gym admissions desk. A membership consultant will reach out to you on this WhatsApp number to finalize your enrollment and apply promotional discounts.`,
          quickReplies: ["Book Free Trial", "View Plans"],
        },
      ],
      customerId,
      leadId,
      leadStatus: updatedLeadStatus,
      calculatedPriority: updatedPriority,
      sessionId: context.session.id,
      sessionStatus: context.session.status,
      currentQuestionKey: context.session.currentQuestionKey,
      isCompleted: false,
    };
  }

  // 6. TRIAL (Book Free Trial)
  if (command === "TRIAL") {
    const slot = context.currentAnswers.trial_preferred_datetime as string | undefined;
    const trialRes = await createTrialRequest({
      gymId,
      customerId,
      leadId,
      sessionId: context.session.id,
      slotOrDate: slot,
      txOrPrisma,
    });

    const appointmentDateStr = trialRes.trialRequest.requestedFor.toLocaleDateString();

    return {
      success: true,
      messages: [
        {
          text: `🏋️ *Free Trial Pass Registered!*\n\nYour complimentary trial pass is booked for *${appointmentDateStr}*.\n\nOur front-desk team will verify trainer/slot availability and confirm your pass details. Please bring workout shoes and a towel.\n\nStatus: *Pending Staff Confirmation*`,
          quickReplies: ["View Plans", "START OVER"],
        },
      ],
      customerId,
      leadId,
      leadStatus: "TRIAL_BOOKED" as LeadStatus,
      calculatedPriority: "HIGH",
      sessionId: context.session.id,
      sessionStatus: context.session.status,
      currentQuestionKey: context.session.currentQuestionKey,
      isCompleted: false,
      trialRequestCreated: !trialRes.isExisting,
    };
  }

  return null;
}

/**
 * Generates completion summary and recommendation message when questionnaire is finished.
 */
export async function handleQuestionnaireCompletion(params: {
  context: ActiveSessionContext;
  gymId: string;
  gymName: string;
  customerId: string;
  leadId: string;
  txOrPrisma?: Prisma.TransactionClient | typeof prisma;
}): Promise<ConversationEngineResult> {
  const { context, gymId, gymName, customerId, leadId, txOrPrisma = prisma } = params;

  // 1. Mark session COMPLETED
  await markSessionCompleted(context.session.id, gymId, customerId, leadId, txOrPrisma);

  // 2. Generate and store recommendation
  const rec = await generateAndStoreRecommendation({
    gymId,
    sessionId: context.session.id,
    answers: context.currentAnswers,
    txOrPrisma,
  });

  // 3. Build summary text
  const ans = context.currentAnswers;
  const nameStr = ans.customer_name ? String(ans.customer_name) : "Valued Member";
  const goalStr = ans.primary_goal ? String(ans.primary_goal).replaceAll("_", " ") : "Fitness";

  let completionText = `🎯 *Thank you, ${nameStr}! Your fitness profile with ${gymName} is complete.*\n\n`;
  completionText += `*Summary of your answers:*\n`;
  completionText += `• Primary Goal: *${goalStr}*\n`;
  if (ans.membership_preference) {
    completionText += `• Preferred Duration: *${String(ans.membership_preference).replaceAll("_", " ")}*\n`;
  }
  if (ans.budget) {
    completionText += `• Budget: *${String(ans.budget).replaceAll("_", " ")}*\n`;
  }
  if (ans.joining_timeline) {
    completionText += `• Start Timeline: *${String(ans.joining_timeline).replaceAll("_", " ")}*\n`;
  }

  // 4. Recommendation text
  if (rec) {
    completionText += `\n━━━━━━━━━━━━━━━━━━━━\n`;
    completionText += rec.isExactMatch
      ? `⭐ *RECOMMENDED PLAN: ${rec.planName}*\n`
      : `📋 *CLOSEST MATCHING PLAN: ${rec.planName}*\n`;

    const priceText = rec.offerPrice
      ? `*₹${rec.offerPrice}* _(Special Offer; Regular ₹${rec.planPrice})_`
      : `*₹${rec.planPrice}*`;

    completionText += `Price: ${priceText} / ${rec.durationLabel}\n`;
    completionText += `Why it's right for you: ${rec.reason}\n`;
    if (rec.trialOffer) {
      completionText += `🎁 Free Perk: *${rec.trialOffer}*\n`;
    }
  } else {
    completionText += `\n_No active membership plans are currently available for this gym._\n`;
  }

  // 5. Check if user requested trial in answers
  let trialBooked = false;
  if (String(ans.trial_interest).toLowerCase() === "yes") {
    const slot = ans.trial_preferred_datetime as string | undefined;
    const trialRes = await createTrialRequest({
      gymId,
      customerId,
      leadId,
      sessionId: context.session.id,
      slotOrDate: slot,
      txOrPrisma,
    });
    trialBooked = !trialRes.isExisting;
    completionText += `\n🎟️ *Complimentary 1-Day Trial Pass Registered!*\nOur team will confirm your slot for *${trialRes.trialRequest.requestedFor.toLocaleDateString()}*.\n`;
  }

  completionText += `\n*What would you like to do next?*\n`;
  completionText += `• Reply *JOIN* to express interest in this plan\n`;
  completionText += `• Reply *TRIAL* to book a free trial pass\n`;
  completionText += `• Reply *PLANS* to view all membership packages\n`;
  completionText += `• Reply *START OVER* to restart`;

  if (!trialBooked) {
    const existingLead = await txOrPrisma.lead.findUnique({
      where: { id: leadId },
      select: { status: true, calculatedPriority: true },
    });

    const updatedLeadData: Prisma.LeadUpdateInput = {
      enquiryProgress: "DETAILS_SUBMITTED",
    };
    if (existingLead?.status === "NEW") {
      updatedLeadData.status = "INTERESTED";
    }
    if (existingLead?.calculatedPriority === "LOW") {
      updatedLeadData.calculatedPriority = "MEDIUM";
    }

    await txOrPrisma.lead.update({
      where: { id: leadId },
      data: updatedLeadData,
    });

    await txOrPrisma.enquirySession.update({
      where: { id: context.session.id },
      data: { progress: "DETAILS_SUBMITTED" },
    });
  }

  const currentLead = await txOrPrisma.lead.findUniqueOrThrow({
    where: { id: leadId },
  });

  return {
    success: true,
    messages: [
      {
        text: completionText,
        quickReplies: ["JOIN", "TRIAL", "PLANS", "START OVER"],
      },
    ],
    customerId,
    leadId,
    leadStatus: currentLead.status,
    calculatedPriority: currentLead.calculatedPriority,
    sessionId: context.session.id,
    sessionStatus: "COMPLETED",
    currentQuestionKey: null,
    isCompleted: true,
    recommendation: rec
      ? {
          planId: rec.planId,
          planName: rec.planName,
          reason: rec.reason,
          isExactMatch: rec.isExactMatch,
        }
      : undefined,
    trialRequestCreated: trialBooked,
  };
}
