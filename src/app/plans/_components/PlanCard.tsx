"use client";

import type { SerializedPlan } from "@/types";
import { formatCurrency } from "@/lib/ui-formatters";
import { Check, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface PlanCardProps {
  plan: SerializedPlan;
  isPending: boolean;
  onEdit: (plan: SerializedPlan) => void;
  onRequestStatusToggle: (plan: SerializedPlan, targetActive: boolean) => void;
}

export function PlanCard({ plan, isPending, onEdit, onRequestStatusToggle }: PlanCardProps) {
  const hasDiscount = plan.offerPrice !== null && plan.offerPrice < plan.price;
  const savings = hasDiscount ? plan.price - (plan.offerPrice as number) : 0;

  return (
    <Card
      className={`border-zinc-200 bg-white shadow-none flex flex-col justify-between transition hover:border-zinc-300 ${
        plan.isActive ? "" : "opacity-70 bg-zinc-50/50"
      }`}
    >
      <CardHeader className="pb-3 border-b border-zinc-100">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <CardTitle className="text-sm font-semibold text-zinc-950">{plan.name}</CardTitle>
              <span className="text-[10px] font-mono text-zinc-400">v{plan.version}</span>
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
                <Badge
                  variant="outline"
                  className="text-[10px] font-mono border-zinc-200 text-zinc-700"
                >
                  Save {formatCurrency(savings, plan.currency)}
                </Badge>
              </>
            ) : (
              <span className="text-xl font-bold tracking-tight text-zinc-950 font-mono">
                {plan.formattedPrice}
              </span>
            )}
            <span className="text-xs text-zinc-400">/ {plan.durationLabel || "term"}</span>
          </div>

          {/* Description */}
          {plan.description && (
            <p className="text-xs text-zinc-600 leading-normal">{plan.description}</p>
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
              onClick={() => onEdit(plan)}
              className="h-6 text-[11px] border-zinc-200"
            >
              Edit
            </Button>
            <Button
              type="button"
              variant={plan.isActive ? "outline" : "default"}
              size="xs"
              disabled={isPending}
              onClick={() => onRequestStatusToggle(plan, !plan.isActive)}
              className={`h-6 text-[11px] ${
                plan.isActive ? "border-zinc-200 text-zinc-600" : "bg-zinc-950 text-white"
              }`}
            >
              {plan.isActive ? "Archive" : "Activate"}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
