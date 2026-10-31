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
import { Search, X, CalendarCheck2, ArrowUpRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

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

  // Form Fields
  const [availabilityChecked, setAvailabilityChecked] = useState(false);
  const [dialogNotes, setDialogNotes] = useState("");
  const [dialogProposedTime, setDialogProposedTime] = useState("");

  const searchInputId = useId();
  const statusSelectId = useId();
  const sortSelectId = useId();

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

  const hasActiveFilters = searchQuery.trim().length > 0 || selectedStatus !== "ALL";

  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedStatus("ALL");
    setSortBy("requested_asc");
  };

  const closeDialog = () => {
    setActiveDialogTrial(null);
    setActiveDialogType(null);
    setDialogNotes("");
    setDialogProposedTime("");
    setAvailabilityChecked(false);
  };

  const openDialog = (
    trial: SerializedTrialRequest,
    type: "confirm" | "reschedule" | "decline" | "completed" | "no_show"
  ) => {
    setActiveDialogTrial(trial);
    setActiveDialogType(type);
    setDialogNotes("");
    setAvailabilityChecked(false);
    if (type === "reschedule") {
      try {
        const current = new Date(trial.requestedFor);
        const tomorrow = new Date(current.getTime() + 24 * 60 * 60 * 1000);
        const isoLocal = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16);
        setDialogProposedTime(isoLocal);
      } catch {
        setDialogProposedTime("");
      }
    }
  };

  const handleContacted = (trialId: string) => {
    startTransition(async () => {
      const res = await markTrialContactedAction(trialId);
      if (res.success) {
        setFeedback({ type: "success", message: res.message || "Marked as contacted." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to update." });
      }
    });
  };

  const handleConfirmSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDialogTrial) return;
    if (!availabilityChecked) {
      setFeedback({ type: "error", message: "You must confirm availability and customer agreement." });
      return;
    }
    startTransition(async () => {
      const res = await confirmTrialAction(activeDialogTrial.id, availabilityChecked, dialogNotes);
      if (res.success) {
        closeDialog();
        setFeedback({ type: "success", message: res.message || "Trial confirmed." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to confirm." });
      }
    });
  };

  const handleRescheduleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDialogTrial || !dialogProposedTime) return;
    startTransition(async () => {
      const res = await rescheduleTrialAction(activeDialogTrial.id, dialogProposedTime, dialogNotes);
      if (res.success) {
        closeDialog();
        setFeedback({ type: "success", message: res.message || "Trial rescheduled." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to reschedule." });
      }
    });
  };

  const handleDeclineSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDialogTrial) return;
    startTransition(async () => {
      const res = await declineTrialAction(activeDialogTrial.id, dialogNotes);
      if (res.success) {
        closeDialog();
        setFeedback({ type: "success", message: res.message || "Trial declined." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to decline." });
      }
    });
  };

  const handleCompletedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDialogTrial) return;
    startTransition(async () => {
      const res = await markTrialCompletedAction(activeDialogTrial.id, dialogNotes);
      if (res.success) {
        closeDialog();
        setFeedback({ type: "success", message: res.message || "Marked completed." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to update." });
      }
    });
  };

  const handleNoShowSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDialogTrial) return;
    startTransition(async () => {
      const res = await markTrialNoShowAction(activeDialogTrial.id, dialogNotes);
      if (res.success) {
        closeDialog();
        setFeedback({ type: "success", message: res.message || "Marked no-show." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to update." });
      }
    });
  };

  return (
    <div className="space-y-3.5">
      {/* Feedback banner */}
      {feedback && (
        <div className="flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-900">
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

      {/* Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
          <Input
            id={searchInputId}
            type="search"
            placeholder="Search by customer name or number..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 h-8 text-xs bg-white border-zinc-200 focus-visible:ring-zinc-950"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-950"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label htmlFor={statusSelectId} className="text-xs text-zinc-500 font-medium">
              Status:
            </label>
            <select
              id={statusSelectId}
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="h-8 rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-800 focus:outline-none"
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

          <div className="flex items-center gap-1.5">
            <label htmlFor={sortSelectId} className="text-xs text-zinc-500 font-medium">
              Sort:
            </label>
            <select
              id={sortSelectId}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="h-8 rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-800 focus:outline-none"
            >
              <option value="requested_asc">Earliest first</option>
              <option value="requested_desc">Latest first</option>
              <option value="updated_desc">Recently updated</option>
            </select>
          </div>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={handleResetFilters}
              className="h-8 text-xs border-zinc-200 hover:bg-zinc-100"
            >
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* Counter */}
      <div className="text-xs text-zinc-500 px-0.5">
        Showing <span className="font-medium text-zinc-950">{filteredTrials.length}</span> of{" "}
        <span className="font-medium text-zinc-950">{trials.length}</span> requests
      </div>

      {/* Table Container or Empty States */}
      {trials.length === 0 ? (
        <Card className="border-zinc-200 bg-white shadow-none p-12 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-100 text-zinc-500">
            <CalendarCheck2 className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-zinc-950">No trial requests yet</h3>
          <p className="mt-1 text-xs text-zinc-500">
            Bookings from prospective members on WhatsApp will appear here automatically.
          </p>
        </Card>
      ) : filteredTrials.length === 0 ? (
        <Card className="border-zinc-200 bg-white shadow-none p-12 text-center">
          <h3 className="text-sm font-semibold text-zinc-950">No trial requests match filters</h3>
          <p className="mt-1 text-xs text-zinc-500">Try adjusting your search query or status filters.</p>
          <Button
            type="button"
            size="sm"
            onClick={handleResetFilters}
            className="mt-4 bg-zinc-950 text-white"
          >
            Reset filters
          </Button>
        </Card>
      ) : (
        <Card className="border-zinc-200 bg-white shadow-none overflow-hidden">
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="border-zinc-100 bg-zinc-50/50 hover:bg-transparent">
                  <TableHead className="text-xs font-medium text-zinc-500 h-9">Customer</TableHead>
                  <TableHead className="text-xs font-medium text-zinc-500 h-9">WhatsApp</TableHead>
                  <TableHead className="text-xs font-medium text-zinc-500 h-9">Appointment Time</TableHead>
                  <TableHead className="text-xs font-medium text-zinc-500 h-9">Status</TableHead>
                  <TableHead className="text-xs font-medium text-zinc-500 h-9">Notes</TableHead>
                  <TableHead className="text-xs font-medium text-zinc-500 h-9 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredTrials.map((trial) => {
                  return (
                    <TableRow key={trial.id} className="border-zinc-100 hover:bg-zinc-50/50">
                      <TableCell className="py-2.5">
                        <Link
                          href={`/leads/${trial.lead.id}`}
                          className="font-medium text-xs text-zinc-950 hover:underline"
                        >
                          {trial.customer.name || "Unnamed Customer"}
                        </Link>
                        <p className="text-[11px] text-zinc-400">Prospect</p>
                      </TableCell>

                      <TableCell className="py-2.5 font-mono text-xs text-zinc-600 whitespace-nowrap">
                        {trial.customer.phoneE164}
                      </TableCell>

                      <TableCell className="py-2.5 whitespace-nowrap">
                        <p className="text-xs font-medium text-zinc-900">{trial.formattedRequestedFor}</p>
                        {trial.latestReschedule && (
                          <p className="text-[10px] text-zinc-500">
                            Proposal: {trial.latestReschedule.formattedProposedTime}
                          </p>
                        )}
                      </TableCell>

                      <TableCell className="py-2.5 whitespace-nowrap">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-mono px-1.5 py-0 ${
                            trial.status === "PENDING"
                              ? "bg-zinc-950 text-white border-zinc-950"
                              : "border-zinc-200 text-zinc-700"
                          }`}
                        >
                          {trialStatusLabels[trial.status]}
                        </Badge>
                      </TableCell>

                      <TableCell className="py-2.5 text-xs text-zinc-600 max-w-[160px] truncate">
                        {trial.notes || <span className="text-zinc-400 italic text-[11px]">None</span>}
                      </TableCell>

                      <TableCell className="py-2.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Contacted */}
                          {trial.status === "PENDING" && (
                            <Button
                              variant="outline"
                              size="xs"
                              disabled={isPending}
                              onClick={() => handleContacted(trial.id)}
                              className="h-6 text-[11px] border-zinc-200"
                            >
                              Contacted
                            </Button>
                          )}

                          {/* Confirm */}
                          {(trial.status === "PENDING" ||
                            trial.status === "CONTACTED" ||
                            trial.status === "RESCHEDULED") && (
                            <Button
                              size="xs"
                              disabled={isPending}
                              onClick={() => openDialog(trial, "confirm")}
                              className="h-6 text-[11px] bg-zinc-950 text-white hover:bg-zinc-800"
                            >
                              Confirm
                            </Button>
                          )}

                          {/* Reschedule */}
                          {trial.status !== "COMPLETED" &&
                            trial.status !== "DECLINED" &&
                            trial.status !== "NO_SHOW" && (
                            <Button
                              variant="outline"
                              size="xs"
                              disabled={isPending}
                              onClick={() => openDialog(trial, "reschedule")}
                              className="h-6 text-[11px] border-zinc-200"
                            >
                              Reschedule
                            </Button>
                          )}

                          {/* Completed */}
                          {trial.status === "CONFIRMED" && (
                            <Button
                              size="xs"
                              disabled={isPending}
                              onClick={() => openDialog(trial, "completed")}
                              className="h-6 text-[11px] bg-zinc-950 text-white hover:bg-zinc-800"
                            >
                              Completed
                            </Button>
                          )}

                          {/* No-show */}
                          {trial.status === "CONFIRMED" && (
                            <Button
                              variant="outline"
                              size="xs"
                              disabled={isPending}
                              onClick={() => openDialog(trial, "no_show")}
                              className="h-6 text-[11px] border-zinc-200"
                            >
                              No-Show
                            </Button>
                          )}

                          {/* Decline */}
                          {trial.status !== "COMPLETED" &&
                            trial.status !== "DECLINED" &&
                            trial.status !== "NO_SHOW" && (
                            <Button
                              variant="outline"
                              size="xs"
                              disabled={isPending}
                              onClick={() => openDialog(trial, "decline")}
                              className="h-6 text-[11px] border-zinc-200 text-zinc-500 hover:text-zinc-950"
                            >
                              Decline
                            </Button>
                          )}

                          <Button asChild variant="ghost" size="xs" className="h-6 text-[11px]">
                            <Link href={`/leads/${trial.lead.id}`}>
                              <span>Lead</span>
                              <ArrowUpRight className="h-3 w-3 ml-0.5" />
                            </Link>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Confirmation Modal */}
      {activeDialogType === "confirm" && activeDialogTrial && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md border-zinc-200 bg-white shadow-xl">
            <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-zinc-100">
              <CardTitle className="text-sm font-semibold text-zinc-950">Confirm Free Trial</CardTitle>
              <Button variant="ghost" size="icon-xs" onClick={closeDialog} className="text-zinc-400 hover:text-zinc-950">
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleConfirmSubmit} className="space-y-4">
                <p className="text-xs text-zinc-600">
                  Confirm workout appointment for <strong>{activeDialogTrial.customer.name || "Customer"}</strong> on{" "}
                  <strong>{activeDialogTrial.formattedRequestedFor}</strong>.
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="dialog-notes" className="text-xs text-zinc-700">Staff Notes (Optional)</Label>
                  <Textarea
                    id="dialog-notes"
                    value={dialogNotes}
                    onChange={(e) => setDialogNotes(e.target.value)}
                    placeholder="E.g., Coach assigned, lock assigned..."
                    className="text-xs border-zinc-200 min-h-[70px]"
                  />
                </div>
                <div className="flex items-start gap-2 pt-1">
                  <input
                    id="confirm-availability"
                    type="checkbox"
                    required
                    checked={availabilityChecked}
                    onChange={(e) => setAvailabilityChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-zinc-300 text-zinc-950 focus:ring-zinc-950"
                  />
                  <Label
                    htmlFor="confirm-availability"
                    className="text-xs text-zinc-700 leading-normal font-normal cursor-pointer"
                  >
                    I confirm trainer and slot availability are verified, and the customer has agreed to this appointment.
                  </Label>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" size="sm" onClick={closeDialog} className="text-xs border-zinc-200">
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isPending || !availabilityChecked}
                    className="text-xs bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-40"
                  >
                    Confirm Appointment
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Reschedule Modal */}
      {activeDialogType === "reschedule" && activeDialogTrial && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md border-zinc-200 bg-white shadow-xl">
            <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-zinc-100">
              <CardTitle className="text-sm font-semibold text-zinc-950">Reschedule Appointment</CardTitle>
              <Button variant="ghost" size="icon-xs" onClick={closeDialog} className="text-zinc-400 hover:text-zinc-950">
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleRescheduleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="reschedule-time" className="text-xs text-zinc-700">New Proposed Date & Time</Label>
                  <Input
                    id="reschedule-time"
                    type="datetime-local"
                    required
                    value={dialogProposedTime}
                    onChange={(e) => setDialogProposedTime(e.target.value)}
                    className="h-8 text-xs border-zinc-200"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reschedule-notes" className="text-xs text-zinc-700">Reason / Notes</Label>
                  <Textarea
                    id="reschedule-notes"
                    value={dialogNotes}
                    onChange={(e) => setDialogNotes(e.target.value)}
                    placeholder="Customer requested evening slot..."
                    className="text-xs border-zinc-200 min-h-[70px]"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" size="sm" onClick={closeDialog} className="text-xs border-zinc-200">
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={isPending} className="text-xs bg-zinc-950 text-white hover:bg-zinc-800">
                    Propose Reschedule
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Decline Modal */}
      {activeDialogType === "decline" && activeDialogTrial && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
          <Card className="w-full max-w-sm border-zinc-200 bg-white shadow-xl">
            <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-zinc-100">
              <CardTitle className="text-sm font-semibold text-zinc-950">Decline Trial Request</CardTitle>
              <Button variant="ghost" size="icon-xs" onClick={closeDialog} className="text-zinc-400 hover:text-zinc-950">
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleDeclineSubmit} className="space-y-4">
                <p className="text-xs text-zinc-600">
                  Are you sure you want to decline the trial for <strong>{activeDialogTrial.customer.name || "Customer"}</strong>?
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="decline-notes" className="text-xs text-zinc-700">Reason (Optional)</Label>
                  <Textarea
                    id="decline-notes"
                    value={dialogNotes}
                    onChange={(e) => setDialogNotes(e.target.value)}
                    placeholder="E.g., Slot capacity reached, unavailable..."
                    className="text-xs border-zinc-200 min-h-[70px]"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" size="sm" onClick={closeDialog} className="text-xs border-zinc-200">
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={isPending} className="text-xs bg-zinc-950 text-white hover:bg-zinc-800">
                    Decline Trial
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Completed Modal */}
      {activeDialogType === "completed" && activeDialogTrial && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
          <Card className="w-full max-w-sm border-zinc-200 bg-white shadow-xl">
            <CardHeader className="pb-3 border-b border-zinc-100">
              <CardTitle className="text-sm font-semibold text-zinc-950">Mark Trial as Completed</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleCompletedSubmit} className="space-y-4">
                <p className="text-xs text-zinc-600">
                  Did <strong>{activeDialogTrial.customer.name || "Customer"}</strong> attend and complete their trial session?
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" size="sm" onClick={closeDialog} className="text-xs border-zinc-200">
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={isPending} className="text-xs bg-zinc-950 text-white hover:bg-zinc-800">
                    Mark Completed
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* No Show Modal */}
      {activeDialogType === "no_show" && activeDialogTrial && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
          <Card className="w-full max-w-sm border-zinc-200 bg-white shadow-xl">
            <CardHeader className="pb-3 border-b border-zinc-100">
              <CardTitle className="text-sm font-semibold text-zinc-950">Mark Trial as No-Show</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleNoShowSubmit} className="space-y-4">
                <p className="text-xs text-zinc-600">
                  Mark that <strong>{activeDialogTrial.customer.name || "Customer"}</strong> did not show up.
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" size="sm" onClick={closeDialog} className="text-xs border-zinc-200">
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={isPending} className="text-xs bg-zinc-950 text-white hover:bg-zinc-800">
                    Mark No-Show
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
