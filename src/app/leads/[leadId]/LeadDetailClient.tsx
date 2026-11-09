"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  updateLeadStatusAction,
  updatePriorityOverrideAction,
  recordLeadConversionAction,
  reopenLeadAction,
} from "./actions";
import type { LeadStatus, Priority } from "@/generated/prisma/client";
import { ArrowLeft, Check, User, Target, CalendarCheck2, Activity, ShieldCheck, X } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getPriorityBadgeStyle } from "@/lib/priority";
import { getLeadStatusLabel } from "@/lib/lead-status";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";

export interface SerializedPlan {
  id: string;
  name: string;
  price: number;
  currency: string;
  durationDays: number | null;
  durationLabel: string | null;
}

export interface SerializedActivity {
  id: string;
  type: string;
  description: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface SerializedLeadDetail {
  id: string;
  status: LeadStatus;
  calculatedPriority: Priority;
  priorityOverride: Priority | null;
  effectivePriority: Priority;
  convertedAt: string | null;
  conversionNotes: string | null;
  convertedPlan: SerializedPlan | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  customer: {
    id: string;
    name: string | null;
    phoneE164: string;
    age: number | null;
    gender: string | null;
    createdAt: string;
  };
  enquirySessions: Array<{
    id: string;
    status: string;
    startedAt: string;
    answers: Array<{
      id: string;
      questionKey: string;
      value: unknown;
    }>;
  }>;
  trialRequests: Array<{
    id: string;
    requestedFor: string;
    status: string;
    notes: string | null;
  }>;
  activities: SerializedActivity[];
  fitnessGoal: string;
}

function formatDate(isoDate: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(isoDate));
}

