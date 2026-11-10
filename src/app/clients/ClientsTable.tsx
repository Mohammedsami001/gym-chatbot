"use client";

import * as React from "react";
import Link from "next/link";
import {
  Search,
  X,
  Users,
  Eye,
  Calendar,
  ArrowUpRight,
  RefreshCw,
  ChevronDown,
  Trash2,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  updateLeadStatusAction,
  updatePriorityOverrideAction,
  recordLeadConversionAction,
  reopenLeadAction,
  deleteLeadAction,
} from "@/app/leads/[leadId]/actions";
import {
  markTrialContactedAction,
  confirmTrialAction,
  rescheduleTrialAction,
  declineTrialAction,
  markTrialCompletedAction,
  markTrialNoShowAction,
} from "@/app/trials/actions";
import { getPriorityBadgeStyle } from "@/lib/priority";

export type LeadStatusType =
  | "NEW"
  | "INTERESTED"
  | "TRIAL_BOOKED"
  | "CONVERTED"
  | "LOST";

export type PriorityType = "HIGH" | "MEDIUM" | "LOW";

export type TrialStatusType =
  | "PENDING"
  | "CONTACTED"
  | "CONFIRMED"
  | "RESCHEDULED"
  | "COMPLETED"
  | "DECLINED"
  | "NO_SHOW";

export interface SerializedAnswer {
  id: string;
  questionKey: string;
  questionText: string;
  answerValue: string;
  answeredAt: string;
}

export interface SerializedTrial {
  id: string;
  status: TrialStatusType;
  requestedFor: string;
  formattedDate: string;
  notes: string | null;
  createdAt: string;
}

export interface SerializedClient {
  id: string;
  status: LeadStatusType;
  calculatedPriority: PriorityType;
  priorityOverride: PriorityType | null;
  effectivePriority: PriorityType;
  createdAt: string;
  formattedCreatedAt: string;
  updatedAt: string;
  formattedUpdatedAt: string;
  customer: {
    id: string;
    name: string | null;
    phoneE164: string;
    age: number | null;
    gender: string | null;
  };
  fitnessGoal: string;
  latestTrial: SerializedTrial | null;
  answers: SerializedAnswer[];
}

export interface SerializedPlan {
  id: string;
  name: string;
  price: number;
  durationLabel: string;
  currency: string;
}

interface ClientsTableProps {
  initialClients: SerializedClient[];
  activePlans: SerializedPlan[];
}

const statusLabels: Record<LeadStatusType, string> = {
  NEW: "New",
  INTERESTED: "Interested",
  TRIAL_BOOKED: "Trial Booked",
  CONVERTED: "Joined",
  LOST: "Lost",
};

const trialStatusLabels: Record<TrialStatusType, string> = {
  PENDING: "Pending",
  CONTACTED: "Contacted",
  CONFIRMED: "Confirmed",
  RESCHEDULED: "Rescheduled",
  COMPLETED: "Completed",
  DECLINED: "Declined",
  NO_SHOW: "No Show",
};

function formatGender(gender: string | null): string | null {
  if (!gender) return null;
  if (gender === "PREFER_NOT_TO_SAY") return "Unspecified";
  return gender.charAt(0).toUpperCase() + gender.slice(1).toLowerCase();
}

