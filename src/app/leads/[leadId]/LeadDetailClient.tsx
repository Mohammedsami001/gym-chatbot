"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  updateLeadStatusAction,
  updatePriorityOverrideAction,
  recordLeadConversionAction,
  reopenLeadAction,
} from "./actions";
import type { LeadStatus, Priority } from "@/types";
import { formatDateTime as formatDate, formatCurrency } from "@/lib/ui-formatters";
import { ArrowLeft, Check, User, ShieldCheck, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getPriorityBadgeStyle } from "@/lib/priority";
import { getLeadStatusLabel } from "@/lib/lead-status";
import { Separator } from "@/components/ui/separator";
import type { SerializedActivity, SerializedLeadDetail, SerializedPlan } from "./_components/types";
import { ENQUIRY_PROGRESS_LABELS, type EnquiryProgressType } from "@/types/crm";
import { LeadGoalAndSessionsCard } from "./_components/LeadGoalAndSessionsCard";
import { LeadTrialsCard } from "./_components/LeadTrialsCard";
import { LeadFollowUpCard } from "./_components/LeadFollowUpCard";
import { LeadActivityTimeline } from "./_components/LeadActivityTimeline";
import { LeadDetailModals } from "./_components/LeadDetailModals";

export type { SerializedActivity, SerializedLeadDetail, SerializedPlan };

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
          <Button
            asChild
            variant="ghost"
            size="xs"
            className="h-7 text-xs text-zinc-500 hover:text-zinc-950 px-0"
          >
            <Link href="/clients">
              <ArrowLeft className="h-3 w-3 mr-1" />
              Back to Clients
            </Link>
          </Button>
          <span className="text-[11px] font-mono text-zinc-400">{gymName}</span>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-zinc-950">
                {lead.customer.name || "Unnamed Customer"}
              </h1>
              {isPending && (
                <span className="text-[10px] font-mono text-zinc-400 animate-pulse">Saving...</span>
              )}
            </div>
            <p className="font-mono text-xs text-zinc-500 mt-0.5">{lead.customer.phoneE164}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="text-xs font-mono px-2 py-0.5 border-zinc-200">
              {getLeadStatusLabel(lead.status)}
            </Badge>

            <Badge
              variant="outline"
              className="text-xs font-mono px-2 py-0.5 border-zinc-200 bg-zinc-50 text-zinc-700"
            >
              Progress:{" "}
              {ENQUIRY_PROGRESS_LABELS[lead.enquiryProgress as EnquiryProgressType] ||
                lead.enquiryProgress}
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
                Plan:{" "}
                <strong className="text-zinc-950">
                  {lead.convertedPlan?.name || "Membership Plan"}
                </strong>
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
              <span className="font-medium text-zinc-950">
                {lead.customer.name || "Not provided"}
              </span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-zinc-500">WhatsApp Phone</span>
              <span className="font-mono text-zinc-950">{lead.customer.phoneE164}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-zinc-500">Age</span>
              <span className="font-medium text-zinc-950">
                {lead.customer.age ? `${lead.customer.age} years` : "Not provided"}
              </span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-zinc-500">Gender</span>
              <span className="font-medium text-zinc-950">
                {lead.customer.gender
                  ? lead.customer.gender.charAt(0).toUpperCase() +
                    lead.customer.gender.slice(1).toLowerCase().replace(/_/g, " ")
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
              Lead Status &amp; Controls
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-3 space-y-4 text-xs">
            {/* Status Selector Buttons */}
            <div>
              <p className="font-medium text-zinc-700 mb-2">Update Stage</p>
              <div className="flex flex-wrap gap-1.5">
                {(["NEW", "INTERESTED", "TRIAL_BOOKED", "CONVERTED", "LOST"] as LeadStatus[]).map(
                  (st) => (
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
                  )
                )}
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

        <LeadGoalAndSessionsCard
          fitnessGoal={lead.fitnessGoal}
          enquirySessions={lead.enquirySessions}
        />

        <LeadTrialsCard trialRequests={lead.trialRequests} />

        <LeadFollowUpCard lead={lead} />
      </div>

      <LeadActivityTimeline activities={lead.activities} />

      <LeadDetailModals
        isPending={isPending}
        activePlans={activePlans}
        isConversionModalOpen={isConversionModalOpen}
        onCloseConversionModal={() => setIsConversionModalOpen(false)}
        selectedPlanId={selectedPlanId}
        onSelectedPlanIdChange={setSelectedPlanId}
        conversionDate={conversionDate}
        onConversionDateChange={setConversionDate}
        conversionNotes={conversionNotes}
        onConversionNotesChange={setConversionNotes}
        onConfirmConversion={handleConfirmConversion}
        isLostModalOpen={isLostModalOpen}
        onCloseLostModal={() => setIsLostModalOpen(false)}
        lostReason={lostReason}
        onLostReasonChange={setLostReason}
        onConfirmLost={handleConfirmLost}
        isReopenModalOpen={isReopenModalOpen}
        onCloseReopenModal={() => setIsReopenModalOpen(false)}
        onConfirmReopen={handleConfirmReopen}
      />
    </div>
  );
}
