import { cache } from "react";
import { prisma } from "@/lib/prisma";
import {
  getOrSetTenantCache,
  invalidateTenantCache,
} from "@/lib/cache/tenant-cache";
import {
  matchActivityToCustomerDetails,
  syncCustomerWithActivityDetails,
} from "@/lib/botsailor/activity-matcher";

/**
 * Server-side data access for gym-owned records with multi-tenant caching.
 *
 * Every function requires a gymId and scopes its database query
 * to that gym. This is not an authentication mechanism: callers
 * must obtain gymId from a trusted server-side context.
 */

/**
 * Invalidates all cached entries for a specific gym tenant.
 * Guarantees that other gyms' caches are never touched.
 */
export function invalidateGymCache(gymId: string) {
  invalidateTenantCache(gymId);
}

export const getGymBySlug = cache(async (slug: string) => {
  return prisma.gym.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
    },
  });
});

export const listLeadsForGym = cache(async (gymId: string) => {
  return getOrSetTenantCache(
    gymId,
    "leads-list",
    async () => {
      return prisma.lead.findMany({
        where: { gymId },
        include: {
          customer: true,
          trialRequests: {
            orderBy: { createdAt: "desc" },
            take: 1,
          },
          activities: {
            orderBy: { createdAt: "desc" },
            take: 10,
          },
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
    },
    { ttlMs: 30_000, tags: ["gym-leads"] }
  );
});

export interface LeadMetrics {
  totalLeads: number;
  activeLeads: number;
  highPriorityLeads: number;
  pendingTrials: number;
  convertedLeads: number;
  conversionRate: number;
}

export const getLeadMetricsForGym = cache(async (gymId: string): Promise<LeadMetrics> => {
  return getOrSetTenantCache(
    gymId,
    "lead-metrics",
    async () => {
      const [totalLeads, activeLeads, highPriorityLeads, pendingTrials, convertedLeads] =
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
          prisma.lead.count({
            where: {
              gymId,
              status: "CONVERTED",
            },
          }),
        ]);

      const conversionRate =
        totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 100) : 0;

      return {
        totalLeads,
        activeLeads,
        highPriorityLeads,
        pendingTrials,
        convertedLeads,
        conversionRate,
      };
    },
    { ttlMs: 30_000, tags: ["gym-leads"] }
  );
});

export interface RecentEnquiryLead {
  id: string;
  status: string;
  calculatedPriority: string;
  priorityOverride: string | null;
  createdAt: Date;
  updatedAt: Date;
  customer: {
    id: string;
    name: string | null;
    phoneE164: string;
  };
  fitnessGoal: string;
  latestTrial: {
    id: string;
    status: string;
    requestedFor: Date;
  } | null;
}

export interface DashboardOverviewBundle {
  metrics: LeadMetrics;
  pipelineCounts: Record<string, number>;
  recentLeads: RecentEnquiryLead[];
  totalLeadsCount: number;
}

/**
 * High-performance bundled query for the Dashboard Overview.
 * Replaces 9 separate roundtrip queries with a single cached bundle.
 */
