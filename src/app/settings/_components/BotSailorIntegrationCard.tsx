"use client";

import * as React from "react";
import { Radio, ShieldCheck, Copy, Check, AlertCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { BotSailorIntegrationStats } from "@/types";

interface BotSailorIntegrationCardProps {
  stats?: BotSailorIntegrationStats;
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

function getStatusBadge(status?: string) {
  switch (status) {
    case "CONNECTED":
      return (
        <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] font-mono">
          CONNECTED
        </Badge>
      );
    case "TESTING":
      return (
        <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-[10px] font-mono">
          TESTING
        </Badge>
      );
    case "BOTSAILOR_SETUP":
      return (
        <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200 text-[10px] font-mono">
          BOTSAILOR SETUP
        </Badge>
      );
    case "META_AUTHORIZED":
      return (
        <Badge variant="outline" className="bg-indigo-50 text-indigo-700 border-indigo-200 text-[10px] font-mono">
          META AUTHORIZED
        </Badge>
      );
    case "AWAITING_META_AUTHORIZATION":
      return (
        <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 text-[10px] font-mono">
          AWAITING META AUTH
        </Badge>
      );
    case "REQUESTED":
      return (
        <Badge variant="outline" className="bg-zinc-100 text-zinc-700 border-zinc-200 text-[10px] font-mono">
          REQUESTED
        </Badge>
      );
    case "FAILED":
      return (
        <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200 text-[10px] font-mono">
          FAILED
        </Badge>
      );
    case "DISCONNECTED":
      return (
        <Badge variant="outline" className="bg-zinc-100 text-zinc-500 border-zinc-300 text-[10px] font-mono">
          DISCONNECTED
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="bg-zinc-100 text-zinc-700 border-zinc-200 text-[10px] font-mono">
          {status || "CONFIGURED"}
        </Badge>
      );
  }
}

export function BotSailorIntegrationCard({ stats }: BotSailorIntegrationCardProps) {
  return (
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
                {getStatusBadge(stats?.status)}
              </div>
              <span className="text-xs text-zinc-500">
                Number: <strong>{stats?.phoneE164 || "Pending verification"}</strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-zinc-500 font-mono">
            <span>Last Event:</span>
            <Badge variant="outline" className="text-[10px] bg-zinc-50 border-zinc-200 text-zinc-700">
              {stats?.lastReceivedAt || "No events yet"}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="p-5 space-y-5">
          {/* Architecture & Asset Security Banner */}
          <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5 text-xs space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-zinc-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              Meta Ownership & Guided Authorization Lifecycle
            </div>
            <p className="text-[11px] text-zinc-600 leading-relaxed">
              Your gym owns its Meta Business Portfolio, WABA, and WhatsApp phone number independently. GymFlow centrally connects your verified WhatsApp assets to our managed BotSailor infrastructure without requiring you to buy a separate BotSailor subscription.
            </p>
            {stats?.adminNotes && (
              <div className="rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900 flex items-start gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Administrator Note: </span>
                  {stats.adminNotes}
                </div>
              </div>
            )}
          </div>

          {/* KPI Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg border border-zinc-100 bg-zinc-50/70">
              <span className="text-[10px] text-zinc-500 uppercase tracking-wider block font-semibold">
                Total Submissions
              </span>
              <span className="text-lg font-bold text-zinc-950 block mt-0.5">
                {stats?.totalSubmissions ?? 0}
              </span>
            </div>
            <div className="p-3 rounded-lg border border-emerald-100 bg-emerald-50/40">
              <span className="text-[10px] text-emerald-700 uppercase tracking-wider block font-semibold">
                Leads Processed
              </span>
              <span className="text-lg font-bold text-emerald-800 block mt-0.5">
                {stats?.totalSuccess ?? 0}
              </span>
            </div>
            <div className="p-3 rounded-lg border border-amber-100 bg-amber-50/40">
              <span className="text-[10px] text-amber-700 uppercase tracking-wider block font-semibold">
                Messages Skipped
              </span>
              <span className="text-lg font-bold text-amber-800 block mt-0.5">
                {stats?.totalSkipped ?? 0}
              </span>
            </div>
            <div className="p-3 rounded-lg border border-rose-100 bg-rose-50/40">
              <span className="text-[10px] text-rose-700 uppercase tracking-wider block font-semibold">
                Failed Requests
              </span>
              <span className="text-lg font-bold text-rose-800 block mt-0.5">
                {stats?.totalFailed ?? 0}
              </span>
            </div>
          </div>

          {/* Dedicated Webhook Configuration Box */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-zinc-700 block">
              Dedicated Gym Webhook Endpoint URL
            </label>
            <div className="flex items-center gap-2">
              <div className="flex-1 bg-zinc-50 border border-zinc-200 rounded-md px-3 py-2 text-xs font-mono text-zinc-800 truncate select-all">
                {stats?.webhookUrl}
              </div>
              <CopyButton text={stats?.webhookUrl || ""} />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500">
              {stats?.tokenPrefix && (
                <span>
                  Token Prefix: <code className="bg-zinc-100 px-1 py-0.5 rounded border border-zinc-200 font-mono text-zinc-800">{stats.tokenPrefix}••••</code>
                </span>
              )}
              {stats?.wabaId && (
                <span>
                  WABA ID: <code className="bg-zinc-100 px-1 py-0.5 rounded border border-zinc-200 font-mono text-zinc-800">{stats.wabaId}</code>
                </span>
              )}
            </div>
          </div>

          {/* Recent Webhook Events Feed */}
          <div className="space-y-3 pt-2 border-t border-zinc-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-950 uppercase tracking-wider">
                Recent Webhook Activity & Logs
              </span>
              <span className="text-[11px] text-zinc-400 font-mono">Last 10 events</span>
            </div>

            {!stats?.recentEvents || stats.recentEvents.length === 0 ? (
              <div className="p-6 text-center rounded-lg border border-dashed border-zinc-200 bg-zinc-50/50 text-xs text-zinc-500">
                No BotSailor webhook events received yet. When customer inquiries arrive, they will appear here in real time.
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 border border-zinc-100 rounded-lg overflow-hidden bg-white">
                {stats.recentEvents.map((evt) => (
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
  );
}
