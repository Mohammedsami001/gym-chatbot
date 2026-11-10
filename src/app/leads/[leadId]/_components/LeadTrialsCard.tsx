"use client";

import Link from "next/link";
import { CalendarCheck2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDateTime as formatDate } from "@/lib/ui-formatters";
import type { SerializedLeadDetail } from "./types";

export function LeadTrialsCard({
  trialRequests,
}: {
  trialRequests: SerializedLeadDetail["trialRequests"];
}) {
  return (
    <Card className="border-zinc-200 bg-white shadow-none">
      <CardHeader className="pb-3 border-b border-zinc-100 flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-semibold text-zinc-950 flex items-center gap-2">
          <CalendarCheck2 className="h-4 w-4 text-zinc-400" />
          Trial Requests ({trialRequests.length})
        </CardTitle>
        <Button
          asChild
          variant="ghost"
          size="xs"
          className="h-6 text-[11px] text-zinc-500 hover:text-zinc-950"
        >
          <Link href="/trials">Manage trials →</Link>
        </Button>
      </CardHeader>
      <CardContent className="pt-3 text-xs">
        {trialRequests.length === 0 ? (
          <p className="text-zinc-400 italic">No free-trial requests booked for this lead.</p>
        ) : (
          <div className="space-y-2">
            {trialRequests.map((trial) => (
              <div key={trial.id} className="rounded-md border border-zinc-200 bg-zinc-50/50 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-zinc-950">
                    {formatDate(trial.requestedFor)}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[10px] font-mono px-1.5 py-0 border-zinc-200"
                  >
                    {trial.status.replaceAll("_", " ")}
                  </Badge>
                </div>
                {trial.notes && (
                  <p className="mt-1 text-zinc-500 text-[11px]">Note: {trial.notes}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
