
import { prisma } from "@/lib/prisma";

/**
 * Server-side data access for gym-owned records.
 *
 * Every function requires a gymId and scopes its database query
 * to that gym. This is not an authentication mechanism: callers
 * must obtain gymId from a trusted server-side context.
 */

export async function getGymBySlug(slug: string) {
  return prisma.gym.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
    },
  });
}

export async function listLeadsForGym(gymId: string) {
  return prisma.lead.findMany({
    where: { gymId },
    include: {
      customer: true,
      enquirySessions: {
        orderBy: { startedAt: "desc" },
        take: 1,
        include: {
          answers: {
            where: { isCurrent: true },
          },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });
}

export async function getLeadMetricsForGym(gymId: string) {
  const [totalLeads, activeLeads, highPriorityLeads, pendingTrials] =
    await Promise.all([
      prisma.lead.count({
        where: { gymId },
      }),
      prisma.lead.count({
        where: {
          gymId,
          status: { in: ["NEW", "INTERESTED", "TRIAL_BOOKED"] },
        },
      }),
      prisma.lead.count({
        where: {
          gymId,
          OR: [
            { priorityOverride: "HIGH" },
            { priorityOverride: null, calculatedPriority: "HIGH" },
          ],
        },
      }),
      prisma.trialRequest.count({
        where: {
          gymId,
          status: "PENDING",
        },
      }),
    ]);

  return {
    totalLeads,
    activeLeads,
    highPriorityLeads,
    pendingTrials,
  };
}

export interface SidebarMetrics {
  activeLeadsCount: number;
  pendingTrialsCount: number;
  isWhatsAppConnected: boolean;
}

export async function getSidebarMetricsForGym(
  gymId: string
): Promise<SidebarMetrics> {
  const [activeLeadsCount, pendingTrialsCount, activeIntegration] =
    await Promise.all([
      prisma.lead.count({
        where: {
          gymId,
          status: { in: ["NEW", "INTERESTED", "TRIAL_BOOKED"] },
        },
      }),
      prisma.trialRequest.count({
        where: {
          gymId,
          status: "PENDING",
        },
      }),
      prisma.whatsAppIntegration.findFirst({
        where: {
          gymId,
          isActive: true,
        },
        select: { id: true },
      }),
    ]);

  return {
    activeLeadsCount,
    pendingTrialsCount,
    isWhatsAppConnected: !!activeIntegration,
  };
}

export function extractFitnessGoal(session?: {
  answers?: Array<{ questionKey: string; value: unknown }>;
} | null): string {
  if (!session || !session.answers || session.answers.length === 0) {
    return "Not provided";
  }

  const goalAnswer = session.answers.find((a) => {
    const key = a.questionKey.toLowerCase();
    return (
      key === "goal" ||
      key === "fitness_goal" ||
      key === "fitnessgoal" ||
      key.includes("goal")
    );
  });

  if (!goalAnswer || goalAnswer.value === null || goalAnswer.value === undefined) {
    return "Not provided";
  }

  if (typeof goalAnswer.value === "string") {
    return goalAnswer.value;
  }

  if (typeof goalAnswer.value === "object" && goalAnswer.value !== null) {
    const obj = goalAnswer.value as Record<string, unknown>;
    if (typeof obj.goal === "string") return obj.goal;
    if (typeof obj.value === "string") return obj.value;
    if (typeof obj.label === "string") return obj.label;
    if (Array.isArray(goalAnswer.value)) return goalAnswer.value.join(", ");
  }

  return String(goalAnswer.value);
}

export async function findLeadForGym(
  gymId: string,
  leadId: string,
) {
  return prisma.lead.findFirst({
    where: {
      id: leadId,
      gymId,
    },
    include: {
      customer: true,
      convertedPlan: true,
      enquirySessions: {
        orderBy: { startedAt: "desc" },
        include: {
          answers: {
            where: { isCurrent: true },
            orderBy: { answeredAt: "desc" },
          },
        },
      },
      trialRequests: {
        orderBy: { createdAt: "desc" },
      },
      activities: {
        orderBy: { createdAt: "desc" },
        take: 50,
      },
    },
  });
}

export async function listMembershipPlansForGym(gymId: string) {
  return prisma.membershipPlan.findMany({
    where: {
      gymId,
      isActive: true,
    },
    orderBy: { price: "asc" },
  });
}

export async function listAllMembershipPlansForGym(gymId: string) {
  return prisma.membershipPlan.findMany({
    where: { gymId },
    orderBy: [
      { isActive: "desc" },
      { price: "asc" },
      { createdAt: "desc" },
    ],
  });
}

export async function findMembershipPlanForGym(
  gymId: string,
  planId: string
) {
  return prisma.membershipPlan.findFirst({
    where: {
      id: planId,
      gymId,
    },
  });
}

export async function getMembershipPlanMetricsForGym(gymId: string) {
  const [totalPlans, activePlans, inactivePlans, plansWithTrialOffers] =
    await Promise.all([
      prisma.membershipPlan.count({ where: { gymId } }),
      prisma.membershipPlan.count({ where: { gymId, isActive: true } }),
      prisma.membershipPlan.count({ where: { gymId, isActive: false } }),
      prisma.membershipPlan.count({
        where: {
          gymId,
          trialOffer: { not: null },
        },
      }),
    ]);

  return {
    totalPlans,
    activePlans,
    inactivePlans,
    plansWithTrialOffers,
  };
}

export interface ParsedPlanFeatures {
  facilities: string[];
  benefits: string[];
  allFeatures: string[];
}

export function parsePlanFeatures(rawBenefits: unknown): ParsedPlanFeatures {
  if (!rawBenefits) {
    return { facilities: [], benefits: [], allFeatures: [] };
  }

  if (Array.isArray(rawBenefits)) {
    const list = rawBenefits.map((item) => String(item).trim()).filter(Boolean);
    return {
      facilities: [],
      benefits: list,
      allFeatures: list,
    };
  }

  if (typeof rawBenefits === "object" && rawBenefits !== null) {
    const obj = rawBenefits as Record<string, unknown>;
    const facilities = Array.isArray(obj.facilities)
      ? obj.facilities.map((item) => String(item).trim()).filter(Boolean)
      : [];
    const benefits = Array.isArray(obj.benefits)
      ? obj.benefits.map((item) => String(item).trim()).filter(Boolean)
      : [];
    return {
      facilities,
      benefits,
      allFeatures: Array.from(new Set([...facilities, ...benefits])),
    };
  }

  return { facilities: [], benefits: [], allFeatures: [] };
}

export async function listTrialRequestsForGym(gymId: string) {
  return prisma.trialRequest.findMany({
    where: { gymId },
    include: {
      customer: true,
      lead: true,
      activities: {
        orderBy: { createdAt: "desc" },
      },
    },
    orderBy: { requestedFor: "asc" },
  });
}

export async function findTrialRequestForGym(
  gymId: string,
  trialId: string
) {
  return prisma.trialRequest.findFirst({
    where: {
      id: trialId,
      gymId,
    },
    include: {
      customer: true,
      lead: true,
      activities: {
        orderBy: { createdAt: "desc" },
      },
    },
  });
}

export async function getTrialMetricsForGym(gymId: string) {
  const [totalTrials, pendingTrials, confirmedTrials, rescheduledTrials] =
    await Promise.all([
      prisma.trialRequest.count({ where: { gymId } }),
      prisma.trialRequest.count({ where: { gymId, status: "PENDING" } }),
      prisma.trialRequest.count({ where: { gymId, status: "CONFIRMED" } }),
      prisma.trialRequest.count({ where: { gymId, status: "RESCHEDULED" } }),
    ]);

  return {
    totalTrials,
    pendingTrials,
    confirmedTrials,
    rescheduledTrials,
  };
}

