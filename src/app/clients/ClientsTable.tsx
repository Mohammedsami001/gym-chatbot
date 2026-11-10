"use client";

import * as React from "react";
import { Search, X, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Input } from "@/components/ui/input";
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
import {
  CLIENT_STATUS_LABELS,
  CLIENT_TRIAL_STATUS_LABELS,
  type LeadStatusType,
  type PriorityType,
  type SerializedAnswer,
  type SerializedClient,
  type SerializedPlan,
  type SerializedTrial,
  type TrialStatusType,
} from "./_components/types";
import { ClientsListTable } from "./_components/ClientsListTable";
import { ClientDetailSheet } from "./_components/ClientDetailSheet";
import { TrialActionDialogs, type TrialDialogType } from "./_components/TrialActionDialogs";
import { LeadConversionModals } from "./_components/LeadConversionModals";
import { DeleteClientDialog } from "./_components/DeleteClientDialog";

export type {
  LeadStatusType,
  PriorityType,
  SerializedAnswer,
  SerializedClient,
  SerializedPlan,
  SerializedTrial,
  TrialStatusType,
};

interface ClientsTableProps {
  initialClients: SerializedClient[];
  activePlans: SerializedPlan[];
}

export function ClientsTable({ initialClients, activePlans }: ClientsTableProps) {
  const [clients, setClients] = React.useState<SerializedClient[]>(initialClients);
  const [prevInitialClients, setPrevInitialClients] =
    React.useState<SerializedClient[]>(initialClients);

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

  const [pageFeedback, setPageFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [clientToDelete, setClientToDelete] = React.useState<SerializedClient | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  const [trialDialogType, setTrialDialogType] = React.useState<TrialDialogType>(null);
  const [availabilityChecked, setAvailabilityChecked] = React.useState(false);
  const [trialProposedTime, setTrialProposedTime] = React.useState("");
  const [trialNotes, setTrialNotes] = React.useState("");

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

  const filteredClients = React.useMemo(() => {
    if (!searchQuery.trim()) return clients;
    const q = searchQuery.toLowerCase();
    return clients.filter((c) => {
      const name = (c.customer.name || "").toLowerCase();
      const phone = c.customer.phoneE164.toLowerCase();
      const goal = c.fitnessGoal.toLowerCase();
      const status = CLIENT_STATUS_LABELS[c.status]?.toLowerCase() || "";
      const priority = c.effectivePriority.toLowerCase();
      const trialStatus = c.latestTrial
        ? CLIENT_TRIAL_STATUS_LABELS[c.latestTrial.status]?.toLowerCase() || ""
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

  const openTrialDialog = (type: Exclude<TrialDialogType, null>) => {
    if (!selectedClient?.latestTrial) return;
    setTrialDialogType(type);
    setTrialNotes("");
    setAvailabilityChecked(false);
    if (type === "reschedule") {
      try {
        const current = new Date(selectedClient.latestTrial.requestedFor);
        const tomorrow = new Date(current.getTime() + 24 * 60 * 60 * 1000);
        const isoLocal = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000)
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
        setFeedback({ type: "success", message: res.message || "Trial appointment confirmed." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to confirm trial." });
      }
    });
  };

  const handleRescheduleTrialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient?.latestTrial) return;
    if (!trialProposedTime) {
      setFeedback({ type: "error", message: "Please choose a proposed reschedule date and time." });
      return;
    }
    const trialId = selectedClient.latestTrial.id;
    startTransition(async () => {
      const res = await rescheduleTrialAction(trialId, trialProposedTime, trialNotes);
      if (res.success) {
        closeTrialDialog();
        setFeedback({ type: "success", message: res.message || "Trial appointment rescheduled." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to reschedule trial." });
      }
    });
  };

  const handleDeclineTrialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient?.latestTrial) return;
    const trialId = selectedClient.latestTrial.id;
    startTransition(async () => {
      const res = await declineTrialAction(trialId, trialNotes);
      if (res.success) {
        closeTrialDialog();
        setFeedback({ type: "success", message: res.message || "Trial request declined." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to decline trial." });
      }
    });
  };

  const handleTrialOutcomeSubmit = (e: React.FormEvent, action: "completed" | "no_show") => {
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
        setFeedback({ type: "success", message: res.message || "Trial status updated." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to update trial." });
      }
    });
  };

  const handleMarkTrialContacted = () => {
    if (!selectedClient?.latestTrial) return;
    const trialId = selectedClient.latestTrial.id;
    startTransition(async () => {
      const res = await markTrialContactedAction(trialId);
      if (res.success) {
        setFeedback({ type: "success", message: res.message || "Marked trial as contacted." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to update trial status." });
      }
    });
  };

  const handlePriorityChange = (priority: PriorityType | "CLEAR") => {
    if (!selectedClient) return;
    const clientId = selectedClient.id;
    startTransition(async () => {
      const res = await updatePriorityOverrideAction(
        clientId,
        priority === "CLEAR" ? null : priority
      );
      if (res.success) {
        setFeedback({ type: "success", message: res.message || "Priority updated." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to update priority." });
      }
    });
  };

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
          message: res.message || `Status updated to ${CLIENT_STATUS_LABELS[newStatus]}.`,
        });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to update status." });
      }
    });
  };

  const handleConfirmLostSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    const clientId = selectedClient.id;
    startTransition(async () => {
      const res = await updateLeadStatusAction(clientId, "LOST", lostReason);
      if (res.success) {
        setIsLostModalOpen(false);
        setLostReason("");
        setFeedback({ type: "success", message: res.message || "Lead marked as Lost." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to mark lead as lost." });
      }
    });
  };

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
        setFeedback({ type: "success", message: res.message || "Lead marked as joined!" });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to record conversion." });
      }
    });
  };

  const handleReopenLead = () => {
    if (!selectedClient) return;
    const clientId = selectedClient.id;
    startTransition(async () => {
      const res = await reopenLeadAction(clientId);
      if (res.success) {
        setFeedback({ type: "success", message: res.message || "Lead reopened." });
      } else {
        setFeedback({ type: "error", message: res.error || "Failed to reopen lead." });
      }
    });
  };

  const handleDeleteClientConfirm = async () => {
    if (!clientToDelete) return;
    const target = clientToDelete;
    setIsDeleting(true);

    try {
      const res = await deleteLeadAction(target.id);
      if (res.success) {
        setClients((prev) => prev.filter((c) => c.id !== target.id));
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
          setFeedback({ type: "error", message: errorMsg });
        }
        setPageFeedback({ type: "error", message: errorMsg });
        setClientToDelete(null);
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "An unexpected error occurred.";
      if (selectedClientId === target.id) {
        setFeedback({ type: "error", message: errorMsg });
      }
      setPageFeedback({ type: "error", message: errorMsg });
      setClientToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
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
            Showing{" "}
            <strong className="font-semibold text-zinc-900">{filteredClients.length}</strong> of{" "}
            {clients.length} enquiries
          </span>
        </div>
      </div>

      <ClientsListTable
        clients={filteredClients}
        searchQuery={searchQuery}
        isDeleting={isDeleting}
        onOpenDetail={openClientDetail}
        onRequestDelete={(client) => setClientToDelete(client)}
      />

      <ClientDetailSheet
        selectedClient={selectedClient}
        isOpen={isSheetOpen}
        onOpenChange={setIsSheetOpen}
        feedback={feedback}
        onClearFeedback={() => setFeedback(null)}
        isPending={isPending}
        isDeleting={isDeleting}
        onPriorityChange={handlePriorityChange}
        onStatusSelect={handleStatusSelect}
        onReopenLead={handleReopenLead}
        onMarkTrialContacted={handleMarkTrialContacted}
        onOpenTrialDialog={openTrialDialog}
        onConfirmDeleteClient={(client) => setClientToDelete(client)}
      />

      <TrialActionDialogs
        trialDialogType={trialDialogType}
        formattedAppointmentDate={selectedClient?.latestTrial?.formattedDate}
        availabilityChecked={availabilityChecked}
        onAvailabilityCheckedChange={setAvailabilityChecked}
        trialProposedTime={trialProposedTime}
        onTrialProposedTimeChange={setTrialProposedTime}
        trialNotes={trialNotes}
        onTrialNotesChange={setTrialNotes}
        isPending={isPending}
        onClose={closeTrialDialog}
        onConfirmSubmit={handleConfirmTrialSubmit}
        onRescheduleSubmit={handleRescheduleTrialSubmit}
        onDeclineSubmit={handleDeclineTrialSubmit}
        onOutcomeSubmit={handleTrialOutcomeSubmit}
      />

      <LeadConversionModals
        activePlans={activePlans}
        isPending={isPending}
        isLostModalOpen={isLostModalOpen}
        onLostModalOpenChange={setIsLostModalOpen}
        lostReason={lostReason}
        onLostReasonChange={setLostReason}
        onConfirmLostSubmit={handleConfirmLostSubmit}
        isConversionModalOpen={isConversionModalOpen}
        onConversionModalOpenChange={setIsConversionModalOpen}
        selectedPlanId={selectedPlanId}
        onSelectedPlanIdChange={setSelectedPlanId}
        conversionDate={conversionDate}
        onConversionDateChange={setConversionDate}
        conversionNotes={conversionNotes}
        onConversionNotesChange={setConversionNotes}
        onConfirmConversionSubmit={handleConfirmConversionSubmit}
      />

      <DeleteClientDialog
        clientToDelete={clientToDelete}
        isDeleting={isDeleting}
        onCancel={() => setClientToDelete(null)}
        onConfirm={handleDeleteClientConfirm}
      />
    </div>
  );
}
