"use server";

import { revalidatePath } from "next/cache";
import { invalidateGymCache } from "@/lib/gym-data";
import { prisma } from "@/lib/prisma";
import {
  processInboundMessage,
  normalizePhoneE164,
  validateCustomerName,
  type ConversationEngineResult,
} from "@/lib/conversation";
import { requireActionAuth } from "@/lib/auth";

export interface SimulatorSendMessageResult {
  success: boolean;
  result?: ConversationEngineResult;
  error?: string;
}

export async function sendSimulatorMessageAction(params: {
  gymSlug: string;
  phone: string;
  text: string;
  simulateDuplicateMessageId?: string;
}): Promise<SimulatorSendMessageResult> {
  try {
    const { gymSlug, phone, text, simulateDuplicateMessageId } = params;
    const { gym } = await requireActionAuth();
    if (gymSlug && gymSlug !== gym.slug) {
      throw new Error(`Unauthorized: You are logged into "${gym.name}" and cannot simulate messages for "${gymSlug}".`);
    }

    const result = await processInboundMessage({
      gymId: gym.id,
      fromPhone: phone,
      text,
      providerMessageId: simulateDuplicateMessageId,
      providerTimestamp: new Date(),
    });

    revalidatePath("/preview");
    revalidatePath("/clients");
    revalidatePath("/simulator");
    revalidatePath("/leads");
    revalidatePath("/trials");
    revalidatePath("/");
    invalidateGymCache(gym.id);

    return {
      success: true,
      result,
    };
  } catch (err: unknown) {
    const errorMsg =
      err instanceof Error ? err.message : "Failed to process simulated message.";
    return {
      success: false,
      error: errorMsg,
    };
  }
}

export interface SimulatorStateResult {
  gym: {
    id: string;
    name: string;
    slug: string;
  };
  customer: {
    id: string;
    name: string | null;
    phoneE164: string;
    age: number | null;
    gender: string | null;
  } | null;
  lead: {
    id: string;
    status: string;
    calculatedPriority: string;
    priorityOverride: string | null;
    convertedAt: string | null;
    convertedPlanName: string | null;
  } | null;
  session: {
    id: string;
    status: string;
    currentQuestionKey: string | null;
    versionNumber: number | null;
    startedAt: string;
    completedAt: string | null;
  } | null;
  answers: Array<{
    questionKey: string;
    value: unknown;
    revision: number;
    answeredAt: string;
  }>;
  recommendation: {
    planName: string;
    price: number;
    reason: string;
    isExactMatch: boolean;
    createdAt: string;
  } | null;
  trialRequests: Array<{
    id: string;
    status: string;
    requestedFor: string;
    notes: string | null;
  }>;
  recentMessages: Array<{
    id: string;
    providerMessageId: string;
    text: string;
    status: string;
    receivedAt: string;
  }>;
}

