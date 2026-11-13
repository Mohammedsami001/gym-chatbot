"use client";

import { useState, useTransition } from "react";
import { Clock, CalendarCheck, CheckCircle2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createFollowUpAction, completeFollowUpAction } from "@/app/leads/[leadId]/actions";
import type { SerializedClient } from "./types";

interface SheetFollowUpSectionProps {
  client: SerializedClient;
  onRefreshClient?: () => void;
}

export function SheetFollowUpSection({ client }: SheetFollowUpSectionProps) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [isCompleteOpen, setIsCompleteOpen] = useState(false);

  const [scheduledDate, setScheduledDate] = useState(
    client.followUpScheduledAt ? client.followUpScheduledAt.slice(0, 16) : ""
  );
  const [scheduleNotes, setScheduleNotes] = useState(client.followUpNotes || "");
  const [completionNotes, setCompletionNotes] = useState("");

  const pendingFollowUp = client.followUps.find((f) => f.status === "PENDING");

  const handleCreateOrSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const scheduledIso = scheduledDate ? new Date(scheduledDate).toISOString() : null;
      const res = await createFollowUpAction(client.id, {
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
  };

  const handleComplete = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await completeFollowUpAction(client.id, {
        followUpId: pendingFollowUp?.id,
        notes: completionNotes,
      });
      if (res.success) {
        setFeedback({ type: "success", message: res.message || "Follow-up marked completed." });
        setIsCompleteOpen(false);
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to complete follow-up." });
      }
    });
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Feedback banner */}
      {feedback && (
        <div
          className={`p-2.5 rounded text-xs flex items-center justify-between ${
            feedback.type === "success"
              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
              : "bg-red-50 text-red-800 border border-red-200"
          }`}
        >
          <span>{feedback.message}</span>
          <button
            onClick={() => setFeedback(null)}
            className="text-xs font-bold hover:underline ml-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Current follow-up status card */}
      <Card className="border-zinc-200 bg-white shadow-2xs">
        <CardHeader className="p-3 pb-2 border-b border-zinc-100 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-semibold text-zinc-950 flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-zinc-400" />
            Current Follow-up Requirement
          </CardTitle>
          <Badge
            variant="outline"
            className={`text-[10px] font-mono ${
              client.followUpRequired
                ? client.followUpStatus === "COMPLETED"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-rose-50 text-rose-700 border-rose-200"
                : "bg-zinc-100 text-zinc-600 border-zinc-200"
            }`}
          >
            {client.followUpRequired
              ? client.followUpStatus === "COMPLETED"
                ? "Completed"
                : "Action Due"
              : "Not Required"}
          </Badge>
        </CardHeader>
        <CardContent className="p-3 space-y-2">
          {client.followUpScheduledAt && (
            <div className="flex items-center gap-2 text-zinc-700">
              <CalendarCheck className="h-4 w-4 text-blue-600 shrink-0" />
              <div>
                <span className="text-[10px] text-zinc-400 block">Scheduled At:</span>
                <span className="font-semibold">
                  {client.followUpScheduledAt.slice(0, 16).replace("T", " ")}
                </span>
              </div>
            </div>
          )}

          {client.followUpNotes && (
            <div className="rounded bg-zinc-50 p-2 text-zinc-600 border border-zinc-100">
              <span className="text-[10px] text-zinc-400 block font-medium">Notes:</span>
              <p className="mt-0.5">{client.followUpNotes}</p>
            </div>
          )}

          {/* Action triggers */}
          <div className="pt-2 flex flex-wrap gap-2">
            {!isScheduleOpen && !isCompleteOpen && (
              <>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => setIsScheduleOpen(true)}
                  disabled={isPending}
                  className="h-7 text-xs border-zinc-200 cursor-pointer inline-flex items-center gap-1"
                >
                  <Plus className="h-3 w-3" />
                  {client.followUpScheduledAt ? "Reschedule Follow-up" : "Schedule Follow-up"}
                </Button>

                {client.followUpRequired && client.followUpStatus !== "COMPLETED" && (
                  <Button
                    size="xs"
                    onClick={() => setIsCompleteOpen(true)}
                    disabled={isPending}
                    className="h-7 text-xs bg-zinc-950 text-white hover:bg-zinc-800 cursor-pointer inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    Complete Follow-up
                  </Button>
                )}
              </>
            )}
          </div>

          {/* Schedule form */}
          {isScheduleOpen && (
            <form
              onSubmit={handleCreateOrSchedule}
              className="pt-2 border-t border-zinc-100 space-y-2.5"
            >
              <span className="font-semibold text-zinc-900 block text-[11px]">
                {client.followUpScheduledAt ? "Reschedule Follow-up" : "Schedule New Follow-up"}
              </span>
              <div>
                <label className="text-[10px] font-medium text-zinc-500 block mb-1">
                  Target Date &amp; Time
                </label>
                <Input
                  type="datetime-local"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="h-8 text-xs bg-white border-zinc-200"
                />
              </div>
              <div>
                <label className="text-[10px] font-medium text-zinc-500 block mb-1">
                  Follow-up Notes / Objectives
                </label>
                <Textarea
                  placeholder="e.g. Call regarding free trial scheduling or membership questions..."
                  value={scheduleNotes}
                  onChange={(e) => setScheduleNotes(e.target.value)}
                  className="text-xs bg-white border-zinc-200 min-h-[60px]"
                />
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="submit"
                  size="xs"
                  disabled={isPending}
                  className="h-7 text-xs bg-zinc-950 text-white hover:bg-zinc-800 cursor-pointer"
                >
                  {isPending ? "Saving..." : "Save Schedule"}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => setIsScheduleOpen(false)}
                  className="h-7 text-xs text-zinc-500 hover:text-zinc-800 cursor-pointer"
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {/* Complete form */}
          {isCompleteOpen && (
            <form onSubmit={handleComplete} className="pt-2 border-t border-zinc-100 space-y-2.5">
              <span className="font-semibold text-zinc-900 block text-[11px]">
                Mark Follow-up as Completed
              </span>
              <div>
                <label className="text-[10px] font-medium text-zinc-500 block mb-1">
                  Outcome &amp; Resolution Notes
                </label>
                <Textarea
                  placeholder="e.g. Spoke on WhatsApp, customer scheduled trial for tomorrow..."
                  value={completionNotes}
                  onChange={(e) => setCompletionNotes(e.target.value)}
                  className="text-xs bg-white border-zinc-200 min-h-[60px]"
                />
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="submit"
                  size="xs"
                  disabled={isPending}
                  className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                >
                  {isPending ? "Completing..." : "Confirm Completed"}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => setIsCompleteOpen(false)}
                  className="h-7 text-xs text-zinc-500 hover:text-zinc-800 cursor-pointer"
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Follow-up history log */}
      <div className="space-y-2">
        <span className="font-semibold uppercase tracking-wider text-[11px] text-zinc-500 block">
          Follow-up History ({client.followUps.length})
        </span>

        {client.followUps.length === 0 ? (
          <p className="text-zinc-400 italic">No past follow-up records for this client.</p>
        ) : (
          <div className="space-y-2">
            {client.followUps.map((fu) => (
              <div
                key={fu.id}
                className="rounded border border-zinc-200 bg-white p-2.5 space-y-1 text-xs"
              >
                <div className="flex items-center justify-between">
                  <Badge
                    variant="outline"
                    className={`text-[9px] font-mono px-1 py-0 ${
                      fu.status === "COMPLETED"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-blue-50 text-blue-700 border-blue-200"
                    }`}
                  >
                    {fu.status}
                  </Badge>
                  <span className="text-[10px] font-mono text-zinc-400">
                    {fu.formattedScheduledAt || fu.createdAt.slice(0, 10)}
                  </span>
                </div>
                {fu.notes && (
                  <p className="text-zinc-700 text-[11px]">
                    <span className="text-zinc-400 font-medium">Notes:</span> {fu.notes}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
