"use client";

import type { SerializedPlan } from "@/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface PlanStatusDialogProps {
  plan: SerializedPlan;
  targetActive: boolean;
  isPending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function PlanStatusDialog({
  plan,
  targetActive,
  isPending,
  onClose,
  onConfirm,
}: PlanStatusDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
      <Card className="w-full max-w-sm border-zinc-200 bg-white shadow-xl">
        <CardHeader className="pb-3 border-b border-zinc-100">
          <CardTitle className="text-sm font-semibold text-zinc-950">
            {targetActive ? "Activate Plan" : "Archive Plan"}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          <p className="text-xs text-zinc-600">
            Are you sure you want to {targetActive ? "activate" : "archive"}{" "}
            <strong>{plan.name}</strong>?
            {targetActive
              ? " This plan will immediately become eligible for WhatsApp chatbot recommendations."
              : " This plan will no longer be offered by the chatbot or available for new conversions."}
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose} className="text-xs">
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={onConfirm}
              className="text-xs bg-zinc-950 text-white hover:bg-zinc-800"
            >
              Confirm
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
