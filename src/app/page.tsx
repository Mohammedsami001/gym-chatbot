import { connection } from "next/server";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Suspense } from "react";
import { requirePageAuth } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard";
import {
  Users,
  Activity,
  CalendarCheck2,
  TrendingUp,
  ArrowUpRight,
  Smartphone,
  BotMessageSquare,
  CreditCard,
  CheckCircle2,
  Clock,
  Sparkles,
} from "lucide-react";

const activeStatuses = ["NEW", "INTERESTED", "TRIAL_BOOKED"] as const;

const statusBadgeStyles: Record<string, { bg: string; text: string; dot: string }> = {
  NEW: { bg: "bg-blue-50 border-blue-200/60", text: "text-blue-700", dot: "bg-blue-500" },
  INTERESTED: { bg: "bg-amber-50 border-amber-200/60", text: "text-amber-700", dot: "bg-amber-500" },
  TRIAL_BOOKED: { bg: "bg-purple-50 border-purple-200/60", text: "text-purple-700", dot: "bg-purple-500" },
  CONVERTED: { bg: "bg-emerald-50 border-emerald-200/60", text: "text-emerald-700", dot: "bg-emerald-500" },
  LOST: { bg: "bg-zinc-100 border-zinc-200", text: "text-zinc-600", dot: "bg-zinc-400" },
};