function formatCurrency(amount: number, currency: string = "INR") {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function LeadDetailClient({
  lead,
  activePlans,
  gymName,
}: {
  lead: SerializedLeadDetail;
  activePlans: SerializedPlan[];
  gymName: string;
}) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Modals
  const [isConversionModalOpen, setIsConversionModalOpen] = useState(false);
  const [isLostModalOpen, setIsLostModalOpen] = useState(false);
  const [isReopenModalOpen, setIsReopenModalOpen] = useState(false);

  // Conversion Form
  const todayDate = new Date().toISOString().split("T")[0];
  const [selectedPlanId, setSelectedPlanId] = useState(activePlans[0]?.id || "");
  const [conversionDate, setConversionDate] = useState(todayDate);
  const [conversionNotes, setConversionNotes] = useState("");

  // Lost Form
  const [lostReason, setLostReason] = useState("");

  function handleStatusChange(newStatus: LeadStatus) {
    if (newStatus === lead.status) return;

    if (newStatus === "CONVERTED") {
      setIsConversionModalOpen(true);
      return;
    }

    if (newStatus === "LOST") {
      setIsLostModalOpen(true);
      return;
    }

    if (newStatus === "NEW" && (lead.status === "LOST" || lead.status === "CONVERTED")) {
      setIsReopenModalOpen(true);
      return;
    }

    startTransition(async () => {
      const result = await updateLeadStatusAction(lead.id, newStatus);
      if (result.success) {
        setFeedback({
          type: "success",
          message: result.message || "Lead status updated.",
        });
      } else {
        setFeedback({
          type: "error",
          message: result.error || "Failed to update lead status.",
        });
      }
    });
  }

  function handlePriorityChange(newPriority: Priority | null) {
    if (newPriority === lead.priorityOverride) return;

    startTransition(async () => {
      const result = await updatePriorityOverrideAction(lead.id, newPriority);
      if (result.success) {
        setFeedback({
          type: "success",
          message: result.message || "Priority override updated.",
        });
      } else {
        setFeedback({
          type: "error",
          message: result.error || "Failed to update priority override.",
        });
      }
    });
  }

  function handleConfirmConversion(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPlanId || !conversionDate) {
      setFeedback({
        type: "error",
        message: "Please select a membership plan and conversion date.",
      });
      return;
    }

    startTransition(async () => {
      const result = await recordLeadConversionAction(
        lead.id,
        selectedPlanId,
        conversionDate,
        conversionNotes
      );
      if (result.success) {
        setIsConversionModalOpen(false);
        setConversionNotes("");
        setFeedback({
          type: "success",
          message: result.message || "Lead marked as joined!",
        });
      } else {
        setFeedback({
          type: "error",
          message: result.error || "Failed to record conversion.",
        });
      }
    });
  }

  function handleConfirmLost(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await updateLeadStatusAction(lead.id, "LOST", lostReason);
      if (result.success) {
        setIsLostModalOpen(false);
        setLostReason("");
        setFeedback({
          type: "success",
          message: result.message || "Lead marked as lost.",
        });
      } else {
        setFeedback({
          type: "error",
          message: result.error || "Failed to update status.",
        });
      }
    });
  }

  function handleConfirmReopen() {
    startTransition(async () => {
      const result = await reopenLeadAction(lead.id);
      if (result.success) {
        setIsReopenModalOpen(false);
        setFeedback({
          type: "success",
          message: result.message || "Lead reopened.",
        });
      } else {
        setFeedback({
          type: "error",
          message: result.error || "Failed to reopen lead.",
        });
      }
    });
  }

  return (
    <div className="space-y-6">
      {/* Feedback Banner */}
      {feedback && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-900"
        >
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-zinc-950" />
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-zinc-400 hover:text-zinc-950"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Header & Meta */}
      <div className="border-b border-zinc-200 pb-5">
        <div className="flex items-center justify-between gap-4">
          <Button asChild variant="ghost" size="xs" className="h-7 text-xs text-zinc-500 hover:text-zinc-950 px-0">
            <Link href="/clients">
              <ArrowLeft className="h-3 w-3 mr-1" />
              Back to Clients
            </Link>
          </Button>
          <span className="text-[11px] font-mono text-zinc-400">
            {gymName}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-zinc-950">
                {lead.customer.name || "Unnamed Customer"}
              </h1>
              {isPending && (
                <span className="text-[10px] font-mono text-zinc-400 animate-pulse">
                  Saving...
                </span>
              )}
            </div>
            <p className="font-mono text-xs text-zinc-500 mt-0.5">
              {lead.customer.phoneE164}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="text-xs font-mono px-2 py-0.5 border-zinc-200">
              {getLeadStatusLabel(lead.status)}
            </Badge>

            <Badge
              variant="outline"
              className={`text-xs font-mono px-2 py-0.5 ${
                lead.effectivePriority === "HIGH"
                  ? "bg-[#FBE8E8] text-[#A64D4D] border-[#FBE8E8]"
                  : lead.effectivePriority === "MEDIUM"
                  ? "bg-[#FFF3DF] text-[#95651E] border-[#FFF3DF]"
                  : "bg-[#E8F3E9] text-[#39734A] border-[#E8F3E9]"
              }`}
            >
              Priority: {getPriorityBadgeStyle(lead.effectivePriority).label}
              {lead.priorityOverride && " (override)"}
            </Badge>

            {(lead.status === "LOST" || lead.status === "CONVERTED") && (
              <Button
                variant="outline"
                size="xs"
                onClick={() => setIsReopenModalOpen(true)}
                disabled={isPending}
                className="h-7 text-xs border-zinc-200"
              >
                Reopen Lead
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Conversion Banner if Converted */}
      {lead.status === "CONVERTED" && (
        <Card className="border-zinc-200 bg-zinc-50/50 shadow-none">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5">
                <Check className="h-4 w-4 text-zinc-950" />
                <h3 className="text-xs font-bold text-zinc-950 uppercase tracking-wide">
                  Joined Member
                </h3>
              </div>
              <p className="mt-1 text-xs text-zinc-600">
                Plan: <strong className="text-zinc-950">{lead.convertedPlan?.name || "Membership Plan"}</strong>
                {lead.convertedPlan && (
                  <span className="font-mono ml-1 text-zinc-500">
                    ({formatCurrency(lead.convertedPlan.price, lead.convertedPlan.currency)})
                  </span>
                )}
                {lead.convertedAt && (
                  <span className="ml-2 font-mono text-[11px] text-zinc-400">
                    · {formatDate(lead.convertedAt)}
                  </span>
                )}
              </p>
              {lead.conversionNotes && (
                <p className="mt-1 text-xs italic text-zinc-500">
                  Note: &ldquo;{lead.conversionNotes}&rdquo;
                </p>
              )}
            </div>
            <Button
              variant="outline"
              size="xs"
              onClick={() => setIsConversionModalOpen(true)}
              disabled={isPending}
              className="text-xs border-zinc-200 bg-white"
            >
              Edit Joining Details
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Main Grid: Management Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Customer Information Card */}
        <Card className="border-zinc-200 bg-white shadow-none">
          <CardHeader className="pb-3 border-b border-zinc-100">
            <CardTitle className="text-sm font-semibold text-zinc-950 flex items-center gap-2">
              <User className="h-4 w-4 text-zinc-400" />
              Customer Information
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-3 text-xs divide-y divide-zinc-100">
            <div className="flex justify-between py-2">
              <span className="text-zinc-500">Full Name</span>
              <span className="font-medium text-zinc-950">{lead.customer.name || "Not provided"}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-zinc-500">WhatsApp Phone</span>
              <span className="font-mono text-zinc-950">{lead.customer.phoneE164}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-zinc-500">Age</span>
              <span className="font-medium text-zinc-950">{lead.customer.age ? `${lead.customer.age} years` : "Not provided"}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-zinc-500">Gender</span>
              <span className="font-medium text-zinc-950">
                {lead.customer.gender
                  ? lead.customer.gender.charAt(0).toUpperCase() + lead.customer.gender.slice(1).toLowerCase().replace(/_/g, " ")
                  : "Not specified"}
              </span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-zinc-500">First Contact</span>
              <span className="font-mono text-zinc-500">{formatDate(lead.customer.createdAt)}</span>
            </div>
          </CardContent>
        </Card>

        {/* Lead Management & Status Controls */}
        <Card className="border-zinc-200 bg-white shadow-none">
          <CardHeader className="pb-3 border-b border-zinc-100">
            <CardTitle className="text-sm font-semibold text-zinc-950 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-zinc-400" />
              Lead Status & Controls
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-3 space-y-4 text-xs">
            {/* Status Selector Buttons */}
            <div>
              <p className="font-medium text-zinc-700 mb-2">Update Stage</p>
              <div className="flex flex-wrap gap-1.5">
                {(["NEW", "INTERESTED", "TRIAL_BOOKED", "CONVERTED", "LOST"] as LeadStatus[]).map((st) => (
                  <Button
                    key={st}
                    variant={lead.status === st ? "default" : "outline"}
                    size="xs"
                    onClick={() => handleStatusChange(st)}
                    disabled={isPending}
                    className={`h-7 text-xs ${
                      lead.status === st
                        ? "bg-zinc-950 text-white"
                        : "border-zinc-200 text-zinc-700 hover:bg-zinc-100"
                    }`}
                  >
                    {getLeadStatusLabel(st)}
                  </Button>
                ))}
              </div>
            </div>

            <Separator className="bg-zinc-100" />

            {/* Priority Override Controls */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="font-medium text-zinc-700">Priority Override</p>
                {lead.priorityOverride && (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => handlePriorityChange(null)}
                    disabled={isPending}
                    className="h-6 text-[11px] text-zinc-500 hover:text-zinc-950"
                  >
                    Reset to Auto
                  </Button>
                )}
              </div>
              <div className="flex gap-1.5">
                {(["HIGH", "MEDIUM", "LOW"] as Priority[]).map((pr) => (
                  <Button
                    key={pr}
                    variant={lead.priorityOverride === pr ? "default" : "outline"}
                    size="xs"
                    onClick={() => handlePriorityChange(pr)}
                    disabled={isPending}
                    className={`h-7 text-xs flex-1 ${
                      lead.priorityOverride === pr
                        ? "bg-zinc-950 text-white"
                        : "border-zinc-200 text-zinc-700 hover:bg-zinc-100"
                    }`}
                  >
                    {pr === "HIGH" ? "High" : pr === "MEDIUM" ? "Medium" : "Low"}
                  </Button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Fitness Goal & Enquiry Sessions Card */}
        <Card className="border-zinc-200 bg-white shadow-none">
          <CardHeader className="pb-3 border-b border-zinc-100">
            <CardTitle className="text-sm font-semibold text-zinc-950 flex items-center gap-2">
              <Target className="h-4 w-4 text-zinc-400" />
              Fitness Goals & Enquiry Sessions
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-3 space-y-4 text-xs">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Primary Goal
              </span>
              <p className="mt-1 font-medium text-zinc-900 text-sm">
                {lead.fitnessGoal === "Not provided" ? (
                  <span className="italic text-zinc-400 text-xs">Not provided</span>
                ) : (
                  lead.fitnessGoal
                )}
              </p>
            </div>

            <Separator className="bg-zinc-100" />

            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Questionnaire Sessions ({lead.enquirySessions.length})
              </span>
              {lead.enquirySessions.length === 0 ? (
                <p className="mt-2 text-zinc-400 italic">No automated enquiry sessions recorded yet.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {lead.enquirySessions.map((session) => (
                    <div key={session.id} className="rounded-md border border-zinc-100 bg-zinc-50 p-2.5">
                      <div className="flex justify-between font-mono text-[11px] text-zinc-500">
                        <span>{session.status.replace(/_/g, " ")}</span>
                        <span>{formatDate(session.startedAt)}</span>
                      </div>
                      {session.answers.length > 0 && (
                        <div className="mt-2 space-y-1 text-zinc-700 pt-1.5 border-t border-zinc-200/50">
                          {session.answers.map((a) => (
                            <p key={a.id}>
                              <span className="font-medium text-zinc-900 capitalize">{a.questionKey.replace(/_/g, " ")}:</span>{" "}
                              {typeof a.value === "string" ? a.value : JSON.stringify(a.value)}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Trial Requests Card */}
        <Card className="border-zinc-200 bg-white shadow-none">
          <CardHeader className="pb-3 border-b border-zinc-100 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-semibold text-zinc-950 flex items-center gap-2">
              <CalendarCheck2 className="h-4 w-4 text-zinc-400" />
              Trial Requests ({lead.trialRequests.length})
            </CardTitle>
            <Button asChild variant="ghost" size="xs" className="h-6 text-[11px] text-zinc-500 hover:text-zinc-950">
              <Link href="/trials">Manage trials →</Link>
            </Button>
          </CardHeader>
          <CardContent className="pt-3 text-xs">
            {lead.trialRequests.length === 0 ? (
              <p className="text-zinc-400 italic">No free-trial requests booked for this lead.</p>
            ) : (
              <div className="space-y-2">
                {lead.trialRequests.map((trial) => (
                  <div key={trial.id} className="rounded-md border border-zinc-200 bg-zinc-50/50 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-zinc-950">
                        {formatDate(trial.requestedFor)}
                      </span>
                      <Badge variant="outline" className="text-[10px] font-mono px-1.5 py-0 border-zinc-200">
                        {trial.status.replaceAll("_", " ")}
                      </Badge>
                    </div>
                    {trial.notes && (
                      <p className="mt-1 text-zinc-500 text-[11px]">Note: {trial.notes}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Activity Timeline Card */}
      <Card className="border-zinc-200 bg-white shadow-none">
        <CardHeader className="pb-3 border-b border-zinc-100 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-semibold text-zinc-950 flex items-center gap-2">
              <Activity className="h-4 w-4 text-zinc-400" />
              Activity Timeline
            </CardTitle>
            <CardDescription className="text-xs text-zinc-500">
              Audit log of status updates, priority overrides, and conversions
            </CardDescription>
          </div>
          <span className="text-xs font-mono text-zinc-400">
            {lead.activities.length} {lead.activities.length === 1 ? "event" : "events"}
          </span>
        </CardHeader>
        <CardContent className="pt-4">
          {lead.activities.length === 0 ? (
            <p className="text-xs text-zinc-400 italic">No activity recorded yet.</p>
          ) : (
            <div className="relative pl-4 space-y-4 border-l border-zinc-200">
              {lead.activities.map((act) => (
                <div key={act.id} className="relative">
                  <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-zinc-950" />
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-zinc-900">{act.description}</p>
                      {act.metadata && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {Object.entries(act.metadata).map(([k, v]) => {
                            if (v === null || v === undefined) return null;
                            return (
                              <Badge key={k} variant="outline" className="text-[10px] font-mono border-zinc-200 text-zinc-600 px-1 py-0">
                                {k}: {String(v)}
                              </Badge>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <time className="text-[11px] font-mono text-zinc-400 whitespace-nowrap">
                      {formatDate(act.createdAt)}
                    </time>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Conversion Modal */}
      {isConversionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md border-zinc-200 bg-white shadow-xl">
            <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-zinc-100">
              <CardTitle className="text-sm font-semibold text-zinc-950">Record Member Joining</CardTitle>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() => setIsConversionModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-950"
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleConfirmConversion} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="plan-select" className="text-xs text-zinc-700">Membership Plan</Label>
                  <select
                    id="plan-select"
                    required
                    value={selectedPlanId}
                    onChange={(e) => setSelectedPlanId(e.target.value)}
                    className="w-full h-8 rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 focus:outline-none"
                  >
                    {activePlans.length === 0 ? (
                      <option value="">No active plans available</option>
                    ) : (
                      activePlans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {formatCurrency(p.price, p.currency)}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="conv-date" className="text-xs text-zinc-700">Joining Date</Label>
                  <Input
                    id="conv-date"
                    type="date"
                    required
                    value={conversionDate}
                    onChange={(e) => setConversionDate(e.target.value)}
                    className="h-8 text-xs border-zinc-200"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="conv-notes" className="text-xs text-zinc-700">Notes (Optional)</Label>
                  <Textarea
                    id="conv-notes"
                    value={conversionNotes}
                    onChange={(e) => setConversionNotes(e.target.value)}
                    placeholder="Staff notes, payment reference..."
                    className="text-xs border-zinc-200 min-h-[70px]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsConversionModalOpen(false)}
                    className="text-xs border-zinc-200"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isPending || activePlans.length === 0}
                    className="text-xs bg-zinc-950 text-white hover:bg-zinc-800"
                  >
                    Confirm Joining
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Lost Modal */}
      {isLostModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md border-zinc-200 bg-white shadow-xl">
            <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-zinc-100">
              <CardTitle className="text-sm font-semibold text-zinc-950">Mark Lead as Lost</CardTitle>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() => setIsLostModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-950"
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleConfirmLost} className="space-y-4">
                <p className="text-xs text-zinc-500">
                  Moving this lead to Lost will archive them from your active leads view.
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="lost-reason" className="text-xs text-zinc-700">Reason (Optional)</Label>
                  <Input
                    id="lost-reason"
                    value={lostReason}
                    onChange={(e) => setLostReason(e.target.value)}
                    placeholder="Pricing too high, moved away, etc."
                    className="h-8 text-xs border-zinc-200"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsLostModalOpen(false)}
                    className="text-xs border-zinc-200"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isPending}
                    className="text-xs bg-zinc-950 text-white hover:bg-zinc-800"
                  >
                    Confirm Lost
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Reopen Modal */}
      {isReopenModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
          <Card className="w-full max-w-sm border-zinc-200 bg-white shadow-xl">
            <CardHeader className="pb-3 border-b border-zinc-100">
              <CardTitle className="text-sm font-semibold text-zinc-950">Reopen Lead</CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <p className="text-xs text-zinc-500">
                Are you sure you want to return this customer to the active leads pipeline?
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsReopenModalOpen(false)}
                  className="text-xs border-zinc-200"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleConfirmReopen}
                  disabled={isPending}
                  className="text-xs bg-zinc-950 text-white hover:bg-zinc-800"
                >
                  Reopen
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
