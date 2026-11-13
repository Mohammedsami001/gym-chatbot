"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import {
  type LeadStatusType,
  type PriorityType,
  type SerializedAnswer,
  type SerializedClient,
  type SerializedPlan,
  type SerializedTrial,
  type TrialStatusType,
} from "./_components/types";
import { ClientsSummaryCards, type ClientsSummaryMetrics } from "./_components/ClientsSummaryCards";
import { ClientsFilterToolbar } from "./_components/ClientsFilterToolbar";
import { ClientsListTable } from "./_components/ClientsListTable";
import { ClientsPagination } from "./_components/ClientsPagination";
import { ClientDetailSheet } from "./_components/ClientDetailSheet";
import { TrialActionDialogs } from "./_components/TrialActionDialogs";
import { LeadConversionModals } from "./_components/LeadConversionModals";
import { DeleteClientDialog } from "./_components/DeleteClientDialog";
import { useClientFilters } from "./_components/useClientFilters";
import { useClientDialogs } from "./_components/useClientDialogs";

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
  initialMetrics?: ClientsSummaryMetrics;
}

export function ClientsTable({ initialClients, activePlans, initialMetrics }: ClientsTableProps) {
  const [clients, setClients] = React.useState<SerializedClient[]>(initialClients);
  const [prevInitialClients, setPrevInitialClients] =
    React.useState<SerializedClient[]>(initialClients);

  if (initialClients !== prevInitialClients) {
    setPrevInitialClients(initialClients);
    setClients(initialClients);
  }

  // Filter & Search hook
  const {
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    priorityFilter,
    setPriorityFilter,
    followUpFilter,
    setFollowUpFilter,
    sortBy,
    setSortBy,
    currentPage,
    setCurrentPage,
    pageSize,
    setPageSize,
    summaryMetrics,
    filteredClients,
    paginatedClients,
    resetFilters,
  } = useClientFilters({ clients, initialMetrics });

  // Detail Sheet selection
  const [selectedClientId, setSelectedClientId] = React.useState<string | null>(null);
  const [isSheetOpen, setIsSheetOpen] = React.useState(false);

  const selectedClient = React.useMemo(() => {
    if (!selectedClientId) return null;
    return clients.find((c) => c.id === selectedClientId) ?? null;
  }, [clients, selectedClientId]);

  // Dialogs hook
  const {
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
  } = useClientDialogs({
    selectedClient,
    onClientDeleted: (deletedId) => {
      setClients((prev) => prev.filter((c) => c.id !== deletedId));
      if (selectedClientId === deletedId) {
        setIsSheetOpen(false);
        setSelectedClientId(null);
      }
    },
  });

  const openClientDetail = (client: SerializedClient) => {
    setSelectedClientId(client.id);
    setIsSheetOpen(true);
    setFeedback(null);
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
            aria-label="Dismiss message"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Top CRM Summary Metrics Banner */}
      <ClientsSummaryCards
        metrics={summaryMetrics}
        activeStatusFilter={statusFilter}
        onSelectFilter={setStatusFilter}
      />

      {/* Search, Filter & Sort Toolbar */}
      <ClientsFilterToolbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        priorityFilter={priorityFilter}
        onPriorityFilterChange={setPriorityFilter}
        followUpFilter={followUpFilter}
        onFollowUpFilterChange={setFollowUpFilter}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        totalCount={clients.length}
        filteredCount={filteredClients.length}
        onResetFilters={resetFilters}
      />

      {/* Clients List Table */}
      <ClientsListTable
        clients={paginatedClients}
        searchQuery={searchQuery}
        isDeleting={isDeleting}
        onOpenDetail={openClientDetail}
        onRequestDelete={(client) => setClientToDelete(client)}
      />

      {/* Pagination Controls */}
      <ClientsPagination
        currentPage={currentPage}
        pageSize={pageSize}
        totalItems={filteredClients.length}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
      />

      {/* Slide-over 360 Client Detail Sheet */}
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

      {/* Modal Dialogs */}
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