const priorityStyles: Record<string, string> = {
  HIGH: "bg-red-50 text-red-700 border-red-200 font-bold",
  MEDIUM: "bg-amber-50 text-amber-700 border-amber-200",
  LOW: "bg-zinc-100 text-zinc-600 border-zinc-200",
};

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function StatCard({
  label,
  value,
  detail,
  icon: Icon,
  href,
  highlight = false,
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
  href?: string;
  highlight?: boolean;
}) {
  const content = (
    <div
      className={`relative overflow-hidden rounded-2xl border p-5 transition-all duration-200 ${
        highlight
          ? "border-amber-300 bg-linear-to-b from-amber-50/50 to-white shadow-xs"
          : "border-zinc-200/80 bg-white shadow-xs hover:border-zinc-300 hover:shadow-sm"
      }`}
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          {label}
        </p>
        <div
          className={`flex h-9 w-9 items-center justify-center rounded-xl ${
            highlight
              ? "bg-amber-100 text-amber-700"
              : "bg-zinc-100 text-zinc-600"
          }`}
        >
          <Icon className="h-4.5 w-4.5" />
        </div>
      </div>
      <p className="mt-3 text-3xl font-bold tracking-tight text-zinc-950">
        {value}
      </p>
      <div className="mt-2 flex items-center justify-between text-xs text-zinc-500">
        <span>{detail}</span>
        {href && (
          <span className="inline-flex items-center gap-0.5 font-semibold text-zinc-700 group-hover:text-zinc-950">
            View <ArrowUpRight className="h-3 w-3" />
          </span>
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="group block focus:outline-none">
        {content}
      </Link>
    );
  }

  return content;
}

async function DashboardContent() {
  await connection();
  const { gym, account } = await requirePageAuth("/");

  const [
    totalLeads,
    activeLeads,
    convertedLeads,
    pendingTrials,
    recentLeads,
    activePlans,
    statusCountsRaw,
    activeIntegration,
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
      take: 7,
    }),
    prisma.membershipPlan.count({
      where: { gymId: gym.id, isActive: true },
    }),
    prisma.lead.groupBy({
      by: ["status"],
      where: { gymId: gym.id },
      _count: { _all: true },
    }),
    prisma.whatsAppIntegration.findFirst({
      where: { gymId: gym.id, isActive: true },
      select: { id: true },
    }),
  ]);

  const isWhatsAppConnected = Boolean(activeIntegration);

  const conversionRate =
    totalLeads === 0 ? 0 : Math.round((convertedLeads / totalLeads) * 100);

  // Map counts by status
  const statusCounts: Record<string, number> = {
    NEW: 0,
    INTERESTED: 0,
    TRIAL_BOOKED: 0,
    CONVERTED: 0,
    LOST: 0,
  };
  for (const item of statusCountsRaw) {
    statusCounts[item.status] = item._count._all;
  }

  return (
    <DashboardShell
      gym={gym}
      userEmail={account.email}
      pendingTrialsCount={pendingTrials}
      activeLeadsCount={activeLeads}
      isWhatsAppConnected={isWhatsAppConnected}
    >
      <div className="space-y-8">
        {/* Top Welcome Banner */}
        <div className="rounded-2xl border border-zinc-200/90 bg-linear-to-r from-zinc-900 via-zinc-950 to-zinc-900 p-6 sm:p-8 text-white shadow-md relative overflow-hidden">
          <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-400 border border-emerald-500/30">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  AI Receptionist Online
                </span>
                <span className="text-xs text-zinc-400 font-mono">
                  {gym.name}
                </span>
              </div>
              <h1 className="mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight">
                Welcome back to your Gym Dashboard
              </h1>
              <p className="mt-1.5 text-sm text-zinc-400 max-w-xl">
                Your AI agent is automatically engaging inbound WhatsApp leads, asking qualifying questions, and scheduling free trials.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/simulator"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-zinc-950 shadow-sm transition hover:bg-emerald-400"
              >
                <Smartphone className="h-4 w-4" />
                Open Live Simulator
              </Link>
              <Link
                href="/chatbot-setup"
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800/80 px-4 py-2.5 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-700 hover:text-white"
              >
                <BotMessageSquare className="h-4 w-4 text-zinc-400" />
                Chatbot Setup
              </Link>
            </div>
          </div>

          {/* Decorative background glow */}
          <div className="pointer-events-none absolute -right-10 -bottom-10 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />
        </div>

        {/* Core Stats Overview */}
        <section aria-label="Lead metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Total Enquiries"
            value={totalLeads}
            detail="All registered customer leads"
            icon={Users}
            href="/leads"
          />
          <StatCard
            label="Active Pipeline"
            value={activeLeads}
            detail="New, interested or booked"
            icon={Activity}
            href="/leads"
          />
          <StatCard
            label="Pending Trials"
            value={pendingTrials}
            detail="Awaiting staff action"
            icon={CalendarCheck2}
            href="/trials"
            highlight={pendingTrials > 0}
          />
          <StatCard
            label="Conversion Rate"
            value={`${conversionRate}%`}
            detail={`${convertedLeads} converted members`}
            icon={TrendingUp}
          />
        </section>

        {/* Quick Management Shortcuts */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            href="/leads"
            className="group flex items-center justify-between rounded-xl border border-zinc-200/80 bg-white p-4 shadow-2xs transition hover:border-zinc-300 hover:bg-zinc-50/50"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-zinc-900 group-hover:text-blue-600 transition">
                  Manage Leads
                </p>
                <p className="text-[11px] text-zinc-500">
                  {totalLeads} total relationships
                </p>
              </div>
            </div>
            <ArrowUpRight className="h-4 w-4 text-zinc-400 group-hover:text-zinc-800 transition" />
          </Link>

          <Link
            href="/trials"
            className="group flex items-center justify-between rounded-xl border border-zinc-200/80 bg-white p-4 shadow-2xs transition hover:border-zinc-300 hover:bg-zinc-50/50"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
                <CalendarCheck2 className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-zinc-900 group-hover:text-purple-600 transition">
                  Trial Requests
                </p>
                <p className="text-[11px] text-zinc-500">
                  {pendingTrials} require review
                </p>
              </div>
            </div>
            <ArrowUpRight className="h-4 w-4 text-zinc-400 group-hover:text-zinc-800 transition" />
          </Link>

          <Link
            href="/plans"
            className="group flex items-center justify-between rounded-xl border border-zinc-200/80 bg-white p-4 shadow-2xs transition hover:border-zinc-300 hover:bg-zinc-50/50"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <CreditCard className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-zinc-900 group-hover:text-emerald-600 transition">
                  Membership Plans
                </p>
                <p className="text-[11px] text-zinc-500">
                  {activePlans} active offerings
                </p>
              </div>
            </div>
            <ArrowUpRight className="h-4 w-4 text-zinc-400 group-hover:text-zinc-800 transition" />
          </Link>

          <Link
            href="/chatbot-setup"
            className="group flex items-center justify-between rounded-xl border border-zinc-200/80 bg-white p-4 shadow-2xs transition hover:border-zinc-300 hover:bg-zinc-50/50"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700">
                <BotMessageSquare className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-zinc-900 group-hover:text-zinc-950 transition">
                  Questionnaire
                </p>
                <p className="text-[11px] text-zinc-500">
                  Configure questions
                </p>
              </div>
            </div>
            <ArrowUpRight className="h-4 w-4 text-zinc-400 group-hover:text-zinc-800 transition" />
          </Link>
        </section>

        {/* Main Grid: Recent Activity & Pipeline Distribution */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* Recent Leads Table */}
          <div className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-xs">
            <div className="flex items-center justify-between border-b border-zinc-100 px-6 py-4.5">
              <div>
                <h2 className="text-base font-bold text-zinc-950">
                  Recent WhatsApp Enquiries
                </h2>
                <p className="text-xs text-zinc-500">
                  Latest prospective customer conversations
                </p>
              </div>
              <Link
                href="/leads"
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition"
              >
                View all leads →
              </Link>
            </div>

            {recentLeads.length === 0 ? (
              <div className="p-12 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-400">
                  <Users className="h-6 w-6" />
                </div>
                <p className="mt-3 font-semibold text-zinc-900">No enquiries recorded yet</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Inbound customer messages on WhatsApp will appear here automatically.
                </p>
                <Link
                  href="/simulator"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 transition"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                  Simulate first enquiry
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-50/60 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 border-b border-zinc-100">
                    <tr>
                      <th className="px-6 py-3.5">Customer</th>
                      <th className="px-6 py-3.5">Priority</th>
                      <th className="px-6 py-3.5">Status</th>
                      <th className="px-6 py-3.5">Last Active</th>
                      <th className="px-6 py-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {recentLeads.map((lead) => {
                      const badge = statusBadgeStyles[lead.status] || statusBadgeStyles.NEW;
                      const effectivePriority = lead.priorityOverride ?? lead.calculatedPriority;
                      const customerInitial = lead.customer.name
                        ? lead.customer.name.charAt(0).toUpperCase()
                        : "C";

                      return (
                        <tr key={lead.id} className="hover:bg-zinc-50/60 transition-colors">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-xs font-bold text-zinc-800">
                                {customerInitial}
                              </div>
                              <div className="min-w-0">
                                <Link
                                  href={`/leads/${lead.id}`}
                                  className="font-semibold text-zinc-950 hover:underline truncate block"
                                >
                                  {lead.customer.name || "Prospective Member"}
                                </Link>
                                <p className="text-xs text-zinc-400 font-mono">
                                  {lead.customer.phoneE164}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="px-6 py-4">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] ${
                                priorityStyles[effectivePriority] || priorityStyles.MEDIUM
                              }`}
                            >
                              {effectivePriority}
                            </span>
                          </td>

                          <td className="px-6 py-4">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.bg} ${badge.text}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                              {lead.status.replaceAll("_", " ")}
                            </span>
                          </td>

                          <td className="px-6 py-4 text-xs text-zinc-500 whitespace-nowrap">
                            <div className="flex items-center gap-1 text-zinc-500">
                              <Clock className="h-3 w-3 text-zinc-400" />
                              {formatDate(lead.updatedAt)}
                            </div>
                          </td>

                          <td className="px-6 py-4 text-right">
                            <Link
                              href={`/leads/${lead.id}`}
                              className="text-xs font-semibold text-zinc-600 hover:text-zinc-950"
                            >
                              View details →
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right Column: Pipeline Distribution & System Health */}
          <div className="space-y-6">
            {/* Pipeline Distribution Funnel Card */}
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-bold text-zinc-900">
                Lead Pipeline Breakdown
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500">
                Distribution across enquiry stages
              </p>

              <div className="mt-4 space-y-3">
                {[
                  { key: "NEW", label: "New Enquiries", color: "bg-blue-500", text: "text-blue-700" },
                  { key: "INTERESTED", label: "Interested", color: "bg-amber-500", text: "text-amber-700" },
                  { key: "TRIAL_BOOKED", label: "Trial Booked", color: "bg-purple-500", text: "text-purple-700" },
                  { key: "CONVERTED", label: "Converted Members", color: "bg-emerald-500", text: "text-emerald-700" },
                  { key: "LOST", label: "Lost / Closed", color: "bg-zinc-400", text: "text-zinc-600" },
                ].map((stage) => {
                  const count = statusCounts[stage.key] || 0;
                  const percentage = totalLeads === 0 ? 0 : Math.round((count / totalLeads) * 100);

                  return (
                    <div key={stage.key}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-zinc-700">{stage.label}</span>
                        <span className="font-semibold text-zinc-900">
                          {count}{" "}
                          <span className="text-[11px] font-normal text-zinc-400">
                            ({percentage}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${stage.color} transition-all duration-500`}
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* AI Receptionist Health & WhatsApp Integration Card */}
            <div className="rounded-2xl border border-zinc-200/80 bg-linear-to-b from-zinc-50/60 to-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Integration Status
                </span>
                {isWhatsAppConnected ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-600/20">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                    Verified & Live
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-600/20">
                    <Clock className="h-3 w-3 text-amber-600" />
                    Setup Required
                  </span>
                )}
              </div>

              <h4 className="mt-2 text-sm font-bold text-zinc-900">
                Meta WhatsApp Cloud API
              </h4>
              <p className="mt-1 text-xs text-zinc-500 leading-relaxed">
                {isWhatsAppConnected
                  ? "Webhook listener active at /api/webhook/whatsapp with HMAC-SHA256 signature verification. Responses sending in real time."
                  : "No active WhatsApp phone number linked to this gym. Inbound webhook events are dropped until an active integration is registered."}
              </p>

              <div className="mt-4 pt-4 border-t border-zinc-100 flex items-center justify-between">
                <div className="text-[11px] text-zinc-500">
                  Active Plans: <strong className="text-zinc-800">{activePlans}</strong>
                </div>
                <Link
                  href="/simulator"
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800"
                >
                  Test bot now →
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-500">
          Loading GymFlow dashboard...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
