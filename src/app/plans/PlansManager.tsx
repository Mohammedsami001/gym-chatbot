"use client";

import { useId, useMemo, useState, useTransition } from "react";
import {
  createPlanAction,
  updatePlanAction,
  togglePlanStatusAction,
} from "./actions";
import type { SerializedPlan } from "@/lib/plan-mutations";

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

  // Form State for Create / Edit
  const [formState, setFormState] = useState<PlanFormState>(initialFormState);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const searchInputId = useId();

  // Filtered plans
  const filteredPlans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return plans.filter((plan) => {
      // Search filter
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

      // Status filter
      if (statusFilter === "ACTIVE" && !plan.isActive) return false;
      if (statusFilter === "INACTIVE" && plan.isActive) return false;

      return true;
    });
  }, [plans, searchQuery, statusFilter]);

  const hasActiveFilters = searchQuery.trim() !== "" || statusFilter !== "ALL";

  function handleResetFilters() {
    setSearchQuery("");
    setStatusFilter("ALL");
  }

  // Open Create Modal
  function handleOpenCreate() {
    setFormState(initialFormState);
    setFormErrors({});
    setIsCreateModalOpen(true);
  }

  // Open Edit Modal
  function handleOpenEdit(plan: SerializedPlan) {
    let durVal = 1;
    let durUnit = "months";

    if (plan.durationDays) {
      if (plan.durationDays % 365 === 0) {
        durVal = plan.durationDays / 365;
        durUnit = "years";
      } else if (plan.durationDays % 30 === 0) {
        durVal = plan.durationDays / 30;
        durUnit = "months";
      } else if (plan.durationDays % 7 === 0) {
        durVal = plan.durationDays / 7;
        durUnit = "weeks";
      } else {
        durVal = plan.durationDays;
        durUnit = "days";
      }
    }

    setFormState({
      name: plan.name,
      description: plan.description || "",
      durationValue: durVal,
      durationUnit: durUnit,
      durationLabel: plan.durationLabel || "",
      price: String(plan.price),
      offerPrice: plan.offerPrice !== null ? String(plan.offerPrice) : "",
      currency: plan.currency || "INR",
      facilitiesText: plan.facilities.join("\n"),
      benefitsText: plan.benefits.join("\n"),
      trialOffer: plan.trialOffer || "",
      isActive: plan.isActive,
    });
    setFormErrors({});
    setEditingPlan(plan);
  }

  // Client-side validation
  function validateForm(): boolean {
    const errors: Record<string, string> = {};

    if (!formState.name.trim() || formState.name.trim().length < 2) {
      errors.name = "Plan name must be at least 2 characters.";
    }

    if (!formState.durationValue || formState.durationValue <= 0) {
      errors.durationValue = "Duration must be greater than 0.";
    }

    const priceNum = Number(formState.price);
    if (isNaN(priceNum) || priceNum <= 0) {
      errors.price = "Price must be a valid number greater than 0.";
    }

    if (formState.offerPrice.trim() !== "") {
      const offerNum = Number(formState.offerPrice);
      if (isNaN(offerNum) || offerNum < 0) {
        errors.offerPrice = "Offer price cannot be negative.";
      } else if (priceNum > 0 && offerNum >= priceNum) {
        errors.offerPrice = "Offer price must be strictly less than regular price.";
      }
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  }

  // Submit Create
  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validateForm()) return;

    startTransition(async () => {
      const facilities = formState.facilitiesText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const benefits = formState.benefitsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);

      const result = await createPlanAction({
        name: formState.name,
        description: formState.description || undefined,
        durationValue: Number(formState.durationValue),
        durationUnit: formState.durationUnit,
        durationLabel: formState.durationLabel || undefined,
        price: Number(formState.price),
        offerPrice:
          formState.offerPrice.trim() !== ""
            ? Number(formState.offerPrice)
            : null,
        currency: formState.currency,
        facilities,
        benefits,
        trialOffer: formState.trialOffer || undefined,
        isActive: formState.isActive,
      });

      if (result.success) {
        setFeedback({
          type: "success",
          message: result.message || "Membership plan created successfully.",
        });
        setIsCreateModalOpen(false);
      } else {
        setFeedback({
          type: "error",
          message: result.error || "Failed to create membership plan.",
        });
      }
    });
  }

  // Submit Edit
  function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPlan) return;
    if (!validateForm()) return;

    startTransition(async () => {
      const facilities = formState.facilitiesText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const benefits = formState.benefitsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);

      const result = await updatePlanAction(editingPlan.id, {
        name: formState.name,
        description: formState.description || null,
        durationValue: Number(formState.durationValue),
        durationUnit: formState.durationUnit,
        durationLabel: formState.durationLabel || null,
        price: Number(formState.price),
        offerPrice:
          formState.offerPrice.trim() !== ""
            ? Number(formState.offerPrice)
            : null,
        currency: formState.currency,
        facilities,
        benefits,
        trialOffer: formState.trialOffer || null,
        isActive: formState.isActive,
      });

      if (result.success) {
        setFeedback({
          type: "success",
          message: result.message || "Membership plan updated successfully.",
        });
        setEditingPlan(null);
      } else {
        setFeedback({
          type: "error",
          message: result.error || "Failed to update membership plan.",
        });
      }
    });
  }

  // Submit Toggle Status (Activate / Deactivate)
  function handleConfirmStatusChange() {
    if (!statusDialogPlan) return;

    const { plan, targetActive } = statusDialogPlan;

    startTransition(async () => {
      const result = await togglePlanStatusAction(plan.id, targetActive);
      if (result.success) {
        setFeedback({
          type: "success",
          message: result.message || `Plan status updated.`,
        });
        setStatusDialogPlan(null);
      } else {
        setFeedback({
          type: "error",
          message: result.error || "Failed to update plan status.",
        });
      }
    });
  }

  return (
    <div className="space-y-6">
      {/* Feedback Alert */}
      {feedback && (
        <div
          role="alert"
          className={`flex items-start justify-between rounded-2xl border p-4 text-sm shadow-xs transition ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50/80 text-emerald-900"
              : "border-red-200 bg-red-50/80 text-red-900"
          }`}
        >
          <div className="flex items-center gap-2">
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                feedback.type === "success"
                  ? "bg-emerald-200 text-emerald-800"
                  : "bg-red-200 text-red-800"
              }`}
            >
              {feedback.type === "success" ? "✓" : "!"}
            </span>
            <p className="font-medium">{feedback.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 text-xs opacity-60 hover:opacity-100"
          >
            Dismiss ✕
          </button>
        </div>
      )}

      {/* Filter & Action Controls Bar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          {/* Search Input */}
          <div className="relative min-w-[240px] max-w-sm flex-1">
            <label htmlFor={searchInputId} className="sr-only">
              Search membership plans
            </label>
            <input
              id={searchInputId}
              type="search"
              placeholder="Search by name, feature, or trial..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 py-2 pr-4 pl-9 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-950 focus:bg-white focus:outline-none focus:ring-1 focus:ring-zinc-950"
            />
            <svg
              className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-zinc-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </div>

          {/* Status Filter Tabs */}
          <div className="flex items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 p-1 text-xs">
            <span className="sr-only">Filter by status</span>
            {(
              [
                { key: "ALL", label: "All Plans" },
                { key: "ACTIVE", label: "Active (Eligible)" },
                { key: "INACTIVE", label: "Inactive (Archived)" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  statusFilter === tab.key
                    ? "bg-white text-zinc-950 shadow-xs"
                    : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-medium text-zinc-500 hover:text-zinc-900 underline"
            >
              Reset filters
            </button>
          )}
        </div>

        {/* Create Plan Button */}
        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-950 focus:ring-offset-2"
        >
          <span className="text-base leading-none">+</span>
          <span>Create New Plan</span>
        </button>
      </div>

      {/* Plans List / Grid */}
      {filteredPlans.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-12 text-center shadow-xs">
          <p className="text-base font-semibold text-zinc-900">
            {hasActiveFilters ? "No matching plans found" : "No membership plans yet"}
          </p>
          <p className="mt-1 text-sm text-zinc-500">
            {hasActiveFilters
              ? "Try adjusting your search keywords or filter status."
              : "Get started by creating your gym's first membership plan."}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-700 shadow-xs hover:bg-zinc-50"
              >
                Clear all filters
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-zinc-800"
              >
                Create your first plan
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredPlans.map((plan) => {
            const hasDiscount =
              plan.offerPrice !== null && plan.offerPrice < plan.price;
            const savings = hasDiscount ? plan.price - (plan.offerPrice as number) : 0;

            return (
              <div
                key={plan.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-6 shadow-sm transition hover:shadow-md ${
                  plan.isActive ? "border-zinc-200" : "border-zinc-200/80 bg-zinc-50/40 opacity-80"
                }`}
              >
                {/* Plan Header */}
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-zinc-950">
                          {plan.name}
                        </h3>
                        <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-mono font-medium text-zinc-500">
                          v{plan.version}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs font-medium text-zinc-500">
                        {plan.durationLabel || `${plan.durationDays} Days`}
                        {plan.durationDays && ` · ${plan.durationDays} days validity`}
                      </p>
                    </div>

                    {/* Status Badge */}
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                        plan.isActive
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-zinc-200 bg-zinc-100 text-zinc-600"
                      }`}
                    >
                      {plan.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>

                  {/* Pricing Display */}
                  <div className="mt-4 flex items-baseline gap-2">
                    {hasDiscount ? (
                      <>
                        <span className="text-2xl font-bold tracking-tight text-zinc-950">
                          {plan.formattedOfferPrice}
                        </span>
                        <span className="text-sm font-medium text-zinc-400 line-through">
                          {plan.formattedPrice}
                        </span>
                        <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 border border-amber-200/60">
                          Save {formatCurrency(savings, plan.currency)}
                        </span>
                      </>
                    ) : (
                      <span className="text-2xl font-bold tracking-tight text-zinc-950">
                        {plan.formattedPrice}
                      </span>
                    )}
                    <span className="text-xs font-medium text-zinc-400">
                      / {plan.durationLabel || "term"}
                    </span>
                  </div>

                  {/* Description */}
                  {plan.description && (
                    <p className="mt-3 text-xs leading-relaxed text-zinc-600">
                      {plan.description}
                    </p>
                  )}

                  {/* Recommendation Availability Notice */}
                  <div className="mt-4 rounded-xl border border-zinc-100 bg-zinc-50 p-2.5 text-[11px]">
                    <div className="flex items-center gap-1.5 font-medium">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          plan.isActive ? "bg-emerald-500" : "bg-zinc-400"
                        }`}
                      />
                      <span
                        className={
                          plan.isActive ? "text-emerald-900" : "text-zinc-600"
                        }
                      >
                        {plan.isActive
                          ? "Available for WhatsApp Chatbot recommendations"
                          : "Excluded from recommendations & new conversions"}
                      </span>
                    </div>
                  </div>

                  {/* Trial Offer Callout */}
                  {plan.trialOffer && (
                    <div className="mt-3 flex items-center gap-2 rounded-xl border border-violet-200 bg-violet-50/60 p-2.5 text-xs text-violet-900">
                      <span className="text-sm">🎁</span>
                      <div>
                        <p className="font-semibold text-violet-950 text-[11px]">
                          Free Trial Offer Attached
                        </p>
                        <p className="text-[11px] text-violet-800">
                          {plan.trialOffer}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Facilities & Benefits List */}
                  <div className="mt-4 space-y-3 border-t border-zinc-100 pt-3">
                    {plan.facilities.length > 0 && (
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                          Facilities Included
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {plan.facilities.map((fac, idx) => (
                            <span
                              key={idx}
                              className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-700"
                            >
                              {fac}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {plan.benefits.length > 0 && (
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                          Benefits & Perks
                        </p>
                        <ul className="mt-1 space-y-1 text-xs text-zinc-600">
                          {plan.benefits.map((b, idx) => (
                            <li key={idx} className="flex items-start gap-1.5 text-[11px]">
                              <span className="text-emerald-600">✓</span>
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>

                {/* Plan Footer & Actions */}
                <div className="mt-6 border-t border-zinc-100 pt-4">
                  <div className="flex items-center justify-between text-xs text-zinc-400 mb-3">
                    <span>Updated {plan.formattedUpdatedAt}</span>
                    <span>{plan.currency}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleOpenEdit(plan)}
                      className="rounded-xl border border-zinc-200 bg-white py-2 text-xs font-semibold text-zinc-700 shadow-xs transition hover:bg-zinc-50 hover:text-zinc-950 disabled:opacity-50"
                    >
                      Edit Plan
                    </button>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        setStatusDialogPlan({
                          plan,
                          targetActive: !plan.isActive,
                        })
                      }
                      className={`rounded-xl border py-2 text-xs font-semibold shadow-xs transition disabled:opacity-50 ${
                        plan.isActive
                          ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      }`}
                    >
                      {plan.isActive ? "Deactivate" : "Activate"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE PLAN MODAL */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-zinc-950">
                  Create Membership Plan
                </h3>
                <p className="text-xs text-zinc-500">
                  Configure plan pricing, validity, facilities, and chatbot trial offers.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:text-zinc-900"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              {/* Plan Name */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                  Plan Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Quarterly Strength Pass"
                  value={formState.name}
                  onChange={(e) =>
                    setFormState({ ...formState, name: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
                {formErrors.name && (
                  <p className="mt-1 text-xs text-red-600">{formErrors.name}</p>
                )}
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                  Description
                </label>
                <textarea
                  rows={2}
                  placeholder="Detailed description of inclusions, access hours, or rules..."
                  value={formState.description}
                  onChange={(e) =>
                    setFormState({ ...formState, description: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              {/* Duration Number, Unit, Custom Label */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    Duration <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={formState.durationValue}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        durationValue: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                  />
                  {formErrors.durationValue && (
                    <p className="mt-1 text-xs text-red-600">
                      {formErrors.durationValue}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    Unit <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={formState.durationUnit}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        durationUnit: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-zinc-200 bg-white p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                  >
                    <option value="days">Days</option>
                    <option value="weeks">Weeks</option>
                    <option value="months">Months</option>
                    <option value="years">Years</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    Display Label (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 3 Months"
                    value={formState.durationLabel}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        durationLabel: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                  />
                </div>
              </div>

              {/* Pricing Grid */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    Regular Price <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    placeholder="2500"
                    value={formState.price}
                    onChange={(e) =>
                      setFormState({ ...formState, price: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                  />
                  {formErrors.price && (
                    <p className="mt-1 text-xs text-red-600">{formErrors.price}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    Offer Price (Optional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="2199"
                    value={formState.offerPrice}
                    onChange={(e) =>
                      setFormState({ ...formState, offerPrice: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                  />
                  {formErrors.offerPrice && (
                    <p className="mt-1 text-xs text-red-600">
                      {formErrors.offerPrice}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    Currency
                  </label>
                  <select
                    value={formState.currency}
                    onChange={(e) =>
                      setFormState({ ...formState, currency: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-zinc-200 bg-white p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                  </select>
                </div>
              </div>

              {/* Free Trial Offer */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                  Free Trial Offer (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 1-Day Free Trial Pass, Free 1-on-1 Fitness Assessment"
                  value={formState.trialOffer}
                  onChange={(e) =>
                    setFormState({ ...formState, trialOffer: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
                <p className="mt-1 text-[11px] text-zinc-400">
                  When prospects enquire about this plan on WhatsApp, this free trial can be recommended.
                </p>
              </div>

              {/* Facilities Included */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                  Facilities (One per line)
                </label>
                <textarea
                  rows={2}
                  placeholder={"Gym floor & Cardio area\nLocker Room & Showers\nSauna & Steam"}
                  value={formState.facilitiesText}
                  onChange={(e) =>
                    setFormState({
                      ...formState,
                      facilitiesText: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs font-mono text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              {/* Benefits & Inclusions */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                  Benefits & Inclusions (One per line)
                </label>
                <textarea
                  rows={2}
                  placeholder={"1 Free PT Assessment\nCustom Diet Guidelines\nUnlimited Group Fitness Classes"}
                  value={formState.benefitsText}
                  onChange={(e) =>
                    setFormState({
                      ...formState,
                      benefitsText: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs font-mono text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              {/* Active Switch */}
              <div className="flex items-center gap-2 rounded-xl border border-zinc-100 bg-zinc-50 p-3">
                <input
                  id="create-plan-active"
                  type="checkbox"
                  checked={formState.isActive}
                  onChange={(e) =>
                    setFormState({ ...formState, isActive: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-zinc-300 text-zinc-950 focus:ring-zinc-950"
                />
                <label
                  htmlFor="create-plan-active"
                  className="text-xs font-medium text-zinc-800"
                >
                  Make plan active immediately (available for recommendations)
                </label>
              </div>

              {/* Form Action Buttons */}
              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setIsCreateModalOpen(false)}
                  className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-zinc-950 px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-zinc-800 disabled:opacity-50"
                >
                  {isPending ? "Creating Plan..." : "Create Plan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT PLAN MODAL */}
      {editingPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-zinc-950">
                  Edit Membership Plan ({editingPlan.name})
                </h3>
                <p className="text-xs text-zinc-500">
                  Updating this plan will increment its version to v{editingPlan.version + 1}. Historical conversions remain intact.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="rounded-lg p-1 text-zinc-400 hover:text-zinc-900"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="mt-4 space-y-4">
              {/* Plan Name */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                  Plan Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formState.name}
                  onChange={(e) =>
                    setFormState({ ...formState, name: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
                {formErrors.name && (
                  <p className="mt-1 text-xs text-red-600">{formErrors.name}</p>
                )}
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={formState.description}
                  onChange={(e) =>
                    setFormState({ ...formState, description: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              {/* Duration Number, Unit, Custom Label */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    Duration <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={formState.durationValue}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        durationValue: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                  />
                  {formErrors.durationValue && (
                    <p className="mt-1 text-xs text-red-600">
                      {formErrors.durationValue}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    Unit <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={formState.durationUnit}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        durationUnit: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-zinc-200 bg-white p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                  >
                    <option value="days">Days</option>
                    <option value="weeks">Weeks</option>
                    <option value="months">Months</option>
                    <option value="years">Years</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    Display Label
                  </label>
                  <input
                    type="text"
                    value={formState.durationLabel}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        durationLabel: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                  />
                </div>
              </div>

              {/* Pricing Grid */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    Regular Price <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={formState.price}
                    onChange={(e) =>
                      setFormState({ ...formState, price: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                  />
                  {formErrors.price && (
                    <p className="mt-1 text-xs text-red-600">{formErrors.price}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    Offer Price (Optional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="None"
                    value={formState.offerPrice}
                    onChange={(e) =>
                      setFormState({ ...formState, offerPrice: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                  />
                  {formErrors.offerPrice && (
                    <p className="mt-1 text-xs text-red-600">
                      {formErrors.offerPrice}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                    Currency
                  </label>
                  <select
                    value={formState.currency}
                    onChange={(e) =>
                      setFormState({ ...formState, currency: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-zinc-200 bg-white p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                  </select>
                </div>
              </div>

              {/* Free Trial Offer */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                  Free Trial Offer (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 1-Day Free Trial Pass"
                  value={formState.trialOffer}
                  onChange={(e) =>
                    setFormState({ ...formState, trialOffer: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              {/* Facilities Included */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                  Facilities (One per line)
                </label>
                <textarea
                  rows={2}
                  value={formState.facilitiesText}
                  onChange={(e) =>
                    setFormState({
                      ...formState,
                      facilitiesText: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs font-mono text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              {/* Benefits & Inclusions */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-600">
                  Benefits & Inclusions (One per line)
                </label>
                <textarea
                  rows={2}
                  value={formState.benefitsText}
                  onChange={(e) =>
                    setFormState({
                      ...formState,
                      benefitsText: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-200 p-2.5 text-xs font-mono text-zinc-900 focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              {/* Active Switch */}
              <div className="flex items-center gap-2 rounded-xl border border-zinc-100 bg-zinc-50 p-3">
                <input
                  id="edit-plan-active"
                  type="checkbox"
                  checked={formState.isActive}
                  onChange={(e) =>
                    setFormState({ ...formState, isActive: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-zinc-300 text-zinc-950 focus:ring-zinc-950"
                />
                <label
                  htmlFor="edit-plan-active"
                  className="text-xs font-medium text-zinc-800"
                >
                  Plan is Active (Available for recommendations)
                </label>
              </div>

              {/* Form Action Buttons */}
              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setEditingPlan(null)}
                  className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-zinc-950 px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-zinc-800 disabled:opacity-50"
                >
                  {isPending ? "Saving Changes..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM STATUS TOGGLE DIALOG (ACTIVATE / DEACTIVATE) */}
      {statusDialogPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-zinc-950">
              {statusDialogPlan.targetActive
                ? `Activate "${statusDialogPlan.plan.name}"?`
                : `Deactivate "${statusDialogPlan.plan.name}"?`}
            </h3>

            <p className="mt-2 text-xs leading-relaxed text-zinc-600">
              {statusDialogPlan.targetActive ? (
                <>
                  Activating this plan will immediately make it{" "}
                  <strong>eligible for WhatsApp Chatbot recommendations</strong>{" "}
                  and new lead conversions.
                </>
              ) : (
                <>
                  Deactivating this plan will{" "}
                  <strong>exclude it from new recommendations</strong> and lead conversions.
                  Historical conversions and past recommendation snapshots will remain completely intact.
                </>
              )}
            </p>

            <div className="mt-6 flex justify-end gap-2 border-t border-zinc-100 pt-4">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setStatusDialogPlan(null)}
                className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleConfirmStatusChange}
                className={`rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-xs disabled:opacity-50 ${
                  statusDialogPlan.targetActive
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {isPending
                  ? "Updating..."
                  : statusDialogPlan.targetActive
                  ? "Yes, Activate Plan"
                  : "Yes, Deactivate Plan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
