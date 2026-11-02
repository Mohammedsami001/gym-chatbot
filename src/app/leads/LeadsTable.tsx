"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { Search, X, Users, ArrowUpRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getPriorityBadgeStyle } from "@/lib/priority";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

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
  CONVERTED: "Joined",
  LOST: "Lost",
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
    searchQuery.trim().length > 0 ||
    selectedStatus !== "ALL" ||
    selectedPriority !== "ALL";

  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedStatus("ALL");
    setSelectedPriority("ALL");
  };

  return (
    <div className="space-y-3.5">
      {/* Controls Bar: Search & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Search Input using shadcn Input */}
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
          <Input
            id={searchInputId}
            type="search"
            placeholder="Search by name or WhatsApp number..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 h-8 text-xs bg-white border-zinc-200 focus-visible:ring-zinc-950"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-950"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Filter Dropdowns */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Status Filter */}
          <div className="flex items-center gap-1.5">
            <label
              htmlFor={statusSelectId}
              className="text-xs text-zinc-500 font-medium"
            >
              Status:
            </label>
            <select
              id={statusSelectId}
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="h-8 rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-800 shadow-none focus:border-zinc-950 focus:outline-none"
            >
              <option value="ALL">All statuses</option>
              <option value="NEW">New</option>
              <option value="INTERESTED">Interested</option>
              <option value="TRIAL_BOOKED">Trial Booked</option>
              <option value="CONVERTED">Joined</option>
              <option value="LOST">Lost</option>
            </select>
          </div>

          {/* Priority Filter */}
          <div className="flex items-center gap-1.5">
            <label
              htmlFor={prioritySelectId}
              className="text-xs text-zinc-500 font-medium"
            >
              Priority:
            </label>
            <select
              id={prioritySelectId}
              value={selectedPriority}
              onChange={(e) => setSelectedPriority(e.target.value)}
              className="h-8 rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-800 shadow-none focus:border-zinc-950 focus:outline-none"
            >
              <option value="ALL">All priorities</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={handleResetFilters}
              className="h-8 text-xs text-zinc-600 border-zinc-200 hover:bg-zinc-100"
            >
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* Filter status line */}
      <div className="flex items-center justify-between text-xs text-zinc-500 px-0.5">
        <p>
          Showing <span className="font-medium text-zinc-950">{filteredLeads.length}</span>{" "}
          of <span className="font-medium text-zinc-950">{leads.length}</span> {leads.length === 1 ? "lead" : "leads"}
          {hasActiveFilters && " (filtered)"}
        </p>
      </div>

      {/* Table Container or Empty States */}
      {leads.length === 0 ? (
        <Card className="border-zinc-200 bg-white shadow-none p-12 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-100 text-zinc-500">
            <Users className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-zinc-950">
            No leads yet
          </h3>
          <p className="mt-1 text-xs text-zinc-500">
            Inbound WhatsApp enquiries will appear here automatically.
          </p>
        </Card>
      ) : filteredLeads.length === 0 ? (
        <Card className="border-zinc-200 bg-white shadow-none p-12 text-center">
          <h3 className="text-sm font-semibold text-zinc-950">
            No leads match your criteria
          </h3>
          <p className="mt-1 text-xs text-zinc-500">
            Try adjusting your search query or filters.
          </p>
          <Button
            type="button"
            size="sm"
            onClick={handleResetFilters}
            className="mt-4 bg-zinc-950 text-white"
          >
            Reset filters
          </Button>
        </Card>
      ) : (
        <Card className="border-zinc-200 bg-white shadow-none overflow-hidden">
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="border-zinc-100 bg-zinc-50/50 hover:bg-transparent">
                  <TableHead className="text-xs font-medium text-zinc-500 h-9">Customer</TableHead>
                  <TableHead className="text-xs font-medium text-zinc-500 h-9">WhatsApp Number</TableHead>
                  <TableHead className="text-xs font-medium text-zinc-500 h-9">Fitness Goal</TableHead>
                  <TableHead className="text-xs font-medium text-zinc-500 h-9">Priority</TableHead>
                  <TableHead className="text-xs font-medium text-zinc-500 h-9">Status</TableHead>
                  <TableHead className="text-xs font-medium text-zinc-500 h-9">Updated</TableHead>
                  <TableHead className="text-xs font-medium text-zinc-500 h-9 text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLeads.map((lead) => {
                  const secondaryDetails = [
                    lead.customer.age ? `${lead.customer.age} yrs` : null,
                    formatGender(lead.customer.gender),
                  ]
                    .filter(Boolean)
                    .join(" · ");

                  return (
                    <TableRow key={lead.id} className="border-zinc-100 hover:bg-zinc-50/50">
                      <TableCell className="py-2.5">
                        <p className="font-medium text-xs text-zinc-950">
                          {lead.customer.name || "Unnamed Customer"}
                        </p>
                        {secondaryDetails ? (
                          <p className="text-[11px] text-zinc-400">
                            {secondaryDetails}
                          </p>
                        ) : (
                          <p className="text-[11px] text-zinc-400">
                            Prospect
                          </p>
                        )}
                      </TableCell>

                      <TableCell className="py-2.5 font-mono text-xs text-zinc-600 whitespace-nowrap">
                        {lead.customer.phoneE164}
                      </TableCell>

                      <TableCell className="py-2.5 text-xs text-zinc-700 max-w-[200px] truncate">
                        {lead.fitnessGoal === "Not provided" ? (
                          <span className="italic text-zinc-400 text-[11px]">Not provided</span>
                        ) : (
                          lead.fitnessGoal
                        )}
                      </TableCell>

                      <TableCell className="py-2.5 whitespace-nowrap">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-medium px-1.5 py-0 ${
                            lead.effectivePriority === "HIGH"
                              ? "bg-[#FBE8E8] text-[#A64D4D] border-[#FBE8E8]"
                              : lead.effectivePriority === "MEDIUM"
                              ? "bg-[#FFF3DF] text-[#95651E] border-[#FFF3DF]"
                              : "bg-[#E8F3E9] text-[#39734A] border-[#E8F3E9]"
                          }`}
                        >
                          {getPriorityBadgeStyle(lead.effectivePriority).label}
                          {lead.priorityOverride && " (override)"}
                        </Badge>
                      </TableCell>

                      <TableCell className="py-2.5 whitespace-nowrap">
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-zinc-200 text-zinc-700">
                          {statusLabels[lead.status]}
                        </Badge>
                      </TableCell>

                      <TableCell className="py-2.5 text-[11px] font-mono text-zinc-500 whitespace-nowrap">
                        {lead.formattedUpdatedAt}
                      </TableCell>

                      <TableCell className="py-2.5 text-right whitespace-nowrap">
                        <Button asChild variant="ghost" size="xs" className="h-6 text-[11px]">
                          <Link href={`/leads/${lead.id}`}>
                            <span>View</span>
                            <ArrowUpRight className="h-3 w-3 ml-0.5" />
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
