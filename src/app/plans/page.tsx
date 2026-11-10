import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import {
  listAllMembershipPlansForGym,
  getMembershipPlanMetricsForGym,
  getSidebarMetricsForGym,
} from "@/runtime/gym-queries";
import { requirePageAuth } from "@/runtime/auth";
import { DashboardShell } from "@/components/dashboard";
import { serializePlan } from "@/lib/plan-mutations";
import { PlansManager } from "./PlansManager";
import PlansLoading from "./loading";
import {
  CreditCard,
  CheckCircle2,
  Archive,
  Gift,
  BotMessageSquare,
  Smartphone,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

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
        <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">{label}</span>
        <div className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 text-zinc-600">
          <Icon className="h-3.5 w-3.5" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold tracking-tight text-zinc-950 font-mono">{value}</div>
        <p className="mt-1 text-xs text-zinc-500">{detail}</p>
      </CardContent>
    </Card>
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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-200 pb-5">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-zinc-950">Membership Plans</h1>
            <p className="mt-0.5 text-xs text-zinc-500">
              Configure gym packages, pricing, discount offers, facilities, and trial passes offered
              to prospective members.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className="text-xs h-8 border-zinc-200">
              <Link href="/chatbot-setup">
                <BotMessageSquare className="h-3.5 w-3.5 mr-1 text-zinc-500" />
                Questionnaire Flow
              </Link>
            </Button>
            <Button
              asChild
              size="sm"
              className="bg-zinc-950 text-white hover:bg-zinc-800 text-xs h-8"
            >
              <Link href="/preview">
                <Smartphone className="h-3.5 w-3.5 mr-1" />
                WhatsApp Preview
              </Link>
            </Button>
          </div>
        </div>

        {/* Summary Metrics */}
        <section
          aria-label="Membership plan metrics"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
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
            detail="Archived from bot"
            icon={Archive}
          />
          <MetricCard
            label="Trial Passes"
            value={metrics.plansWithTrialOffers}
            detail="Includes trial workout"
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
