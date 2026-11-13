"use client";

import { useState, useTransition } from "react";
import {
  confirmTrialAction,
  rescheduleTrialAction,
  declineTrialAction,
  markTrialCompletedAction,
  markTrialNoShowAction,
  markTrialContactedAction,
} from "@/app/trials/actions";
import {
  updateLeadStatusAction,
  updatePriorityOverrideAction,
  recordLeadConversionAction,
  reopenLeadAction,
  deleteLeadAction,
} from "@/app/leads/[leadId]/actions";
import {
  CLIENT_STATUS_LABELS,
  type LeadStatusType,
  type PriorityType,
  type SerializedClient,
} from "./types";
import type { TrialDialogType } from "./TrialActionDialogs";

interface UseClientDialogsParams {
  selectedClient: SerializedClient | null;
  onClientDeleted: (deletedId: string) => void;
}

export function useClientDialogs({ selectedClient, onClientDeleted }: UseClientDialogsParams) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );
  const [pageFeedback, setPageFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Trial Dialog States
  const [trialDialogType, setTrialDialogType] = useState<TrialDialogType>(null);
  const [availabilityChecked, setAvailabilityChecked] = useState(false);
  const [trialProposedTime, setTrialProposedTime] = useState("");
  const [trialNotes, setTrialNotes] = useState("");

  // Conversion / Lost States
  const [isConversionModalOpen, setIsConversionModalOpen] = useState(false);
  const [isLostModalOpen, setIsLostModalOpen] = useState(false);
  const [lostReason, setLostReason] = useState("");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [conversionDate, setConversionDate] = useState("");
  const [conversionNotes, setConversionNotes] = useState("");

  // Delete State
  const [clientToDelete, setClientToDelete] = useState<SerializedClient | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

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
        onClientDeleted(target.id);
        setClientToDelete(null);
        setPageFeedback({
          type: "success",
          message: `Client ${target.customer.name || target.customer.phoneE164} was permanently deleted.`,
        });
      } else {
        const errorMsg = res.error || "Failed to delete client.";
        setFeedback({ type: "error", message: errorMsg });
        setPageFeedback({ type: "error", message: errorMsg });
        setClientToDelete(null);
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "An unexpected error occurred.";
      setFeedback({ type: "error", message: errorMsg });
      setPageFeedback({ type: "error", message: errorMsg });
      setClientToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return {
    isPending,
    feedback,
    setFeedback,
    pageFeedback,
    setPageFeedback,
    trialDialogType,
    availabilityChecked,
    setAvailabilityChecked,
    trialProposedTime,
    setTrialProposedTime,
    trialNotes,
    setTrialNotes,
    openTrialDialog,
    closeTrialDialog,
    handleConfirmTrialSubmit,
    handleRescheduleTrialSubmit,
    handleDeclineTrialSubmit,
    handleTrialOutcomeSubmit,
    handleMarkTrialContacted,
    handlePriorityChange,
    handleStatusSelect,
    isConversionModalOpen,
    setIsConversionModalOpen,
    isLostModalOpen,
    setIsLostModalOpen,
    lostReason,
    setLostReason,
    selectedPlanId,
    setSelectedPlanId,
    conversionDate,
    setConversionDate,
    conversionNotes,
    setConversionNotes,
    handleConfirmLostSubmit,
    handleConfirmConversionSubmit,
    handleReopenLead,
    clientToDelete,
    setClientToDelete,
    isDeleting,
    handleDeleteClientConfirm,
  };
}

