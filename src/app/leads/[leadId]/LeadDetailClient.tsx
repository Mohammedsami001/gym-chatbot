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

const statusBadgeStyles: Record<string, string> = {
  NEW: "bg-blue-50 text-blue-700 border-blue-200/60",
  INTERESTED: "bg-amber-50 text-amber-700 border-amber-200/60",
  TRIAL_BOOKED: "bg-violet-50 text-violet-700 border-violet-200/60",
  CONVERTED: "bg-emerald-50 text-emerald-700 border-emerald-200/60",
  LOST: "bg-zinc-100 text-zinc-600 border-zinc-200",
};

const priorityBadgeStyles: Record<string, string> = {
  HIGH: "bg-red-50 text-red-700 border-red-200/60",
  MEDIUM: "bg-amber-50 text-amber-700 border-amber-200/60",
  LOW: "bg-zinc-100 text-zinc-600 border-zinc-200",
};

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

function getActivityBadgeStyle(type: string): string {
  switch (type) {
    case "LEAD_CONVERTED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "LEAD_MARKED_LOST":
      return "bg-zinc-100 text-zinc-600 border-zinc-200";
    case "LEAD_REOPENED":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "PRIORITY_OVERRIDE_APPLIED":
    case "PRIORITY_OVERRIDE_CHANGED":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "PRIORITY_OVERRIDE_RESET":
      return "bg-zinc-50 text-zinc-600 border-zinc-200";
    case "TRIAL_CONFIRMED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "TRIAL_CONTACTED":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "TRIAL_RESCHEDULED":
      return "bg-purple-50 text-purple-700 border-purple-200";
    case "TRIAL_DECLINED":
      return "bg-zinc-100 text-zinc-600 border-zinc-200";
    case "TRIAL_COMPLETED":
      return "bg-teal-50 text-teal-700 border-teal-200";
    case "TRIAL_NO_SHOW":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-zinc-50 text-zinc-700 border-zinc-200";
  }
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

  // Modals state
  const [isConversionModalOpen, setIsConversionModalOpen] = useState(false);
  const [isLostModalOpen, setIsLostModalOpen] = useState(false);
  const [isReopenModalOpen, setIsReopenModalOpen] = useState(false);

  // Conversion Form State
  const todayDate = new Date().toISOString().split("T")[0];
  const [selectedPlanId, setSelectedPlanId] = useState(
    activePlans[0]?.id || ""
  );
  const [conversionDate, setConversionDate] = useState(todayDate);
  const [conversionNotes, setConversionNotes] = useState("");

  // Lost Form State
  const [lostReason, setLostReason] = useState("");

  // Handle simple status changes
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

  // Handle priority changes
  function handlePriorityChange(newPriority: Priority | null) {
    if (newPriority === lead.priorityOverride) return;

    startTransition(async () => {
      const result = await updatePriorityOverrideAction(
        lead.id,
        newPriority
      );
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

  // Handle conversion submission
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
          message: result.message || "Lead successfully converted!",
        });
      } else {
        setFeedback({
          type: "error",
          message: result.error || "Failed to record conversion.",
        });
      }
    });
  }

  // Handle mark as lost submission
  function handleConfirmLost(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await updateLeadStatusAction(
        lead.id,
        "LOST",
        lostReason
      );
      if (result.success) {
        setIsLostModalOpen(false);
        setLostReason("");
        setFeedback({
          type: "success",
          message: result.message || "Lead marked as Lost.",
        });
      } else {
        setFeedback({
          type: "error",
          message: result.error || "Failed to mark lead as Lost.",
        });
      }
    });
  }

  // Handle reopen confirmation
  function handleConfirmReopen() {
    startTransition(async () => {
      const result = await reopenLeadAction(lead.id);
      if (result.success) {
        setIsReopenModalOpen(false);
        setFeedback({
          type: "success",
          message: result.message || "Lead reopened successfully.",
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
          className={`flex items-center justify-between rounded-xl border p-4 text-sm font-medium shadow-xs ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <svg
                className="h-5 w-5 text-emerald-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 13l4 4L19 7"
                />
              </svg>
            ) : (
              <svg
                className="h-5 w-5 text-red-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold hover:opacity-70"
          >
            ✕
          </button>
        </div>
      )}

      {/* Header & Meta */}
      <div className="border-b border-zinc-200 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/leads"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-zinc-950"
          >
            ← Back to all leads
          </Link>
          <span className="text-xs font-medium text-zinc-400">
            Workspace · {gymName}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
                {lead.customer.name || "Unnamed Customer"}
              </h1>
              {isPending && (
                <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 animate-pulse">
                  Saving...
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-xs text-zinc-500">
              {lead.customer.phoneE164}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-block rounded-full border px-3 py-1 text-xs font-medium ${
                statusBadgeStyles[lead.status] || "bg-zinc-100 text-zinc-600"
              }`}
            >
              Status: {lead.status.replaceAll("_", " ")}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                priorityBadgeStyles[lead.effectivePriority] ||
                "bg-zinc-100 text-zinc-600"
              }`}
            >
              Effective Priority: {lead.effectivePriority}
              {lead.priorityOverride && (
                <span className="text-[10px] font-normal opacity-75">
                  (override)
                </span>
              )}
            </span>

            {/* Quick Reopen button if Lost or Converted */}
            {(lead.status === "LOST" || lead.status === "CONVERTED") && (
              <button
                type="button"
                onClick={() => setIsReopenModalOpen(true)}
                disabled={isPending}
                className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition disabled:opacity-50"
              >
                Reopen Lead
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Conversion Banner if lead is Converted */}
      {lead.status === "CONVERTED" && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white text-xs font-bold">
                  ✓
                </span>
                <h3 className="font-semibold text-emerald-950">
                  Converted to Membership
                </h3>
              </div>
              <p className="mt-1 text-sm text-emerald-900">
                Plan:{" "}
                <span className="font-semibold">
                  {lead.convertedPlan?.name || "Membership Plan"}
                </span>{" "}
                {lead.convertedPlan && (
                  <span className="text-emerald-700">
                    ({formatCurrency(lead.convertedPlan.price, lead.convertedPlan.currency)}
                    {lead.convertedPlan.durationDays
                      ? ` · ${lead.convertedPlan.durationDays} days`
                      : ""})
                  </span>
                )}
                {lead.convertedAt && (
                  <span className="ml-2 text-xs text-emerald-700">
                    · Converted on {formatDate(lead.convertedAt)}
                  </span>
                )}
              </p>
              {lead.conversionNotes && (
                <p className="mt-2 text-xs italic text-emerald-800">
                  Notes: &ldquo;{lead.conversionNotes}&rdquo;
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsConversionModalOpen(true)}
                disabled={isPending}
                className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100 transition disabled:opacity-50"
              >
                Edit Conversion
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Grid: Management Cards */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Customer Information Card */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-semibold text-zinc-900">
            Customer Information
          </h2>
          <dl className="mt-4 divide-y divide-zinc-100 text-sm">
            <div className="flex justify-between py-2.5">
              <dt className="text-zinc-500">Full Name</dt>
              <dd className="font-medium text-zinc-900">
                {lead.customer.name || "Not provided"}
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-zinc-500">WhatsApp Phone</dt>
              <dd className="font-mono text-xs font-medium text-zinc-900">
                {lead.customer.phoneE164}
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-zinc-500">Age</dt>
              <dd className="font-medium text-zinc-900">
                {lead.customer.age ? `${lead.customer.age} years` : "Not provided"}
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-zinc-500">Gender</dt>
              <dd className="font-medium text-zinc-900">
                {lead.customer.gender
                  ? lead.customer.gender.replaceAll("_", " ")
                  : "Not specified"}
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-zinc-500">Customer Since</dt>
              <dd className="text-xs text-zinc-600">
                {formatDate(lead.customer.createdAt)}
              </dd>
            </div>
          </dl>
        </div>

        {/* Lead Status & Priority Management Card */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-semibold text-zinc-900">
            Lead Lifecycle & Priority Controls
          </h2>

          {/* Interactive Status Controls */}
          <div className="mt-4 border-b border-zinc-100 pb-5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Update Lead Status
            </label>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {(
                [
                  { value: "NEW", label: "New" },
                  { value: "INTERESTED", label: "Interested" },
                  { value: "TRIAL_BOOKED", label: "Trial Booked" },
                  { value: "CONVERTED", label: "Converted" },
                  { value: "LOST", label: "Lost" },
                ] as const
              ).map((st) => {
                const isActive = lead.status === st.value;
                return (
                  <button
                    key={st.value}
                    type="button"
                    disabled={isPending}
                    onClick={() => handleStatusChange(st.value)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                      isActive
                        ? "bg-zinc-950 text-white shadow-xs"
                        : "border border-zinc-200 bg-zinc-50/60 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950"
                    } disabled:opacity-50`}
                  >
                    {st.label}
                    {isActive && " ✓"}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-zinc-400">
              * Selecting &ldquo;Converted&rdquo; opens the plan selection workflow.
            </p>
          </div>

          {/* Interactive Priority Controls */}
          <div className="mt-5 border-b border-zinc-100 pb-5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Priority Controls
              </label>
              <span className="text-[11px] text-zinc-400">
                Calculated:{" "}
                <span className="font-semibold text-zinc-700">
                  {lead.calculatedPriority}
                </span>
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {(["HIGH", "MEDIUM", "LOW"] as const).map((p) => {
                const isSelected = lead.priorityOverride === p;
                return (
                  <button
                    key={p}
                    type="button"
                    disabled={isPending}
                    onClick={() => handlePriorityChange(p)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                      isSelected
                        ? "bg-zinc-950 text-white shadow-xs"
                        : "border border-zinc-200 bg-zinc-50/60 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950"
                    } disabled:opacity-50`}
                  >
                    {p.charAt(0) + p.slice(1).toLowerCase()}
                    {isSelected && " (override)"}
                  </button>
                );
              })}

              {lead.priorityOverride && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handlePriorityChange(null)}
                  className="rounded-xl border border-dashed border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition disabled:opacity-50"
                >
                  Reset to Auto
                </button>
              )}
            </div>

            <div className="mt-2 text-[11px] text-zinc-500">
              Effective Priority:{" "}
              <span className="font-semibold text-zinc-900">
                {lead.effectivePriority}
              </span>{" "}
              {lead.priorityOverride ? (
                <span className="text-amber-600 font-medium">
                  (Manual override active)
                </span>
              ) : (
                <span className="text-zinc-400">(Automatic calculation)</span>
              )}
            </div>
          </div>

          {/* Timestamps */}
          <dl className="mt-4 divide-y divide-zinc-100 text-xs">
            <div className="flex justify-between py-2 text-zinc-500">
              <dt>Last Updated</dt>
              <dd className="font-medium text-zinc-700">
                {formatDate(lead.updatedAt)}
              </dd>
            </div>
            {lead.closedAt && (
              <div className="flex justify-between py-2 text-zinc-500">
                <dt>Closed At</dt>
                <dd className="font-medium text-zinc-700">
                  {formatDate(lead.closedAt)}
                </dd>
              </div>
            )}
          </dl>
        </div>

        {/* Fitness Goal & Enquiry Sessions Card */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-semibold text-zinc-900">
            Enquiry & Goals
          </h2>
          <div className="mt-4">
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-400">
              Fitness Goal
            </p>
            <p className="mt-1 text-sm font-medium text-zinc-800">
              {lead.fitnessGoal === "Not provided" ? (
                <span className="italic text-zinc-400">Not provided</span>
              ) : (
                lead.fitnessGoal
              )}
            </p>
          </div>

          <div className="mt-6 border-t border-zinc-100 pt-4">
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-400">
              Enquiry Sessions ({lead.enquirySessions.length})
            </p>
            {lead.enquirySessions.length === 0 ? (
              <p className="mt-2 text-xs italic text-zinc-500">
                No automated enquiry sessions recorded yet.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {lead.enquirySessions.map((session) => (
                  <li
                    key={session.id}
                    className="rounded-xl border border-zinc-100 bg-zinc-50 p-3 text-xs"
                  >
                    <div className="flex justify-between font-medium text-zinc-800">
                      <span>Status: {session.status}</span>
                      <span>{formatDate(session.startedAt)}</span>
                    </div>
                    {session.answers.length > 0 && (
                      <div className="mt-2 border-t border-zinc-200/60 pt-2 text-zinc-600">
                        {session.answers.map((a) => (
                          <p key={a.id}>
                            <span className="font-medium text-zinc-700">
                              {a.questionKey}:
                            </span>{" "}
                            {typeof a.value === "string"
                              ? a.value
                              : JSON.stringify(a.value)}
                          </p>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Trial Requests Card */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">
              Trial Requests ({lead.trialRequests.length})
            </h2>
            <Link
              href="/trials"
              className="text-xs font-medium text-zinc-600 transition hover:text-zinc-950 hover:underline"
            >
              Manage trial requests →
            </Link>
          </div>
          {lead.trialRequests.length === 0 ? (
            <p className="mt-4 text-xs italic text-zinc-500">
              No free-trial requests booked for this lead.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {lead.trialRequests.map((trial) => {
                const trialBadgeStyle =
                  trial.status === "PENDING"
                    ? "bg-amber-50 text-amber-700 border-amber-200"
                    : trial.status === "CONFIRMED"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : trial.status === "CONTACTED"
                    ? "bg-blue-50 text-blue-700 border-blue-200"
                    : trial.status === "RESCHEDULED"
                    ? "bg-purple-50 text-purple-700 border-purple-200"
                    : trial.status === "COMPLETED"
                    ? "bg-teal-50 text-teal-700 border-teal-200"
                    : trial.status === "NO_SHOW"
                    ? "bg-rose-50 text-rose-700 border-rose-200"
                    : "bg-zinc-100 text-zinc-700 border-zinc-200";

                return (
                  <li
                    key={trial.id}
                    className="rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-900">
                        Requested for {formatDate(trial.requestedFor)}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${trialBadgeStyle}`}
                      >
                        {trial.status.replaceAll("_", " ")}
                      </span>
                    </div>
                    {trial.notes && (
                      <p className="mt-2 text-xs text-zinc-600">
                        Notes: {trial.notes}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Activity Timeline Section */}
      <section
        aria-label="Activity timeline"
        className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm"
      >
        <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">
              Activity Timeline
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Chronological audit log of lead status updates, priority overrides, and conversions.
            </p>
          </div>
          <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-600">
            {lead.activities.length} {lead.activities.length === 1 ? "event" : "events"}
          </span>
        </div>

        {lead.activities.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-medium text-zinc-600">
              No activity events recorded yet.
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              Status changes, priority overrides, and conversions will appear here.
            </p>
          </div>
        ) : (
          <div className="mt-6 flow-root">
            <ul className="-mb-8">
              {lead.activities.map((activity, idx) => {
                const isLast = idx === lead.activities.length - 1;
                return (
                  <li key={activity.id}>
                    <div className="relative pb-8">
                      {!isLast && (
                        <span
                          className="absolute top-4 left-4 -ml-px h-full w-0.5 bg-zinc-200"
                          aria-hidden="true"
                        />
                      )}
                      <div className="relative flex space-x-3">
                        <div>
                          <span
                            className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-bold ${getActivityBadgeStyle(
                              activity.type
                            )}`}
                          >
                            •
                          </span>
                        </div>
                        <div className="flex min-w-0 flex-1 justify-between space-x-4 pt-1.5">
                          <div>
                            <p className="text-sm font-medium text-zinc-900">
                              {activity.description}
                            </p>
                            {activity.metadata && (
                              <div className="mt-1 flex flex-wrap gap-2 text-xs text-zinc-500">
                                {Object.entries(activity.metadata).map(
                                  ([k, v]) => {
                                    if (v === null || v === undefined) return null;
                                    return (
                                      <span
                                        key={k}
                                        className="rounded-md bg-zinc-50 border border-zinc-200/60 px-2 py-0.5 font-mono text-[11px]"
                                      >
                                        {k}: {String(v)}
                                      </span>
                                    );
                                  }
                                )}
                              </div>
                            )}
                          </div>
                          <div className="whitespace-nowrap text-right text-xs text-zinc-400">
                            <time dateTime={activity.createdAt}>
                              {formatDate(activity.createdAt)}
                            </time>
                          </div>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* Conversion Modal */}
      {isConversionModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="conversion-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3
                id="conversion-modal-title"
                className="text-base font-semibold text-zinc-900"
              >
                Record Membership Conversion
              </h3>
              <button
                type="button"
                onClick={() => setIsConversionModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmConversion} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="plan-select"
                  className="block text-xs font-semibold uppercase tracking-wide text-zinc-700"
                >
                  Membership Plan <span className="text-red-500">*</span>
                </label>
                <select
                  id="plan-select"
                  required
                  value={selectedPlanId}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 shadow-xs focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                >
                  {activePlans.length === 0 ? (
                    <option value="">No active plans available</option>
                  ) : (
                    activePlans.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.name} — {formatCurrency(plan.price, plan.currency)}{" "}
                        ({plan.durationDays ? `${plan.durationDays} days` : plan.durationLabel || "standard"})
                      </option>
                    ))
                  )}
                </select>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Only active plans configured for Apex Fitness are shown.
                </p>
              </div>

              <div>
                <label
                  htmlFor="conversion-date"
                  className="block text-xs font-semibold uppercase tracking-wide text-zinc-700"
                >
                  Conversion Date <span className="text-red-500">*</span>
                </label>
                <input
                  id="conversion-date"
                  type="date"
                  required
                  value={conversionDate}
                  onChange={(e) => setConversionDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 shadow-xs focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              <div>
                <label
                  htmlFor="conversion-notes"
                  className="block text-xs font-semibold uppercase tracking-wide text-zinc-700"
                >
                  Conversion Notes (optional)
                </label>
                <textarea
                  id="conversion-notes"
                  rows={3}
                  value={conversionNotes}
                  onChange={(e) => setConversionNotes(e.target.value)}
                  placeholder="e.g. Attended free trial, interested in personal training..."
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 shadow-xs focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              <div className="mt-6 flex justify-end gap-2 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsConversionModalOpen(false)}
                  disabled={isPending}
                  className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending || activePlans.length === 0}
                  className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-zinc-800 disabled:opacity-50"
                >
                  {isPending ? "Recording..." : "Confirm Conversion"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mark as Lost Modal */}
      {isLostModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="lost-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <h3
              id="lost-modal-title"
              className="text-base font-semibold text-zinc-900"
            >
              Mark Lead as Lost
            </h3>
            <p className="mt-1.5 text-xs text-zinc-600">
              This closes the lead without deleting customer information or activity history. You can reopen it at any time.
            </p>

            <form onSubmit={handleConfirmLost} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="lost-reason"
                  className="block text-xs font-semibold uppercase tracking-wide text-zinc-700"
                >
                  Reason (optional)
                </label>
                <textarea
                  id="lost-reason"
                  rows={2}
                  value={lostReason}
                  onChange={(e) => setLostReason(e.target.value)}
                  placeholder="e.g. Relocated to another city, pricing too high..."
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 shadow-xs focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsLostModalOpen(false)}
                  disabled={isPending}
                  className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-zinc-800 disabled:opacity-50"
                >
                  {isPending ? "Updating..." : "Confirm Lost"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reopen Modal */}
      {isReopenModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reopen-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <h3
              id="reopen-modal-title"
              className="text-base font-semibold text-zinc-900"
            >
              Reopen Closed Lead
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-zinc-600">
              Are you sure you want to reopen this lead? The status will be reset to{" "}
              <strong className="text-zinc-900">New</strong>. All historical conversion information and activity timeline events will be preserved.
            </p>

            <div className="mt-6 flex justify-end gap-2 border-t border-zinc-100 pt-4">
              <button
                type="button"
                onClick={() => setIsReopenModalOpen(false)}
                disabled={isPending}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReopen}
                disabled={isPending}
                className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-zinc-800 disabled:opacity-50"
              >
                {isPending ? "Reopening..." : "Confirm Reopen"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
