"use client";

import { Activity } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateTime as formatDate } from "@/lib/ui-formatters";
import type { SerializedActivity } from "./types";

export function LeadActivityTimeline({ activities }: { activities: SerializedActivity[] }) {
  return (
    <Card className="border-zinc-200 bg-white shadow-none">
      <CardHeader className="pb-3 border-b border-zinc-100 flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-sm font-semibold text-zinc-950 flex items-center gap-2">
            <Activity className="h-4 w-4 text-zinc-400" />
            Activity Timeline
          </CardTitle>
          <CardDescription className="text-xs text-zinc-500">
            Audit log of status updates, priority overrides, and conversions
          </CardDescription>
        </div>
        <span className="text-xs font-mono text-zinc-400">
          {activities.length} {activities.length === 1 ? "event" : "events"}
        </span>
      </CardHeader>
      <CardContent className="pt-4">
        {activities.length === 0 ? (
          <p className="text-xs text-zinc-400 italic">No activity recorded yet.</p>
        ) : (
          <div className="relative pl-4 space-y-4 border-l border-zinc-200">
            {activities.map((act) => (
              <div key={act.id} className="relative">
                <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-zinc-950" />
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900">{act.description}</p>
                    {act.metadata && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {Object.entries(act.metadata).map(([k, v]) => {
                          if (v === null || v === undefined) return null;
                          return (
                            <Badge
                              key={k}
                              variant="outline"
                              className="text-[10px] font-mono border-zinc-200 text-zinc-600 px-1 py-0"
                            >
                              {k}: {String(v)}
                            </Badge>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <time className="text-[11px] font-mono text-zinc-400 whitespace-nowrap">
                    {formatDate(act.createdAt)}
                  </time>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
