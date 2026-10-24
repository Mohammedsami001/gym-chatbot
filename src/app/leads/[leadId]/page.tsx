import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import {
  getGymBySlug,
  findLeadForGym,
  extractFitnessGoal,
  listMembershipPlansForGym,
} from "@/lib/gym-data";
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

  const gym = await getGymBySlug("apex-fitness");

  if (!gym || gym.status !== "ACTIVE") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
        <div className="max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-zinc-900">
            Demo gym not found
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            Confirm that Apex Fitness has been seeded in your development database.
          </p>
          <Link
            href="/leads"
            className="mt-5 inline-block rounded-xl bg-zinc-950 px-4 py-2 text-sm font-medium text-white"
          >
            Back to leads
          </Link>
        </div>
      </main>
    );
  }

  // Tenant-scoped lead lookup and active membership plans
  const [lead, activePlans] = await Promise.all([
    findLeadForGym(gym.id, leadId),
    listMembershipPlansForGym(gym.id),
  ]);

  if (!lead) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
        <div className="max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-500">
            <svg
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
          <h1 className="mt-4 text-xl font-semibold text-zinc-900">
            Lead not found
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            The requested lead does not exist in this gym workspace or access was restricted.
          </p>
          <div className="mt-6">
            <Link
              href="/leads"
              className="rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800"
            >
              ← Back to Leads
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const effectivePriority = lead.priorityOverride ?? lead.calculatedPriority;
  const latestSession = lead.enquirySessions?.[0] ?? null;
  const fitnessGoal = extractFitnessGoal(latestSession);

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
      name: lead.customer.name,
      phoneE164: lead.customer.phoneE164,
      age: lead.customer.age,
      gender: lead.customer.gender,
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
    <main className="min-h-screen bg-zinc-50 text-zinc-900">
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
        <LeadDetailClient
          lead={serializedLead}
          activePlans={serializedPlans}
          gymName={gym.name}
        />
        <footer className="mt-12 border-t border-zinc-200 py-6 text-center text-xs text-zinc-400">
          GymFlow · {gym.name} · Local development workspace
        </footer>
      </div>
    </main>
  );
}

export default function LeadDetailPage(props: LeadDetailProps) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-zinc-50">
          <p className="text-sm text-zinc-500">Loading lead details...</p>
        </main>
      }
    >
      <LeadDetailContent {...props} />
    </Suspense>
  );
}
