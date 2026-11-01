import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import {
  listTrialRequestsForGym,
  getTrialMetricsForGym,
  getSidebarMetricsForGym,
} from "@/lib/gym-data";
import { requirePageAuth } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard";
import { TrialsTable, type SerializedTrialRequest } from "./TrialsTable";
import TrialsLoading from "./loading";
import {
  CalendarClock,
  AlertCircle,
  CheckCircle2,
  RotateCcw,
  Users,
  Smartphone,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

function formatDateTime(date: Date) {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString();
  }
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

async function TrialsContent() {
  await connection();
  const { gym, account } = await requirePageAuth("/trials");

  const [trialsData, metrics, sidebarMetrics] = await Promise.all([
    listTrialRequestsForGym(gym.id),
    getTrialMetricsForGym(gym.id),
    getSidebarMetricsForGym(gym.id),
  ]);

  // Serialize trials safely for Client Component
  const serializedTrials: SerializedTrialRequest[] = trialsData.map((t) => {
    const rescheduleActivity = t.activities?.find(
      (a) => a.type === "TRIAL_RESCHEDULED"
    );
    const rescheduleMeta = rescheduleActivity?.metadata as Record<
      string,
      unknown
    > | null;

    return {
      id: t.id,
      gymId: t.gymId,
      requestedFor: t.requestedFor.toISOString(),
      formattedRequestedFor: formatDateTime(t.requestedFor),
      status: t.status,
      notes: t.notes,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      formattedUpdatedAt: formatDateTime(t.updatedAt),
      customer: {
        id: t.customer.id,
        name: t.customer.name,
        phoneE164: t.customer.phoneE164,
      },
      lead: {
        id: t.lead.id,
        status: t.lead.status,
      },
      originalRequestedFor: rescheduleMeta?.originalRequestedFor
        ? String(rescheduleMeta.originalRequestedFor)
        : null,
      latestReschedule: rescheduleMeta?.proposedReplacementTime
        ? {
            proposedTime: String(rescheduleMeta.proposedReplacementTime),
            formattedProposedTime: formatDateTime(
              new Date(String(rescheduleMeta.proposedReplacementTime))
            ),
            notes: (rescheduleMeta.notes as string) || null,
          }
        : null,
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
              Free Trial Requests
            </h1>
            <p className="mt-0.5 text-xs text-zinc-500">
              Review and confirm workout appointments booked by prospective members via WhatsApp.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className="text-xs h-8 border-zinc-200">
              <Link href="/clients">
                <Users className="h-3.5 w-3.5 mr-1 text-zinc-500" />
                Clients Directory
              </Link>
            </Button>
            <Button asChild size="sm" className="bg-zinc-950 text-white hover:bg-zinc-800 text-xs h-8">
              <Link href="/preview">
                <Smartphone className="h-3.5 w-3.5 mr-1" />
                WhatsApp Preview
              </Link>
            </Button>
          </div>
        </div>

        {/* Summary Metrics */}
        <section
          aria-label="Trial metrics"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          <MetricCard
            label="Total Requests"
            value={metrics.totalTrials}
            detail="All trial bookings logged"
            icon={CalendarClock}
          />
          <MetricCard
            label="Pending Action"
            value={metrics.pendingTrials}
            detail="Requires confirmation"
            icon={AlertCircle}
          />
          <MetricCard
            label="Confirmed"
            value={metrics.confirmedTrials}
            detail="Scheduled workouts"
            icon={CheckCircle2}
          />
          <MetricCard
            label="Rescheduled"
            value={metrics.rescheduledTrials}
            detail="Proposal pending"
            icon={RotateCcw}
          />
        </section>

        {/* Interactive Trials Table */}
        <section aria-label="Trials list">
          <TrialsTable trials={serializedTrials} />
        </section>
      </div>
    </DashboardShell>
  );
}

export default function TrialsPage() {
  return (
    <Suspense fallback={<TrialsLoading />}>
      <TrialsContent />
    </Suspense>
  );
}
