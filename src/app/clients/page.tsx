import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAuth } from "@/runtime/auth";
import { DashboardShell } from "@/components/dashboard";
import {
  listLeadsForGym,
  listMembershipPlansForGym,
  getSidebarMetricsForGym,
  getClientsSummaryMetricsForGym,
  extractFitnessGoal,
  extractMembershipPreference,
} from "@/runtime/gym-queries";
import { resolveCustomerProfileDisplay } from "@/service/leads/profile-resolver";
import { formatDate, formatDateTime, toSafeISOString } from "@/lib/ui-formatters";
import {
  ClientsTable,
  type SerializedClient,
  type SerializedPlan,
  type SerializedTrial,
  type SerializedAnswer,
} from "./ClientsTable";
import type {
  FollowUpStatusType,
  SerializedActivity,
  SerializedEnquirySession,
  SerializedFollowUp,
} from "./_components/types";
import { Skeleton } from "@/components/ui/skeleton";

async function ClientsContent() {
  await connection();
  const { gym, account } = await requirePageAuth("/clients");

  const [leads, activePlans, sidebarMetrics, clientMetrics] = await Promise.all([
    listLeadsForGym(gym.id),
    listMembershipPlansForGym(gym.id),
    getSidebarMetricsForGym(gym.id),
    getClientsSummaryMetricsForGym(gym.id),
  ]);

  const serializedClients: SerializedClient[] = leads.map((lead) => {
    const latestSession = lead.enquirySessions?.[0];
    const resolvedProfile = resolveCustomerProfileDisplay({
      customer: lead.customer,
      latestSession,
      sessions: lead.enquirySessions,
      activities: lead.activities,
    });
    const customerName = resolvedProfile.name;
    const customerAge = resolvedProfile.age;
    const customerGender = resolvedProfile.gender;

    // Latest session answers for quick view
    const answers: SerializedAnswer[] = (latestSession?.answers || []).map((ans) => ({
      id: ans.id,
      questionKey: ans.questionKey,
      questionText: ans.questionKey.replace(/_/g, " "),
      answerValue: typeof ans.value === "string" ? ans.value : JSON.stringify(ans.value),
      answeredAt: toSafeISOString(ans.answeredAt),
    }));

    // All enquiry sessions
    const enquirySessions: SerializedEnquirySession[] = (lead.enquirySessions || []).map((s) => ({
      id: s.id,
      status: s.status,
      startedAt: toSafeISOString(s.startedAt),
      formattedStartedAt: formatDateTime(s.startedAt),
      completedAt: s.completedAt ? toSafeISOString(s.completedAt) : null,
      abandonedAt: s.abandonedAt ? toSafeISOString(s.abandonedAt) : null,
      lastCustomerActivityAt: s.lastCustomerActivityAt
        ? toSafeISOString(s.lastCustomerActivityAt)
        : null,
      formattedLastActivity: s.lastCustomerActivityAt
        ? formatDateTime(s.lastCustomerActivityAt)
        : null,
      answers: (s.answers || []).map((ans) => ({
        id: ans.id,
        questionKey: ans.questionKey,
        questionText: ans.questionKey.replace(/_/g, " "),
        answerValue: typeof ans.value === "string" ? ans.value : JSON.stringify(ans.value),
        answeredAt: toSafeISOString(ans.answeredAt),
      })),
    }));

    // All trial requests
    const trials: SerializedTrial[] = (lead.trialRequests || []).map((rawTrial) => ({
      id: rawTrial.id,
      status: rawTrial.status as SerializedTrial["status"],
      requestedFor: toSafeISOString(rawTrial.requestedFor),
      formattedDate: formatDateTime(rawTrial.requestedFor),
      notes: rawTrial.notes,
      createdAt: toSafeISOString(rawTrial.createdAt),
    }));

    const latestTrial = trials[0] || null;

    // Chronological activities
    const activities: SerializedActivity[] = (lead.activities || []).map((act) => ({
      id: act.id,
      type: act.type,
      description: act.description,
      metadata:
        act.metadata && typeof act.metadata === "object"
          ? (act.metadata as Record<string, unknown>)
          : null,
      createdAt: toSafeISOString(act.createdAt),
      formattedCreatedAt: formatDateTime(act.createdAt),
    }));

    // Follow-ups
    const followUps: SerializedFollowUp[] = (lead.followUps || []).map((f) => ({
      id: f.id,
      status: f.status as FollowUpStatusType,
      scheduledAt: f.scheduledAt ? toSafeISOString(f.scheduledAt) : null,
      formattedScheduledAt: f.scheduledAt ? formatDateTime(f.scheduledAt) : null,
      completedAt: f.completedAt ? toSafeISOString(f.completedAt) : null,
      formattedCompletedAt: f.completedAt ? formatDateTime(f.completedAt) : null,
      notes: f.notes,
      createdAt: toSafeISOString(f.createdAt),
      isAutomatic: f.isAutomatic,
    }));

    // Converted plan
    const convertedPlan: SerializedPlan | null = lead.convertedPlan
      ? {
          id: lead.convertedPlan.id,
          name: lead.convertedPlan.name,
          price: Number(lead.convertedPlan.price),
          durationLabel:
            lead.convertedPlan.durationLabel ||
            (lead.convertedPlan.durationDays
              ? `${lead.convertedPlan.durationDays} days`
              : "Standard"),
          currency: lead.convertedPlan.currency,
        }
      : null;

    // Last customer activity determination
    const latestActivityDate = lead.activities?.[0]?.createdAt;
    const latestSessionActivity = latestSession?.lastCustomerActivityAt;
    const candidateDates = [
      latestSessionActivity ? new Date(latestSessionActivity).getTime() : 0,
      latestActivityDate ? new Date(latestActivityDate).getTime() : 0,
      new Date(lead.updatedAt).getTime(),
    ];
    const maxActivityMs = Math.max(...candidateDates);
    const lastCustomerActivityAt = maxActivityMs > 0 ? new Date(maxActivityMs).toISOString() : null;
    const formattedLastActivity = lastCustomerActivityAt
      ? formatDate(new Date(lastCustomerActivityAt))
      : formatDate(lead.updatedAt);

    return {
      id: lead.id,
      status: lead.status as SerializedClient["status"],
      calculatedPriority: lead.calculatedPriority as SerializedClient["calculatedPriority"],
      priorityOverride: lead.priorityOverride as SerializedClient["priorityOverride"],
      effectivePriority: (lead.priorityOverride ||
        lead.calculatedPriority) as SerializedClient["effectivePriority"],
      enquiryProgress: (lead.enquiryProgressOverride ||
        lead.enquiryProgress) as SerializedClient["enquiryProgress"],
      followUpRequired: lead.followUpRequired,
      followUpStatus: lead.followUpStatus as SerializedClient["followUpStatus"],
      followUpScheduledAt: lead.followUpScheduledAt
        ? toSafeISOString(lead.followUpScheduledAt)
        : null,
      followUpNotes: lead.followUpNotes,
      createdAt: toSafeISOString(lead.createdAt),
      formattedCreatedAt: formatDate(lead.createdAt),
      updatedAt: toSafeISOString(lead.updatedAt),
      formattedUpdatedAt: formatDate(lead.updatedAt),
      customer: {
        id: lead.customer.id,
        name: customerName,
        phoneE164: lead.customer.phoneE164,
        age: customerAge,
        gender: customerGender,
      },
      fitnessGoal: extractFitnessGoal(lead.enquirySessions, lead.activities),
      membershipPreference: extractMembershipPreference(
        lead.enquirySessions,
        lead.activities,
        lead.convertedPlan?.name
      ),
      lastCustomerActivityAt,
      formattedLastActivity,
      convertedPlan,
      latestTrial,
      trials,
      answers,
      enquirySessions,
      activities,
      followUps,
    };
  });

  const serializedPlans: SerializedPlan[] = activePlans.map((p) => ({
    id: p.id,
    name: p.name,
    price: Number(p.price),
    durationLabel: p.durationLabel || (p.durationDays ? `${p.durationDays} days` : "Standard"),
    currency: p.currency,
  }));

  return (
    <DashboardShell
      gym={gym}
      userEmail={account?.email}
      pendingTrialsCount={sidebarMetrics.pendingTrialsCount}
      activeLeadsCount={sidebarMetrics.activeLeadsCount}
      isWhatsAppConnected={sidebarMetrics.isWhatsAppConnected}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950 sm:text-2xl">
            Clients &amp; Enquiries
          </h1>
          <p className="mt-1 text-xs text-zinc-500 max-w-2xl">
            View customer details, submitted questionnaire answers, appointment requests, and lead
            pipeline statuses collected via your WhatsApp chatbot.
          </p>
        </div>

        <ClientsTable
          initialClients={serializedClients}
          activePlans={serializedPlans}
          initialMetrics={clientMetrics}
        />
      </div>
    </DashboardShell>
  );
}

function ClientsLoading() {
  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48 bg-zinc-200" />
        <Skeleton className="h-4 w-96 bg-zinc-100" />
      </div>
      <div className="rounded-lg border border-zinc-200 bg-white p-4 space-y-4">
        <div className="flex justify-between">
          <Skeleton className="h-9 w-64 bg-zinc-100" />
          <Skeleton className="h-9 w-32 bg-zinc-100" />
        </div>
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full bg-zinc-50" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function ClientsPage() {
  return (
    <Suspense fallback={<ClientsLoading />}>
      <ClientsContent />
    </Suspense>
  );
}
