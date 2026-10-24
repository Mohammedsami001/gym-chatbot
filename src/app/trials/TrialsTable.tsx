"use client";

import { useId, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  markTrialContactedAction,
  confirmTrialAction,
  rescheduleTrialAction,
  declineTrialAction,
  markTrialCompletedAction,
  markTrialNoShowAction,
} from "./actions";
import type { TrialStatus, LeadStatus } from "@/generated/prisma/client";

export interface SerializedTrialRequest {
  id: string;
  gymId: string;
  requestedFor: string;
  formattedRequestedFor: string;
  status: TrialStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  formattedUpdatedAt: string;
  customer: {
    id: string;
    name: string | null;
    phoneE164: string;
  };
  lead: {
    id: string;
    status: LeadStatus;
  };
  originalRequestedFor?: string | null;
  latestReschedule?: {
    proposedTime: string;
    formattedProposedTime: string;
    notes: string | null;
  } | null;
}

const trialStatusLabels: Record<TrialStatus, string> = {
  PENDING: "Pending",
  CONTACTED: "Contacted",
  CONFIRMED: "Confirmed",
  RESCHEDULED: "Rescheduled",
  DECLINED: "Declined",
  COMPLETED: "Completed",
  NO_SHOW: "No-show",
};

const trialStatusBadgeStyles: Record<TrialStatus, string> = {
  PENDING: "bg-amber-50 text-amber-700 border-amber-200/60",
  CONTACTED: "bg-blue-50 text-blue-700 border-blue-200/60",
  CONFIRMED: "bg-emerald-50 text-emerald-700 border-emerald-200/60",
  RESCHEDULED: "bg-violet-50 text-violet-700 border-violet-200/60",
  DECLINED: "bg-zinc-100 text-zinc-600 border-zinc-200",
  COMPLETED: "bg-emerald-50 text-emerald-700 border-emerald-200/60",
  NO_SHOW: "bg-rose-50 text-rose-700 border-rose-200/60",
};

const leadStatusBadgeStyles: Record<string, string> = {
  NEW: "bg-blue-50 text-blue-700 border-blue-200/60",
  INTERESTED: "bg-amber-50 text-amber-700 border-amber-200/60",
  TRIAL_BOOKED: "bg-violet-50 text-violet-700 border-violet-200/60",
  CONVERTED: "bg-emerald-50 text-emerald-700 border-emerald-200/60",
  LOST: "bg-zinc-100 text-zinc-600 border-zinc-200",
};

function formatDateTime(isoDate: string) {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(isoDate));
  } catch {
    return isoDate;
  }
}