function getInitials(name: string | null): string {
  if (!name) return "CL";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function ClientsTable({ initialClients, activePlans }: ClientsTableProps) {
  const [clients, setClients] = React.useState<SerializedClient[]>(initialClients);
  const [prevInitialClients, setPrevInitialClients] = React.useState<SerializedClient[]>(initialClients);

  if (initialClients !== prevInitialClients) {
    setPrevInitialClients(initialClients);
    setClients(initialClients);
  }

  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedClientId, setSelectedClientId] = React.useState<string | null>(null);
  const [isSheetOpen, setIsSheetOpen] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Global Page-level toast notification
  const [pageFeedback, setPageFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Delete Client Confirmation States
  const [clientToDelete, setClientToDelete] = React.useState<SerializedClient | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  // Trial Action Dialog States
  const [trialDialogType, setTrialDialogType] = React.useState<
    "confirm" | "reschedule" | "decline" | "completed" | "no_show" | null
  >(null);
  const [availabilityChecked, setAvailabilityChecked] = React.useState(false);
  const [trialProposedTime, setTrialProposedTime] = React.useState("");
  const [trialNotes, setTrialNotes] = React.useState("");

  // Status Action Modal States
  const [isConversionModalOpen, setIsConversionModalOpen] = React.useState(false);
  const [isLostModalOpen, setIsLostModalOpen] = React.useState(false);
  const [lostReason, setLostReason] = React.useState("");
  const [selectedPlanId, setSelectedPlanId] = React.useState("");
  const [conversionDate, setConversionDate] = React.useState("");
  const [conversionNotes, setConversionNotes] = React.useState("");

  const selectedClient = React.useMemo(() => {
    if (!selectedClientId) return null;
    return clients.find((c) => c.id === selectedClientId) ?? null;
  }, [clients, selectedClientId]);

  // Filter clients by search query
  const filteredClients = React.useMemo(() => {
    if (!searchQuery.trim()) return clients;
    const q = searchQuery.toLowerCase();
    return clients.filter((c) => {
      const name = (c.customer.name || "").toLowerCase();
      const phone = c.customer.phoneE164.toLowerCase();
      const goal = c.fitnessGoal.toLowerCase();
      const status = statusLabels[c.status]?.toLowerCase() || "";
      const priority = c.effectivePriority.toLowerCase();
      const trialStatus = c.latestTrial
        ? trialStatusLabels[c.latestTrial.status]?.toLowerCase() || ""
        : "";
      return (
        name.includes(q) ||
        phone.includes(q) ||
        goal.includes(q) ||
        status.includes(q) ||
        priority.includes(q) ||
        trialStatus.includes(q)
      );
    });
  }, [clients, searchQuery]);

  const openClientDetail = (client: SerializedClient) => {
    setSelectedClientId(client.id);
    setIsSheetOpen(true);
    setFeedback(null);
  };

  // Open trial dialog with local time formatting (Devin's fix: no UTC shift)
  const openTrialDialog = (
    type: "confirm" | "reschedule" | "decline" | "completed" | "no_show"
  ) => {
    if (!selectedClient?.latestTrial) return;
    setTrialDialogType(type);
    setTrialNotes("");
    setAvailabilityChecked(false);
    if (type === "reschedule") {
      try {
        const current = new Date(selectedClient.latestTrial.requestedFor);
        const tomorrow = new Date(current.getTime() + 24 * 60 * 60 * 1000);
        const isoLocal = new Date(
          tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000
        )
          .toISOString()
          .slice(0, 16);
        setTrialProposedTime(isoLocal);
      } catch {
        setTrialProposedTime("");
      }
    }
  };

  const closeTrialDialog = () => {
    setTrialDialogType(null);
    setTrialNotes("");
    setAvailabilityChecked(false);
  };

  // Trial Confirm Handler (Devin's fix: requires explicit availability checkbox)
  const handleConfirmTrialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient?.latestTrial) return;
    if (!availabilityChecked) {
      setFeedback({
        type: "error",
        message: "You must confirm trainer availability and customer agreement.",
      });
      return;
    }
    const trialId = selectedClient.latestTrial.id;
    startTransition(async () => {
      const res = await confirmTrialAction(trialId, availabilityChecked, trialNotes);
      if (res.success) {
        closeTrialDialog();
        setFeedback({
          type: "success",
          message: res.message || "Trial appointment confirmed.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to confirm trial.",
        });
      }
    });
  };

  // Trial Reschedule Handler
  const handleRescheduleTrialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient?.latestTrial) return;
    if (!trialProposedTime) {
      setFeedback({
        type: "error",
        message: "Please choose a proposed reschedule date and time.",
      });
      return;
    }
    const trialId = selectedClient.latestTrial.id;
    startTransition(async () => {
      const res = await rescheduleTrialAction(trialId, trialProposedTime, trialNotes);
      if (res.success) {
        closeTrialDialog();
        setFeedback({
          type: "success",
          message: res.message || "Trial appointment rescheduled.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to reschedule trial.",
        });
      }
    });
  };

  // Trial Decline Handler (Devin's fix: works for pending, contacted, confirmed, rescheduled)
  const handleDeclineTrialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient?.latestTrial) return;
    const trialId = selectedClient.latestTrial.id;
    startTransition(async () => {
      const res = await declineTrialAction(trialId, trialNotes);
      if (res.success) {
        closeTrialDialog();
        setFeedback({
          type: "success",
          message: res.message || "Trial request declined.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to decline trial.",
        });
      }
    });
  };

  // Trial Completed / No-Show Handler
  const handleTrialOutcomeSubmit = (
    e: React.FormEvent,
    action: "completed" | "no_show"
  ) => {
    e.preventDefault();
    if (!selectedClient?.latestTrial) return;
    const trialId = selectedClient.latestTrial.id;
    startTransition(async () => {
      const res =
        action === "completed"
          ? await markTrialCompletedAction(trialId, trialNotes)
          : await markTrialNoShowAction(trialId, trialNotes);
      if (res.success) {
        closeTrialDialog();
        setFeedback({
          type: "success",
          message: res.message || "Trial status updated.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to update trial.",
        });
      }
    });
  };

  // Mark Trial Contacted
  const handleMarkTrialContacted = () => {
    if (!selectedClient?.latestTrial) return;
    const trialId = selectedClient.latestTrial.id;
    startTransition(async () => {
      const res = await markTrialContactedAction(trialId);
      if (res.success) {
        setFeedback({
          type: "success",
          message: res.message || "Marked trial as contacted.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to update trial status.",
        });
      }
    });
  };

  // Lead Priority Changer
  const handlePriorityChange = (priority: PriorityType | "CLEAR") => {
    if (!selectedClient) return;
    const clientId = selectedClient.id;
    startTransition(async () => {
      const res = await updatePriorityOverrideAction(
        clientId,
        priority === "CLEAR" ? null : priority
      );
      if (res.success) {
        setFeedback({
          type: "success",
          message: res.message || "Priority updated.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to update priority.",
        });
      }
    });
  };

  // Lead Status Changer
  const handleStatusSelect = (newStatus: LeadStatusType) => {
    if (!selectedClient) return;
    if (newStatus === "CONVERTED") {
      setConversionDate(new Date().toISOString().split("T")[0]);
      setIsConversionModalOpen(true);
      return;
    }
    if (newStatus === "LOST") {
      setLostReason("");
      setIsLostModalOpen(true);
      return;
    }

    const clientId = selectedClient.id;
    startTransition(async () => {
      const res = await updateLeadStatusAction(clientId, newStatus);
      if (res.success) {
        setFeedback({
          type: "success",
          message: res.message || `Status updated to ${statusLabels[newStatus]}.`,
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to update status.",
        });
      }
    });
  };

  // Lost Lead Confirm (Devin's fix: preserves lostReason in history)
  const handleConfirmLostSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    const clientId = selectedClient.id;
    startTransition(async () => {
      const res = await updateLeadStatusAction(clientId, "LOST", lostReason);
      if (res.success) {
        setIsLostModalOpen(false);
        setLostReason("");
        setFeedback({
          type: "success",
          message: res.message || "Lead marked as Lost.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to mark lead as lost.",
        });
      }
    });
  };

  // Conversion Confirm
  const handleConfirmConversionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    if (!selectedPlanId || !conversionDate) {
      setFeedback({
        type: "error",
        message: "Please select a membership plan and conversion date.",
      });
      return;
    }
    const clientId = selectedClient.id;
    startTransition(async () => {
      const res = await recordLeadConversionAction(
        clientId,
        selectedPlanId,
        conversionDate,
        conversionNotes
      );
      if (res.success) {
        setIsConversionModalOpen(false);
        setConversionNotes("");
        setFeedback({
          type: "success",
          message: res.message || "Lead marked as joined!",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to record conversion.",
        });
      }
    });
  };

  // Reopen Lead
  const handleReopenLead = () => {
    if (!selectedClient) return;
    const clientId = selectedClient.id;
    startTransition(async () => {
      const res = await reopenLeadAction(clientId);
      if (res.success) {
        setFeedback({
          type: "success",
          message: res.message || "Lead reopened.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to reopen lead.",
        });
      }
    });
  };

  // Open Delete Confirmation Dialog
  const confirmDeleteClient = (client: SerializedClient) => {
    setClientToDelete(client);
  };

  // Execute Deletion
  const handleDeleteClientConfirm = async () => {
    if (!clientToDelete) return;
    const target = clientToDelete;
    setIsDeleting(true);

    try {
      const res = await deleteLeadAction(target.id);

      if (res.success) {
        // Optimistically remove client from list immediately
        setClients((prev) => prev.filter((c) => c.id !== target.id));

        // If sheet is open for this client, close it
        if (selectedClientId === target.id) {
          setIsSheetOpen(false);
          setSelectedClientId(null);
          setFeedback(null);
        }

        setClientToDelete(null);
        setPageFeedback({
          type: "success",
          message: `Client ${target.customer.name || target.customer.phoneE164} was permanently deleted.`,
        });
      } else {
        const errorMsg = res.error || "Failed to delete client.";
        if (selectedClientId === target.id) {
          setFeedback({
            type: "error",
            message: errorMsg,
          });
        }
        setPageFeedback({
          type: "error",
          message: errorMsg,
        });
        setClientToDelete(null);
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "An unexpected error occurred.";
      if (selectedClientId === target.id) {
        setFeedback({
          type: "error",
          message: errorMsg,
        });
      }
      setPageFeedback({
        type: "error",
        message: errorMsg,
      });
      setClientToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Page Toast / Feedback Notification */}
      {pageFeedback && (
        <div
          className={`rounded-lg p-3 text-xs flex items-center justify-between border shadow-xs transition-all ${
            pageFeedback.type === "success"
              ? "bg-zinc-900 text-white border-zinc-950"
              : "bg-red-50 text-red-900 border-red-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {pageFeedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
            )}
            <span className="font-medium">{pageFeedback.message}</span>
          </div>
          <button
            onClick={() => setPageFeedback(null)}
            className="text-zinc-400 hover:text-white cursor-pointer ml-3"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search and stats bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <Input
            type="search"
            placeholder="Search by name, phone, fitness goal..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9 pl-9 pr-8 text-xs bg-white border-zinc-200 focus-visible:ring-zinc-950"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-zinc-600"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <span>
            Showing <strong className="font-semibold text-zinc-900">{filteredClients.length}</strong> of{" "}
            {clients.length} enquiries
          </span>
        </div>
      </div>

      {/* Main Clients Table */}
      <div className="rounded-lg border border-zinc-200 bg-white overflow-hidden shadow-xs">
        <Table>
          <TableHeader>
            <TableRow className="bg-zinc-50/80 hover:bg-zinc-50/80 border-b border-zinc-200">
              <TableHead className="w-[200px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
                Customer Name
              </TableHead>
              <TableHead className="w-[140px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
                WhatsApp Phone
              </TableHead>
              <TableHead className="w-[110px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
                Age / Gender
              </TableHead>
              <TableHead className="min-w-[150px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
                Fitness Goal
              </TableHead>
              <TableHead className="w-[110px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
                Enquiry Date
              </TableHead>
              <TableHead className="w-[110px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
                Lead Status
              </TableHead>
              <TableHead className="w-[90px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
                Priority
              </TableHead>
              <TableHead className="w-[120px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
                Trial Status
              </TableHead>
              <TableHead className="w-[80px] text-right text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
                Action
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredClients.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="h-44 text-center">
                  <div className="flex flex-col items-center justify-center text-center">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 mb-2">
                      <Users className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-medium text-zinc-900">
                      {searchQuery ? "No matching clients found" : "No client enquiries yet"}
                    </p>
                    <p className="text-xs text-zinc-500 mt-1 max-w-sm">
                      {searchQuery
                        ? "Try clearing your search query to see all enquiries."
                        : "Customer enquiries submitted through WhatsApp will automatically populate here."}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredClients.map((client) => {
                const trial = client.latestTrial;
                return (
                  <TableRow
                    key={client.id}
                    onClick={() => openClientDetail(client)}
                    className="cursor-pointer hover:bg-zinc-50/80 transition-colors"
                  >
                    {/* Name */}
                    <TableCell className="font-medium py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-100 border border-zinc-200 text-[10px] font-bold text-zinc-700">
                          {getInitials(client.customer.name)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-zinc-950">
                            {client.customer.name || "Anonymous Prospect"}
                          </p>
                          <p className="text-[10px] text-zinc-400 font-mono">
                            ID: {client.id.slice(-6)}
                          </p>
                        </div>
                      </div>
                    </TableCell>

                    {/* Phone */}
                    <TableCell className="py-3 font-mono text-xs text-zinc-600">
                      {client.customer.phoneE164}
                    </TableCell>

                    {/* Age / Gender */}
                    <TableCell className="py-3 text-xs text-zinc-600">
                      {client.customer.age ? `${client.customer.age} yrs` : "—"}{" "}
                      {client.customer.gender && (
                        <span className="text-zinc-400 text-[11px]">
                          ({formatGender(client.customer.gender)})
                        </span>
                      )}
                    </TableCell>

                    {/* Fitness Goal */}
                    <TableCell className="py-3 text-xs text-zinc-800">
                      <span className="line-clamp-1">{client.fitnessGoal}</span>
                    </TableCell>

                    {/* Date */}
                    <TableCell className="py-3 text-xs text-zinc-500 font-mono">
                      {client.formattedCreatedAt}
                    </TableCell>

                    {/* Lead Status */}
                    <TableCell className="py-3">
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-medium py-0.5 px-2 ${
                          client.status === "CONVERTED"
                            ? "bg-zinc-950 text-white border-zinc-950"
                            : client.status === "TRIAL_BOOKED"
                            ? "bg-zinc-100 text-zinc-900 border-zinc-300"
                            : client.status === "INTERESTED"
                            ? "bg-zinc-100 text-zinc-800 border-zinc-200"
                            : client.status === "LOST"
                            ? "bg-zinc-100 text-zinc-400 border-zinc-200 line-through"
                            : "bg-white text-zinc-700 border-zinc-200"
                        }`}
                      >
                        {statusLabels[client.status]}
                      </Badge>
                    </TableCell>

                    {/* Priority */}
                    <TableCell className="py-3">
                      {(() => {
                        const style = getPriorityBadgeStyle(client.effectivePriority);
                        return (
                          <Badge
                            variant="outline"
                            style={{
                              backgroundColor: style.bg,
                              color: style.text,
                              borderColor: style.border,
                            }}
                            className={`text-[10px] font-medium py-0.5 px-1.5 border ${style.className}`}
                          >
                            {style.label}
                          </Badge>
                        );
                      })()}
                    </TableCell>

                    {/* Trial Status */}
                    <TableCell className="py-3">
                      {trial ? (
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-medium py-0.5 px-1.5 ${
                            trial.status === "CONFIRMED"
                              ? "bg-zinc-950 text-white border-zinc-950"
                              : trial.status === "PENDING"
                              ? "bg-zinc-100 text-zinc-900 border-zinc-400 font-semibold"
                              : trial.status === "COMPLETED"
                              ? "bg-zinc-100 text-zinc-800 border-zinc-300"
                              : trial.status === "DECLINED"
                              ? "bg-zinc-100 text-zinc-400 border-zinc-200"
                              : "bg-white text-zinc-600 border-zinc-200"
                          }`}
                        >
                          {trialStatusLabels[trial.status]}
                        </Badge>
                      ) : (
                        <span className="text-zinc-400 text-xs">—</span>
                      )}
                    </TableCell>

                    {/* Actions */}
                    <TableCell className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => openClientDetail(client)}
                          className="h-7 px-2 text-xs text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5 mr-1" />
                          View
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            confirmDeleteClient(client);
                          }}
                          disabled={isDeleting}
                          className="h-7 w-7 p-0 text-zinc-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Delete client"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span className="sr-only">Delete client</span>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Customer Detail Sheet */}
      <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
        <SheetContent className="w-full sm:max-w-[540px] data-[side=right]:w-full data-[side=right]:sm:max-w-[540px] overflow-y-auto p-0 bg-white">
          {selectedClient && (
            <div className="flex flex-col h-full">
              {/* Sheet Header */}
              <SheetHeader className="border-b border-zinc-200 p-6 pr-12 bg-zinc-50/50 text-left">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-white text-sm font-bold">
                      {getInitials(selectedClient.customer.name)}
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
                      {statusLabels[selectedClient.status]}
                    </Badge>
                  </div>
                </div>

                {/* Feedback Banner */}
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
                      onClick={() => setFeedback(null)}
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
                      {/* Priority Selector */}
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
                          <DropdownMenuItem onClick={() => handlePriorityChange("HIGH")} className="cursor-pointer">
                            High Priority
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handlePriorityChange("MEDIUM")} className="cursor-pointer">
                            Medium Priority
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handlePriorityChange("LOW")} className="cursor-pointer">
                            Low Priority
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => handlePriorityChange("CLEAR")} className="cursor-pointer">
                            Reset to Auto
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>

                      {/* Status Selector */}
                      {selectedClient.status === "LOST" ||
                      selectedClient.status === "CONVERTED" ? (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={handleReopenLead}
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
                            <DropdownMenuItem onClick={() => handleStatusSelect("INTERESTED")} className="cursor-pointer">
                              Interested
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleStatusSelect("TRIAL_BOOKED")} className="cursor-pointer">
                              Trial Booked
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleStatusSelect("CONVERTED")} className="cursor-pointer">
                              Mark Joined (Member)
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() => handleStatusSelect("LOST")}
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
                          <p className="font-semibold text-zinc-950">
                            {ans.answerValue}
                          </p>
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
                        {trialStatusLabels[selectedClient.latestTrial.status]}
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

                      {/* Trial Action Buttons with all Devin fixes */}
                      <div className="pt-2 border-t border-zinc-100 flex flex-wrap gap-2">
                        {/* Contacted */}
                        {selectedClient.latestTrial.status === "PENDING" && (
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={handleMarkTrialContacted}
                            disabled={isPending}
                            className="h-7 text-xs border-zinc-200 cursor-pointer"
                          >
                            Mark Contacted
                          </Button>
                        )}

                        {/* Confirm button (Devin fix: available on PENDING, CONTACTED, and RESCHEDULED) */}
                        {(selectedClient.latestTrial.status === "PENDING" ||
                          selectedClient.latestTrial.status === "CONTACTED" ||
                          selectedClient.latestTrial.status === "RESCHEDULED") && (
                          <Button
                            size="xs"
                            onClick={() => openTrialDialog("confirm")}
                            disabled={isPending}
                            className="h-7 text-xs bg-zinc-950 text-white hover:bg-zinc-800 cursor-pointer"
                          >
                            Confirm Appointment
                          </Button>
                        )}

                        {/* Reschedule */}
                        {(selectedClient.latestTrial.status === "PENDING" ||
                          selectedClient.latestTrial.status === "CONTACTED" ||
                          selectedClient.latestTrial.status === "CONFIRMED" ||
                          selectedClient.latestTrial.status === "RESCHEDULED") && (
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => openTrialDialog("reschedule")}
                            disabled={isPending}
                            className="h-7 text-xs border-zinc-200 cursor-pointer"
                          >
                            Reschedule
                          </Button>
                        )}

                        {/* Completed / No-Show */}
                        {(selectedClient.latestTrial.status === "CONFIRMED" ||
                          selectedClient.latestTrial.status === "RESCHEDULED") && (
                          <>
                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => openTrialDialog("completed")}
                              disabled={isPending}
                              className="h-7 text-xs border-zinc-200 cursor-pointer"
                            >
                              Mark Completed
                            </Button>
                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => openTrialDialog("no_show")}
                              disabled={isPending}
                              className="h-7 text-xs border-zinc-200 cursor-pointer"
                            >
                              No-Show
                            </Button>
                          </>
                        )}

                        {/* Decline (Devin fix: available on PENDING, CONTACTED, CONFIRMED, and RESCHEDULED) */}
                        {(selectedClient.latestTrial.status === "PENDING" ||
                          selectedClient.latestTrial.status === "CONTACTED" ||
                          selectedClient.latestTrial.status === "CONFIRMED" ||
                          selectedClient.latestTrial.status === "RESCHEDULED") && (
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => openTrialDialog("decline")}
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
                    <p className="text-[11px] text-zinc-500">Permanently removes lead, trial, and answers.</p>
                  </div>
                  <Button
                    variant="destructive"
                    size="xs"
                    onClick={() => confirmDeleteClient(selectedClient)}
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

      {/* Trial Action Dialogs (Confirm, Reschedule, Decline, Outcome) */}
      <Dialog open={trialDialogType !== null} onOpenChange={(open) => !open && closeTrialDialog()}>
        <DialogContent className="sm:max-w-md bg-white">
          {trialDialogType === "confirm" && (
            <form onSubmit={handleConfirmTrialSubmit}>
              <DialogHeader>
                <DialogTitle className="text-sm font-bold text-zinc-950">
                  Confirm Trial Appointment
                </DialogTitle>
                <DialogDescription className="text-xs text-zinc-500">
                  Verify coach/facility slot availability and customer agreement before confirming.
                </DialogDescription>
              </DialogHeader>

              <div className="py-4 space-y-3">
                <div className="rounded bg-zinc-50 p-3 border border-zinc-200 text-xs">
                  <span className="text-zinc-400 block text-[11px]">Appointment Slot:</span>
                  <span className="font-semibold text-zinc-950">
                    {selectedClient?.latestTrial?.formattedDate}
                  </span>
                </div>

                {/* Explicit Verification Checkbox (Devin fix) */}
                <div className="flex items-start gap-2.5 rounded-lg border border-zinc-200 p-3 bg-zinc-50/50">
                  <input
                    type="checkbox"
                    id="verifySlot"
                    checked={availabilityChecked}
                    onChange={(e) => setAvailabilityChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-zinc-300 text-zinc-950 focus:ring-zinc-950"
                  />
                  <Label htmlFor="verifySlot" className="text-xs text-zinc-800 leading-normal cursor-pointer">
                    I confirm that a gym slot/trainer is available and the prospect was contacted and agreed.
                  </Label>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-zinc-700">Internal Staff Notes (Optional)</Label>
                  <Textarea
                    value={trialNotes}
                    onChange={(e) => setTrialNotes(e.target.value)}
                    placeholder="e.g. Assigned to Coach Alex; slot reserved."
                    className="text-xs min-h-[60px]"
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={closeTrialDialog}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={!availabilityChecked || isPending}
                  className="bg-zinc-950 text-white hover:bg-zinc-800 text-xs"
                >
                  {isPending ? "Confirming..." : "Confirm Appointment"}
                </Button>
              </DialogFooter>
            </form>
          )}

          {trialDialogType === "reschedule" && (
            <form onSubmit={handleRescheduleTrialSubmit}>
              <DialogHeader>
                <DialogTitle className="text-sm font-bold text-zinc-950">
                  Reschedule Trial Appointment
                </DialogTitle>
                <DialogDescription className="text-xs text-zinc-500">
                  Select a new proposed date and time in your local time zone.
                </DialogDescription>
              </DialogHeader>

              <div className="py-4 space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs text-zinc-700">New Proposed Time</Label>
                  <Input
                    type="datetime-local"
                    value={trialProposedTime}
                    onChange={(e) => setTrialProposedTime(e.target.value)}
                    className="text-xs"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-zinc-700">Reason / Notes</Label>
                  <Textarea
                    value={trialNotes}
                    onChange={(e) => setTrialNotes(e.target.value)}
                    placeholder="e.g. Client requested evening slot instead."
                    className="text-xs min-h-[60px]"
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={closeTrialDialog}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={!trialProposedTime || isPending}
                  className="bg-zinc-950 text-white hover:bg-zinc-800 text-xs"
                >
                  {isPending ? "Rescheduling..." : "Save New Slot"}
                </Button>
              </DialogFooter>
            </form>
          )}

          {trialDialogType === "decline" && (
            <form onSubmit={handleDeclineTrialSubmit}>
              <DialogHeader>
                <DialogTitle className="text-sm font-bold text-zinc-950">
                  Decline Trial Request
                </DialogTitle>
                <DialogDescription className="text-xs text-zinc-500">
                  Mark this trial request as declined if capacity is unavailable or the prospect withdrew.
                </DialogDescription>
              </DialogHeader>

              <div className="py-4 space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs text-zinc-700">Reason for declining (Optional)</Label>
                  <Textarea
                    value={trialNotes}
                    onChange={(e) => setTrialNotes(e.target.value)}
                    placeholder="e.g. Fully booked at requested time."
                    className="text-xs min-h-[60px]"
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={closeTrialDialog}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isPending}
                  className="bg-red-600 text-white hover:bg-red-700 text-xs"
                >
                  {isPending ? "Declining..." : "Confirm Decline"}
                </Button>
              </DialogFooter>
            </form>
          )}

          {(trialDialogType === "completed" || trialDialogType === "no_show") && (
            <form onSubmit={(e) => handleTrialOutcomeSubmit(e, trialDialogType)}>
              <DialogHeader>
                <DialogTitle className="text-sm font-bold text-zinc-950">
                  {trialDialogType === "completed"
                    ? "Mark Trial Completed"
                    : "Mark Trial No-Show"}
                </DialogTitle>
                <DialogDescription className="text-xs text-zinc-500">
                  {trialDialogType === "completed"
                    ? "Confirm the prospect attended their session."
                    : "Record that the prospect missed their scheduled appointment."}
                </DialogDescription>
              </DialogHeader>

              <div className="py-4 space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs text-zinc-700">Staff Notes (Optional)</Label>
                  <Textarea
                    value={trialNotes}
                    onChange={(e) => setTrialNotes(e.target.value)}
                    placeholder="e.g. Prospect loved the leg press; follow up on annual plan."
                    className="text-xs min-h-[60px]"
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={closeTrialDialog}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isPending}
                  className="bg-zinc-950 text-white hover:bg-zinc-800 text-xs"
                >
                  {isPending ? "Saving..." : "Save Outcome"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Lost Reason Dialog (Devin fix: preserves reason) */}
      <Dialog open={isLostModalOpen} onOpenChange={setIsLostModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <form onSubmit={handleConfirmLostSubmit}>
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-zinc-950">
                Mark Lead as Lost
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-500">
                Record the reason why this customer decided not to join.
              </DialogDescription>
            </DialogHeader>

            <div className="py-4 space-y-3">
              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Lost Reason</Label>
                <Input
                  value={lostReason}
                  onChange={(e) => setLostReason(e.target.value)}
                  placeholder="e.g. Joined another gym; too far; budget constraints."
                  className="text-xs"
                  required
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsLostModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={!lostReason.trim() || isPending}
                className="bg-red-600 text-white hover:bg-red-700 text-xs"
              >
                {isPending ? "Saving..." : "Mark as Lost"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Conversion Dialog */}
      <Dialog open={isConversionModalOpen} onOpenChange={setIsConversionModalOpen}>
        <DialogContent className="sm:max-w-md bg-white">
          <form onSubmit={handleConfirmConversionSubmit}>
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-zinc-950">
                Record Member Joining
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-500">
                Link this enquiry to an active membership plan and record the joining date.
              </DialogDescription>
            </DialogHeader>

            <div className="py-4 space-y-3">
              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Purchased Membership Plan</Label>
                <Select value={selectedPlanId} onValueChange={setSelectedPlanId} required>
                  <SelectTrigger className="text-xs">
                    <SelectValue placeholder="Select plan..." />
                  </SelectTrigger>
                  <SelectContent>
                    {activePlans.map((plan) => (
                      <SelectItem key={plan.id} value={plan.id} className="text-xs">
                        {plan.name} — {plan.currency} {plan.price} ({plan.durationLabel})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Joining Date</Label>
                <Input
                  type="date"
                  value={conversionDate}
                  onChange={(e) => setConversionDate(e.target.value)}
                  className="text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-zinc-700">Notes (Optional)</Label>
                <Textarea
                  value={conversionNotes}
                  onChange={(e) => setConversionNotes(e.target.value)}
                  placeholder="e.g. Paid via UPI; signed 6-month contract."
                  className="text-xs min-h-[60px]"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsConversionModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={!selectedPlanId || !conversionDate || isPending}
                className="bg-zinc-950 text-white hover:bg-zinc-800 text-xs"
              >
                {isPending ? "Recording..." : "Save Member Joining"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Client Confirmation Dialog */}
      <Dialog
        open={clientToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) {
            setClientToDelete(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-zinc-950 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-600" />
              Delete Client Confirmation
            </DialogTitle>
            <DialogDescription className="text-xs text-zinc-500 pt-1">
              Are you sure you want to delete this client? This action is permanent and cannot be undone.
            </DialogDescription>
          </DialogHeader>

          {clientToDelete && (
            <div className="my-2 rounded-lg border border-red-100 bg-red-50/60 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-950">
                  {clientToDelete.customer.name || "Anonymous Prospect"}
                </span>
                <span className="font-mono text-zinc-700 font-medium">
                  {clientToDelete.customer.phoneE164}
                </span>
              </div>
              <div className="text-[11px] text-zinc-500 flex items-center gap-2">
                <span>Status: <strong>{statusLabels[clientToDelete.status]}</strong></span>
                <span>•</span>
                <span>Priority: <strong>{clientToDelete.effectivePriority}</strong></span>
                {clientToDelete.answers.length > 0 && (
                  <>
                    <span>•</span>
                    <span>{clientToDelete.answers.length} answer(s)</span>
                  </>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isDeleting}
              onClick={() => setClientToDelete(null)}
              className="text-xs border-zinc-200 cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isDeleting}
              onClick={handleDeleteClientConfirm}
              className="bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
            >
              {isDeleting ? "Deleting..." : "Permanently Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

