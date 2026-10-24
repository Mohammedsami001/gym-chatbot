import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import {
  getGymBySlug,
  listAllMembershipPlansForGym,
  getMembershipPlanMetricsForGym,
} from "@/lib/gym-data";
import { serializePlan } from "@/lib/plan-mutations";
import { PlansManager } from "./PlansManager";
import PlansLoading from "./loading";

function MetricCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string | number;
  detail: string;
}) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
      <p className="text-sm font-medium text-zinc-500">{label}</p>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950">
        {value}
      </p>
      <p className="mt-2 text-xs text-zinc-500">{detail}</p>
    </div>
  );
}

async function PlansContent() {
  await connection();

  const gym = await getGymBySlug("apex-fitness");

  if (!gym || gym.status !== "ACTIVE") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
        <div className="max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-xs">
          <h1 className="text-xl font-semibold text-zinc-900">
            Demo gym not found
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            Confirm that Apex Fitness has been seeded in your development database.
          </p>
          <Link
            href="/"
            className="mt-6 inline-block rounded-xl bg-zinc-950 px-4 py-2 text-sm font-medium text-white"
          >
            Return to Dashboard
          </Link>
        </div>
      </main>
    );
  }

  const [rawPlans, metrics] = await Promise.all([
    listAllMembershipPlansForGym(gym.id),
    getMembershipPlanMetricsForGym(gym.id),
  ]);

  const serializedPlans = rawPlans.map(serializePlan);

  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-900">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Navigation & Header */}
        <header className="border-b border-zinc-200 pb-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                aria-label="Back to dashboard"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 shadow-xs transition hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900"
              >
                <svg
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M10 19l-7-7m0 0l7-7m-7 7h18"
                  />
                </svg>
              </Link>
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
                    GymFlow · {gym.name}
                  </p>
                  <span className="inline-flex items-center rounded-full bg-zinc-200/80 px-2 py-0.5 text-[11px] font-semibold text-zinc-700">
                    {metrics.totalPlans}{" "}
                    {metrics.totalPlans === 1 ? "plan" : "plans"}
                  </span>
                </div>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-950">
                  Membership Plans
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/leads"
                className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 shadow-xs transition hover:bg-zinc-100 hover:text-zinc-950"
              >
                View leads
              </Link>
              <Link
                href="/trials"
                className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 shadow-xs transition hover:bg-zinc-100 hover:text-zinc-950"
              >
                Trial requests
              </Link>
              <Link
                href="/chatbot-setup"
                className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 shadow-xs transition hover:bg-zinc-100 hover:text-zinc-950"
              >
                Chatbot setup
              </Link>
              <Link
                href="/"
                className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 shadow-xs transition hover:bg-zinc-100 hover:text-zinc-950"
              >
                ← Back to dashboard
              </Link>
            </div>
          </div>

          <p className="mt-3 text-sm text-zinc-600">
            Configure gym packages, pricing, discount offers, facilities, and trial access. Active plans are automatically recommended by the WhatsApp chatbot.
          </p>
        </header>

        {/* Summary Metrics */}
        <section
          aria-label="Membership plan metrics"
          className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <MetricCard
            label="Total Plans"
            value={metrics.totalPlans}
            detail="All configured packages"
          />
          <MetricCard
            label="Active Plans"
            value={metrics.activePlans}
            detail="Eligible for chatbot recommendations"
          />
          <MetricCard
            label="Inactive Plans"
            value={metrics.inactivePlans}
            detail="Archived · Excluded from recommendations"
          />
          <MetricCard
            label="Trial Offers"
            value={metrics.plansWithTrialOffers}
            detail="Packages with free trial passes"
          />
        </section>

        {/* Interactive Plans Manager */}
        <section aria-label="Plans management" className="mt-8">
          <PlansManager plans={serializedPlans} />
        </section>

        <footer className="mt-12 border-t border-zinc-200 py-6 text-center text-xs text-zinc-400">
          GymFlow · {gym.name} · Local development workspace
        </footer>
      </div>
    </main>
  );
}

export default function PlansPage() {
  return (
    <Suspense fallback={<PlansLoading />}>
      <PlansContent />
    </Suspense>
  );
}
