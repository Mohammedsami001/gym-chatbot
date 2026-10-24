"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";

export type LeadStatusType =
  | "NEW"
  | "INTERESTED"
  | "TRIAL_BOOKED"
  | "CONVERTED"
  | "LOST";

export type PriorityType = "HIGH" | "MEDIUM" | "LOW";

export interface SerializedLead {
  id: string;
  status: LeadStatusType;
  calculatedPriority: PriorityType;
  priorityOverride: PriorityType | null;
  effectivePriority: PriorityType;
  createdAt: string;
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
}

const statusLabels: Record<LeadStatusType, string> = {
  NEW: "New",
  INTERESTED: "Interested",
  TRIAL_BOOKED: "Trial Booked",
  CONVERTED: "Converted",
  LOST: "Lost",
};

const statusBadgeStyles: Record<LeadStatusType, string> = {
  NEW: "bg-blue-50 text-blue-700 border-blue-200/60",
  INTERESTED: "bg-amber-50 text-amber-700 border-amber-200/60",
  TRIAL_BOOKED: "bg-violet-50 text-violet-700 border-violet-200/60",
  CONVERTED: "bg-emerald-50 text-emerald-700 border-emerald-200/60",
  LOST: "bg-zinc-100 text-zinc-600 border-zinc-200",
};

const priorityBadgeStyles: Record<PriorityType, string> = {
  HIGH: "bg-red-50 text-red-700 border-red-200/60",
  MEDIUM: "bg-amber-50 text-amber-700 border-amber-200/60",
  LOW: "bg-zinc-100 text-zinc-600 border-zinc-200",
};

function formatGender(gender: string | null): string | null {
  if (!gender) return null;
  if (gender === "PREFER_NOT_TO_SAY") return "Unspecified";
  return gender.charAt(0).toUpperCase() + gender.slice(1).toLowerCase();
}