export const getDashboardOverviewData = cache(
  async (gymId: string): Promise<DashboardOverviewBundle> => {
    return getOrSetTenantCache(
      gymId,
      "overview-bundle",
      async () => {
        const [metrics, statusGroups, rawRecentLeads] = await Promise.all([
          getLeadMetricsForGym(gymId),
          prisma.lead.groupBy({
            by: ["status"],
            where: { gymId },
            _count: { _all: true },
          }),
          prisma.lead.findMany({
            where: { gymId },
            orderBy: { updatedAt: "desc" },
            take: 6,
            select: {
              id: true,
              status: true,
              calculatedPriority: true,
              priorityOverride: true,
              createdAt: true,
              updatedAt: true,
              customer: {
                select: {
                  id: true,
                  name: true,
                  phoneE164: true,
                },
              },
              trialRequests: {
                orderBy: { createdAt: "desc" },
                take: 1,
                select: {
                  id: true,
                  status: true,
                  requestedFor: true,
                },
              },
              enquirySessions: {
                orderBy: { startedAt: "desc" },
                take: 1,
                select: {
                  answers: {
                    where: { isCurrent: true },
                    select: {
                      questionKey: true,
                      value: true,
                    },
                  },
                },
              },
            },
          }),
        ]);

        const pipelineCounts: Record<string, number> = {
          NEW: 0,
          INTERESTED: 0,
          TRIAL_BOOKED: 0,
          CONVERTED: 0,
          LOST: 0,
        };

        for (const group of statusGroups) {
          if (pipelineCounts[group.status] !== undefined) {
            pipelineCounts[group.status] = group._count._all;
          }
        }

        const recentLeads: RecentEnquiryLead[] = rawRecentLeads.map((lead) => {
          const latestSession = lead.enquirySessions?.[0];
          const rawTrial = lead.trialRequests?.[0];

          return {
            id: lead.id,
            status: lead.status,
            calculatedPriority: lead.calculatedPriority,
            priorityOverride: lead.priorityOverride,
            createdAt: lead.createdAt,
            updatedAt: lead.updatedAt,
            customer: lead.customer,
            fitnessGoal: extractFitnessGoal(latestSession),
            latestTrial: rawTrial
              ? {
                  id: rawTrial.id,
                  status: rawTrial.status,
                  requestedFor: rawTrial.requestedFor,
                }
              : null,
          };
        });

        return {
          metrics,
          pipelineCounts,
          recentLeads,
          totalLeadsCount: metrics.totalLeads,
        };
      },
      { ttlMs: 30_000, tags: ["gym-leads", "gym-overview"] }
    );
  }
);

export interface SidebarMetrics {
  activeLeadsCount: number;
  pendingTrialsCount: number;
  isWhatsAppConnected: boolean;
}

export const getSidebarMetricsForGym = cache(
  async (gymId: string): Promise<SidebarMetrics> => {
    return getOrSetTenantCache(
      gymId,
      "sidebar",
      async () => {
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
      },
      { ttlMs: 30_000, tags: ["gym-sidebar"] }
    );
  }
);

