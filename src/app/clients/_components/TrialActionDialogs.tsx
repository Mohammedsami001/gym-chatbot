"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type TrialDialogType = "confirm" | "reschedule" | "decline" | "completed" | "no_show" | null;

interface TrialActionDialogsProps {
  trialDialogType: TrialDialogType;
  formattedAppointmentDate?: string;
  availabilityChecked: boolean;
  onAvailabilityCheckedChange: (checked: boolean) => void;
  trialProposedTime: string;
  onTrialProposedTimeChange: (value: string) => void;
  trialNotes: string;
  onTrialNotesChange: (value: string) => void;
  isPending: boolean;
  onClose: () => void;
  onConfirmSubmit: (e: React.FormEvent) => void;
  onRescheduleSubmit: (e: React.FormEvent) => void;
  onDeclineSubmit: (e: React.FormEvent) => void;
  onOutcomeSubmit: (e: React.FormEvent, action: "completed" | "no_show") => void;
}

export function TrialActionDialogs({
  trialDialogType,
  formattedAppointmentDate,
  availabilityChecked,
  onAvailabilityCheckedChange,
  trialProposedTime,
  onTrialProposedTimeChange,
  trialNotes,
  onTrialNotesChange,
  isPending,
  onClose,
  onConfirmSubmit,
  onRescheduleSubmit,
  onDeclineSubmit,
  onOutcomeSubmit,
}: TrialActionDialogsProps) {
  return (
    <Dialog open={trialDialogType !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md bg-white">
        {trialDialogType === "confirm" && (
          <form onSubmit={onConfirmSubmit}>
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-zinc-950">
                Confirm Trial Appointment
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-500">
                Verify coach/facility slot availability and customer agreement before confirming.
              </DialogDescription>
            </DialogHeader>

            <div className="py-4 space-y-3">
              <div className="rounded bg-zinc-50 p-3 border border-zinc-200 text-xs">
                <span className="text-zinc-400 block text-[11px]">Appointment Slot:</span>
                <span className="font-semibold text-zinc-950">{formattedAppointmentDate}</span>
              </div>

              <div className="flex items-start gap-2.5 rounded-lg border border-zinc-200 p-3 bg-zinc-50/50">
                <input
                  type="checkbox"
                  id="verifySlot"
                  checked={availabilityChecked}
                  onChange={(e) => onAvailabilityCheckedChange(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-zinc-300 text-zinc-950 focus:ring-zinc-950"
                />
                <Label
                  htmlFor="verifySlot"
                  className="text-xs text-zinc-800 leading-normal cursor-pointer"
                >
                  I confirm that a gym slot/trainer is available and the prospect was contacted and
                  agreed.
                </Label>
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Internal Staff Notes (Optional)</Label>
                <Textarea
                  value={trialNotes}
                  onChange={(e) => onTrialNotesChange(e.target.value)}
                  placeholder="e.g. Assigned to Coach Alex; slot reserved."
                  className="text-xs min-h-[60px]"
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={!availabilityChecked || isPending}
                className="bg-zinc-950 text-white hover:bg-zinc-800 text-xs"
              >
                {isPending ? "Confirming..." : "Confirm Appointment"}
              </Button>
            </DialogFooter>
          </form>
        )}

        {trialDialogType === "reschedule" && (
          <form onSubmit={onRescheduleSubmit}>
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-zinc-950">
                Reschedule Trial Appointment
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-500">
                Select a new proposed date and time in your local time zone.
              </DialogDescription>
            </DialogHeader>

            <div className="py-4 space-y-3">
              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">New Proposed Time</Label>
                <Input
                  type="datetime-local"
                  value={trialProposedTime}
                  onChange={(e) => onTrialProposedTimeChange(e.target.value)}
                  className="text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Reason / Notes</Label>
                <Textarea
                  value={trialNotes}
                  onChange={(e) => onTrialNotesChange(e.target.value)}
                  placeholder="e.g. Client requested evening slot instead."
                  className="text-xs min-h-[60px]"
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={!trialProposedTime || isPending}
                className="bg-zinc-950 text-white hover:bg-zinc-800 text-xs"
              >
                {isPending ? "Rescheduling..." : "Save New Slot"}
              </Button>
            </DialogFooter>
          </form>
        )}

        {trialDialogType === "decline" && (
          <form onSubmit={onDeclineSubmit}>
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-zinc-950">
                Decline Trial Request
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-500">
                Mark this trial request as declined if capacity is unavailable or the prospect
                withdrew.
              </DialogDescription>
            </DialogHeader>

            <div className="py-4 space-y-3">
              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Reason for declining (Optional)</Label>
                <Textarea
                  value={trialNotes}
                  onChange={(e) => onTrialNotesChange(e.target.value)}
                  placeholder="e.g. Fully booked at requested time."
                  className="text-xs min-h-[60px]"
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isPending}
                className="bg-red-600 text-white hover:bg-red-700 text-xs"
              >
                {isPending ? "Declining..." : "Confirm Decline"}
              </Button>
            </DialogFooter>
          </form>
        )}

        {(trialDialogType === "completed" || trialDialogType === "no_show") && (
          <form onSubmit={(e) => onOutcomeSubmit(e, trialDialogType)}>
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-zinc-950">
                {trialDialogType === "completed" ? "Mark Trial Completed" : "Mark Trial No-Show"}
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-500">
                {trialDialogType === "completed"
                  ? "Confirm the prospect attended their session."
                  : "Record that the prospect missed their scheduled appointment."}
              </DialogDescription>
            </DialogHeader>

            <div className="py-4 space-y-3">
              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Staff Notes (Optional)</Label>
                <Textarea
                  value={trialNotes}
                  onChange={(e) => onTrialNotesChange(e.target.value)}
                  placeholder="e.g. Prospect loved the leg press; follow up on annual plan."
                  className="text-xs min-h-[60px]"
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isPending}
                className="bg-zinc-950 text-white hover:bg-zinc-800 text-xs"
              >
                {isPending ? "Saving..." : "Save Outcome"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
