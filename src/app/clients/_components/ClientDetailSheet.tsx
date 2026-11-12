"use client";

import Link from "next/link";
import { X, Calendar, ArrowUpRight, RefreshCw, ChevronDown, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getPriorityBadgeStyle } from "@/lib/priority";
import {
  CLIENT_STATUS_LABELS,
  CLIENT_TRIAL_STATUS_LABELS,
  ENQUIRY_PROGRESS_LABELS,
  getClientInitials,
  type LeadStatusType,
  type PriorityType,
  type SerializedClient,
} from "./types";

interface ClientDetailSheetProps {
  selectedClient: SerializedClient | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  feedback: { type: "success" | "error"; message: string } | null;
  onClearFeedback: () => void;
  isPending: boolean;
  isDeleting: boolean;
  onPriorityChange: (priority: PriorityType | "CLEAR") => void;
  onStatusSelect: (status: LeadStatusType) => void;
  onReopenLead: () => void;
  onMarkTrialContacted: () => void;
  onOpenTrialDialog: (type: "confirm" | "reschedule" | "decline" | "completed" | "no_show") => void;
  onConfirmDeleteClient: (client: SerializedClient) => void;
}

export function ClientDetailSheet({
  selectedClient,
  isOpen,
  onOpenChange,
  feedback,
  onClearFeedback,
  isPending,
  isDeleting,
  onPriorityChange,
  onStatusSelect,
  onReopenLead,
  onMarkTrialContacted,
  onOpenTrialDialog,
  onConfirmDeleteClient,
}: ClientDetailSheetProps) {
  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-[540px] data-[side=right]:w-full data-[side=right]:sm:max-w-[540px] overflow-y-auto p-0 bg-white">
        {selectedClient && (
          <div className="flex flex-col h-full">
            {/* Sheet Header */}
            <SheetHeader className="border-b border-zinc-200 p-6 pr-12 bg-zinc-50/50 text-left">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-white text-sm font-bold">
                    {getClientInitials(selectedClient.customer.name)}
                  </div>
                  <div className="min-w-0">
                    <SheetTitle className="text-base font-bold text-zinc-950 truncate">
                      {selectedClient.customer.name || "Anonymous Prospect"}
                    </SheetTitle>
                    <SheetDescription className="text-xs text-zinc-500 font-mono mt-0.5">
                      {selectedClient.customer.phoneE164}
                    </SheetDescription>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {(() => {
                    const style = getPriorityBadgeStyle(selectedClient.effectivePriority);
                    return (
                      <Badge
                        variant="outline"
                        style={{
                          backgroundColor: style.bg,
                          color: style.text,
                          borderColor: style.border,
                        }}
                        className={`text-[10px] font-medium border ${style.className}`}
                      >
                        {style.label} Priority
                      </Badge>
                    );
                  })()}
                  <Badge
                    variant="outline"
                    className="text-[10px] font-medium bg-white text-zinc-800 border-zinc-200"
                  >
                    {CLIENT_STATUS_LABELS[selectedClient.status]}
                  </Badge>
                  <Badge
                    variant="outline"
                    className="text-[10px] font-medium bg-zinc-50 text-zinc-600 border-zinc-200"
                  >
                    {ENQUIRY_PROGRESS_LABELS[selectedClient.enquiryProgress] ||
                      selectedClient.enquiryProgress}
                  </Badge>
                </div>
              </div>

              {selectedClient.followUpRequired && (
                <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold">
                      <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                      <span>Follow-up Required</span>
                      {selectedClient.followUpStatus && (
                        <span className="text-[10px] font-mono uppercase text-amber-700">
                          ({selectedClient.followUpStatus})
                        </span>
                      )}
                    </div>
                    {selectedClient.followUpNotes && (
                      <p className="mt-1 text-[11px] text-amber-800">
                        {selectedClient.followUpNotes}
                      </p>
                    )}
                  </div>
                  <Link
                    href={`/leads/${selectedClient.id}`}
                    className="shrink-0 text-[11px] font-semibold text-amber-900 underline hover:text-amber-950"
                  >
                    Manage →
                  </Link>
                </div>
              )}

              {feedback && (
                <div
                  className={`mt-4 rounded-md p-2.5 text-xs flex items-center justify-between ${
                    feedback.type === "success"
                      ? "bg-zinc-100 text-zinc-900 border border-zinc-300"
                      : "bg-red-50 text-red-900 border border-red-200"
                  }`}
                >
                  <span>{feedback.message}</span>
                  <button
                    onClick={onClearFeedback}
                    className="text-zinc-500 hover:text-zinc-800 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </SheetHeader>

            {/* Sheet Body */}
            <div className="p-6 space-y-6 flex-1">
              {/* Quick Status and Priority Controls */}
              <div className="rounded-lg border border-zinc-200 bg-white p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-zinc-950">
                    Lead Pipeline Management
                  </span>
                  <div className="flex items-center gap-2">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="outline"
                          size="xs"
                          disabled={isPending}
                          className="h-7 text-xs border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50 hover:text-zinc-900 cursor-pointer inline-flex items-center gap-1.5 font-medium transition-colors"
                        >
                          <span>Priority: {selectedClient.effectivePriority}</span>
                          <ChevronDown className="h-3.5 w-3.5 text-zinc-500 shrink-0 opacity-70" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="text-xs">
                        <DropdownMenuLabel>Set Priority Override</DropdownMenuLabel>
                        <DropdownMenuItem
                          onClick={() => onPriorityChange("HIGH")}
                          className="cursor-pointer"
                        >
                          High Priority
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => onPriorityChange("MEDIUM")}
                          className="cursor-pointer"
                        >
                          Medium Priority
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => onPriorityChange("LOW")}
                          className="cursor-pointer"
                        >
                          Low Priority
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => onPriorityChange("CLEAR")}
                          className="cursor-pointer"
                        >
                          Reset to Auto
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>

                    {selectedClient.status === "LOST" || selectedClient.status === "CONVERTED" ? (
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={onReopenLead}
                        disabled={isPending}
                        className="h-7 text-xs border-zinc-200 hover:bg-zinc-100 cursor-pointer inline-flex items-center gap-1 font-medium"
                      >
                        <RefreshCw className="h-3 w-3 mr-1" />
                        Reopen Lead
                      </Button>
                    ) : (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="outline"
                            size="xs"
                            disabled={isPending}
                            className="h-7 text-xs border-zinc-900 bg-zinc-950 text-white hover:bg-zinc-800 hover:text-white cursor-pointer inline-flex items-center gap-1.5 font-medium transition-colors"
                          >
                            <span>Update Status</span>
                            <ChevronDown className="h-3.5 w-3.5 text-zinc-400 shrink-0 opacity-70" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="text-xs">
                          <DropdownMenuLabel>Move to Pipeline Stage</DropdownMenuLabel>
                          <DropdownMenuItem
                            onClick={() => onStatusSelect("INTERESTED")}
                            className="cursor-pointer"
                          >
                            Interested
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => onStatusSelect("TRIAL_BOOKED")}
                            className="cursor-pointer"
                          >
                            Trial Booked
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => onStatusSelect("CONVERTED")}
                            className="cursor-pointer"
                          >
                            Mark Joined (Member)
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => onStatusSelect("LOST")}
                            className="text-red-600 focus:text-red-700 cursor-pointer"
                          >
                            Mark as Lost...
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-zinc-100 text-xs">
                  <div>
                    <span className="text-zinc-400 block text-[11px]">Enquiry Created</span>
                    <span className="font-medium text-zinc-800">
                      {selectedClient.formattedCreatedAt}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-400 block text-[11px]">Last Updated</span>
                    <span className="font-medium text-zinc-800">
                      {selectedClient.formattedUpdatedAt}
                    </span>
                  </div>
                </div>
              </div>

              {/* Submitted Questionnaire Answers */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                    Submitted Questionnaire Responses
                  </h4>
                  <span className="text-[11px] text-zinc-400 font-mono">
                    {selectedClient.answers.length} answers
                  </span>
                </div>

                {selectedClient.answers.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-400">
                    No questionnaire answers recorded yet for this client.
                  </div>
                ) : (
                  <div className="rounded-lg border border-zinc-200 bg-white divide-y divide-zinc-100 overflow-hidden">
                    {selectedClient.answers.map((ans) => (
                      <div key={ans.id} className="p-3 text-xs space-y-1">
                        <p className="text-zinc-500 font-medium text-[11px]">
                          {ans.questionText || ans.questionKey}
                        </p>
                        <p className="font-semibold text-zinc-950">{ans.answerValue}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Trial Request Details and Actions */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                    Trial Booking / Appointment
                  </h4>
                  {selectedClient.latestTrial && (
                    <Badge variant="outline" className="text-[10px] font-mono">
                      {CLIENT_TRIAL_STATUS_LABELS[selectedClient.latestTrial.status]}
                    </Badge>
                  )}
                </div>

                {!selectedClient.latestTrial ? (
                  <div className="rounded-lg border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-400">
                    No trial booking requested by this customer.
                  </div>
                ) : (
                  <div className="rounded-lg border border-zinc-200 bg-white p-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs">
                      <Calendar className="h-4 w-4 text-zinc-400" />
                      <div>
                        <span className="text-zinc-400 text-[11px] block">
                          Requested Appointment Time
                        </span>
                        <span className="font-semibold text-zinc-950">
                          {selectedClient.latestTrial.formattedDate}
                        </span>
                      </div>
                    </div>

                    {selectedClient.latestTrial.notes && (
                      <div className="rounded bg-zinc-50 p-2.5 text-xs text-zinc-600 border border-zinc-100">
                        <span className="font-medium text-zinc-800 block text-[11px]">Notes:</span>
                        {selectedClient.latestTrial.notes}
                      </div>
                    )}

                    <div className="pt-2 border-t border-zinc-100 flex flex-wrap gap-2">
                      {selectedClient.latestTrial.status === "PENDING" && (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={onMarkTrialContacted}
                          disabled={isPending}
                          className="h-7 text-xs border-zinc-200 cursor-pointer"
                        >
                          Mark Contacted
                        </Button>
                      )}

                      {(selectedClient.latestTrial.status === "PENDING" ||
                        selectedClient.latestTrial.status === "CONTACTED" ||
                        selectedClient.latestTrial.status === "RESCHEDULED") && (
                        <Button
                          size="xs"
                          onClick={() => onOpenTrialDialog("confirm")}
                          disabled={isPending}
                          className="h-7 text-xs bg-zinc-950 text-white hover:bg-zinc-800 cursor-pointer"
                        >
                          Confirm Appointment
                        </Button>
                      )}

                      {(selectedClient.latestTrial.status === "PENDING" ||
                        selectedClient.latestTrial.status === "CONTACTED" ||
                        selectedClient.latestTrial.status === "CONFIRMED" ||
                        selectedClient.latestTrial.status === "RESCHEDULED") && (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => onOpenTrialDialog("reschedule")}
                          disabled={isPending}
                          className="h-7 text-xs border-zinc-200 cursor-pointer"
                        >
                          Reschedule
                        </Button>
                      )}

                      {(selectedClient.latestTrial.status === "CONFIRMED" ||
                        selectedClient.latestTrial.status === "RESCHEDULED") && (
                        <>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => onOpenTrialDialog("completed")}
                            disabled={isPending}
                            className="h-7 text-xs border-zinc-200 cursor-pointer"
                          >
                            Mark Completed
                          </Button>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => onOpenTrialDialog("no_show")}
                            disabled={isPending}
                            className="h-7 text-xs border-zinc-200 cursor-pointer"
                          >
                            No-Show
                          </Button>
                        </>
                      )}

                      {(selectedClient.latestTrial.status === "PENDING" ||
                        selectedClient.latestTrial.status === "CONTACTED" ||
                        selectedClient.latestTrial.status === "CONFIRMED" ||
                        selectedClient.latestTrial.status === "RESCHEDULED") && (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => onOpenTrialDialog("decline")}
                          disabled={isPending}
                          className="h-7 text-xs text-red-600 border-zinc-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          Decline
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Direct Link to historical page */}
              <div className="pt-2 border-t border-zinc-100 flex items-center justify-between text-xs">
                <span className="text-zinc-500">Need full event audit log?</span>
                <Button asChild variant="outline" size="xs" className="h-7 text-xs cursor-pointer">
                  <Link href={`/leads/${selectedClient.id}`}>
                    Open Full Lead Page
                    <ArrowUpRight className="h-3 w-3 ml-1" />
                  </Link>
                </Button>
              </div>

              {/* Danger Zone: Delete Client Action */}
              <div className="pt-4 border-t border-zinc-200 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-red-600">Delete Client Record</p>
                  <p className="text-[11px] text-zinc-500">
                    Permanently removes lead, trial, and answers.
                  </p>
                </div>
                <Button
                  variant="destructive"
                  size="xs"
                  onClick={() => onConfirmDeleteClient(selectedClient)}
                  disabled={isDeleting || isPending}
                  className="h-7 px-2.5 text-xs bg-red-600 hover:bg-red-700 text-white cursor-pointer font-medium"
                >
                  <Trash2 className="h-3.5 w-3.5 mr-1" />
                  Delete Client
                </Button>
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
