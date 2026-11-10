"use client";

import { X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency } from "@/lib/ui-formatters";
import type { SerializedPlan } from "./types";

interface LeadDetailModalsProps {
  isPending: boolean;
  activePlans: SerializedPlan[];
  isConversionModalOpen: boolean;
  onCloseConversionModal: () => void;
  selectedPlanId: string;
  onSelectedPlanIdChange: (id: string) => void;
  conversionDate: string;
  onConversionDateChange: (date: string) => void;
  conversionNotes: string;
  onConversionNotesChange: (notes: string) => void;
  onConfirmConversion: (e: React.FormEvent) => void;
  isLostModalOpen: boolean;
  onCloseLostModal: () => void;
  lostReason: string;
  onLostReasonChange: (reason: string) => void;
  onConfirmLost: (e: React.FormEvent) => void;
  isReopenModalOpen: boolean;
  onCloseReopenModal: () => void;
  onConfirmReopen: () => void;
}

export function LeadDetailModals({
  isPending,
  activePlans,
  isConversionModalOpen,
  onCloseConversionModal,
  selectedPlanId,
  onSelectedPlanIdChange,
  conversionDate,
  onConversionDateChange,
  conversionNotes,
  onConversionNotesChange,
  onConfirmConversion,
  isLostModalOpen,
  onCloseLostModal,
  lostReason,
  onLostReasonChange,
  onConfirmLost,
  isReopenModalOpen,
  onCloseReopenModal,
  onConfirmReopen,
}: LeadDetailModalsProps) {
  return (
    <>
      {/* Conversion Modal */}
      {isConversionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md border-zinc-200 bg-white shadow-xl">
            <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-zinc-100">
              <CardTitle className="text-sm font-semibold text-zinc-950">
                Record Member Joining
              </CardTitle>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={onCloseConversionModal}
                className="text-zinc-400 hover:text-zinc-950"
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={onConfirmConversion} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="plan-select" className="text-xs text-zinc-700">
                    Membership Plan
                  </Label>
                  <select
                    id="plan-select"
                    required
                    value={selectedPlanId}
                    onChange={(e) => onSelectedPlanIdChange(e.target.value)}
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
                  <Label htmlFor="conv-date" className="text-xs text-zinc-700">
                    Joining Date
                  </Label>
                  <Input
                    id="conv-date"
                    type="date"
                    required
                    value={conversionDate}
                    onChange={(e) => onConversionDateChange(e.target.value)}
                    className="h-8 text-xs border-zinc-200"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="conv-notes" className="text-xs text-zinc-700">
                    Notes (Optional)
                  </Label>
                  <Textarea
                    id="conv-notes"
                    value={conversionNotes}
                    onChange={(e) => onConversionNotesChange(e.target.value)}
                    placeholder="Staff notes, payment reference..."
                    className="text-xs border-zinc-200 min-h-[70px]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onCloseConversionModal}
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
              <CardTitle className="text-sm font-semibold text-zinc-950">
                Mark Lead as Lost
              </CardTitle>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={onCloseLostModal}
                className="text-zinc-400 hover:text-zinc-950"
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={onConfirmLost} className="space-y-4">
                <p className="text-xs text-zinc-500">
                  Moving this lead to Lost will archive them from your active leads view.
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="lost-reason" className="text-xs text-zinc-700">
                    Reason (Optional)
                  </Label>
                  <Input
                    id="lost-reason"
                    value={lostReason}
                    onChange={(e) => onLostReasonChange(e.target.value)}
                    placeholder="Pricing too high, moved away, etc."
                    className="h-8 text-xs border-zinc-200"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onCloseLostModal}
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
                  onClick={onCloseReopenModal}
                  className="text-xs border-zinc-200"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={onConfirmReopen}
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
    </>
  );
}
