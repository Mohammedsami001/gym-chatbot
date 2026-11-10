"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { createPlanAction, updatePlanAction, togglePlanStatusAction } from "./actions";
import type { SerializedPlan } from "@/types";
import { Search, X, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { INITIAL_PLAN_FORM_STATE, type PlanFormState } from "./_components/types";
import { PlanCard } from "./_components/PlanCard";
import { PlanFormModal } from "./_components/PlanFormModal";
import { PlanStatusDialog } from "./_components/PlanStatusDialog";

function parseLines(raw: string): string[] {
  return raw
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function PlansManager({ plans }: { plans: SerializedPlan[] }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SerializedPlan | null>(null);
  const [statusDialogPlan, setStatusDialogPlan] = useState<{
    plan: SerializedPlan;
    targetActive: boolean;
  } | null>(null);

  const [formState, setFormState] = useState<PlanFormState>(INITIAL_PLAN_FORM_STATE);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const searchInputId = useId();

  const filteredPlans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return plans.filter((plan) => {
      if (q) {
        const nameMatch = plan.name.toLowerCase().includes(q);
        const descMatch = plan.description?.toLowerCase().includes(q) ?? false;
        const trialMatch = plan.trialOffer?.toLowerCase().includes(q) ?? false;
        const featureMatch = plan.allFeatures.some((f) => f.toLowerCase().includes(q));
        if (!nameMatch && !descMatch && !trialMatch && !featureMatch) {
          return false;
        }
      }

      if (statusFilter === "ACTIVE" && !plan.isActive) return false;
      if (statusFilter === "INACTIVE" && plan.isActive) return false;

      return true;
    });
  }, [plans, searchQuery, statusFilter]);

  const hasActiveFilters = searchQuery.trim().length > 0 || statusFilter !== "ALL";

  const handleResetFilters = () => {
    setSearchQuery("");
    setStatusFilter("ALL");
  };

  const handleOpenCreate = () => {
    setFormState(INITIAL_PLAN_FORM_STATE);
    setFormErrors({});
    setIsCreateModalOpen(true);
  };

  const handleOpenEdit = (plan: SerializedPlan) => {
    setEditingPlan(plan);
    setFormErrors({});

    let dVal = plan.durationDays || 30;
    let dUnit = "days";
    if (dVal % 30 === 0) {
      dVal = dVal / 30;
      dUnit = "months";
    }

    setFormState({
      name: plan.name,
      description: plan.description || "",
      durationValue: dVal,
      durationUnit: dUnit,
      durationLabel: plan.durationLabel || "",
      price: String(plan.price),
      offerPrice: plan.offerPrice ? String(plan.offerPrice) : "",
      currency: plan.currency,
      facilitiesText: plan.facilities.join("\n"),
      benefitsText: plan.benefits.join("\n"),
      trialOffer: plan.trialOffer || "",
      isActive: plan.isActive,
    });
  };

  const handleToggleStatus = (plan: SerializedPlan, targetActive: boolean) => {
    startTransition(async () => {
      const res = await togglePlanStatusAction(plan.id, targetActive);
      if (res.success) {
        setStatusDialogPlan(null);
        setFeedback({
          type: "success",
          message: res.message || "Plan status updated.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to update status.",
        });
      }
    });
  };

  const validateForm = () => {
    const errs: Record<string, string> = {};
    if (!formState.name.trim()) errs.name = "Plan name is required.";
    const p = parseFloat(formState.price);
    if (isNaN(p) || p <= 0) errs.price = "Valid price is required.";
    if (formState.offerPrice.trim()) {
      const op = parseFloat(formState.offerPrice);
      if (isNaN(op) || op < 0) {
        errs.offerPrice = "Offer price must be a valid amount.";
      } else if (op >= p) {
        errs.offerPrice = "Offer price must be less than regular price.";
      }
    }
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    startTransition(async () => {
      const res = await createPlanAction({
        name: formState.name.trim(),
        description: formState.description.trim() || undefined,
        durationValue: formState.durationValue,
        durationUnit: formState.durationUnit,
        durationLabel: formState.durationLabel.trim() || undefined,
        price: parseFloat(formState.price),
        offerPrice: formState.offerPrice.trim() ? parseFloat(formState.offerPrice) : undefined,
        currency: formState.currency,
        facilities: parseLines(formState.facilitiesText),
        benefits: parseLines(formState.benefitsText),
        trialOffer: formState.trialOffer.trim() || undefined,
        isActive: formState.isActive,
      });

      if (res.success) {
        setIsCreateModalOpen(false);
        setFeedback({
          type: "success",
          message: res.message || "Plan created successfully.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to create plan.",
        });
      }
    });
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    if (!validateForm()) return;

    startTransition(async () => {
      const res = await updatePlanAction(editingPlan.id, {
        name: formState.name.trim(),
        description: formState.description.trim() || null,
        durationValue: formState.durationValue,
        durationUnit: formState.durationUnit,
        durationLabel: formState.durationLabel.trim() || null,
        price: parseFloat(formState.price),
        offerPrice: formState.offerPrice.trim() ? parseFloat(formState.offerPrice) : null,
        currency: formState.currency,
        facilities: parseLines(formState.facilitiesText),
        benefits: parseLines(formState.benefitsText),
        trialOffer: formState.trialOffer.trim() || null,
        isActive: formState.isActive,
      });

      if (res.success) {
        setEditingPlan(null);
        setFeedback({
          type: "success",
          message: res.message || "Plan updated successfully.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to update plan.",
        });
      }
    });
  };

  return (
    <div className="space-y-4">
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

      {/* Controls Bar: Search & Status Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
          <Input
            id={searchInputId}
            type="search"
            placeholder="Search plans by name, feature..."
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-md border border-zinc-200 bg-zinc-50 p-0.5 text-xs">
            {(
              [
                { key: "ALL", label: "All" },
                { key: "ACTIVE", label: "Active" },
                { key: "INACTIVE", label: "Archived" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition ${
                  statusFilter === tab.key
                    ? "bg-white text-zinc-950 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-950"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Button
            type="button"
            size="sm"
            onClick={handleOpenCreate}
            className="h-8 text-xs bg-zinc-950 text-white hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            Create Plan
          </Button>
        </div>
      </div>

      {/* Counter */}
      <div className="text-xs text-zinc-500 px-0.5">
        Showing <span className="font-medium text-zinc-950">{filteredPlans.length}</span> of{" "}
        <span className="font-medium text-zinc-950">{plans.length}</span> plans
      </div>

      {/* Plans Grid */}
      {filteredPlans.length === 0 ? (
        <Card className="border-zinc-200 bg-white shadow-none p-12 text-center">
          <h3 className="text-sm font-semibold text-zinc-950">
            {hasActiveFilters ? "No matching plans" : "No membership plans yet"}
          </h3>
          <p className="mt-1 text-xs text-zinc-500">
            {hasActiveFilters
              ? "Try adjusting your search keywords or filter status."
              : "Get started by adding your gym's first package."}
          </p>
          <div className="mt-4">
            {hasActiveFilters ? (
              <Button variant="outline" size="sm" onClick={handleResetFilters} className="text-xs">
                Clear filters
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={handleOpenCreate}
                className="text-xs bg-zinc-950 text-white"
              >
                Create first plan
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredPlans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              isPending={isPending}
              onEdit={handleOpenEdit}
              onRequestStatusToggle={(targetPlan, targetActive) =>
                setStatusDialogPlan({ plan: targetPlan, targetActive })
              }
            />
          ))}
        </div>
      )}

      {isCreateModalOpen && (
        <PlanFormModal
          mode="create"
          formState={formState}
          formErrors={formErrors}
          isPending={isPending}
          onChange={setFormState}
          onClose={() => setIsCreateModalOpen(false)}
          onSubmit={handleCreateSubmit}
        />
      )}

      {editingPlan && (
        <PlanFormModal
          mode="edit"
          editingPlanName={editingPlan.name}
          formState={formState}
          formErrors={formErrors}
          isPending={isPending}
          onChange={setFormState}
          onClose={() => setEditingPlan(null)}
          onSubmit={handleEditSubmit}
        />
      )}

      {statusDialogPlan && (
        <PlanStatusDialog
          plan={statusDialogPlan.plan}
          targetActive={statusDialogPlan.targetActive}
          isPending={isPending}
          onClose={() => setStatusDialogPlan(null)}
          onConfirm={() => handleToggleStatus(statusDialogPlan.plan, statusDialogPlan.targetActive)}
        />
      )}
    </div>
  );
}
