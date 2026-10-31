"use client";

import { useId, useMemo, useState, useTransition } from "react";
import {
  createPlanAction,
  updatePlanAction,
  togglePlanStatusAction,
} from "./actions";
import type { SerializedPlan } from "@/lib/plan-mutations";
import { Search, X, Plus, Check, Gift } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

function formatCurrency(amount: number, currency = "INR") {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

interface PlanFormState {
  name: string;
  description: string;
  durationValue: number;
  durationUnit: string;
  durationLabel: string;
  price: string;
  offerPrice: string;
  currency: string;
  facilitiesText: string;
  benefitsText: string;
  trialOffer: string;
  isActive: boolean;
}

const initialFormState: PlanFormState = {
  name: "",
  description: "",
  durationValue: 1,
  durationUnit: "months",
  durationLabel: "",
  price: "",
  offerPrice: "",
  currency: "INR",
  facilitiesText: "",
  benefitsText: "",
  trialOffer: "",
  isActive: true,
};

export function PlansManager({ plans }: { plans: SerializedPlan[] }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">(
    "ALL"
  );

  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Modal states
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SerializedPlan | null>(null);
  const [statusDialogPlan, setStatusDialogPlan] = useState<{
    plan: SerializedPlan;
    targetActive: boolean;
  } | null>(null);

  // Form State
  const [formState, setFormState] = useState<PlanFormState>(initialFormState);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const searchInputId = useId();

  const filteredPlans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return plans.filter((plan) => {
      if (q) {
        const nameMatch = plan.name.toLowerCase().includes(q);
        const descMatch = plan.description?.toLowerCase().includes(q) ?? false;
        const trialMatch = plan.trialOffer?.toLowerCase().includes(q) ?? false;
        const featureMatch = plan.allFeatures.some((f) =>
          f.toLowerCase().includes(q)
        );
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
    setFormState(initialFormState);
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
        offerPrice: formState.offerPrice.trim()
          ? parseFloat(formState.offerPrice)
          : undefined,
        currency: formState.currency,
        facilities: formState.facilitiesText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        benefits: formState.benefitsText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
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
        offerPrice: formState.offerPrice.trim()
          ? parseFloat(formState.offerPrice)
          : null,
        currency: formState.currency,
        facilities: formState.facilitiesText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        benefits: formState.benefitsText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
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
        {/* Search */}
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

        {/* Filter Tabs & Create Button */}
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
              <Button size="sm" onClick={handleOpenCreate} className="text-xs bg-zinc-950 text-white">
                Create first plan
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredPlans.map((plan) => {
            const hasDiscount =
              plan.offerPrice !== null && plan.offerPrice < plan.price;
            const savings = hasDiscount ? plan.price - (plan.offerPrice as number) : 0;

            return (
              <Card
                key={plan.id}
                className={`border-zinc-200 bg-white shadow-none flex flex-col justify-between transition hover:border-zinc-300 ${
                  plan.isActive ? "" : "opacity-70 bg-zinc-50/50"
                }`}
              >
                <CardHeader className="pb-3 border-b border-zinc-100">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <CardTitle className="text-sm font-semibold text-zinc-950">
                          {plan.name}
                        </CardTitle>
                        <span className="text-[10px] font-mono text-zinc-400">
                          v{plan.version}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        {plan.durationLabel || `${plan.durationDays} Days`}
                        {plan.durationDays && ` · ${plan.durationDays} days`}
                      </p>
                    </div>

                    <Badge
                      variant="outline"
                      className={`text-[10px] font-mono px-1.5 py-0 ${
                        plan.isActive
                          ? "bg-zinc-950 text-white border-zinc-950"
                          : "border-zinc-200 text-zinc-500"
                      }`}
                    >
                      {plan.isActive ? "Active" : "Archived"}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="pt-3.5 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-3">
                    {/* Price */}
                    <div className="flex items-baseline gap-2">
                      {hasDiscount ? (
                        <>
                          <span className="text-xl font-bold tracking-tight text-zinc-950 font-mono">
                            {plan.formattedOfferPrice}
                          </span>
                          <span className="text-xs text-zinc-400 line-through font-mono">
                            {plan.formattedPrice}
                          </span>
                          <Badge variant="outline" className="text-[10px] font-mono border-zinc-200 text-zinc-700">
                            Save {formatCurrency(savings, plan.currency)}
                          </Badge>
                        </>
                      ) : (
                        <span className="text-xl font-bold tracking-tight text-zinc-950 font-mono">
                          {plan.formattedPrice}
                        </span>
                      )}
                      <span className="text-xs text-zinc-400">
                        / {plan.durationLabel || "term"}
                      </span>
                    </div>

                    {/* Description */}
                    {plan.description && (
                      <p className="text-xs text-zinc-600 leading-normal">
                        {plan.description}
                      </p>
                    )}

                    {/* Trial Offer */}
                    {plan.trialOffer && (
                      <div className="flex items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 p-2 text-xs text-zinc-800">
                        <Gift className="h-3.5 w-3.5 text-zinc-600 shrink-0" />
                        <span className="truncate">{plan.trialOffer}</span>
                      </div>
                    )}

                    {/* Facilities / Benefits */}
                    {plan.facilities.length > 0 && (
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                          Facilities
                        </span>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {plan.facilities.map((fac, idx) => (
                            <span
                              key={idx}
                              className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700"
                            >
                              {fac}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {plan.benefits.length > 0 && (
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                          Benefits
                        </span>
                        <ul className="mt-1 space-y-0.5 text-xs text-zinc-600">
                          {plan.benefits.map((b, idx) => (
                            <li key={idx} className="flex items-start gap-1 text-[11px]">
                              <Check className="h-3 w-3 text-zinc-950 shrink-0 mt-0.5" />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="pt-3 border-t border-zinc-100 flex items-center justify-between gap-2 mt-4">
                    <span className="text-[10px] font-mono text-zinc-400 truncate">
                      {plan.formattedUpdatedAt}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={isPending}
                        onClick={() => handleOpenEdit(plan)}
                        className="h-6 text-[11px] border-zinc-200"
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant={plan.isActive ? "outline" : "default"}
                        size="xs"
                        disabled={isPending}
                        onClick={() =>
                          setStatusDialogPlan({
                            plan,
                            targetActive: !plan.isActive,
                          })
                        }
                        className={`h-6 text-[11px] ${
                          plan.isActive
                            ? "border-zinc-200 text-zinc-600"
                            : "bg-zinc-950 text-white"
                        }`}
                      >
                        {plan.isActive ? "Archive" : "Activate"}
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* CREATE PLAN MODAL */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
          <Card className="w-full max-w-lg max-h-[90vh] overflow-y-auto border-zinc-200 bg-white shadow-xl">
            <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-zinc-100">
              <div>
                <CardTitle className="text-sm font-semibold text-zinc-950">Create Membership Plan</CardTitle>
                <p className="text-xs text-zinc-500 mt-0.5">Configure package pricing, validity, facilities, and trial offers.</p>
              </div>
              <Button variant="ghost" size="icon-xs" onClick={() => setIsCreateModalOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleCreateSubmit} className="space-y-3.5">
                <div className="space-y-1">
                  <Label className="text-xs text-zinc-700">Plan Name *</Label>
                  <Input
                    required
                    placeholder="e.g. 3-Month Strength Pass"
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    className="h-8 text-xs border-zinc-200"
                  />
                  {formErrors.name && <p className="text-[11px] text-zinc-500">{formErrors.name}</p>}
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-zinc-700">Description</Label>
                  <Textarea
                    rows={2}
                    placeholder="Inclusions, access hours, or rules..."
                    value={formState.description}
                    onChange={(e) => setFormState({ ...formState, description: e.target.value })}
                    className="text-xs border-zinc-200 min-h-[60px]"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Price *</Label>
                    <Input
                      type="number"
                      required
                      placeholder="e.g. 5000"
                      value={formState.price}
                      onChange={(e) => setFormState({ ...formState, price: e.target.value })}
                      className="h-8 text-xs border-zinc-200 font-mono"
                    />
                    {formErrors.price && <p className="text-[11px] text-zinc-500">{formErrors.price}</p>}
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Currency</Label>
                    <select
                      value={formState.currency}
                      onChange={(e) => setFormState({ ...formState, currency: e.target.value })}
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
                      placeholder="e.g. 4200"
                      value={formState.offerPrice}
                      onChange={(e) => setFormState({ ...formState, offerPrice: e.target.value })}
                      className="h-8 text-xs border-zinc-200 font-mono"
                    />
                    {formErrors.offerPrice && <p className="text-[11px] text-zinc-500">{formErrors.offerPrice}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Duration</Label>
                    <Input
                      type="number"
                      min={1}
                      value={formState.durationValue}
                      onChange={(e) => setFormState({ ...formState, durationValue: parseInt(e.target.value) || 1 })}
                      className="h-8 text-xs border-zinc-200 font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Unit</Label>
                    <select
                      value={formState.durationUnit}
                      onChange={(e) => setFormState({ ...formState, durationUnit: e.target.value })}
                      className="w-full h-8 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-900"
                    >
                      <option value="months">Months</option>
                      <option value="days">Days</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Label</Label>
                    <Input
                      placeholder="e.g. 3 Months"
                      value={formState.durationLabel}
                      onChange={(e) => setFormState({ ...formState, durationLabel: e.target.value })}
                      className="h-8 text-xs border-zinc-200"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-zinc-700">Trial Offer (Optional)</Label>
                  <Input
                    placeholder="e.g. 1 Free Personal Training Session"
                    value={formState.trialOffer}
                    onChange={(e) => setFormState({ ...formState, trialOffer: e.target.value })}
                    className="h-8 text-xs border-zinc-200"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Facilities (1 per line)</Label>
                    <Textarea
                      rows={3}
                      placeholder="Steam Bath&#10;Lockers&#10;Cardio Zone"
                      value={formState.facilitiesText}
                      onChange={(e) => setFormState({ ...formState, facilitiesText: e.target.value })}
                      className="text-xs border-zinc-200 min-h-[70px]"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Benefits (1 per line)</Label>
                    <Textarea
                      rows={3}
                      placeholder="Diet Plan Included&#10;Free Locker Access"
                      value={formState.benefitsText}
                      onChange={(e) => setFormState({ ...formState, benefitsText: e.target.value })}
                      className="text-xs border-zinc-200 min-h-[70px]"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    id="create-plan-active"
                    type="checkbox"
                    checked={formState.isActive}
                    onChange={(e) => setFormState({ ...formState, isActive: e.target.checked })}
                    className="h-4 w-4 rounded border-zinc-300 text-zinc-950 focus:ring-zinc-950"
                  />
                  <Label htmlFor="create-plan-active" className="text-xs text-zinc-800 font-normal cursor-pointer">
                    Make plan active immediately (available for recommendations)
                  </Label>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
                  <Button type="button" variant="outline" size="sm" onClick={() => setIsCreateModalOpen(false)} className="text-xs">
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={isPending} className="text-xs bg-zinc-950 text-white hover:bg-zinc-800">
                    Create Plan
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* EDIT PLAN MODAL */}
      {editingPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
          <Card className="w-full max-w-lg max-h-[90vh] overflow-y-auto border-zinc-200 bg-white shadow-xl">
            <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-zinc-100">
              <div>
                <CardTitle className="text-sm font-semibold text-zinc-950">Edit Plan: {editingPlan.name}</CardTitle>
                <p className="text-xs text-zinc-500 mt-0.5">Modifying will increment the plan version for audit integrity.</p>
              </div>
              <Button variant="ghost" size="icon-xs" onClick={() => setEditingPlan(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleEditSubmit} className="space-y-3.5">
                <div className="space-y-1">
                  <Label className="text-xs text-zinc-700">Plan Name *</Label>
                  <Input
                    required
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    className="h-8 text-xs border-zinc-200"
                  />
                  {formErrors.name && <p className="text-[11px] text-zinc-500">{formErrors.name}</p>}
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-zinc-700">Description</Label>
                  <Textarea
                    rows={2}
                    value={formState.description}
                    onChange={(e) => setFormState({ ...formState, description: e.target.value })}
                    className="text-xs border-zinc-200 min-h-[60px]"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Price *</Label>
                    <Input
                      type="number"
                      required
                      value={formState.price}
                      onChange={(e) => setFormState({ ...formState, price: e.target.value })}
                      className="h-8 text-xs border-zinc-200 font-mono"
                    />
                    {formErrors.price && <p className="text-[11px] text-zinc-500">{formErrors.price}</p>}
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Currency</Label>
                    <select
                      value={formState.currency}
                      onChange={(e) => setFormState({ ...formState, currency: e.target.value })}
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
                      value={formState.offerPrice}
                      onChange={(e) => setFormState({ ...formState, offerPrice: e.target.value })}
                      className="h-8 text-xs border-zinc-200 font-mono"
                    />
                    {formErrors.offerPrice && <p className="text-[11px] text-zinc-500">{formErrors.offerPrice}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Duration</Label>
                    <Input
                      type="number"
                      min={1}
                      value={formState.durationValue}
                      onChange={(e) => setFormState({ ...formState, durationValue: parseInt(e.target.value) || 1 })}
                      className="h-8 text-xs border-zinc-200 font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Unit</Label>
                    <select
                      value={formState.durationUnit}
                      onChange={(e) => setFormState({ ...formState, durationUnit: e.target.value })}
                      className="w-full h-8 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-900"
                    >
                      <option value="months">Months</option>
                      <option value="days">Days</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Label</Label>
                    <Input
                      value={formState.durationLabel}
                      onChange={(e) => setFormState({ ...formState, durationLabel: e.target.value })}
                      className="h-8 text-xs border-zinc-200"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-zinc-700">Trial Offer</Label>
                  <Input
                    value={formState.trialOffer}
                    onChange={(e) => setFormState({ ...formState, trialOffer: e.target.value })}
                    className="h-8 text-xs border-zinc-200"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Facilities (1 per line)</Label>
                    <Textarea
                      rows={3}
                      value={formState.facilitiesText}
                      onChange={(e) => setFormState({ ...formState, facilitiesText: e.target.value })}
                      className="text-xs border-zinc-200 min-h-[70px]"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-zinc-700">Benefits (1 per line)</Label>
                    <Textarea
                      rows={3}
                      value={formState.benefitsText}
                      onChange={(e) => setFormState({ ...formState, benefitsText: e.target.value })}
                      className="text-xs border-zinc-200 min-h-[70px]"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    id="edit-plan-active"
                    type="checkbox"
                    checked={formState.isActive}
                    onChange={(e) => setFormState({ ...formState, isActive: e.target.checked })}
                    className="h-4 w-4 rounded border-zinc-300 text-zinc-950 focus:ring-zinc-950"
                  />
                  <Label htmlFor="edit-plan-active" className="text-xs text-zinc-800 font-normal cursor-pointer">
                    Plan is Active (Available for recommendations)
                  </Label>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
                  <Button type="button" variant="outline" size="sm" onClick={() => setEditingPlan(null)} className="text-xs">
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={isPending} className="text-xs bg-zinc-950 text-white hover:bg-zinc-800">
                    Save Changes
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* STATUS TOGGLE CONFIRMATION MODAL */}
      {statusDialogPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-xs p-4">
          <Card className="w-full max-w-sm border-zinc-200 bg-white shadow-xl">
            <CardHeader className="pb-3 border-b border-zinc-100">
              <CardTitle className="text-sm font-semibold text-zinc-950">
                {statusDialogPlan.targetActive ? "Activate Plan" : "Archive Plan"}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <p className="text-xs text-zinc-600">
                Are you sure you want to {statusDialogPlan.targetActive ? "activate" : "archive"}{" "}
                <strong>{statusDialogPlan.plan.name}</strong>?
                {statusDialogPlan.targetActive
                  ? " This plan will immediately become eligible for WhatsApp chatbot recommendations."
                  : " This plan will no longer be offered by the chatbot or available for new conversions."}
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setStatusDialogPlan(null)} className="text-xs">
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={isPending}
                  onClick={() => handleToggleStatus(statusDialogPlan.plan, statusDialogPlan.targetActive)}
                  className="text-xs bg-zinc-950 text-white hover:bg-zinc-800"
                >
                  Confirm
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
