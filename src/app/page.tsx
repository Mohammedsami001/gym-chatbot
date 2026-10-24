import { connection } from "next/server";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Suspense } from "react";

const activeStatuses = ["NEW", "INTERESTED", "TRIAL_BOOKED"] as const;

const statusStyles: Record<string, string> = {
  NEW: "bg-blue-50 text-blue-700",
  INTERESTED: "bg-amber-50 text-amber-700",
  TRIAL_BOOKED: "bg-violet-50 text-violet-700",
  CONVERTED: "bg-emerald-50 text-emerald-700",
  LOST: "bg-zinc-100 text-zinc-600",
};

const priorityStyles: Record<string, string> = {
  HIGH: "text-red-600",
  MEDIUM: "text-amber-600",
  LOW: "text-zinc-500",
};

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
  href,
}: {
  label: string;
  value: string | number;
  detail: string;
  href?: string;
}) {
  const content = (
    <div className={`rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm ${href ? "transition hover:border-zinc-400 hover:shadow" : ""}`}>
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-zinc-500">{label}</p>
        {href && (
          <span className="text-xs font-medium text-zinc-400 group-hover:text-zinc-950">
            View →
          </span>
        )}
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950">
        {value}
      </p>
      <p className="mt-2 text-xs text-zinc-500">{detail}</p>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="group block focus:outline-none focus:ring-2 focus:ring-zinc-950 focus:ring-offset-2 rounded-2xl">
        {content}
      </Link>
    );
  }

  return content;
}

async function DashboardContent() {
  await connection();
  const gym = await prisma.gym.findUnique({
    where: { slug: "apex-fitness" },
    select: { id: true, name: true, status: true },
  });

  if (!gym || gym.status !== "ACTIVE") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
        <div className="max-w-md rounded-2xl border bg-white p-8 text-center">
          <h1 className="text-xl font-semibold text-zinc-900">
            Demo gym not found
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            Confirm that Apex Fitness has been seeded in your development
            database.
          </p>
        </div>
      </main>
    );
  }

  const [
    totalLeads,
    activeLeads,
    convertedLeads,
    pendingTrials,
    recentLeads,
    activePlans,
  ] = await Promise.all([
    prisma.lead.count({ where: { gymId: gym.id } }),
    prisma.lead.count({
      where: {
        gymId: gym.id,
        status: { in: [...activeStatuses] },
      },
    }),
    prisma.lead.count({
      where: { gymId: gym.id, status: "CONVERTED" },
    }),
    prisma.trialRequest.count({
      where: { gymId: gym.id, status: "PENDING" },
    }),
    prisma.lead.findMany({
      where: { gymId: gym.id },
      include: { customer: true },
      orderBy: { updatedAt: "desc" },
      take: 8,
    }),
    prisma.membershipPlan.count({
      where: { gymId: gym.id, isActive: true },
    }),
  ]);

  const conversionRate =
    totalLeads === 0
      ? 0
      : Math.round((convertedLeads / totalLeads) * 100);

  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-900">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-5 border-b border-zinc-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-950 text-lg font-bold text-white">
              G
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
                GymFlow · Demo workspace
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">
                {gym.name}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/leads"
              className="rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-700"
            >
              View leads
            </Link>
            <Link
              href="/trials"
              className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium hover:bg-zinc-100 transition"
            >
              Trial requests
            </Link>
            <Link
              href="/plans"
              className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium hover:bg-zinc-100 transition"
            >
              Membership plans
            </Link>
            <Link
              href="/chatbot-setup"
              className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium hover:bg-zinc-100 transition"
            >
              Chatbot setup
            </Link>
            <Link
              href="/simulator"
              className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 transition"
            >
              Chatbot simulator
            </Link>
          </div>
        </header>

        <section className="py-8">
          <p className="text-sm font-medium text-zinc-500">
            OVERVIEW
          </p>
          <div className="mt-2 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight">
                Good to see you.
              </h2>
              <p className="mt-2 text-sm text-zinc-500">
                Here&apos;s what&apos;s happening with your gym enquiries.
              </p>
            </div>
            <p className="text-xs text-zinc-500">
              All-time totals · Live database data
            </p>
          </div>
        </section>

        <section
          aria-label="Lead metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <MetricCard
            label="Total leads"
            value={totalLeads}
            detail="All primary lead records"
            href="/leads"
          />
          <MetricCard
            label="Active leads"
            value={activeLeads}
            detail="New, interested or trial booked"
            href="/leads"
          />
          <MetricCard
            label="Pending trials"
            value={pendingTrials}
            detail="Awaiting staff action"
            href="/trials"
          />
          <MetricCard
            label="Conversion rate"
            value={`${conversionRate}%`}
            detail={`${convertedLeads} converted leads · All time`}
          />
        </section>

        <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-4 border-b border-zinc-200 px-5 py-4">
              <div>
                <h3 className="font-semibold">Recent leads</h3>
                <p className="mt-1 text-sm text-zinc-500">
                  Latest updated customer relationships
                </p>
              </div>
              <Link
                href="/leads"
                className="text-sm font-medium text-zinc-700 hover:text-black"
              >
                View all →
              </Link>
            </div>

            {recentLeads.length === 0 ? (
              <div className="p-10 text-center">
                <p className="font-medium">No leads yet</p>
                <p className="mt-1 text-sm text-zinc-500">
                  New WhatsApp enquiries will appear here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500">
                    <tr>
                      <th className="px-5 py-3 font-medium">Customer</th>
                      <th className="px-5 py-3 font-medium">Priority</th>
                      <th className="px-5 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 font-medium">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {recentLeads.map((lead) => (
                      <tr key={lead.id} className="hover:bg-zinc-50">
                        <td className="px-5 py-4">
                          <p className="font-medium text-zinc-900">
                            {lead.customer.name || "Unnamed customer"}
                          </p>
                          <p className="mt-1 text-xs text-zinc-500">
                            {lead.customer.phoneE164}
                          </p>
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={`text-xs font-semibold ${priorityStyles[lead.priorityOverride ?? lead.calculatedPriority]}`}
                          >
                            {lead.priorityOverride ?? lead.calculatedPriority}
                          </span>
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[lead.status]}`}
                          >
                            {lead.status.replaceAll("_", " ")}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-xs text-zinc-500">
                          {formatDate(lead.updatedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <aside className="space-y-4">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-sm font-medium text-zinc-500">
                Membership plans
              </p>
              <p className="mt-2 text-3xl font-semibold">{activePlans}</p>
              <p className="mt-1 text-sm text-zinc-500">
                Active plans available
              </p>
              <Link
                href="/plans"
                className="mt-5 inline-block text-sm font-medium hover:underline"
              >
                Manage plans →
              </Link>
            </div>

            <div className="rounded-2xl bg-zinc-950 p-5 text-white">
              <p className="text-sm font-semibold">Next milestone</p>
              <p className="mt-2 text-lg font-semibold">
                Connect WhatsApp
              </p>
              <p className="mt-2 text-sm leading-6 text-zinc-300">
                Your dashboard is using demo data. WhatsApp integration comes
                after we finish the core lead-management screens.
              </p>
              <p className="mt-4 text-xs text-zinc-400">
                Development environment only
              </p>
            </div>
          </aside>
        </section>

        <footer className="py-8 text-center text-xs text-zinc-400">
          GymFlow · Local development dashboard
        </footer>
      </div>
    </main>
  );
}
export default function Home() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-zinc-50">
          <p className="text-sm text-zinc-500">
            Loading gym dashboard...
          </p>
        </main>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