export function LeadsTable({ leads }: { leads: SerializedLead[] }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [selectedPriority, setSelectedPriority] = useState<string>("ALL");

  const searchInputId = useId();
  const statusSelectId = useId();
  const prioritySelectId = useId();

  const filteredLeads = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return leads.filter((lead) => {
      // 1. Search filter: customer name or normalized WhatsApp number
      if (query) {
        const nameMatch =
          lead.customer.name?.toLowerCase().includes(query) ?? false;
        const phoneMatch = lead.customer.phoneE164.toLowerCase().includes(query);
        if (!nameMatch && !phoneMatch) {
          return false;
        }
      }

      // 2. Status filter
      if (selectedStatus !== "ALL" && lead.status !== selectedStatus) {
        return false;
      }

      // 3. Priority filter: based on effective priority (override ?? calculated)
      if (
        selectedPriority !== "ALL" &&
        lead.effectivePriority !== selectedPriority
      ) {
        return false;
      }

      return true;
    });
  }, [leads, searchQuery, selectedStatus, selectedPriority]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    selectedStatus !== "ALL" ||
    selectedPriority !== "ALL";

  function handleResetFilters() {
    setSearchQuery("");
    setSelectedStatus("ALL");
    setSelectedPriority("ALL");
  }

  return (
    <div className="space-y-4">
      {/* Search and Filters Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between">
        {/* Search Input */}
        <div className="relative flex-1">
          <label htmlFor={searchInputId} className="sr-only">
            Search leads by name or phone
          </label>
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-zinc-400">
            <svg
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </div>
          <input
            id={searchInputId}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by customer name or phone..."
            className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 py-2.5 pl-10 pr-9 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-950 focus:bg-white focus:outline-none focus:ring-1 focus:ring-zinc-950"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute inset-y-0 right-0 flex items-center pr-3 text-xs font-semibold text-zinc-400 hover:text-zinc-700"
            >
              ✕
            </button>
          )}
        </div>

        {/* Filter Dropdowns */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Status Filter */}
          <div className="flex items-center gap-1.5">
            <label
              htmlFor={statusSelectId}
              className="text-xs font-medium text-zinc-500"
            >
              Status:
            </label>
            <select
              id={statusSelectId}
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 shadow-xs focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
            >
              <option value="ALL">All statuses</option>
              <option value="NEW">New</option>
              <option value="INTERESTED">Interested</option>
              <option value="TRIAL_BOOKED">Trial Booked</option>
              <option value="CONVERTED">Converted</option>
              <option value="LOST">Lost</option>
            </select>
          </div>

          {/* Priority Filter */}
          <div className="flex items-center gap-1.5">
            <label
              htmlFor={prioritySelectId}
              className="text-xs font-medium text-zinc-500"
            >
              Priority:
            </label>
            <select
              id={prioritySelectId}
              value={selectedPriority}
              onChange={(e) => setSelectedPriority(e.target.value)}
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 shadow-xs focus:border-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950"
            >
              <option value="ALL">All priorities</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>

          {/* Reset button when filters are active */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Filter status & counter line */}
      <div className="flex items-center justify-between px-1 text-xs text-zinc-500">
        <p>
          Showing <span className="font-semibold text-zinc-900">{filteredLeads.length}</span>{" "}
          of <span className="font-semibold text-zinc-900">{leads.length}</span>{" "}
          {leads.length === 1 ? "lead" : "leads"}
          {hasActiveFilters && " (filtered)"}
        </p>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-xs font-medium text-zinc-600 hover:text-zinc-950 underline underline-offset-2"
          >
            Clear all filters
          </button>
        )}
      </div>

      {/* Table Container or Empty States */}
      {leads.length === 0 ? (
        // Empty State: Gym has no leads at all
        <div className="rounded-2xl border border-zinc-200 bg-white p-12 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-zinc-100 text-zinc-500">
            <svg
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
              />
            </svg>
          </div>
          <h3 className="mt-4 text-base font-semibold text-zinc-900">
            No leads yet
          </h3>
          <p className="mt-1 text-sm text-zinc-500">
            New WhatsApp enquiries and trial requests will appear here once prospects reach out.
          </p>
        </div>
      ) : filteredLeads.length === 0 ? (
        // Empty State: Filters returned 0 matches
        <div className="rounded-2xl border border-zinc-200 bg-white p-12 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-zinc-100 text-zinc-400">
            <svg
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </div>
          <h3 className="mt-4 text-base font-semibold text-zinc-900">
            No leads match your criteria
          </h3>
          <p className="mt-1 text-sm text-zinc-500">
            No leads matched your search term or active filters.
          </p>
          <div className="mt-5">
            <button
              type="button"
              onClick={handleResetFilters}
              className="rounded-xl bg-zinc-950 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800"
            >
              Reset search & filters
            </button>
          </div>
        </div>
      ) : (
        // Main Leads Table
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    WhatsApp Number
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Fitness Goal
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Priority
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Lead Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Last Activity
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right font-medium">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredLeads.map((lead) => {
                  const secondaryDetails = [
                    lead.customer.age ? `${lead.customer.age} yrs` : null,
                    formatGender(lead.customer.gender),
                  ]
                    .filter(Boolean)
                    .join(" · ");

                  return (
                    <tr
                      key={lead.id}
                      className="transition-colors hover:bg-zinc-50/70"
                    >
                      {/* 1. Customer */}
                      <td className="px-5 py-4">
                        <p className="font-medium text-zinc-900">
                          {lead.customer.name || "Unnamed customer"}
                        </p>
                        {secondaryDetails ? (
                          <p className="mt-0.5 text-xs text-zinc-500">
                            {secondaryDetails}
                          </p>
                        ) : (
                          <p className="mt-0.5 text-xs text-zinc-400">
                            Prospect
                          </p>
                        )}
                      </td>

                      {/* 2. WhatsApp number */}
                      <td className="whitespace-nowrap px-5 py-4 font-mono text-xs text-zinc-700">
                        {lead.customer.phoneE164}
                      </td>

                      {/* 3. Fitness goal */}
                      <td className="px-5 py-4">
                        {lead.fitnessGoal === "Not provided" ? (
                          <span className="text-xs italic text-zinc-400">
                            Not provided
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-zinc-800">
                            {lead.fitnessGoal}
                          </span>
                        )}
                      </td>

                      {/* 4. Priority */}
                      <td className="whitespace-nowrap px-5 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            priorityBadgeStyles[lead.effectivePriority]
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              lead.effectivePriority === "HIGH"
                                ? "bg-red-500"
                                : lead.effectivePriority === "MEDIUM"
                                ? "bg-amber-500"
                                : "bg-zinc-400"
                            }`}
                            aria-hidden="true"
                          />
                          {lead.effectivePriority.charAt(0) +
                            lead.effectivePriority.slice(1).toLowerCase()}
                          {lead.priorityOverride && (
                            <span
                              className="text-[10px] font-normal opacity-75"
                              title="Manual priority override"
                            >
                              (override)
                            </span>
                          )}
                        </span>
                      </td>

                      {/* 5. Lead status */}
                      <td className="whitespace-nowrap px-5 py-4">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            statusBadgeStyles[lead.status]
                          }`}
                        >
                          {statusLabels[lead.status]}
                        </span>
                      </td>

                      {/* 6. Last Activity */}
                      <td className="whitespace-nowrap px-5 py-4 text-xs text-zinc-500">
                        {lead.formattedUpdatedAt}
                      </td>

                      {/* 7. Action */}
                      <td className="whitespace-nowrap px-5 py-4 text-right">
                        <Link
                          href={`/leads/${lead.id}`}
                          className="inline-flex items-center rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 shadow-xs transition hover:bg-zinc-50 hover:text-zinc-950"
                        >
                          View details
                          <span aria-hidden="true" className="ml-1 text-zinc-400">
                            →
                          </span>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
