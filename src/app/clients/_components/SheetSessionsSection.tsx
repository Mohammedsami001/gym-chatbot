"use client";

import { MessageSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { SerializedEnquirySession } from "./types";

interface SheetSessionsSectionProps {
  sessions: SerializedEnquirySession[];
}

export function SheetSessionsSection({ sessions }: SheetSessionsSectionProps) {
  if (!sessions || sessions.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-400">
        <MessageSquare className="h-6 w-6 mx-auto mb-2 text-zinc-300" />
        No automated WhatsApp enquiry sessions recorded yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-zinc-500">
        <span className="font-semibold uppercase tracking-wider text-[11px] text-zinc-500">
          Enquiry Journey History ({sessions.length})
        </span>
        <span className="font-mono text-[10px] text-zinc-400">Newest session first</span>
      </div>

      <div className="space-y-3">
        {sessions.map((session, idx) => {
          const isLatest = idx === 0;
          return (
            <div
              key={session.id}
              className={`rounded-lg border bg-white p-3.5 space-y-3 shadow-2xs transition-colors ${
                isLatest ? "border-zinc-300 ring-1 ring-zinc-200" : "border-zinc-200"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className={`text-[10px] font-mono px-1.5 py-0 ${
                      session.status === "COMPLETED"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : session.status === "ACTIVE"
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : "bg-zinc-100 text-zinc-600 border-zinc-200"
                    }`}
                  >
                    {session.status.replace(/_/g, " ")}
                  </Badge>
                  {isLatest && (
                    <span className="text-[10px] font-semibold text-zinc-950 uppercase tracking-wider">
                      Latest
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] text-zinc-500">
                  {session.formattedStartedAt}
                </span>
              </div>

              {/* Session timestamps */}
              <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-500 pt-1 border-t border-zinc-100 font-mono">
                {session.lastCustomerActivityAt && (
                  <div>
                    <span className="text-zinc-400 text-[10px] block">Last Activity:</span>
                    <span>{session.formattedLastActivity || session.lastCustomerActivityAt}</span>
                  </div>
                )}
                {session.completedAt && (
                  <div>
                    <span className="text-zinc-400 text-[10px] block">Completed:</span>
                    <span className="text-emerald-700">Finished</span>
                  </div>
                )}
                {session.abandonedAt && (
                  <div>
                    <span className="text-zinc-400 text-[10px] block">Abandoned:</span>
                    <span className="text-zinc-600">Timed out</span>
                  </div>
                )}
              </div>

              {/* Answers */}
              <div className="space-y-1.5 pt-2 border-t border-zinc-100">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400 block">
                  Responses Recorded ({session.answers.length})
                </span>
                {session.answers.length === 0 ? (
                  <p className="text-[11px] text-zinc-400 italic">No responses in this session.</p>
                ) : (
                  <div className="divide-y divide-zinc-100 rounded border border-zinc-100 bg-zinc-50/50">
                    {session.answers.map((ans) => (
                      <div key={ans.id} className="p-2 text-xs flex justify-between gap-2">
                        <span className="text-zinc-500 font-medium text-[11px]">
                          {ans.questionText || ans.questionKey.replace(/_/g, " ")}:
                        </span>
                        <span className="font-semibold text-zinc-900 text-right">
                          {ans.answerValue}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
