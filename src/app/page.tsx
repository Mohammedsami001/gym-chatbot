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
  Clock,
  ExternalLink,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Separator } from "@/components/ui/separator";

const activeStatuses = ["NEW", "INTERESTED", "TRIAL_BOOKED"] as const;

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
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
  href?: string;
}) {
  const card = (
    <Card className="border-zinc-200 bg-white transition-all hover:border-zinc-300 shadow-none">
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

  if (href) {
    return (
      <Link href={href} className="block focus:outline-none">
        {card}
      </Link>
    );
  }

  return card;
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
      <div className="space-y-6">
        {/* Minimalist Welcome Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-200 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-zinc-950" />
              <span className="text-xs font-mono uppercase tracking-wider text-zinc-500">
                GymFlow AI Receptionist
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-zinc-950">
              {gym.name}
            </h1>
            <p className="mt-0.5 text-xs text-zinc-500">
              Automated WhatsApp receptionist engaging leads, qualifying fitness goals, and booking trials.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button asChild size="sm" className="bg-zinc-950 text-white hover:bg-zinc-800 text-xs h-8">
              <Link href="/simulator">
                <Smartphone className="h-3.5 w-3.5 mr-1" />
                Live Simulator
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="text-xs h-8 border-zinc-200">
              <Link href="/chatbot-setup">
                <BotMessageSquare className="h-3.5 w-3.5 mr-1 text-zinc-500" />
                Chatbot Setup
              </Link>
            </Button>
          </div>
        </div>

        {/* Minimal Core Stats Cards */}
        <section aria-label="Lead metrics" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Total Enquiries"
            value={totalLeads}
            detail="Registered customer leads"
            icon={Users}
            href="/leads"
          />
          <StatCard
            label="Active Pipeline"
            value={activeLeads}
            detail="In discussion or trial booked"
            icon={Activity}
            href="/leads"
          />
          <StatCard
            label="Pending Trials"
            value={pendingTrials}
            detail="Awaiting staff confirmation"
            icon={CalendarCheck2}
            href="/trials"
          />
          <StatCard
            label="Conversion Rate"
            value={`${conversionRate}%`}
            detail={`${convertedLeads} converted members`}
            icon={TrendingUp}
          />
        </section>

        {/* Quick Links Row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Link
            href="/leads"
            className="group flex items-center justify-between rounded-lg border border-zinc-200 bg-white p-3.5 transition hover:border-zinc-300 hover:bg-zinc-50/50"
          >
            <div className="flex items-center gap-2.5">
              <Users className="h-4 w-4 text-zinc-400 group-hover:text-zinc-950 transition-colors" />
              <div>
                <p className="text-xs font-semibold text-zinc-900">Leads Directory</p>
                <p className="text-[11px] text-zinc-500">Filter and manage customer profiles</p>
              </div>
            </div>
            <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400 group-hover:text-zinc-950 transition-colors" />
          </Link>

          <Link
            href="/trials"
            className="group flex items-center justify-between rounded-lg border border-zinc-200 bg-white p-3.5 transition hover:border-zinc-300 hover:bg-zinc-50/50"
          >
            <div className="flex items-center gap-2.5">
              <CalendarCheck2 className="h-4 w-4 text-zinc-400 group-hover:text-zinc-950 transition-colors" />
              <div>
                <p className="text-xs font-semibold text-zinc-900">Trial Appointments</p>
                <p className="text-[11px] text-zinc-500">Confirm or reschedule workouts</p>
              </div>
            </div>
            <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400 group-hover:text-zinc-950 transition-colors" />
          </Link>

          <Link
            href="/plans"
            className="group flex items-center justify-between rounded-lg border border-zinc-200 bg-white p-3.5 transition hover:border-zinc-300 hover:bg-zinc-50/50"
          >
            <div className="flex items-center gap-2.5">
              <CreditCard className="h-4 w-4 text-zinc-400 group-hover:text-zinc-950 transition-colors" />
              <div>
                <p className="text-xs font-semibold text-zinc-900">Membership Plans</p>
                <p className="text-[11px] text-zinc-500">{activePlans} active packages</p>
              </div>
            </div>
            <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400 group-hover:text-zinc-950 transition-colors" />
          </Link>
        </div>

        {/* Two-Column Layout: Recent Leads Table & Pipeline Breakdown */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Recent Enquiries (2 cols) */}
          <div className="lg:col-span-2">
            <Card className="border-zinc-200 bg-white shadow-none">
              <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-zinc-100">
                <div>
                  <CardTitle className="text-sm font-semibold text-zinc-950">Recent Enquiries</CardTitle>
                  <CardDescription className="text-xs text-zinc-500">
                    Latest WhatsApp leads captured by your chatbot
                  </CardDescription>
                </div>
                <Button asChild variant="ghost" size="xs" className="text-xs font-medium text-zinc-600 hover:text-zinc-950">
                  <Link href="/leads">
                    View all <ArrowUpRight className="h-3 w-3 ml-0.5" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                {recentLeads.length === 0 ? (
                  <div className="p-10 text-center">
                    <p className="text-sm font-medium text-zinc-900">No leads recorded yet</p>
                    <p className="mt-1 text-xs text-zinc-500">
                      Inbound customer messages on WhatsApp will appear here automatically.
                    </p>
                    <Button asChild size="sm" variant="outline" className="mt-4 text-xs">
                      <Link href="/simulator">Simulate test lead</Link>
                    </Button>
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow className="border-zinc-100 hover:bg-transparent">
                        <TableHead className="text-xs font-medium text-zinc-500 h-9">Customer</TableHead>
                        <TableHead className="text-xs font-medium text-zinc-500 h-9">Priority</TableHead>
                        <TableHead className="text-xs font-medium text-zinc-500 h-9">Status</TableHead>
                        <TableHead className="text-xs font-medium text-zinc-500 h-9">Updated</TableHead>
                        <TableHead className="text-xs font-medium text-zinc-500 h-9 text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {recentLeads.map((lead) => {
                        const effectivePriority = lead.priorityOverride ?? lead.calculatedPriority;
                        const customerInitial = lead.customer.name
                          ? lead.customer.name.charAt(0).toUpperCase()
                          : "C";

                        return (
                          <TableRow key={lead.id} className="border-zinc-100 hover:bg-zinc-50/50">
                            <TableCell className="py-2.5">
                              <div className="flex items-center gap-2.5">
                                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-zinc-100 text-xs font-semibold text-zinc-800">
                                  {customerInitial}
                                </div>
                                <div className="min-w-0">
                                  <Link
                                    href={`/leads/${lead.id}`}
                                    className="font-medium text-xs text-zinc-950 hover:underline truncate block"
                                  >
                                    {lead.customer.name || "Prospective Member"}
                                  </Link>
                                  <span className="text-[11px] text-zinc-400 font-mono">
                                    {lead.customer.phoneE164}
                                  </span>
                                </div>
                              </div>
                            </TableCell>

                            <TableCell className="py-2.5">
                              <Badge
                                variant="outline"
                                className={`text-[10px] font-mono px-1.5 py-0 ${
                                  effectivePriority === "HIGH"
                                    ? "bg-zinc-950 text-white border-zinc-950"
                                    : "bg-zinc-100 text-zinc-700 border-zinc-200"
                                }`}
                              >
                                {effectivePriority}
                              </Badge>
                            </TableCell>

                            <TableCell className="py-2.5">
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-zinc-200 text-zinc-700">
                                {lead.status.replaceAll("_", " ")}
                              </Badge>
                            </TableCell>

                            <TableCell className="py-2.5 text-xs text-zinc-500 font-mono whitespace-nowrap">
                              <span className="flex items-center gap-1 text-[11px]">
                                <Clock className="h-3 w-3 text-zinc-400" />
                                {formatDate(lead.updatedAt)}
                              </span>
                            </TableCell>

                            <TableCell className="py-2.5 text-right">
                              <Button asChild variant="ghost" size="xs" className="h-6 px-2 text-[11px]">
                                <Link href={`/leads/${lead.id}`}>View →</Link>
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Pipeline Breakdown & Integration Status */}
          <div className="space-y-4">
            {/* Pipeline Distribution Card */}
            <Card className="border-zinc-200 bg-white shadow-none">
              <CardHeader className="pb-3 border-b border-zinc-100">
                <CardTitle className="text-sm font-semibold text-zinc-950">
                  Pipeline Breakdown
                </CardTitle>
                <CardDescription className="text-xs text-zinc-500">
                  Distribution across conversation stages
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-3.5 space-y-3">
                {[
                  { key: "NEW", label: "New Enquiries", bar: "bg-zinc-950" },
                  { key: "INTERESTED", label: "Interested", bar: "bg-zinc-800" },
                  { key: "TRIAL_BOOKED", label: "Trial Booked", bar: "bg-zinc-600" },
                  { key: "CONVERTED", label: "Converted", bar: "bg-zinc-400" },
                  { key: "LOST", label: "Lost / Closed", bar: "bg-zinc-200" },
                ].map((stage) => {
                  const count = statusCounts[stage.key] || 0;
                  const percentage = totalLeads === 0 ? 0 : Math.round((count / totalLeads) * 100);

                  return (
                    <div key={stage.key}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-zinc-700">{stage.label}</span>
                        <span className="font-mono text-zinc-950 font-medium">
                          {count}{" "}
                          <span className="text-[10px] text-zinc-400 font-normal">
                            ({percentage}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${stage.bar}`}
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            {/* Integration Status Card */}
            <Card className="border-zinc-200 bg-white shadow-none">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Integration Status
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[10px] font-mono px-1.5 py-0 border-zinc-200"
                  >
                    {isWhatsAppConnected ? "Online" : "Setup Required"}
                  </Badge>
                </div>
                <CardTitle className="text-sm font-semibold text-zinc-950 mt-1">
                  Meta WhatsApp Cloud API
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs text-zinc-500 leading-normal">
                  {isWhatsAppConnected
                    ? "Webhook active at /api/webhook/whatsapp with HMAC-SHA256 signature verification."
                    : "No WhatsApp number active for this gym. Inbound messages are dropped."}
                </p>

                <Separator className="bg-zinc-100" />

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-zinc-500">
                    Active Plans: <strong className="text-zinc-950 font-mono">{activePlans}</strong>
                  </span>
                  <Button asChild variant="outline" size="xs" className="h-6 text-[11px] border-zinc-200">
                    <Link href="/simulator">
                      <span>Simulator</span>
                      <ExternalLink className="h-3 w-3 ml-1" />
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-white text-xs text-zinc-400 font-mono">
          Loading GymFlow dashboard...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
