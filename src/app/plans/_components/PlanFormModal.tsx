"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { PlanFormState } from "./types";

interface PlanFormModalProps {
  mode: "create" | "edit";
  editingPlanName?: string;
  formState: PlanFormState;
  formErrors: Record<string, string>;
  isPending: boolean;
  onChange: (nextState: PlanFormState) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function PlanFormModal({
  mode,
  editingPlanName,
  formState,
  formErrors,
  isPending,
  onChange,
  onClose,
  onSubmit,
}: PlanFormModalProps) {
  const isCreate = mode === "create";
  const checkboxId = isCreate ? "create-plan-active" : "edit-plan-active";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
      <Card className="w-full max-w-lg max-h-[90vh] overflow-y-auto border-zinc-200 bg-white shadow-xl">
        <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-zinc-100">
          <div>
            <CardTitle className="text-sm font-semibold text-zinc-950">
              {isCreate ? "Create Membership Plan" : `Edit Plan: ${editingPlanName ?? ""}`}
            </CardTitle>
            <p className="text-xs text-zinc-500 mt-0.5">
              {isCreate
                ? "Configure package pricing, validity, facilities, and trial offers."
                : "Modifying will increment the plan version for audit integrity."}
            </p>
          </div>
          <Button variant="ghost" size="icon-xs" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </CardHeader>
        <CardContent className="pt-4">
          <form onSubmit={onSubmit} className="space-y-3.5">
            <div className="space-y-1">
              <Label className="text-xs text-zinc-700">Plan Name *</Label>
              <Input
                required
                placeholder={isCreate ? "e.g. 3-Month Strength Pass" : undefined}
                value={formState.name}
                onChange={(e) => onChange({ ...formState, name: e.target.value })}
                className="h-8 text-xs border-zinc-200"
              />
              {formErrors.name && <p className="text-[11px] text-zinc-500">{formErrors.name}</p>}
            </div>

            <div className="space-y-1">
              <Label className="text-xs text-zinc-700">Description</Label>
              <Textarea
                rows={2}
                placeholder={isCreate ? "Inclusions, access hours, or rules..." : undefined}
                value={formState.description}
                onChange={(e) => onChange({ ...formState, description: e.target.value })}
                className="text-xs border-zinc-200 min-h-[60px]"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Price *</Label>
                <Input
                  type="number"
                  required
                  placeholder={isCreate ? "e.g. 5000" : undefined}
                  value={formState.price}
                  onChange={(e) => onChange({ ...formState, price: e.target.value })}
                  className="h-8 text-xs border-zinc-200 font-mono"
                />
                {formErrors.price && (
                  <p className="text-[11px] text-zinc-500">{formErrors.price}</p>
                )}
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Currency</Label>
                <select
                  value={formState.currency}
                  onChange={(e) => onChange({ ...formState, currency: e.target.value })}
                  className="w-full h-8 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-900"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Offer Price (Optional)</Label>
                <Input
                  type="number"
                  placeholder={isCreate ? "e.g. 4200" : undefined}
                  value={formState.offerPrice}
                  onChange={(e) => onChange({ ...formState, offerPrice: e.target.value })}
                  className="h-8 text-xs border-zinc-200 font-mono"
                />
                {formErrors.offerPrice && (
                  <p className="text-[11px] text-zinc-500">{formErrors.offerPrice}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Duration</Label>
                <Input
                  type="number"
                  min={1}
                  value={formState.durationValue}
                  onChange={(e) =>
                    onChange({
                      ...formState,
                      durationValue: parseInt(e.target.value) || 1,
                    })
                  }
                  className="h-8 text-xs border-zinc-200 font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Unit</Label>
                <select
                  value={formState.durationUnit}
                  onChange={(e) => onChange({ ...formState, durationUnit: e.target.value })}
                  className="w-full h-8 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-900"
                >
                  <option value="months">Months</option>
                  <option value="days">Days</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Label</Label>
                <Input
                  placeholder={isCreate ? "e.g. 3 Months" : undefined}
                  value={formState.durationLabel}
                  onChange={(e) => onChange({ ...formState, durationLabel: e.target.value })}
                  className="h-8 text-xs border-zinc-200"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs text-zinc-700">
                {isCreate ? "Trial Offer (Optional)" : "Trial Offer"}
              </Label>
              <Input
                placeholder={isCreate ? "e.g. 1 Free Personal Training Session" : undefined}
                value={formState.trialOffer}
                onChange={(e) => onChange({ ...formState, trialOffer: e.target.value })}
                className="h-8 text-xs border-zinc-200"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Facilities (1 per line)</Label>
                <Textarea
                  rows={3}
                  placeholder={isCreate ? "Steam Bath\nLockers\nCardio Zone" : undefined}
                  value={formState.facilitiesText}
                  onChange={(e) => onChange({ ...formState, facilitiesText: e.target.value })}
                  className="text-xs border-zinc-200 min-h-[70px]"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Benefits (1 per line)</Label>
                <Textarea
                  rows={3}
                  placeholder={isCreate ? "Diet Plan Included\nFree Locker Access" : undefined}
                  value={formState.benefitsText}
                  onChange={(e) => onChange({ ...formState, benefitsText: e.target.value })}
                  className="text-xs border-zinc-200 min-h-[70px]"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                id={checkboxId}
                type="checkbox"
                checked={formState.isActive}
                onChange={(e) => onChange({ ...formState, isActive: e.target.checked })}
                className="h-4 w-4 rounded border-zinc-300 text-zinc-950 focus:ring-zinc-950"
              />
              <Label
                htmlFor={checkboxId}
                className="text-xs text-zinc-800 font-normal cursor-pointer"
              >
                {isCreate
                  ? "Make plan active immediately (available for recommendations)"
                  : "Plan is Active (Available for recommendations)"}
              </Label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isPending}
                className="text-xs bg-zinc-950 text-white hover:bg-zinc-800"
              >
                {isCreate ? "Create Plan" : "Save Changes"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
