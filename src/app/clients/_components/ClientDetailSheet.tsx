"use client";

import Link from "next/link";
import { Calendar, ArrowUpRight, RefreshCw, ChevronDown, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  formatClientGender,
  type LeadStatusType,
  type PriorityType,
  type SerializedClient,
} from "./types";
import { SheetSessionsSection } from "./SheetSessionsSection";
import { SheetTimelineSection } from "./SheetTimelineSection";
import { SheetFollowUpSection } from "./SheetFollowUpSection";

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
  if (!selectedClient) return null;

  const priorityStyle = getPriorityBadgeStyle(selectedClient.effectivePriority);
  const trial = selectedClient.latestTrial;

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-xl p-0 flex flex-col bg-zinc-50/60 overflow-hidden"
      >
        <SheetHeader className="p-4 sm:p-5 border-b border-zinc-200 bg-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-white font-bold text-sm shadow-2xs">
                {getClientInitials(selectedClient.customer.name)}
              </div>
              <div>
                <SheetTitle className="text-base font-bold text-zinc-950 flex items-center gap-2">
                  <span>{selectedClient.customer.name || "Anonymous Prospect"}</span>
                  <Badge
                    variant="outline"
                    className={`text-[10px] font-mono px-1.5 py-0 ${
                      selectedClient.status === "CONVERTED"
                        ? "bg-zinc-950 text-white border-zinc-950"
                        : selectedClient.status === "TRIAL_BOOKED"
                          ? "bg-amber-50 text-amber-900 border-amber-300"
                          : selectedClient.status === "INTERESTED"
                            ? "bg-blue-50 text-blue-900 border-blue-200"
                            : "bg-zinc-100 text-zinc-700 border-zinc-200"
                    }`}
                  >
                    {CLIENT_STATUS_LABELS[selectedClient.status]}
                  </Badge>
                </SheetTitle>
                <SheetDescription className="text-xs text-zinc-500 font-mono mt-0.5">
                  {selectedClient.customer.phoneE164} • Lead ID: {selectedClient.id.slice(-8)}
                </SheetDescription>
              </div>
            </div>
          </div>

          {/* Quick status & priority actions bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 mt-3 border-t border-zinc-100">
            <div className="flex items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={isPending}
                    className="h-7 text-xs border-zinc-200 cursor-pointer inline-flex items-center gap-1"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: priorityStyle.border }}
                    />
                    <span>Priority: {priorityStyle.label}</span>
                    <ChevronDown className="h-3 w-3 opacity-60 ml-0.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="text-xs">
                  <DropdownMenuLabel>Set Lead Priority</DropdownMenuLabel>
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
                  className="h-7 text-xs border-zinc-200 hover:bg-zinc-100 cursor-pointer inline-flex items-center gap-1"
                >
                  <RefreshCw className="h-3 w-3" />
                  Reopen Lead
                </Button>
              ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="xs"
                      disabled={isPending}
                      className="h-7 text-xs bg-zinc-950 text-white hover:bg-zinc-800 cursor-pointer inline-flex items-center gap-1"
                    >
                      <span>Move Stage</span>
                      <ChevronDown className="h-3 w-3 opacity-70 ml-0.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="text-xs">
                    <DropdownMenuLabel>Pipeline Stages</DropdownMenuLabel>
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

            <span className="text-[11px] font-mono text-zinc-400">
              Progress:{" "}
              {ENQUIRY_PROGRESS_LABELS[selectedClient.enquiryProgress] ||
                selectedClient.enquiryProgress}
            </span>
          </div>
        </SheetHeader>

        {/* Feedback alert */}
        {feedback && (
          <div
            className={`px-4 py-2 text-xs flex items-center justify-between ${
              feedback.type === "success"
                ? "bg-emerald-50 text-emerald-800 border-b border-emerald-200"
                : "bg-red-50 text-red-800 border-b border-red-200"
            }`}
          >
            <span>{feedback.message}</span>
            <button onClick={onClearFeedback} className="font-bold text-xs hover:underline ml-2">
              ✕
            </button>
          </div>
        )}

        {/* Scrollable Tabs Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <Tabs defaultValue="overview" className="w-full">
            <TabsList className="grid grid-cols-4 w-full h-9 bg-zinc-200/60 p-0.5 rounded-lg mb-4 text-xs">
              <TabsTrigger value="overview" className="text-xs py-1 cursor-pointer">
                Overview
              </TabsTrigger>
              <TabsTrigger value="journey" className="text-xs py-1 cursor-pointer">
                Journey
              </TabsTrigger>
              <TabsTrigger value="followup" className="text-xs py-1 cursor-pointer">
                Follow-ups
              </TabsTrigger>
              <TabsTrigger value="timeline" className="text-xs py-1 cursor-pointer">
                Timeline
              </TabsTrigger>
            </TabsList>

            {/* Tab 1: Overview */}
            <TabsContent value="overview" className="space-y-4 m-0">
              {/* Demographics & Core Info Card */}
              <div className="rounded-lg border border-zinc-200 bg-white p-4 space-y-3 shadow-2xs text-xs">
                <span className="font-semibold uppercase tracking-wider text-[11px] text-zinc-400 block">
                  Customer Profile &amp; Preferences
                </span>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <span className="text-zinc-400 text-[10px] block">Age / Gender</span>
                    <span className="font-semibold text-zinc-900">
                      {selectedClient.customer.age
                        ? `${selectedClient.customer.age} years`
                        : "Not provided"}{" "}
                      • {formatClientGender(selectedClient.customer.gender) || "Unspecified"}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-400 text-[10px] block">Primary Goal</span>
                    <span className="font-semibold text-zinc-900">
                      {selectedClient.fitnessGoal}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-400 text-[10px] block">Plan Preference</span>
                    <span className="font-semibold text-zinc-900">
                      {selectedClient.membershipPreference}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-400 text-[10px] block">Last Customer Activity</span>
                    <span className="font-mono text-zinc-700">
                      {selectedClient.formattedLastActivity || selectedClient.formattedUpdatedAt}
                    </span>
                  </div>
                </div>

                {selectedClient.convertedPlan && (
                  <div className="pt-2 border-t border-zinc-100 flex items-center justify-between text-emerald-800 bg-emerald-50/50 p-2 rounded">
                    <span className="text-[11px] font-medium">Joined Membership Plan:</span>
                    <span className="font-bold text-xs">{selectedClient.convertedPlan.name}</span>
                  </div>
                )}
              </div>

              {/* Trial Booking Card */}
              <div className="rounded-lg border border-zinc-200 bg-white p-4 space-y-3 shadow-2xs text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold uppercase tracking-wider text-[11px] text-zinc-400">
                    Free Trial Appointment
                  </span>
                  {trial && (
                    <Badge variant="outline" className="text-[10px] font-mono">
                      {CLIENT_TRIAL_STATUS_LABELS[trial.status]}
                    </Badge>
                  )}
                </div>

                {!trial ? (
                  <p className="text-zinc-400 italic">No free trial appointment requested yet.</p>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-zinc-400" />
                      <div>
                        <span className="text-zinc-400 text-[10px] block">Scheduled Time</span>
                        <span className="font-semibold text-zinc-950">{trial.formattedDate}</span>
                      </div>
                    </div>

                    {trial.notes && (
                      <div className="rounded bg-zinc-50 p-2 text-zinc-600 border border-zinc-100">
                        <span className="font-medium text-zinc-700 block text-[10px]">Notes:</span>
                        {trial.notes}
                      </div>
                    )}

                    <div className="pt-2 border-t border-zinc-100 flex flex-wrap gap-1.5">
                      {trial.status === "PENDING" && (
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

                      {(trial.status === "PENDING" ||
                        trial.status === "CONTACTED" ||
                        trial.status === "RESCHEDULED") && (
                        <Button
                          size="xs"
                          onClick={() => onOpenTrialDialog("confirm")}
                          disabled={isPending}
                          className="h-7 text-xs bg-zinc-950 text-white hover:bg-zinc-800 cursor-pointer"
                        >
                          Confirm
                        </Button>
                      )}

                      {(trial.status === "PENDING" ||
                        trial.status === "CONTACTED" ||
                        trial.status === "CONFIRMED" ||
                        trial.status === "RESCHEDULED") && (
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

                      {(trial.status === "CONFIRMED" || trial.status === "RESCHEDULED") && (
                        <>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => onOpenTrialDialog("completed")}
                            disabled={isPending}
                            className="h-7 text-xs border-zinc-200 cursor-pointer"
                          >
                            Completed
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

                      {(trial.status === "PENDING" ||
                        trial.status === "CONTACTED" ||
                        trial.status === "CONFIRMED" ||
                        trial.status === "RESCHEDULED") && (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => onOpenTrialDialog("decline")}
                          disabled={isPending}
                          className="h-7 text-xs text-red-600 border-zinc-200 hover:bg-red-50 cursor-pointer"
                        >
                          Decline
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Latest answers quick view */}
              <div className="rounded-lg border border-zinc-200 bg-white p-4 space-y-2 shadow-2xs text-xs">
                <span className="font-semibold uppercase tracking-wider text-[11px] text-zinc-400 block">
                  Latest Questionnaire Answers ({selectedClient.answers.length})
                </span>
                {selectedClient.answers.length === 0 ? (
                  <p className="text-zinc-400 italic">No answers recorded for this client.</p>
                ) : (
                  <div className="divide-y divide-zinc-100 rounded border border-zinc-100">
                    {selectedClient.answers.map((ans) => (
                      <div key={ans.id} className="p-2 flex justify-between gap-2 text-xs">
                        <span className="text-zinc-500 font-medium text-[11px]">
                          {ans.questionText || ans.questionKey.replace(/_/g, " ")}:
                        </span>
                        <span className="font-semibold text-zinc-950 text-right">
                          {ans.answerValue}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>

            {/* Tab 2: Enquiry Sessions Journey */}
            <TabsContent value="journey" className="m-0">
              <SheetSessionsSection sessions={selectedClient.enquirySessions} />
            </TabsContent>

            {/* Tab 3: Follow-up Management */}
            <TabsContent value="followup" className="m-0">
              <SheetFollowUpSection client={selectedClient} />
            </TabsContent>

            {/* Tab 4: Activity Audit Timeline */}
            <TabsContent value="timeline" className="m-0">
              <SheetTimelineSection activities={selectedClient.activities} />
            </TabsContent>
          </Tabs>
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-zinc-200 bg-white space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-500">Need standalone full page?</span>
            <Button asChild variant="outline" size="xs" className="h-7 text-xs cursor-pointer">
              <Link href={`/leads/${selectedClient.id}`}>
                Open Full Lead Page
                <ArrowUpRight className="h-3 w-3 ml-1" />
              </Link>
            </Button>
          </div>

          <div className="pt-2 border-t border-zinc-100 flex items-center justify-between">
            <p className="text-[11px] text-zinc-400">Permanently remove client records</p>
            <Button
              variant="destructive"
              size="xs"
              onClick={() => onConfirmDeleteClient(selectedClient)}
              disabled={isDeleting || isPending}
              className="h-7 px-2.5 text-xs bg-red-600 hover:bg-red-700 text-white cursor-pointer font-medium"
            >
              <Trash2 className="h-3 w-3 mr-1" />
              Delete Client
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
