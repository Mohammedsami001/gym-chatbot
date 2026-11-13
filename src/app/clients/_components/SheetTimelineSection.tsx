"use client";

import { Activity } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { SerializedActivity } from "./types";

interface SheetTimelineSectionProps {
  activities: SerializedActivity[];
}

export function SheetTimelineSection({ activities }: SheetTimelineSectionProps) {
  if (!activities || activities.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-400">
        <Activity className="h-6 w-6 mx-auto mb-2 text-zinc-300" />
        No audit activity recorded yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-zinc-500">
        <span className="font-semibold uppercase tracking-wider text-[11px] text-zinc-500">
          Activity Audit Trail ({activities.length})
        </span>
        <span className="font-mono text-[10px] text-zinc-400">Chronological</span>
      </div>

      <div className="relative pl-4 space-y-4 border-l border-zinc-200 text-xs">
        {activities.map((act) => (
          <div key={act.id} className="relative">
            {/* Timeline bullet dot */}
            <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-zinc-950 ring-2 ring-white" />
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium text-zinc-900 leading-snug">{act.description}</p>
                <time className="text-[10px] font-mono text-zinc-400 shrink-0 whitespace-nowrap">
                  {act.formattedCreatedAt}
                </time>
              </div>

              {/* Event type badge */}
              {act.type && (
                <div className="flex items-center gap-1.5 pt-0.5">
                  <Badge
                    variant="outline"
                    className="text-[9px] font-mono py-0 px-1.5 border-zinc-200 text-zinc-600 bg-zinc-50"
                  >
                    {act.type.replace(/_/g, " ")}
                  </Badge>
                </div>
              )}

              {/* Metadata key values */}
              {act.metadata && typeof act.metadata === "object" && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {Object.entries(act.metadata).map(([k, v]) => {
                    if (v === null || v === undefined) return null;
                    return (
                      <Badge
                        key={k}
                        variant="outline"
                        className="text-[10px] font-mono border-zinc-100 text-zinc-600 bg-zinc-50 px-1.5 py-0"
                      >
                        {k}: {String(v)}
                      </Badge>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
