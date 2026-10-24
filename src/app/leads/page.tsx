import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import {
  getGymBySlug,
  listLeadsForGym,
  getLeadMetricsForGym,
  extractFitnessGoal,
} from "@/lib/gym-data";
import { LeadsTable, type SerializedLead } from "./LeadsTable";
import LeadsLoading from "./loading";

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
}: {
  label: string;
  value: string | number;
  detail: string;
}) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-zinc-500">{label}</p>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950">
        {value}
      </p>
      <p className="mt-2 text-xs text-zinc-500">{detail}</p>
    </div>
  );
}

async function LeadsContent() {
  await connection();

  let gym;
  try {
    gym = await getGymBySlug("apex-fitness");
  } catch (error) {
    console.error("Failed to resolve demo gym from database:", error);
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
        <div className="max-w-md rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-zinc-900">
            Database connection error
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            Unable to connect to the database to resolve the workspace. Please check your database connection.
          </p>
          <Link
            href="/"
            className="mt-6 inline-block rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800"
          >
            Return to Dashboard
          </Link>
        </div>
      </main>
    );
  }

  if (!gym || gym.status !== "ACTIVE") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
        <div className="max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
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
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
          </div>
          <h1 className="mt-4 text-xl font-semibold text-zinc-900">
            Demo gym not found
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            Confirm that Apex Fitness has been seeded in your development database.
          </p>
          <Link
            href="/"
            className="mt-6 inline-block rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800"
          >
            Return to Dashboard
          </Link>
        </div>
      </main>
    );
  }

  let leadsData;
  let metrics;
  try {
    [leadsData, metrics] = await Promise.all([
      listLeadsForGym(gym.id),
      getLeadMetricsForGym(gym.id),
    ]);
  } catch (error) {
    console.error("Failed to load leads for gym:", error);
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
        <div className="max-w-md rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-zinc-900">
            Unable to load leads
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            A database error occurred while querying lead records. Please try refreshing the page.
          </p>
          <Link
            href="/"
            className="mt-6 inline-block rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800"
          >
            Return to Dashboard
          </Link>
        </div>
      </main>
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
                    {metrics.totalLeads} {metrics.totalLeads === 1 ? "lead" : "leads"}
                  </span>
                </div>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-950">
                  Leads
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/trials"
                className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 shadow-xs transition hover:bg-zinc-100 hover:text-zinc-950"
              >
                Trial requests
              </Link>
              <Link
                href="/plans"
                className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 shadow-xs transition hover:bg-zinc-100 hover:text-zinc-950"
              >
                Membership plans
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
            Manage enquiries, follow up with prospects, and track membership conversions.
          </p>
        </header>

        {/* Summary Metrics */}
        <section
          aria-label="Lead metrics"
          className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <MetricCard
            label="Total Leads"
            value={metrics.totalLeads}
            detail="All primary lead records"
          />
          <MetricCard
            label="Active Leads"
            value={metrics.activeLeads}
            detail="New, interested or trial booked"
          />
          <MetricCard
            label="High Priority"
            value={metrics.highPriorityLeads}
            detail="High urgency or manual override"
          />
          <MetricCard
            label="Pending Trials"
            value={metrics.pendingTrials}
            detail="Awaiting staff action"
          />
        </section>

        {/* Interactive Leads Table with Search & Filters */}
        <section aria-label="Leads list" className="mt-8">
          <LeadsTable leads={serializedLeads} />
        </section>

        <footer className="mt-12 border-t border-zinc-200 py-6 text-center text-xs text-zinc-400">
          GymFlow · {gym.name} · Local development workspace
        </footer>
      </div>
    </main>
  );
}

export default function LeadsPage() {
  return (
    <Suspense fallback={<LeadsLoading />}>
      <LeadsContent />
    </Suspense>
  );
}
