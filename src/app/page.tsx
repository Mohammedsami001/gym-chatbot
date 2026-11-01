import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { requirePageAuth } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard";
import {
  getDashboardOverviewData,
} from "@/lib/gym-data";
import {
  Users,
  Activity,
  CalendarCheck2,
  TrendingUp,
  ArrowRight,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getPriorityBadgeStyle } from "@/lib/priority";
import { getLeadStatusLabel } from "@/lib/lead-status";

function formatDate(date: Date | string) {
  try {
    const d = typeof date === "string" ? new Date(date) : date;
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(d);
  } catch {
    return String(date);
  }
}

function KpiCard({
  label,
  value,
  description,
  icon: Icon,
  href,
}: {
  label: string;
  value: string | number;
  description?: string;
  icon: React.ComponentType<{ className?: string }>;
  href?: string;
}) {
  const content = (
    <Card className="border-zinc-200 bg-white shadow-none transition-colors hover:border-zinc-300">
      <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-4">
        <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
          {label}
        </span>
        <div className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 text-zinc-600">
          <Icon className="h-3.5 w-3.5" />
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        <div className="text-2xl font-bold tracking-tight text-zinc-950 font-mono">
          {value}
        </div>
        {description && (
          <p className="mt-1 text-xs text-zinc-500 leading-normal">{description}</p>
        )}
      </CardContent>
    </Card>
  );

  if (href) {
    return (
      <Link href={href} className="block focus:outline-none">
        {content}
      </Link>
    );
  }

  return content;
}

const statusBadgeStyles: Record<string, string> = {
  NEW: "border-zinc-200 bg-zinc-100 text-zinc-800",
  INTERESTED: "border-zinc-300 bg-zinc-100 text-zinc-900 font-semibold",
  TRIAL_BOOKED: "border-zinc-950 bg-zinc-950 text-white font-medium",
  CONVERTED: "border-zinc-300 bg-zinc-50 text-zinc-900 font-bold",
  LOST: "border-zinc-200 bg-transparent text-zinc-400",
};

