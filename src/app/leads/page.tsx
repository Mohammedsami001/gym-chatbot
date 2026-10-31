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
import { Users, Activity, Flame, CalendarCheck2, Smartphone } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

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
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card className="border-zinc-200 bg-white shadow-none">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
          {label}
        </span>
        <div className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 text-zinc-600">
          <Icon className="h-3.5 w-3.5" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold tracking-tight text-zinc-950 font-mono">
          {value}
        </div>
        <p className="mt-1 text-xs text-zinc-500">{detail}</p>
      </CardContent>
    </Card>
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
          <div className="max-w-md rounded-lg border border-zinc-200 bg-white p-8 text-center shadow-none">
            <h1 className="text-base font-bold text-zinc-950">
              Unable to load leads
            </h1>
            <p className="mt-2 text-xs text-zinc-500">
              A database error occurred while querying lead records. Please try refreshing the page.
            </p>
            <Button asChild size="sm" className="mt-5 bg-zinc-950 text-white">
              <Link href="/">Return to Dashboard</Link>
            </Button>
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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-200 pb-5">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-zinc-950">
              Leads Management
            </h1>
            <p className="mt-0.5 text-xs text-zinc-500">
              Inbound WhatsApp enquiries, conversation qualifications, and member conversion records.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className="text-xs h-8 border-zinc-200">
              <Link href="/simulator">
                <Smartphone className="h-3.5 w-3.5 mr-1 text-zinc-500" />
                Test Lead
              </Link>
            </Button>
            <Button asChild size="sm" className="bg-zinc-950 text-white hover:bg-zinc-800 text-xs h-8">
              <Link href="/trials">
                View Trials ({metrics.pendingTrials})
              </Link>
            </Button>
          </div>
        </div>

        {/* Summary Metrics */}
        <section
          aria-label="Lead metrics"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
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
            detail="New, interested, or booked"
            icon={Activity}
          />
          <MetricCard
            label="High Priority"
            value={metrics.highPriorityLeads}
            detail="High intent or override"
            icon={Flame}
          />
          <MetricCard
            label="Pending Trials"
            value={metrics.pendingTrials}
            detail="Requires confirmation"
            icon={CalendarCheck2}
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
