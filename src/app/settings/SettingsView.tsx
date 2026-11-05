"use client";

import * as React from "react";
import Link from "next/link";
import {
  Users,
  UserPlus,
  Bot,
  MessageSquare,
  ArrowRight,
  Dumbbell,
  Radio,
  Copy,
  Check,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { BotSailorIntegrationStats } from "@/lib/botsailor/types";

export interface SettingsViewProps {
  gym: {
    id: string;
    name: string;
    slug: string;
    status: string;
  };
  account: {
    id: string;
    email: string;
    createdAt: string;
    lastLoginAt: string | null;
  } | null;
  whatsAppIntegration: {
    id: string;
    phoneNumberId: string;
    displayPhoneNumber: string | null;
    businessAccountId: string | null;
    isActive: boolean;
  } | null;
  publishedQuestionnaire: {
    version: number;
    questionsCount: number;
    status: string;
  } | null;
  plansCount: number;
  botSailorStats?: BotSailorIntegrationStats;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = () => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={handleCopy}
      className="h-8 text-xs border-zinc-200 shrink-0"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 mr-1 text-emerald-600" />
          Copied
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5 mr-1 text-zinc-500" />
          Copy URL
        </>
      )}
    </Button>
  );
}

export function SettingsView({
  gym,
  account,
  whatsAppIntegration,
  publishedQuestionnaire,
  plansCount,
  botSailorStats,
}: SettingsViewProps) {
  return (
    <div className="space-y-8 max-w-5xl">
      {/* SECTION 1: Staff & Team Management */}
      <section className="space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-zinc-950 flex items-center gap-2">
              <Users className="h-4 w-4" />
              Staff & Team Management
            </h2>
            <p className="text-xs text-zinc-500">
              Manage operators and staff members who access and review customer WhatsApp leads.
            </p>
          </div>
          <Button
            size="sm"
            disabled
            className="h-8 text-xs bg-zinc-100 text-zinc-400 border border-zinc-200 cursor-not-allowed opacity-80"
          >
            <UserPlus className="h-3.5 w-3.5 mr-1.5" />
            Invite Staff Member
            <Badge variant="outline" className="ml-1.5 text-[9px] bg-white border-zinc-200 text-zinc-500">
              Coming Soon
            </Badge>
          </Button>
        </div>

        <Card className="border-zinc-200 shadow-xs bg-white">
          <CardHeader className="p-4 pb-2 border-b border-zinc-100">
            <CardTitle className="text-xs font-semibold text-zinc-700 uppercase tracking-wider">
              Active Team Members
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-zinc-100">
            {/* Primary Owner / Admin */}
            <div className="flex items-center justify-between p-4 hover:bg-zinc-50/50 transition-colors">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-white text-xs font-bold">
                  {account?.email.slice(0, 2).toUpperCase() || "OW"}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-zinc-950">
                      {gym.name} Owner
                    </span>
                    <Badge variant="outline" className="text-[9px] font-mono border-zinc-300 bg-zinc-100 text-zinc-800">
                      Primary Admin
                    </Badge>
                  </div>
                  <span className="text-xs text-zinc-500 font-mono">
                    {account?.email || "owner@gymflow.com"}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-4 text-xs text-zinc-500">
                <div className="text-right hidden sm:block">
                  <span className="text-[10px] text-zinc-400 block font-mono">Role Access</span>
                  <span className="font-medium text-zinc-800">Full Workspace Admin</span>
                </div>
                <Badge variant="outline" className="text-[10px] bg-white border-zinc-200 text-zinc-700">
                  Active
                </Badge>
              </div>
            </div>

            {/* Multi-seat team members roadmap info */}
            <div className="p-4 bg-zinc-50/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-zinc-500">
              <span>Multi-seat staff invitations and role-based permissions will be available in an upcoming release.</span>
              <span className="text-[11px] font-mono text-zinc-400 shrink-0">Single Admin Mode</span>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* SECTION 2: BotSailor WhatsApp Integration (Live Webhook & Diagnostics) */}
      <section className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-zinc-950 flex items-center gap-2">
            <Radio className="h-4 w-4" />
            BotSailor WhatsApp Integration
          </h2>
          <p className="text-xs text-zinc-500">
            Real-time webhook receiving customer enquiries, answers, and trial bookings from your BotSailor chatbot.
          </p>
        </div>

        <Card className="border-zinc-200 shadow-xs bg-white">
          <CardHeader className="p-5 pb-3 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 border border-emerald-100">
                <Radio className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <CardTitle className="text-sm font-bold text-zinc-950">
                    BotSailor WhatsApp
                  </CardTitle>
                  <Badge
                    variant="outline"
                    className={`text-[9px] font-medium ${
                      botSailorStats?.isConfigured
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-amber-50 text-amber-700 border-amber-200"
                    }`}
                  >
                    {botSailorStats?.isConfigured ? "Configured & Active" : "Secret Missing"}
                  </Badge>
                </div>
                <span className="text-xs text-zinc-500">
                  Account: <strong>Testing</strong> (Connected via Webhook)
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-zinc-500 font-mono">
              <span>Last Event:</span>
              <Badge variant="outline" className="text-[10px] bg-zinc-50 border-zinc-200 text-zinc-700">
                {botSailorStats?.lastReceivedAt || "No events yet"}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="p-5 space-y-5">
            {/* KPI Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg border border-zinc-100 bg-zinc-50/70">
                <span className="text-[10px] text-zinc-500 uppercase tracking-wider block font-semibold">
                  Total Submissions
                </span>
                <span className="text-lg font-bold text-zinc-950 block mt-0.5">
                  {botSailorStats?.totalSubmissions ?? 0}
                </span>
              </div>
              <div className="p-3 rounded-lg border border-emerald-100 bg-emerald-50/40">
                <span className="text-[10px] text-emerald-700 uppercase tracking-wider block font-semibold">
                  Leads Processed
                </span>
                <span className="text-lg font-bold text-emerald-800 block mt-0.5">
                  {botSailorStats?.totalSuccess ?? 0}
                </span>
              </div>
              <div className="p-3 rounded-lg border border-amber-100 bg-amber-50/40">
                <span className="text-[10px] text-amber-700 uppercase tracking-wider block font-semibold">
                  Messages Skipped
                </span>
                <span className="text-lg font-bold text-amber-800 block mt-0.5">
                  {botSailorStats?.totalSkipped ?? 0}
                </span>
              </div>
              <div className="p-3 rounded-lg border border-rose-100 bg-rose-50/40">
                <span className="text-[10px] text-rose-700 uppercase tracking-wider block font-semibold">
                  Failed Requests
                </span>
                <span className="text-lg font-bold text-rose-800 block mt-0.5">
                  {botSailorStats?.totalFailed ?? 0}
                </span>
              </div>
            </div>

            {/* Webhook Configuration Box */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-zinc-700 block">
                BotSailor Webhook Endpoint URL
              </label>
              <div className="flex items-center gap-2">
                <div className="flex-1 bg-zinc-50 border border-zinc-200 rounded-md px-3 py-2 text-xs font-mono text-zinc-800 truncate select-all">
                  {botSailorStats?.webhookUrl}
                </div>
                <CopyButton text={botSailorStats?.webhookUrl || ""} />
              </div>
              <p className="text-[11px] text-zinc-500 leading-normal">
                Paste this URL into your BotSailor incoming webhook settings. Authentication secret is verified on the server via <code className="text-[10px] bg-zinc-100 px-1 py-0.5 rounded border border-zinc-200 font-mono">BOTSAILOR_WEBHOOK_SECRET</code> (supports URL query parameter or header).
              </p>
            </div>

            {/* Recent Webhook Events Feed */}
            <div className="space-y-3 pt-2 border-t border-zinc-100">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-950 uppercase tracking-wider">
                  Recent Webhook Activity & Logs
                </span>
                <span className="text-[11px] text-zinc-400 font-mono">Last 10 events</span>
              </div>

              {!botSailorStats?.recentEvents || botSailorStats.recentEvents.length === 0 ? (
                <div className="p-6 text-center rounded-lg border border-dashed border-zinc-200 bg-zinc-50/50 text-xs text-zinc-500">
                  No BotSailor webhook events received yet. When customer inquiries arrive, they will appear here in real time.
                </div>
              ) : (
                <div className="divide-y divide-zinc-100 border border-zinc-100 rounded-lg overflow-hidden bg-white">
                  {botSailorStats.recentEvents.map((evt) => (
                    <div
                      key={evt.id}
                      className="p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-zinc-50/50 transition-colors"
                    >
                      <div className="flex items-center gap-2.5">
                        <Badge
                          variant="outline"
                          className={`text-[9px] font-mono shrink-0 ${
                            evt.status === "SUCCESS"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : evt.status === "SKIPPED"
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}
                        >
                          {evt.status}
                        </Badge>
                        <div>
                          <span className="font-semibold text-zinc-900 block sm:inline">
                            {evt.description}
                          </span>
                          {evt.phoneE164 && (
                            <span className="text-zinc-500 font-mono text-[11px] sm:ml-2">
                              ({evt.customerName ? `${evt.customerName} • ` : ""}{evt.phoneE164})
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-[11px] text-zinc-400 font-mono shrink-0">
                        {evt.timeAgo}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* SECTION 3: Native Meta WhatsApp Connection */}
      <section className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-zinc-950 flex items-center gap-2">
            <MessageSquare className="h-4 w-4" />
            Meta WhatsApp Cloud API (Native)
          </h2>
          <p className="text-xs text-zinc-500">
            Direct Cloud API connection for Meta Graph API v21.0 integration.
          </p>
        </div>

        <Card className="border-zinc-200 shadow-xs bg-white">
          <CardContent className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-zinc-100">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                    whatsAppIntegration?.isActive
                      ? "bg-zinc-950 text-white"
                      : "bg-zinc-100 text-zinc-400"
                  }`}
                >
                  <MessageSquare className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-zinc-950">
                      WhatsApp Business Account
                    </span>
                    <Badge
                      variant="outline"
                      className={`text-[9px] font-medium ${
                        whatsAppIntegration?.isActive
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-zinc-100 text-zinc-600 border-zinc-200"
                      }`}
                    >
                      {whatsAppIntegration?.isActive ? "Connected" : "Not Connected"}
                    </Badge>
                  </div>
                  <span className="text-xs text-zinc-500 font-mono">
                    {whatsAppIntegration?.displayPhoneNumber ||
                      (whatsAppIntegration?.isActive
                        ? "Active WhatsApp business number"
                        : "No WhatsApp business phone number connected")}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button asChild variant="outline" size="xs" className="h-7 text-xs border-zinc-200">
                  <Link href="/preview">
                    WhatsApp Preview
                  </Link>
                </Button>
              </div>
            </div>

            <div className="rounded-lg bg-zinc-50 p-3.5 border border-zinc-100 text-xs text-zinc-600 leading-relaxed">
              {whatsAppIntegration?.isActive ? (
                <p>
                  Your WhatsApp Business account is active. Incoming messages from prospects automatically start the qualification flow and schedule trial requests.
                </p>
              ) : (
                <p>
                  Connect your WhatsApp Business number to begin automatically qualifying incoming enquiries and booking trial sessions. You can test the experience anytime using <strong>WhatsApp Preview</strong>.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* SECTION 4: Chatbot Questionnaire Configuration Link */}
      <section className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-zinc-950 flex items-center gap-2">
            <Bot className="h-4 w-4" />
            Chatbot Questionnaire & Flow
          </h2>
          <p className="text-xs text-zinc-500">
            Configure the questions and options asked to prospective members on WhatsApp.
          </p>
        </div>

        <Card className="border-zinc-200 shadow-xs bg-white">
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-zinc-950">
                  WhatsApp Conversation Flow
                </span>
                <Badge variant="outline" className="text-[10px] font-mono border-zinc-200 bg-zinc-50 text-zinc-700">
                  {publishedQuestionnaire ? `Published v${publishedQuestionnaire.version}` : "Draft in Setup"}
                </Badge>
              </div>
              <p className="text-xs text-zinc-600 max-w-xl leading-relaxed">
                Controls the automated qualification sequence: full name, age, fitness goals,
                preferred workout schedule, and trial session booking.
              </p>
              <div className="flex items-center gap-4 text-[11px] text-zinc-500 pt-1">
                <span>
                  <strong>{publishedQuestionnaire?.questionsCount ?? 5}</strong> questions active
                </span>
                <span>•</span>
                <span>Automated lead scoring enabled</span>
              </div>
            </div>

            <Button asChild size="sm" className="h-8 text-xs bg-zinc-950 text-white hover:bg-zinc-800 shrink-0">
              <Link href="/chatbot-setup">
                Open Questionnaire Builder
                <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>

      {/* SECTION 5: Membership Plans Management */}
      <section className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-zinc-950 flex items-center gap-2">
            <Dumbbell className="h-4 w-4" />
            Membership Plans & Pricing
          </h2>
          <p className="text-xs text-zinc-500">
            Define pricing packages offered to prospects during WhatsApp chat qualification.
          </p>
        </div>

        <Card className="border-zinc-200 shadow-xs bg-white">
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <span className="text-sm font-bold text-zinc-950">
                Pricing Catalog
              </span>
              <p className="text-xs text-zinc-600 max-w-xl">
                Currently <strong>{plansCount}</strong> membership plans configured. Plans are
                dynamically referenced when prospects enquire about pricing in chat or when recording
                new conversions.
              </p>
            </div>
            <Button asChild size="sm" variant="outline" className="h-8 text-xs border-zinc-200 shrink-0">
              <Link href="/plans">
                Manage Plans
                <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
