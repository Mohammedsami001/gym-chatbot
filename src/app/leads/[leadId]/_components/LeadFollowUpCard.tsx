"use client";

import { useState, useTransition } from "react";
import { Clock, CalendarCheck, CheckCircle2, Plus, Edit2, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime as formatDate } from "@/lib/ui-formatters";
import { createFollowUpAction, completeFollowUpAction, updateFollowUpAction } from "../actions";
import type { SerializedLeadDetail } from "./types";

export function LeadFollowUpCard({ lead }: { lead: SerializedLeadDetail }) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Form states
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [isCompleteOpen, setIsCompleteOpen] = useState(false);
  const [isEditingNotes, setIsEditingNotes] = useState(false);

  // Input states
  const [scheduledDate, setScheduledDate] = useState(
    lead.followUpScheduledAt ? lead.followUpScheduledAt.slice(0, 16) : ""
  );
  const [scheduleNotes, setScheduleNotes] = useState(lead.followUpNotes || "");
  const [completionNotes, setCompletionNotes] = useState("");
  const [editNotes, setEditNotes] = useState(lead.followUpNotes || "");

  const pendingFollowUp = lead.followUps.find((f) => f.status === "PENDING");

  function handleCreateOrSchedule(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const scheduledIso = scheduledDate ? new Date(scheduledDate).toISOString() : null;
      const res = await createFollowUpAction(lead.id, {
        scheduledAt: scheduledIso,
        notes: scheduleNotes,
      });
      if (res.success) {
        setFeedback({ type: "success", message: res.message || "Follow-up scheduled." });
        setIsScheduleOpen(false);
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to schedule follow-up." });
      }
    });
  }

  function handleComplete(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await completeFollowUpAction(lead.id, {
        followUpId: pendingFollowUp?.id,
        notes: completionNotes,
      });
      if (res.success) {
        setFeedback({ type: "success", message: res.message || "Follow-up marked completed." });
        setIsCompleteOpen(false);
        setCompletionNotes("");
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to complete follow-up." });
      }
    });
  }

  function handleSaveEditedNotes(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingFollowUp) return;
    startTransition(async () => {
      const res = await updateFollowUpAction(lead.id, pendingFollowUp.id, {
        notes: editNotes,
      });
      if (res.success) {
        setFeedback({ type: "success", message: res.message || "Follow-up updated." });
        setIsEditingNotes(false);
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to update follow-up." });
      }
    });
  }

  return (
    <Card className="border-zinc-200 bg-white shadow-none md:col-span-2">
      <CardHeader className="pb-3 border-b border-zinc-100 flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-semibold text-zinc-950 flex items-center gap-2">
          <Clock className="h-4 w-4 text-zinc-400" />
          Follow-up Management &amp; Scheduling
        </CardTitle>
        <div className="flex items-center gap-2">
          {!isScheduleOpen && !isCompleteOpen && !isEditingNotes && (
            <>
              {lead.followUpRequired || pendingFollowUp ? (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => setIsCompleteOpen(true)}
                  disabled={isPending}
                  className="h-7 text-xs border-zinc-200 bg-zinc-950 text-white hover:bg-zinc-800 hover:text-white"
                >
                  <CheckCircle2 className="h-3 w-3 mr-1" />
                  Mark Completed
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="xs"
                onClick={() => setIsScheduleOpen(true)}
                disabled={isPending}
                className="h-7 text-xs border-zinc-200"
              >
                <Plus className="h-3 w-3 mr-1" />
                Schedule Follow-up
              </Button>
            </>
          )}
        </div>
      </CardHeader>

      <CardContent className="pt-4 space-y-4 text-xs">
        {feedback && (
          <div
            className={`rounded-md p-2.5 text-xs flex items-center justify-between ${
              feedback.type === "success"
                ? "bg-zinc-100 text-zinc-900 border border-zinc-300"
                : "bg-red-50 text-red-900 border border-red-200"
            }`}
          >
            <span>{feedback.message}</span>
            <button onClick={() => setFeedback(null)} className="text-zinc-500 hover:text-zinc-800">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Current Follow-up Banner */}
        {lead.followUpRequired || pendingFollowUp ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="flex h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                  <span className="font-semibold text-amber-900 text-xs uppercase tracking-wide">
                    Follow-up Required
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[10px] font-mono border-amber-300 bg-amber-100/50 text-amber-900"
                  >
                    {lead.followUpStatus || pendingFollowUp?.status || "PENDING"}
                  </Badge>
                  {pendingFollowUp?.isAutomatic && (
                    <Badge
                      variant="outline"
                      className="text-[9px] font-mono border-amber-200 bg-white text-amber-800"
                    >
                      Automatic (Abandonment)
                    </Badge>
                  )}
                </div>

                {lead.followUpScheduledAt && (
                  <p className="text-zinc-700 font-medium">
                    Scheduled:{" "}
                    <span className="font-mono text-zinc-950">
                      {formatDate(lead.followUpScheduledAt)}
                    </span>
                  </p>
                )}

                {lead.followUpNotes && !isEditingNotes && (
                  <p className="text-zinc-600 mt-1">
                    <span className="font-semibold text-zinc-800">Notes:</span> &ldquo;
                    {lead.followUpNotes}&rdquo;
                  </p>
                )}
              </div>

              {!isEditingNotes && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setEditNotes(lead.followUpNotes || "");
                    setIsEditingNotes(true);
                  }}
                  disabled={isPending}
                  className="h-6 text-xs text-amber-900 hover:bg-amber-100"
                >
                  <Edit2 className="h-3 w-3 mr-1" />
                  Edit Notes
                </Button>
              )}
            </div>

            {/* Inline Note Editing */}
            {isEditingNotes && (
              <form
                onSubmit={handleSaveEditedNotes}
                className="mt-3 pt-3 border-t border-amber-200/60 space-y-2"
              >
                <Textarea
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Update follow-up notes..."
                  className="text-xs bg-white border-amber-300 focus-visible:ring-amber-500"
                  rows={2}
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setIsEditingNotes(false)}
                    disabled={isPending}
                    className="h-7 text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="xs"
                    disabled={isPending}
                    className="h-7 text-xs bg-amber-900 hover:bg-amber-950 text-white"
                  >
                    Save Notes
                  </Button>
                </div>
              </form>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-zinc-200 bg-zinc-50/50 p-3 flex items-center justify-between text-zinc-600">
            <div className="flex items-center gap-2">
              <CalendarCheck className="h-4 w-4 text-zinc-400" />
              <span>No pending follow-up required for this lead.</span>
            </div>
            <span className="text-[11px] font-mono text-zinc-400">Up to date</span>
          </div>
        )}

        {/* Schedule Follow-up Form */}
        {isScheduleOpen && (
          <form
            onSubmit={handleCreateOrSchedule}
            className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-zinc-950 text-xs">Schedule Next Follow-up</h4>
              <button
                type="button"
                onClick={() => setIsScheduleOpen(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-2">
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                  Scheduled Date &amp; Time
                </label>
                <Input
                  type="datetime-local"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                  Staff Notes / Discussion Agenda
                </label>
                <Textarea
                  value={scheduleNotes}
                  onChange={(e) => setScheduleNotes(e.target.value)}
                  placeholder="e.g. Call regarding free trial timing or membership offer..."
                  className="text-xs bg-white"
                  rows={2}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setIsScheduleOpen(false)}
                disabled={isPending}
                className="h-7 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="xs"
                disabled={isPending}
                className="h-7 text-xs bg-zinc-950 hover:bg-zinc-800 text-white"
              >
                Save Follow-up
              </Button>
            </div>
          </form>
        )}

        {/* Complete Follow-up Form */}
        {isCompleteOpen && (
          <form
            onSubmit={handleComplete}
            className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-zinc-950 text-xs">Mark Follow-up as Completed</h4>
              <button
                type="button"
                onClick={() => setIsCompleteOpen(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                Completion Notes / Call Outcome
              </label>
              <Textarea
                value={completionNotes}
                onChange={(e) => setCompletionNotes(e.target.value)}
                placeholder="e.g. Spoke on call, interested in visiting next Monday."
                className="text-xs bg-white"
                rows={2}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setIsCompleteOpen(false)}
                disabled={isPending}
                className="h-7 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="xs"
                disabled={isPending}
                className="h-7 text-xs bg-zinc-950 hover:bg-zinc-800 text-white"
              >
                Confirm Completed
              </Button>
            </div>
          </form>
        )}

        {/* History List */}
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block mb-2">
            Follow-up History ({lead.followUps.length})
          </span>
          {lead.followUps.length === 0 ? (
            <p className="text-zinc-400 italic text-xs">
              No follow-ups recorded yet for this lead.
            </p>
          ) : (
            <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white overflow-hidden">
              {lead.followUps.map((f) => (
                <div key={f.id} className="p-3 text-xs flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant="outline"
                        className={`text-[9px] font-mono ${
                          f.status === "COMPLETED"
                            ? "bg-zinc-100 text-zinc-900 border-zinc-300"
                            : f.status === "PENDING"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-zinc-50 text-zinc-500 border-zinc-200"
                        }`}
                      >
                        {f.status}
                      </Badge>
                      <span className="text-[10px] text-zinc-400 font-mono">
                        Created {formatDate(f.createdAt)}
                      </span>
                      {f.isAutomatic && (
                        <span className="text-[9px] text-zinc-400">· System generated</span>
                      )}
                    </div>
                    {f.scheduledAt && (
                      <p className="text-zinc-600">
                        Scheduled for:{" "}
                        <span className="font-mono text-zinc-900">{formatDate(f.scheduledAt)}</span>
                      </p>
                    )}
                    {f.notes && <p className="text-zinc-800">Notes: &ldquo;{f.notes}&rdquo;</p>}
                    {f.completedAt && (
                      <p className="text-[10px] text-zinc-500 font-mono">
                        Completed at: {formatDate(f.completedAt)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