export async function getSimulatorStateAction(params: {
  gymSlug: string;
  phone: string;
}): Promise<{ success: boolean; data?: SimulatorStateResult; error?: string }> {
  try {
    const { gymSlug, phone } = params;
    const { gym } = await requireActionAuth();
    if (gymSlug && gymSlug !== gym.slug) {
      throw new Error(`Unauthorized: You are logged into "${gym.name}" and cannot view state for "${gymSlug}".`);
    }
    const phoneE164 = normalizePhoneE164(phone);

    const customer = await prisma.customer.findUnique({
      where: {
        gymId_phoneE164: {
          gymId: gym.id,
          phoneE164,
        },
      },
      include: {
        lead: {
          include: { convertedPlan: true },
        },
        enquirySessions: {
          orderBy: { startedAt: "desc" },
          take: 1,
          include: {
            questionnaireVersion: true,
            answers: {
              where: { isCurrent: true },
              orderBy: { answeredAt: "asc" },
            },
            recommendations: {
              orderBy: { createdAt: "desc" },
              take: 1,
            },
          },
        },
        trialRequests: {
          orderBy: { createdAt: "desc" },
          take: 5,
        },
      },
    });

    const integration = await prisma.whatsAppIntegration.findFirst({
      where: { gymId: gym.id },
    });

    const recentInbound = integration
      ? await prisma.inboundWhatsAppMessage.findMany({
          where: {
            gymId: gym.id,
            integrationId: integration.id,
            senderPhoneE164: phoneE164,
          },
          orderBy: { receivedAt: "desc" },
          take: 10,
        })
      : [];

    const latestSession = customer?.enquirySessions[0] || null;
    const latestRec = latestSession?.recommendations[0] || null;
    const planSnapshot = latestRec?.planSnapshot as Record<string, unknown> | null;

    const data: SimulatorStateResult = {
      gym: {
        id: gym.id,
        name: gym.name,
        slug: gym.slug,
      },
      customer: customer
        ? {
            id: customer.id,
            name: customer.name,
            phoneE164: customer.phoneE164,
            age: customer.age,
            gender: customer.gender,
          }
        : null,
      lead: customer?.lead
        ? {
            id: customer.lead.id,
            status: customer.lead.status,
            calculatedPriority: customer.lead.calculatedPriority,
            priorityOverride: customer.lead.priorityOverride,
            convertedAt: customer.lead.convertedAt
              ? customer.lead.convertedAt.toISOString()
              : null,
            convertedPlanName: customer.lead.convertedPlan?.name || null,
          }
        : null,
      session: latestSession
        ? {
            id: latestSession.id,
            status: latestSession.status,
            currentQuestionKey: latestSession.currentQuestionKey,
            versionNumber: latestSession.questionnaireVersion?.version || null,
            startedAt: latestSession.startedAt.toISOString(),
            completedAt: latestSession.completedAt
              ? latestSession.completedAt.toISOString()
              : null,
          }
        : null,
      answers: (latestSession?.answers || []).map((a) => ({
        questionKey: a.questionKey,
        value: a.value,
        revision: a.revision,
        answeredAt: a.answeredAt.toISOString(),
      })),
      recommendation: latestRec
        ? {
            planName: String(planSnapshot?.name || "Recommended Plan"),
            price: Number(planSnapshot?.price || 0),
            reason: latestRec.reason,
            isExactMatch: latestRec.isExactMatch,
            createdAt: latestRec.createdAt.toISOString(),
          }
        : null,
      trialRequests: (customer?.trialRequests || []).map((t) => ({
        id: t.id,
        status: t.status,
        requestedFor: t.requestedFor.toISOString(),
        notes: t.notes,
      })),
      recentMessages: recentInbound.map((m) => {
        const payload = m.payload as Record<string, unknown> | null;
        return {
          id: m.id,
          providerMessageId: m.providerMessageId,
          text: String(payload?.inboundText || ""),
          status: m.status,
          receivedAt: m.receivedAt.toISOString(),
        };
      }),
    };

    return { success: true, data };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load state",
    };
  }
}

export async function resetSimulatorConversationAction(params: {
  gymSlug: string;
  phone: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const { gymSlug, phone } = params;
    const { gym } = await requireActionAuth();
    if (gymSlug && gymSlug !== gym.slug) {
      throw new Error(`Unauthorized: You are logged into "${gym.name}".`);
    }
    const phoneE164 = normalizePhoneE164(phone);

    const customer = await prisma.customer.findUnique({
      where: {
        gymId_phoneE164: {
          gymId: gym.id,
          phoneE164,
        },
      },
      include: {
        enquirySessions: {
          where: { status: "ACTIVE" },
        },
      },
    });

    if (customer) {
      for (const sess of customer.enquirySessions) {
        await prisma.enquirySession.update({
          where: { id: sess.id },
          data: { status: "ABANDONED", abandonedAt: new Date() },
        });
      }

      if (customer.name && !validateCustomerName(customer.name).isValid) {
        await prisma.customer.update({
          where: { id: customer.id },
          data: { name: null },
        });
      }
    }

    revalidatePath("/preview");
    revalidatePath("/clients");
    revalidatePath("/simulator");
    revalidatePath("/leads");
    revalidatePath("/trials");
    revalidatePath("/");
    invalidateGymCache(gym.id);

    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to reset session",
    };
  }
}
