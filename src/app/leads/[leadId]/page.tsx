import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import {
  findLeadForGym,
  extractFitnessGoal,
  listMembershipPlansForGym,
  getSidebarMetricsForGym,
} from "@/lib/gym-data";
import { matchActivityToCustomerDetails, parseGender, isFitnessGoalText } from "@/lib/botsailor/activity-matcher";
import { requirePageAuth } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard";
import {
  LeadDetailClient,
  type SerializedLeadDetail,
  type SerializedPlan,
} from "./LeadDetailClient";

interface LeadDetailProps {
  params: Promise<{
    leadId: string;
  }>;
}

async function LeadDetailContent({ params }: LeadDetailProps) {
  await connection();
  const { leadId } = await params;
  const { gym, account } = await requirePageAuth(`/leads/${leadId}`);

  // Tenant-scoped lead lookup, active membership plans, and sidebar badge counts
  const [lead, activePlans, sidebarMetrics] = await Promise.all([
    findLeadForGym(gym.id, leadId),
    listMembershipPlansForGym(gym.id),
    getSidebarMetricsForGym(gym.id),
  ]);

  if (!lead) {
    return (
      <DashboardShell
        gym={gym}
        userEmail={account?.email}
        pendingTrialsCount={sidebarMetrics.pendingTrialsCount}
        activeLeadsCount={sidebarMetrics.activeLeadsCount}
        isWhatsAppConnected={sidebarMetrics.isWhatsAppConnected}
      >
        <div className="flex min-h-[400px] items-center justify-center p-6">
          <div className="max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-xs">
            <h1 className="text-lg font-bold text-zinc-900">
              Lead not found
            </h1>
            <p className="mt-2 text-sm text-zinc-600">
              The requested lead does not exist in this gym workspace or access was restricted.
            </p>
            <div className="mt-6">
              <Link
                href="/clients"
                className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white transition hover:bg-zinc-800"
              >
                ← Back to Clients
              </Link>
            </div>
          </div>
        </div>
      </DashboardShell>
    );
  }

  const effectivePriority = lead.priorityOverride ?? lead.calculatedPriority;
  const latestSession = lead.enquirySessions?.[0] ?? null;
  const fitnessGoal = extractFitnessGoal(latestSession, lead.activities);

  const matched = lead.activities ? matchActivityToCustomerDetails(lead.activities) : null;

  const verifiedNameAns = latestSession?.answers?.find(
    (a) => a.questionKey === "customer_name" && a.isCurrent !== false
  );
  const verifiedAgeAns = latestSession?.answers?.find(
    (a) => a.questionKey === "age" && a.isCurrent !== false
  );
  const verifiedGenderAns = latestSession?.answers?.find(
    (a) => a.questionKey === "gender" && a.isCurrent !== false
  );

  const verifiedName = typeof verifiedNameAns?.value === "string" ? verifiedNameAns.value.trim() : null;
  const verifiedAge =
    typeof verifiedAgeAns?.value === "number"
      ? verifiedAgeAns.value
      : typeof verifiedAgeAns?.value === "string"
      ? parseInt(verifiedAgeAns.value, 10)
      : null;
  const verifiedGender = verifiedGenderAns?.value ? parseGender(verifiedGenderAns.value) : null;

  let customerName = verifiedName || lead.customer.name || matched?.name || null;
  if (customerName && isFitnessGoalText(customerName)) {
    customerName =
      verifiedName && !isFitnessGoalText(verifiedName)
        ? verifiedName
        : matched?.name && !isFitnessGoalText(matched.name)
        ? matched.name
        : null;
  }
  const customerAge = verifiedAge && !isNaN(verifiedAge) ? verifiedAge : (lead.customer.age ?? matched?.age ?? null);
  const customerGender = verifiedGender || lead.customer.gender || matched?.gender || null;

  // Serialize lead for Client Component
  const serializedLead: SerializedLeadDetail = {
    id: lead.id,
    status: lead.status,
    calculatedPriority: lead.calculatedPriority,
    priorityOverride: lead.priorityOverride,
    effectivePriority,
    convertedAt: lead.convertedAt ? lead.convertedAt.toISOString() : null,
    conversionNotes: lead.conversionNotes,
    convertedPlan: lead.convertedPlan
      ? {
          id: lead.convertedPlan.id,
          name: lead.convertedPlan.name,
          price: Number(lead.convertedPlan.price),
          currency: lead.convertedPlan.currency,
          durationDays: lead.convertedPlan.durationDays,
          durationLabel: lead.convertedPlan.durationLabel,
        }
      : null,
    closedAt: lead.closedAt ? lead.closedAt.toISOString() : null,
    createdAt: lead.createdAt.toISOString(),
    updatedAt: lead.updatedAt.toISOString(),
    customer: {
      id: lead.customer.id,
      name: customerName,
      phoneE164: lead.customer.phoneE164,
      age: customerAge,
      gender: customerGender,
      createdAt: lead.customer.createdAt.toISOString(),
    },
    enquirySessions: lead.enquirySessions.map((s) => ({
      id: s.id,
      status: s.status,
      startedAt: s.startedAt.toISOString(),
      answers: s.answers.map((a) => ({
        id: a.id,
        questionKey: a.questionKey,
        value: a.value,
      })),
    })),
    trialRequests: lead.trialRequests.map((t) => ({
      id: t.id,
      requestedFor: t.requestedFor.toISOString(),
      status: t.status,
      notes: t.notes,
    })),
    activities: lead.activities.map((act) => ({
      id: act.id,
      type: act.type,
      description: act.description,
      metadata: (act.metadata as Record<string, unknown>) || null,
      createdAt: act.createdAt.toISOString(),
    })),
    fitnessGoal,
  };

  // Serialize active plans
  const serializedPlans: SerializedPlan[] = activePlans.map((p) => ({
    id: p.id,
    name: p.name,
    price: Number(p.price),
    currency: p.currency,
    durationDays: p.durationDays,
    durationLabel: p.durationLabel,
  }));

  return (
    <DashboardShell
      gym={gym}
      userEmail={account?.email}
      pendingTrialsCount={sidebarMetrics.pendingTrialsCount}
      activeLeadsCount={sidebarMetrics.activeLeadsCount}
      isWhatsAppConnected={sidebarMetrics.isWhatsAppConnected}
    >
      <LeadDetailClient
        lead={serializedLead}
        activePlans={serializedPlans}
        gymName={gym.name}
      />
    </DashboardShell>
  );
}

export default function LeadDetailPage(props: LeadDetailProps) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-500">
          Loading lead details...
        </div>
      }
    >
      <LeadDetailContent {...props} />
    </Suspense>
  );
}
