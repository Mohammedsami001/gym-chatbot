import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAuth } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard";
import {
  listLeadsForGym,
  listMembershipPlansForGym,
  extractFitnessGoal,
} from "@/lib/gym-data";
import { matchActivityToCustomerDetails, isFitnessGoalText } from "@/lib/botsailor/activity-matcher";
import {
  ClientsTable,
  type SerializedClient,
  type SerializedPlan,
  type SerializedTrial,
  type SerializedAnswer,
} from "./ClientsTable";
import { Skeleton } from "@/components/ui/skeleton";

function toSafeISOString(val: unknown): string {
  if (!val) return new Date().toISOString();
  try {
    const d = val instanceof Date ? val : new Date(val as string | number);
    return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  } catch {
    return new Date().toISOString();
  }
}

function formatDate(date: Date | string) {
  try {
    const d = typeof date === "string" ? new Date(date) : date;
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(d);
  } catch {
    return String(date);
  }
}

function formatDateTime(date: Date | string) {
  try {
    const d = typeof date === "string" ? new Date(date) : date;
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "numeric",
      hour12: true,
    }).format(d);
  } catch {
    return String(date);
  }
}

async function ClientsContent() {
  await connection();
  const { gym, account } = await requirePageAuth("/clients");

  const [leads, activePlans] = await Promise.all([
    listLeadsForGym(gym.id),
    listMembershipPlansForGym(gym.id),
  ]);

  const serializedClients: SerializedClient[] = leads.map((lead) => {
    const matched = lead.activities ? matchActivityToCustomerDetails(lead.activities) : null;
    let customerName = matched?.name || lead.customer.name;
    if (customerName && isFitnessGoalText(customerName)) {
      customerName = matched?.name && !isFitnessGoalText(matched.name) ? matched.name : null;
    }
    const customerAge = matched?.age ?? lead.customer.age;
    const customerGender = matched?.gender ?? lead.customer.gender;

    const latestSession = lead.enquirySessions?.[0];
    const answers: SerializedAnswer[] = (latestSession?.answers || []).map((ans) => ({
      id: ans.id,
      questionKey: ans.questionKey,
      questionText: ans.questionKey.replace(/_/g, " "),
      answerValue: typeof ans.value === "string" ? ans.value : JSON.stringify(ans.value),
      answeredAt: toSafeISOString(ans.answeredAt),
    }));

    const rawTrial = lead.trialRequests?.[0];
    const latestTrial: SerializedTrial | null = rawTrial
      ? {
          id: rawTrial.id,
          status: rawTrial.status as SerializedTrial["status"],
          requestedFor: toSafeISOString(rawTrial.requestedFor),
          formattedDate: formatDateTime(rawTrial.requestedFor),
          notes: rawTrial.notes,
          createdAt: toSafeISOString(rawTrial.createdAt),
        }
      : null;

    return {
      id: lead.id,
      status: lead.status as SerializedClient["status"],
      calculatedPriority: lead.calculatedPriority as SerializedClient["calculatedPriority"],
      priorityOverride: lead.priorityOverride as SerializedClient["priorityOverride"],
      effectivePriority: (lead.priorityOverride || lead.calculatedPriority) as SerializedClient["effectivePriority"],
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
      fitnessGoal: extractFitnessGoal(latestSession, lead.activities),
      latestTrial,
      answers,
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
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950 sm:text-2xl">
            Clients & Enquiries
          </h1>
          <p className="mt-1 text-xs text-zinc-500 max-w-2xl">
            View customer details, submitted questionnaire answers, appointment requests,
            and lead pipeline statuses collected via your WhatsApp chatbot.
          </p>
        </div>

        <ClientsTable initialClients={serializedClients} activePlans={serializedPlans} />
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

