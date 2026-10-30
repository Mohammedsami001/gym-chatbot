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
} from "lucide-react";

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
    // Find latest reschedule activity if any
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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
              Free Trial Requests
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              Review and confirm workout appointments booked by prospective members via WhatsApp.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/leads"
              className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 shadow-2xs hover:bg-zinc-100 hover:text-zinc-950 transition"
            >
              View All Leads
            </Link>
            <Link
              href="/simulator"
              className="rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-zinc-800 transition"
            >
              Simulate Trial Booking
            </Link>
          </div>
        </div>

        {/* Summary Metrics */}
        <section
          aria-label="Trial metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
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
            detail="Awaiting staff contact/confirmation"
            icon={AlertCircle}
            highlight={metrics.pendingTrials > 0}
          />
          <MetricCard
            label="Confirmed Trials"
            value={metrics.confirmedTrials}
            detail="Customer confirmed and scheduled"
            icon={CheckCircle2}
          />
          <MetricCard
            label="Rescheduled"
            value={metrics.rescheduledTrials}
            detail="Replacement proposal pending"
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
