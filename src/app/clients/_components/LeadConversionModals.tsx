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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { SerializedPlan } from "./types";

interface LeadConversionModalsProps {
  activePlans: SerializedPlan[];
  isPending: boolean;
  isLostModalOpen: boolean;
  onLostModalOpenChange: (open: boolean) => void;
  lostReason: string;
  onLostReasonChange: (value: string) => void;
  onConfirmLostSubmit: (e: React.FormEvent) => void;
  isConversionModalOpen: boolean;
  onConversionModalOpenChange: (open: boolean) => void;
  selectedPlanId: string;
  onSelectedPlanIdChange: (value: string) => void;
  conversionDate: string;
  onConversionDateChange: (value: string) => void;
  conversionNotes: string;
  onConversionNotesChange: (value: string) => void;
  onConfirmConversionSubmit: (e: React.FormEvent) => void;
}

export function LeadConversionModals({
  activePlans,
  isPending,
  isLostModalOpen,
  onLostModalOpenChange,
  lostReason,
  onLostReasonChange,
  onConfirmLostSubmit,
  isConversionModalOpen,
  onConversionModalOpenChange,
  selectedPlanId,
  onSelectedPlanIdChange,
  conversionDate,
  onConversionDateChange,
  conversionNotes,
  onConversionNotesChange,
  onConfirmConversionSubmit,
}: LeadConversionModalsProps) {
  return (
    <>
      {/* Lost Reason Dialog */}
      <Dialog open={isLostModalOpen} onOpenChange={onLostModalOpenChange}>
        <DialogContent className="sm:max-w-md bg-white">
          <form onSubmit={onConfirmLostSubmit}>
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-zinc-950">
                Mark Lead as Lost
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-500">
                Record the reason why this customer decided not to join.
              </DialogDescription>
            </DialogHeader>

            <div className="py-4 space-y-3">
              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Lost Reason</Label>
                <Input
                  value={lostReason}
                  onChange={(e) => onLostReasonChange(e.target.value)}
                  placeholder="e.g. Joined another gym; too far; budget constraints."
                  className="text-xs"
                  required
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onLostModalOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={!lostReason.trim() || isPending}
                className="bg-red-600 text-white hover:bg-red-700 text-xs"
              >
                {isPending ? "Saving..." : "Mark as Lost"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Conversion Dialog */}
      <Dialog open={isConversionModalOpen} onOpenChange={onConversionModalOpenChange}>
        <DialogContent className="sm:max-w-md bg-white">
          <form onSubmit={onConfirmConversionSubmit}>
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-zinc-950">
                Record Member Joining
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-500">
                Link this enquiry to an active membership plan and record the joining date.
              </DialogDescription>
            </DialogHeader>

            <div className="py-4 space-y-3">
              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Purchased Membership Plan</Label>
                <Select value={selectedPlanId} onValueChange={onSelectedPlanIdChange} required>
                  <SelectTrigger className="text-xs">
                    <SelectValue placeholder="Select plan..." />
                  </SelectTrigger>
                  <SelectContent>
                    {activePlans.map((plan) => (
                      <SelectItem key={plan.id} value={plan.id} className="text-xs">
                        {plan.name} — {plan.currency} {plan.price} ({plan.durationLabel})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Joining Date</Label>
                <Input
                  type="date"
                  value={conversionDate}
                  onChange={(e) => onConversionDateChange(e.target.value)}
                  className="text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Notes (Optional)</Label>
                <Textarea
                  value={conversionNotes}
                  onChange={(e) => onConversionNotesChange(e.target.value)}
                  placeholder="e.g. Paid via UPI; signed 6-month contract."
                  className="text-xs min-h-[60px]"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onConversionModalOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={!selectedPlanId || !conversionDate || isPending}
                className="bg-zinc-950 text-white hover:bg-zinc-800 text-xs"
              >
                {isPending ? "Recording..." : "Save Member Joining"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
