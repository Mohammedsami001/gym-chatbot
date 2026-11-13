"use client";

import { Users, Flame, CalendarCheck, CheckCircle2, ClockAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { LeadStatusType } from "./types";

export interface ClientsSummaryMetrics {
  totalClients: number;
  activePipeline: number;
  trialBooked: number;
  converted: number;
  lost: number;
  followUpsDue: number;
  highPriority: number;
}

interface ClientsSummaryCardsProps {
  metrics: ClientsSummaryMetrics;
  activeStatusFilter: LeadStatusType | "ALL" | "FOLLOW_UP_DUE";
  onSelectFilter: (filter: LeadStatusType | "ALL" | "FOLLOW_UP_DUE") => void;
}

export function ClientsSummaryCards({
  metrics,
  activeStatusFilter,
  onSelectFilter,
}: ClientsSummaryCardsProps) {
  const cards = [
    {
      id: "ALL" as const,
      title: "Total Enquiries",
      value: metrics.totalClients,
      icon: Users,
      badge: "All",
      badgeColor: "bg-zinc-100 text-zinc-700 border-zinc-200",
      activeBorder: "border-zinc-950 ring-1 ring-zinc-950",
    },
    {
      id: "ACTIVE_PIPELINE" as const,
      title: "Active Pipeline",
      value: metrics.activePipeline,
      icon: Flame,
      badge: "In Progress",
      badgeColor: "bg-blue-50 text-blue-700 border-blue-200",
      activeBorder: "border-blue-600 ring-1 ring-blue-600",
    },
    {
      id: "TRIAL_BOOKED" as const,
      title: "Free Trials",
      value: metrics.trialBooked,
      icon: CalendarCheck,
      badge: "Booked",
      badgeColor: "bg-amber-50 text-amber-700 border-amber-200",
      activeBorder: "border-amber-600 ring-1 ring-amber-600",
    },
    {
      id: "CONVERTED" as const,
      title: "Converted Members",
      value: metrics.converted,
      icon: CheckCircle2,
      badge: "Joined",
      badgeColor: "bg-emerald-50 text-emerald-700 border-emerald-200",
      activeBorder: "border-emerald-600 ring-1 ring-emerald-600",
    },
    {
      id: "FOLLOW_UP_DUE" as const,
      title: "Follow-ups Due",
      value: metrics.followUpsDue,
      icon: ClockAlert,
      badge: metrics.followUpsDue > 0 ? "Action Req" : "Clear",
      badgeColor:
        metrics.followUpsDue > 0
          ? "bg-rose-50 text-rose-700 border-rose-200"
          : "bg-zinc-100 text-zinc-600 border-zinc-200",
      activeBorder: "border-rose-600 ring-1 ring-rose-600",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {cards.map((c) => {
        const Icon = c.icon;
        const isSelected =
          c.id === "ALL"
            ? activeStatusFilter === "ALL"
            : c.id === "ACTIVE_PIPELINE"
              ? activeStatusFilter === "INTERESTED" || activeStatusFilter === "NEW"
              : activeStatusFilter === c.id;

        return (
          <Card
            key={c.title}
            onClick={() => {
              if (c.id === "ALL") onSelectFilter("ALL");
              else if (c.id === "ACTIVE_PIPELINE") onSelectFilter("INTERESTED");
              else if (c.id === "TRIAL_BOOKED") onSelectFilter("TRIAL_BOOKED");
              else if (c.id === "CONVERTED") onSelectFilter("CONVERTED");
              else if (c.id === "FOLLOW_UP_DUE") onSelectFilter("FOLLOW_UP_DUE");
            }}
            className={`cursor-pointer transition-all duration-150 hover:shadow-xs py-3 px-3.5 bg-white border ${
              isSelected ? c.activeBorder : "border-zinc-200"
            }`}
          >
            <CardContent className="p-0 space-y-1.5">
              <div className="flex items-center justify-between text-zinc-500">
                <span className="text-[11px] font-medium tracking-tight text-zinc-600">
                  {c.title}
                </span>
                <Icon className="h-3.5 w-3.5 text-zinc-400" />
              </div>
              <div className="flex items-baseline justify-between pt-0.5">
                <span className="text-xl font-bold tracking-tight text-zinc-950 font-mono">
                  {c.value}
                </span>
                <Badge
                  variant="outline"
                  className={`text-[10px] font-medium py-0 px-1.5 ${c.badgeColor}`}
                >
                  {c.badge}
                </Badge>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
