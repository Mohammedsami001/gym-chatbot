import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import {
  listAllMembershipPlansForGym,
  getMembershipPlanMetricsForGym,
  getSidebarMetricsForGym,
} from "@/lib/gym-data";
import { requirePageAuth } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard";
import { serializePlan } from "@/lib/plan-mutations";
import { PlansManager } from "./PlansManager";
import PlansLoading from "./loading";
import { CreditCard, CheckCircle2, Archive, Gift } from "lucide-react";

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
    <div className="rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-xs">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          {label}
        </p>
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600">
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

async function PlansContent() {
  await connection();
  const { gym, account } = await requirePageAuth("/plans");

  const [rawPlans, metrics, sidebarMetrics] = await Promise.all([
    listAllMembershipPlansForGym(gym.id),
    getMembershipPlanMetricsForGym(gym.id),
    getSidebarMetricsForGym(gym.id),
  ]);

  const serializedPlans = rawPlans.map(serializePlan);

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
              Membership Plans
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              Configure gym packages, pricing, discount offers, facilities, and trial passes recommended by the AI bot.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/chatbot-setup"
              className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 shadow-2xs hover:bg-zinc-100 hover:text-zinc-950 transition"
            >
              Configure Chatbot
            </Link>
            <Link
              href="/simulator"
              className="rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-zinc-800 transition"
            >
              Test Recommendations
            </Link>
          </div>
        </div>

        {/* Summary Metrics */}
        <section
          aria-label="Membership plan metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <MetricCard
            label="Total Plans"
            value={metrics.totalPlans}
            detail="All configured packages"
            icon={CreditCard}
          />
          <MetricCard
            label="Active Plans"
            value={metrics.activePlans}
            detail="Eligible for bot recommendations"
            icon={CheckCircle2}
          />
          <MetricCard
            label="Inactive Plans"
            value={metrics.inactivePlans}
            detail="Archived · Excluded from bot"
            icon={Archive}
          />
          <MetricCard
            label="Trial Passes"
            value={metrics.plansWithTrialOffers}
            detail="Includes free trial workout"
            icon={Gift}
          />
        </section>

        {/* Interactive Plans Manager */}
        <section aria-label="Plans management">
          <PlansManager plans={serializedPlans} />
        </section>
      </div>
    </DashboardShell>
  );
}

export default function PlansPage() {
  return (
    <Suspense fallback={<PlansLoading />}>
      <PlansContent />
    </Suspense>
  );
}