export function TrialsTable({ trials }: { trials: SerializedTrialRequest[] }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"requested_asc" | "requested_desc" | "updated_desc">(
    "requested_asc"
  );

  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Dialog State
  const [activeDialogTrial, setActiveDialogTrial] = useState<SerializedTrialRequest | null>(null);
  const [activeDialogType, setActiveDialogType] = useState<
    "confirm" | "reschedule" | "decline" | "completed" | "no_show" | null
  >(null);

  // Confirm Form
  const [availabilityChecked, setAvailabilityChecked] = useState(false);

  // Reschedule Form
  const [rescheduleProposedTime, setRescheduleProposedTime] = useState("");
  const [rescheduleNotes, setRescheduleNotes] = useState("");

  // Decline Form
  const [declineReason, setDeclineReason] = useState("");

  // Completed / No-Show Form Notes
  const [actionNotes, setActionNotes] = useState("");

  const searchInputId = useId();
  const statusSelectId = useId();
  const sortSelectId = useId();

  // Filtered & Sorted Trials
  const filteredTrials = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = trials.filter((t) => {
      if (query) {
        const nameMatch = t.customer.name?.toLowerCase().includes(query) ?? false;
        const phoneMatch = t.customer.phoneE164.toLowerCase().includes(query);
        if (!nameMatch && !phoneMatch) return false;
      }

      if (selectedStatus !== "ALL" && t.status !== selectedStatus) {
        return false;
      }

      return true;
    });

    return filtered.sort((a, b) => {
      if (sortBy === "requested_asc") {
        return new Date(a.requestedFor).getTime() - new Date(b.requestedFor).getTime();
      }
      if (sortBy === "requested_desc") {
        return new Date(b.requestedFor).getTime() - new Date(a.requestedFor).getTime();
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [trials, searchQuery, selectedStatus, sortBy]);

  const hasActiveFilters = searchQuery.trim() !== "" || selectedStatus !== "ALL";

  function handleResetFilters() {
    setSearchQuery("");
    setSelectedStatus("ALL");
  }

  function openDialog(
    trial: SerializedTrialRequest,
    type: "confirm" | "reschedule" | "decline" | "completed" | "no_show"
  ) {
    setActiveDialogTrial(trial);
    setActiveDialogType(type);
    setAvailabilityChecked(false);
    setDeclineReason("");
    setActionNotes("");

    // Set default proposed datetime for reschedule (formatted for datetime-local: YYYY-MM-DDTHH:MM)
    try {
      const current = new Date(trial.requestedFor);
      // default to 1 day after current request or same time
      const tomorrow = new Date(current.getTime() + 24 * 60 * 60 * 1000);
      const isoLocal = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
      setRescheduleProposedTime(isoLocal);
    } catch {
      setRescheduleProposedTime("");
    }
  }

  function closeDialog() {
    setActiveDialogTrial(null);
    setActiveDialogType(null);
  }

  // Action handlers
  function handleMarkContacted(trialId: string) {
    startTransition(async () => {
      const result = await markTrialContactedAction(trialId);
      if (result.success) {
        setFeedback({ type: "success", message: result.message || "Trial marked Contacted." });
      } else {
        setFeedback({ type: "error", message: result.error || "Failed to update trial." });
      }
    });
  }

  function handleConfirmSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDialogTrial) return;

    startTransition(async () => {
      const result = await confirmTrialAction(activeDialogTrial.id, availabilityChecked);
      if (result.success) {
        closeDialog();
        setFeedback({ type: "success", message: result.message || "Trial confirmed." });
      } else {
        setFeedback({ type: "error", message: result.error || "Failed to confirm trial." });
      }
    });
  }

  function handleRescheduleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDialogTrial || !rescheduleProposedTime) return;

    startTransition(async () => {
      const result = await rescheduleTrialAction(
        activeDialogTrial.id,
        rescheduleProposedTime,
        rescheduleNotes
      );
      if (result.success) {
        closeDialog();
        setFeedback({
          type: "success",
          message:
            result.message ||
            "Trial proposed for rescheduling. Note that this is not yet confirmed.",
        });
      } else {
        setFeedback({ type: "error", message: result.error || "Failed to reschedule trial." });
      }
    });
  }

  function handleDeclineSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDialogTrial) return;

    startTransition(async () => {
      const result = await declineTrialAction(activeDialogTrial.id, declineReason);
      if (result.success) {
        closeDialog();
        setFeedback({ type: "success", message: result.message || "Trial declined." });
      } else {
        setFeedback({ type: "error", message: result.error || "Failed to decline trial." });
      }
    });
  }

  function handleCompletedSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDialogTrial) return;

    startTransition(async () => {
      const result = await markTrialCompletedAction(activeDialogTrial.id, actionNotes);
      if (result.success) {
        closeDialog();
        setFeedback({ type: "success", message: result.message || "Trial marked as Completed." });
      } else {
        setFeedback({ type: "error", message: result.error || "Failed to mark completed." });
      }
    });
  }

  function handleNoShowSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDialogTrial) return;

    startTransition(async () => {
      const result = await markTrialNoShowAction(activeDialogTrial.id, actionNotes);
      if (result.success) {
        closeDialog();
        setFeedback({ type: "success", message: result.message || "Trial marked as No-show." });
      } else {
        setFeedback({ type: "error", message: result.error || "Failed to mark no-show." });
      }
    });
  }

  return (
    <div className="space-y-4">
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
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold hover:opacity-75"
          >
            ✕
          </button>
        </div>
      )}

      {/* Search and Filters Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between">
        {/* Search Input */}
        <div className="relative flex-1">
          <label htmlFor={searchInputId} className="sr-only">
            Search trials by customer name or phone
          </label>
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-zinc-400">
            <svg
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </div>
          <input
            id={searchInputId}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by customer name or phone..."
            className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 py-2.5 pl-10 pr-9 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-950 focus:bg-white focus:outline-none focus:ring-1 focus:ring-zinc-950"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute inset-y-0 right-0 flex items-center pr-3 text-xs font-semibold text-zinc-400 hover:text-zinc-700"
            >
              ✕
            </button>
          )}
        </div>

        {/* Filter & Sort Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Status Filter */}
          <div className="flex items-center gap-1.5">
            <label htmlFor={statusSelectId} className="text-xs font-medium text-zinc-500">
              Status:
            </label>
            <select
              id={statusSelectId}
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 shadow-xs focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
            >
              <option value="ALL">All statuses</option>
              <option value="PENDING">Pending</option>
              <option value="CONTACTED">Contacted</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="RESCHEDULED">Rescheduled</option>
              <option value="DECLINED">Declined</option>
              <option value="COMPLETED">Completed</option>
              <option value="NO_SHOW">No-show</option>
            </select>
          </div>

          {/* Sort Control */}
          <div className="flex items-center gap-1.5">
            <label htmlFor={sortSelectId} className="text-xs font-medium text-zinc-500">
              Sort:
            </label>
            <select
              id={sortSelectId}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 shadow-xs focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
            >
              <option value="requested_asc">Appointment (Earliest first)</option>
              <option value="requested_desc">Appointment (Latest first)</option>
              <option value="updated_desc">Recently Updated</option>
            </select>
          </div>

          {/* Reset button */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Filter status & counter line */}
      <div className="flex items-center justify-between px-1 text-xs text-zinc-500">
        <p>
          Showing <span className="font-semibold text-zinc-900">{filteredTrials.length}</span> of{" "}
          <span className="font-semibold text-zinc-900">{trials.length}</span>{" "}
          {trials.length === 1 ? "trial request" : "trial requests"}
          {hasActiveFilters && " (filtered)"}
        </p>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-xs font-medium text-zinc-600 hover:text-zinc-950 underline underline-offset-2"
          >
            Clear all filters
          </button>
        )}
      </div>

      {/* Table Container or Empty States */}
      {trials.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-12 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-zinc-100 text-zinc-500">
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
              />
            </svg>
          </div>
          <h3 className="mt-4 text-base font-semibold text-zinc-900">No trial requests yet</h3>
          <p className="mt-1 text-sm text-zinc-500">
            Prospects booking a free trial workout via WhatsApp will appear here.
          </p>
        </div>
      ) : filteredTrials.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-12 text-center shadow-sm">
          <h3 className="text-base font-semibold text-zinc-900">
            No trial requests match your criteria
          </h3>
          <p className="mt-1 text-sm text-zinc-500">
            Try adjusting your search terms or status filters.
          </p>
          <div className="mt-5">
            <button
              type="button"
              onClick={handleResetFilters}
              className="rounded-xl bg-zinc-950 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800"
            >
              Reset filters
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    WhatsApp Number
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Appointment Date & Time
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Trial Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Lead Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Notes
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Last Updated
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right font-medium">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredTrials.map((trial) => {
                  return (
                    <tr key={trial.id} className="transition-colors hover:bg-zinc-50/70">
                      {/* Customer */}
                      <td className="px-5 py-4">
                        <Link
                          href={`/leads/${trial.lead.id}`}
                          className="font-medium text-zinc-900 hover:underline"
                        >
                          {trial.customer.name || "Unnamed customer"}
                        </Link>
                        <p className="mt-0.5 text-xs text-zinc-400">Prospect</p>
                      </td>

                      {/* WhatsApp number */}
                      <td className="whitespace-nowrap px-5 py-4 font-mono text-xs text-zinc-700">
                        {trial.customer.phoneE164}
                      </td>

                      {/* Appointment Date & Time */}
                      <td className="px-5 py-4">
                        <p className="font-medium text-xs text-zinc-900">
                          {formatDateTime(trial.requestedFor)}
                        </p>
                        {trial.status === "RESCHEDULED" && (
                          <span className="mt-1 inline-flex items-center rounded-md bg-violet-50 px-2 py-0.5 text-[10px] font-medium text-violet-700 border border-violet-200/60">
                            Proposed replacement time
                          </span>
                        )}
                      </td>

                      {/* Trial Status */}
                      <td className="whitespace-nowrap px-5 py-4">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            trialStatusBadgeStyles[trial.status]
                          }`}
                        >
                          {trialStatusLabels[trial.status]}
                        </span>
                      </td>

                      {/* Lead Status */}
                      <td className="whitespace-nowrap px-5 py-4">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            leadStatusBadgeStyles[trial.lead.status] || "bg-zinc-100 text-zinc-600"
                          }`}
                        >
                          {trial.lead.status.replaceAll("_", " ")}
                        </span>
                      </td>

                      {/* Notes */}
                      <td className="max-w-[180px] truncate px-5 py-4 text-xs text-zinc-600">
                        {trial.notes || <span className="italic text-zinc-400">None</span>}
                      </td>

                      {/* Last Updated */}
                      <td className="whitespace-nowrap px-5 py-4 text-xs text-zinc-500">
                        {trial.formattedUpdatedAt}
                      </td>

                      {/* Actions */}
                      <td className="whitespace-nowrap px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Contacted */}
                          {trial.status === "PENDING" && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleMarkContacted(trial.id)}
                              className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                            >
                              Contacted
                            </button>
                          )}

                          {/* Confirm */}
                          {trial.status !== "CONFIRMED" &&
                            trial.status !== "COMPLETED" &&
                            trial.status !== "DECLINED" && (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => openDialog(trial, "confirm")}
                                className="rounded-lg bg-zinc-950 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                              >
                                Confirm
                              </button>
                            )}

                          {/* Reschedule */}
                          {trial.status !== "COMPLETED" && trial.status !== "DECLINED" && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => openDialog(trial, "reschedule")}
                              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                            >
                              Reschedule
                            </button>
                          )}

                          {/* Completed */}
                          {trial.status === "CONFIRMED" && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => openDialog(trial, "completed")}
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              Completed
                            </button>
                          )}

                          {/* No-show */}
                          {trial.status === "CONFIRMED" && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => openDialog(trial, "no_show")}
                              className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                            >
                              No-show
                            </button>
                          )}

                          {/* Decline */}
                          {trial.status !== "COMPLETED" &&
                            trial.status !== "DECLINED" &&
                            trial.status !== "NO_SHOW" && (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => openDialog(trial, "decline")}
                                className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50"
                              >
                                Decline
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      {activeDialogType === "confirm" && activeDialogTrial && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-zinc-900">
              Confirm Trial Appointment
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-zinc-600">
              Customer:{" "}
              <strong className="text-zinc-900">
                {activeDialogTrial.customer.name || activeDialogTrial.customer.phoneE164}
              </strong>
              <br />
              Appointment Time:{" "}
              <strong className="text-zinc-900">
                {formatDateTime(activeDialogTrial.requestedFor)}
              </strong>
            </p>

            <form onSubmit={handleConfirmSubmit} className="mt-4 space-y-4">
              <label className="flex items-start gap-2 text-xs text-zinc-700 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={availabilityChecked}
                  onChange={(e) => setAvailabilityChecked(e.target.checked)}
                  className="mt-0.5 rounded border-zinc-300 text-zinc-950 focus:ring-zinc-950"
                />
                <span>
                  I explicitly confirm that trainer/slot availability was verified and the customer
                  agreed to this appointment slot.
                </span>
              </label>

              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  onClick={closeDialog}
                  disabled={isPending}
                  className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending || !availabilityChecked}
                  className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-zinc-800 disabled:opacity-50"
                >
                  {isPending ? "Confirming..." : "Confirm Appointment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reschedule Dialog */}
      {activeDialogType === "reschedule" && activeDialogTrial && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-zinc-900">
              Propose Replacement Appointment Time
            </h3>
            <div className="mt-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 border border-amber-200/60 leading-relaxed">
              <strong>Notice:</strong> Proposing a replacement time records a proposed slot in
              Rescheduled status. It is <em>not automatically a confirmed booking</em>. Staff can
              mark it Confirmed once the customer agrees.
            </div>

            <p className="mt-3 text-xs text-zinc-500">
              Original Requested Time:{" "}
              <strong className="text-zinc-700">
                {formatDateTime(activeDialogTrial.requestedFor)}
              </strong>
            </p>

            <form onSubmit={handleRescheduleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-700">
                  Proposed Date & Time <span className="text-red-500">*</span>
                </label>
                <input
                  type="datetime-local"
                  required
                  value={rescheduleProposedTime}
                  onChange={(e) => setRescheduleProposedTime(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 shadow-xs focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-700">
                  Staff Notes (optional)
                </label>
                <textarea
                  rows={2}
                  value={rescheduleNotes}
                  onChange={(e) => setRescheduleNotes(e.target.value)}
                  placeholder="e.g. Customer requested evening slot instead..."
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 shadow-xs focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  onClick={closeDialog}
                  disabled={isPending}
                  className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending || !rescheduleProposedTime}
                  className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-zinc-800 disabled:opacity-50"
                >
                  {isPending ? "Saving..." : "Propose Replacement Time"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Decline Dialog */}
      {activeDialogType === "decline" && activeDialogTrial && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-zinc-900">Decline Trial Request</h3>
            <p className="mt-1.5 text-xs text-zinc-600">
              Decline the trial request for{" "}
              <strong>{activeDialogTrial.customer.name || activeDialogTrial.customer.phoneE164}</strong>.
            </p>

            <form onSubmit={handleDeclineSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-700">
                  Reason for Declining (optional)
                </label>
                <textarea
                  rows={2}
                  value={declineReason}
                  onChange={(e) => setDeclineReason(e.target.value)}
                  placeholder="e.g. Fully booked for this slot, outside trial hours..."
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 shadow-xs focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  onClick={closeDialog}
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
                  {isPending ? "Declining..." : "Confirm Decline"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Completed Dialog */}
      {activeDialogType === "completed" && activeDialogTrial && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-zinc-900">
              Mark Trial as Completed
            </h3>
            <p className="mt-1.5 text-xs text-zinc-600">
              Record that the customer attended and completed their free trial session. Note that
              this does not automatically alter lead status.
            </p>

            <form onSubmit={handleCompletedSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-700">
                  Session Notes (optional)
                </label>
                <textarea
                  rows={2}
                  value={actionNotes}
                  onChange={(e) => setActionNotes(e.target.value)}
                  placeholder="e.g. Great session with coach, interested in 3-month plan..."
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 shadow-xs focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  onClick={closeDialog}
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
                  {isPending ? "Saving..." : "Record Completed"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* No-Show Dialog */}
      {activeDialogType === "no_show" && activeDialogTrial && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-zinc-900">Record No-show</h3>
            <p className="mt-1.5 text-xs text-zinc-600">
              Record that the customer did not attend the scheduled trial workout. The lead remains
              active and another trial can be scheduled later.
            </p>

            <form onSubmit={handleNoShowSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-700">
                  Staff Notes (optional)
                </label>
                <textarea
                  rows={2}
                  value={actionNotes}
                  onChange={(e) => setActionNotes(e.target.value)}
                  placeholder="e.g. Called customer, phone went unanswered..."
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 shadow-xs focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  onClick={closeDialog}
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
                  {isPending ? "Saving..." : "Record No-show"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