async function DashboardOverview() {
  await connection();
  const { gym, account } = await requirePageAuth("/");

  const { metrics, pipelineCounts, recentLeads, totalLeadsCount } =
    await getDashboardOverviewData(gym.id);

  return (
    <DashboardShell
      gym={gym}
      userEmail={account?.email}
    >
      <div className="space-y-6">
        {/* Page Title & Greeting */}
        <div className="flex flex-col gap-1 border-b border-zinc-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-zinc-950">
              Overview
            </h1>
            <p className="text-xs text-zinc-500">
              Welcome back to <span className="font-medium text-zinc-900">{gym.name}</span>. Here is your enquiry performance today.
            </p>
          </div>
          <Button asChild variant="outline" size="sm" className="h-8 text-xs border-zinc-200 bg-white">
            <Link href="/clients">
              <span>View Clients Directory</span>
              <ArrowRight className="h-3.5 w-3.5 ml-1" />
            </Link>
          </Button>
        </div>

        {/* 4 Mandatory KPI Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="Total Enquiries"
            value={metrics.totalLeads}
            description="Registered prospective leads from WhatsApp."
            icon={Users}
            href="/clients"
          />
          <KpiCard
            label="Active Leads"
            value={metrics.activeLeads}
            description="Leads in chat, discovery, or booked trial."
            icon={Activity}
            href="/clients"
          />
          <KpiCard
            label="Pending Trials"
            value={metrics.pendingTrials}
            description="Trial workouts awaiting staff confirmation."
            icon={CalendarCheck2}
            href="/clients"
          />
          <KpiCard
            label="Conversion Rate"
            value={`${metrics.conversionRate}%`}
            description={`${metrics.convertedLeads} joined as active members.`}
            icon={TrendingUp}
            href="/clients"
          />
        </div>

        {/* Pipeline Breakdown & Recent Enquiries */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Recent Enquiries (8 cols) */}
          <div className="lg:col-span-8 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-zinc-950">Recent Enquiries</h2>
                <p className="text-xs text-zinc-500">Latest customer chats received via WhatsApp Concierge.</p>
              </div>
              <Button asChild variant="ghost" size="xs" className="text-xs text-zinc-600 hover:text-zinc-950">
                <Link href="/clients">
                  View All ({totalLeadsCount})
                  <ArrowRight className="h-3 w-3 ml-1" />
                </Link>
              </Button>
            </div>

            <Card className="border-zinc-200 bg-white shadow-none overflow-hidden">
              {recentLeads.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-500">
                  No enquiries logged yet. Customers messaging your WhatsApp will appear here automatically.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="border-zinc-100 hover:bg-transparent">
                      <TableHead className="h-8 text-[11px] font-semibold text-zinc-500">Customer</TableHead>
                      <TableHead className="h-8 text-[11px] font-semibold text-zinc-500">Goal</TableHead>
                      <TableHead className="h-8 text-[11px] font-semibold text-zinc-500">Date</TableHead>
                      <TableHead className="h-8 text-[11px] font-semibold text-zinc-500 text-right">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recentLeads.map((lead) => {
                      const goal = lead.fitnessGoal;
                      const effectivePriority = lead.priorityOverride || lead.calculatedPriority;
                      const priorityStyle = getPriorityBadgeStyle(effectivePriority);

                      return (
                        <TableRow key={lead.id} className="border-zinc-100 hover:bg-zinc-50/50">
                          <TableCell className="py-2.5">
                            <Link href={`/leads/${lead.id}`} className="block group">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-xs text-zinc-950 group-hover:underline">
                                  {lead.customer.name || "Prospective Client"}
                                </span>
                                {effectivePriority && (
                                  <Badge
                                    variant="outline"
                                    style={{
                                      backgroundColor: priorityStyle.bg,
                                      color: priorityStyle.text,
                                      borderColor: priorityStyle.border,
                                    }}
                                    className={`text-[10px] font-medium px-1.5 py-0 border ${priorityStyle.className}`}
                                  >
                                    {priorityStyle.label}
                                  </Badge>
                                )}
                              </div>
                              <span className="font-mono text-[11px] text-zinc-400">
                                {lead.customer.phoneE164}
                              </span>
                            </Link>
                          </TableCell>
                          <TableCell className="py-2.5 text-xs text-zinc-600 max-w-[180px] truncate">
                            {goal}
                          </TableCell>
                          <TableCell className="py-2.5 text-xs text-zinc-400 font-mono">
                            {formatDate(lead.createdAt)}
                          </TableCell>
                          <TableCell className="py-2.5 text-right">
                            <Badge
                              variant="outline"
                              className={`text-[10px] font-mono px-2 py-0.5 ${
                                statusBadgeStyles[lead.status] || "border-zinc-200 text-zinc-600"
                              }`}
                            >
                              {getLeadStatusLabel(lead.status)}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </Card>
          </div>

          {/* Lead Pipeline Breakdown (4 cols) */}
          <div className="lg:col-span-4 space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950">Lead Pipeline</h2>
              <p className="text-xs text-zinc-500">Distribution of customers across stages.</p>
            </div>

            <Card className="border-zinc-200 bg-white p-4 shadow-none space-y-3">
              {[
                { status: "NEW", label: "New Enquiries", count: pipelineCounts.NEW },
                { status: "INTERESTED", label: "Discussions & Q&A", count: pipelineCounts.INTERESTED },
                { status: "TRIAL_BOOKED", label: "Trial Booked", count: pipelineCounts.TRIAL_BOOKED },
                { status: "CONVERTED", label: "Joined Members", count: pipelineCounts.CONVERTED },
                { status: "LOST", label: "Archived / Lost", count: pipelineCounts.LOST },
              ].map((stage) => {
                const percentage =
                  metrics.totalLeads > 0
                    ? Math.round((stage.count / metrics.totalLeads) * 100)
                    : 0;

                return (
                  <div key={stage.status} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-700">{stage.label}</span>
                      <span className="font-mono font-semibold text-zinc-950">
                        {stage.count} <span className="text-[10px] text-zinc-400 font-normal">({percentage}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-zinc-100 overflow-hidden">
                      <div
                        className="h-full bg-zinc-950 transition-all duration-300"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                  </div>
                );
              })}

              <div className="pt-2 border-t border-zinc-100 flex items-center justify-between text-xs">
                <span className="text-zinc-500">Total Leads</span>
                <span className="font-mono font-bold text-zinc-950">{metrics.totalLeads}</span>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[400px] items-center justify-center text-xs text-zinc-400 font-mono">
          Loading GymFlow dashboard...
        </div>
      }
    >
      <DashboardOverview />
    </Suspense>
  );
}