export function extractFitnessGoal(
  session?: {
    answers?: Array<{ questionKey: string; value: unknown; isCurrent?: boolean }>;
  } | null,
  activities?: Array<{
    description?: string | null;
    metadata?: unknown;
    createdAt?: Date | string;
  }> | null
): string {
  if (session && session.answers && session.answers.length > 0) {
    // Prefer current answers (filter out superseded historical revisions)
    const currentAnswers = session.answers.filter((a) => a.isCurrent !== false);
    const candidatePool = currentAnswers.length > 0 ? currentAnswers : session.answers;

    const goalAnswer = candidatePool.find((a) => {
      const key = a.questionKey.toLowerCase();
      return (
        key === "goal" ||
        key === "fitness_goal" ||
        key === "fitnessgoal" ||
        key === "primary_goal" ||
        key.includes("goal")
      );
    });

    if (goalAnswer && goalAnswer.value !== null && goalAnswer.value !== undefined) {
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
  }

  // Fallback: match from activity timeline if not in session answers
  if (activities && activities.length > 0) {
    const matched = matchActivityToCustomerDetails(activities);
    if (matched.fitnessGoal) {
      return matched.fitnessGoal;
    }
  }

  return "Not provided";
}

export async function findLeadForGym(gymId: string, leadId: string) {
  const lead = await prisma.lead.findFirst({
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

  if (!lead) return null;

  // Match the activity timeline with customer details and update them accordingly
  if (lead.customer && lead.activities && lead.activities.length > 0) {
    const latestSession = lead.enquirySessions?.[0] ?? null;
    const matched = await syncCustomerWithActivityDetails(
      lead.customer,
      lead.activities,
      gymId,
      latestSession,
      lead
    );

    // If a trial was booked in activities and lead had 0 trialRequests, reload trialRequests (Resolves Devin Review)
    if (matched.trialRequested && matched.trialDate && (!lead.trialRequests || lead.trialRequests.length === 0)) {
      if (lead.status !== "CONVERTED" && lead.status !== "LOST" && !lead.closedAt) {
        const refreshedTrials = await prisma.trialRequest.findMany({
          where: { leadId: lead.id },
          orderBy: { createdAt: "desc" },
        });
        lead.trialRequests = refreshedTrials;
        lead.status = "TRIAL_BOOKED";
        lead.calculatedPriority = "HIGH";
      }
    }
  }

  return lead;
}

export const listMembershipPlansForGym = cache(async (gymId: string) => {
  return getOrSetTenantCache(
    gymId,
    "active-plans",
    async () => {
      return prisma.membershipPlan.findMany({
        where: {
          gymId,
          isActive: true,
        },
        orderBy: { price: "asc" },
      });
    },
    { ttlMs: 60_000, tags: ["gym-plans"] }
  );
});

export const listAllMembershipPlansForGym = cache(async (gymId: string) => {
  return getOrSetTenantCache(
    gymId,
    "all-plans",
    async () => {
      return prisma.membershipPlan.findMany({
        where: { gymId },
        orderBy: [
          { isActive: "desc" },
          { price: "asc" },
          { createdAt: "desc" },
        ],
      });
    },
    { ttlMs: 60_000, tags: ["gym-plans"] }
  );
});

export async function findMembershipPlanForGym(gymId: string, planId: string) {
  return prisma.membershipPlan.findFirst({
    where: {
      id: planId,
      gymId,
    },
  });
}

export const getMembershipPlanMetricsForGym = cache(async (gymId: string) => {
  return getOrSetTenantCache(
    gymId,
    "plan-metrics",
    async () => {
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
    },
    { ttlMs: 60_000, tags: ["gym-plans"] }
  );
});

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

export const listTrialRequestsForGym = cache(async (gymId: string) => {
  return getOrSetTenantCache(
    gymId,
    "trials-list",
    async () => {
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
    },
    { ttlMs: 30_000, tags: ["gym-trials"] }
  );
});

export async function findTrialRequestForGym(gymId: string, trialId: string) {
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

export const getTrialMetricsForGym = cache(async (gymId: string) => {
  return getOrSetTenantCache(
    gymId,
    "trial-metrics",
    async () => {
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
    },
    { ttlMs: 30_000, tags: ["gym-trials"] }
  );
});

export interface GymSettingsBundle {
  whatsAppIntegration: {
    id: string;
    phoneNumberId: string;
    displayPhoneNumber: string | null;
    businessAccountId: string | null;
    isActive: boolean;
  } | null;
  publishedQuestionnaire: {
    version: number;
    questionsCount: number;
    status: string;
  } | null;
  plansCount: number;
}

/**
 * High-performance bundled query for Gym Settings.
 * Caches relatively stable gym configuration with a 60s TTL.
 */
export const getGymSettingsData = cache(
  async (gymId: string): Promise<GymSettingsBundle> => {
    return getOrSetTenantCache(
      gymId,
      "settings-bundle",
      async () => {
        const [whatsAppIntegration, publishedQuestionnaire, plansCount] =
          await Promise.all([
            prisma.whatsAppIntegration.findFirst({
              where: { gymId },
              select: {
                id: true,
                phoneNumberId: true,
                displayPhoneNumber: true,
                businessAccountId: true,
                isActive: true,
              },
            }),
            prisma.questionnaireVersion.findFirst({
              where: { gymId, status: "PUBLISHED" },
              orderBy: { version: "desc" },
            }),
            prisma.membershipPlan.count({
              where: { gymId },
            }),
          ]);

        return {
          whatsAppIntegration,
          publishedQuestionnaire: publishedQuestionnaire
            ? {
                version: publishedQuestionnaire.version,
                questionsCount: Array.isArray(
                  (publishedQuestionnaire.config as { questions?: unknown[] })?.questions
                )
                  ? (
                      publishedQuestionnaire.config as {
                        questions: unknown[];
                      }
                    ).questions.length
                  : 5,
                status: publishedQuestionnaire.status,
              }
            : null,
          plansCount,
        };
      },
      { ttlMs: 60_000, tags: ["gym-settings"] }
    );
  }
);
