import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import {
  listLeadsForGym,
  getLeadMetricsForGym,
  getSidebarMetricsForGym,
  extractFitnessGoal,
} from "@/lib/gym-data";
import { requirePageAuth } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard";
import { LeadsTable, type SerializedLead } from "./LeadsTable";
import LeadsLoading from "./loading";
import { Users, Activity, Flame, CalendarCheck2 } from "lucide-react";

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  highlight = false,
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border p-5 transition-all shadow-xs ${
        highlight
          ? "border-amber-300 bg-linear-to-b from-amber-50/50 to-white"
          : "border-zinc-200/80 bg-white"
      }`}
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          {label}
        </p>
        <div
          className={`flex h-8 w-8 items-center justify-center rounded-xl ${
            highlight ? "bg-amber-100 text-amber-700" : "bg-zinc-100 text-zinc-600"
          }`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-2.5 text-3xl font-bold tracking-tight text-zinc-950">
        {value}
      </p>
      <p className="mt-1.5 text-xs text-zinc-500">{detail}</p>
    </div>
  );
}

async function LeadsContent() {
  await connection();
  const { gym, account } = await requirePageAuth("/leads");

  let leadsData;
  let metrics;
  let sidebarMetrics;
  try {
    [leadsData, metrics, sidebarMetrics] = await Promise.all([
      listLeadsForGym(gym.id),
      getLeadMetricsForGym(gym.id),
      getSidebarMetricsForGym(gym.id),
    ]);
  } catch (error) {
    console.error("Failed to load leads for gym:", error);
    return (
      <DashboardShell gym={gym} userEmail={account?.email}>
        <div className="flex min-h-[400px] items-center justify-center p-6">
          <div className="max-w-md rounded-2xl border border-red-200 bg-white p-8 text-center shadow-xs">
            <h1 className="text-lg font-bold text-zinc-900">
              Unable to load leads
            </h1>
            <p className="mt-2 text-sm text-zinc-600">
              A database error occurred while querying lead records. Please try refreshing the page.
            </p>
            <Link
              href="/"
              className="mt-6 inline-block rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white transition hover:bg-zinc-800"
            >
              Return to Dashboard
            </Link>
          </div>
        </div>
      </DashboardShell>
    );
  }

  // Serialize leads data to simple, safe plain objects for the Client Component
  const serializedLeads: SerializedLead[] = leadsData.map((lead) => {
    const latestSession = lead.enquirySessions?.[0] ?? null;
    const effectivePriority = lead.priorityOverride ?? lead.calculatedPriority;

    return {
      id: lead.id,
      status: lead.status,
      calculatedPriority: lead.calculatedPriority,
      priorityOverride: lead.priorityOverride,
      effectivePriority,
      createdAt: lead.createdAt.toISOString(),
      updatedAt: lead.updatedAt.toISOString(),
      formattedUpdatedAt: formatDate(lead.updatedAt),
      customer: {
        id: lead.customer.id,
        name: lead.customer.name,
        phoneE164: lead.customer.phoneE164,
        age: lead.customer.age,
        gender: lead.customer.gender,
      },
      fitnessGoal: extractFitnessGoal(latestSession),
    };
  });

  return (
    <DashboardShell
      gym={gym}
      userEmail={account?.email}
      pendingTrialsCount={sidebarMetrics.pendingTrialsCount}
      activeLeadsCount={sidebarMetrics.activeLeadsCount}
      isWhatsAppConnected={sidebarMetrics.isWhatsAppConnected}
    >
      <div className="space-y-6">
        {/* Page Title & Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
              Leads Management
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              Review incoming WhatsApp enquiries, monitor conversation progression, and track member conversions.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/simulator"
              className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 shadow-2xs hover:bg-zinc-100 hover:text-zinc-950 transition"
            >
              Test New Lead
            </Link>
            <Link
              href="/trials"
              className="rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-zinc-800 transition"
            >
              View Free Trials ({metrics.pendingTrials})
            </Link>
          </div>
        </div>

        {/* Summary Metrics */}
        <section
          aria-label="Lead metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <MetricCard
            label="Total Leads"
            value={metrics.totalLeads}
            detail="All primary customer leads"
            icon={Users}
          />
          <MetricCard
            label="Active Leads"
            value={metrics.activeLeads}
            detail="New, interested, or trial booked"
            icon={Activity}
          />
          <MetricCard
            label="High Priority"
            value={metrics.highPriorityLeads}
            detail="High score or manual override"
            icon={Flame}
          />
          <MetricCard
            label="Pending Trials"
            value={metrics.pendingTrials}
            detail="Requires staff confirmation"
            icon={CalendarCheck2}
            highlight={metrics.pendingTrials > 0}
          />
        </section>

        {/* Interactive Leads Table with Search & Filters */}
        <section aria-label="Leads list">
          <LeadsTable leads={serializedLeads} />
        </section>
      </div>
    </DashboardShell>
  );
}

export default function LeadsPage() {
  return (
    <Suspense fallback={<LeadsLoading />}>
      <LeadsContent />
    </Suspense>
  );
}
