"use client";

import { Target } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { formatDateTime as formatDate } from "@/lib/ui-formatters";
import type { SerializedLeadDetail } from "./types";

export function LeadGoalAndSessionsCard({
  fitnessGoal,
  enquirySessions,
}: {
  fitnessGoal: string;
  enquirySessions: SerializedLeadDetail["enquirySessions"];
}) {
  return (
    <Card className="border-zinc-200 bg-white shadow-none">
      <CardHeader className="pb-3 border-b border-zinc-100">
        <CardTitle className="text-sm font-semibold text-zinc-950 flex items-center gap-2">
          <Target className="h-4 w-4 text-zinc-400" />
          Fitness Goals &amp; Enquiry Sessions
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-3 space-y-4 text-xs">
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Primary Goal
          </span>
          <p className="mt-1 font-medium text-zinc-900 text-sm">
            {fitnessGoal === "Not provided" ? (
              <span className="italic text-zinc-400 text-xs">Not provided</span>
            ) : (
              fitnessGoal
            )}
          </p>
        </div>

        <Separator className="bg-zinc-100" />

        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Questionnaire Sessions ({enquirySessions.length})
          </span>
          {enquirySessions.length === 0 ? (
            <p className="mt-2 text-zinc-400 italic">No automated enquiry sessions recorded yet.</p>
          ) : (
            <div className="mt-2 space-y-2">
              {enquirySessions.map((session) => (
                <div
                  key={session.id}
                  className="rounded-md border border-zinc-100 bg-zinc-50 p-2.5"
                >
                  <div className="flex justify-between font-mono text-[11px] text-zinc-500">
                    <span>{session.status.replace(/_/g, " ")}</span>
                    <span>{formatDate(session.startedAt)}</span>
                  </div>
                  {(session.abandonedAt ||
                    session.completedAt ||
                    session.lastCustomerActivityAt) && (
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-zinc-500">
                      {session.lastCustomerActivityAt && (
                        <span>
                          Last customer activity: {formatDate(session.lastCustomerActivityAt)}
                        </span>
                      )}
                      {session.abandonedAt && (
                        <span>Abandoned: {formatDate(session.abandonedAt)}</span>
                      )}
                      {session.completedAt && (
                        <span>Completed: {formatDate(session.completedAt)}</span>
                      )}
                    </div>
                  )}
                  {session.answers.length > 0 && (
                    <div className="mt-2 space-y-1 text-zinc-700 pt-1.5 border-t border-zinc-200/50">
                      {session.answers.map((a) => (
                        <p key={a.id}>
                          <span className="font-medium text-zinc-900 capitalize">
                            {a.questionKey.replace(/_/g, " ")}:
                          </span>{" "}
                          {typeof a.value === "string" ? a.value : JSON.stringify(a.value)}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
