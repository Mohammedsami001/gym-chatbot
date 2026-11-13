"use client";

import { Search, X, RotateCcw, SlidersHorizontal, ArrowUpDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { LeadStatusType, PriorityType } from "./types";

export type FollowUpFilterType = "ALL" | "REQUIRED" | "PENDING" | "COMPLETED" | "NONE";
export type SortOptionType =
  "last_activity_desc" | "created_desc" | "created_asc" | "priority_desc" | "name_asc";

interface ClientsFilterToolbarProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  statusFilter: LeadStatusType | "ALL" | "FOLLOW_UP_DUE";
  onStatusFilterChange: (status: LeadStatusType | "ALL" | "FOLLOW_UP_DUE") => void;
  priorityFilter: PriorityType | "ALL";
  onPriorityFilterChange: (priority: PriorityType | "ALL") => void;
  followUpFilter: FollowUpFilterType;
  onFollowUpFilterChange: (filter: FollowUpFilterType) => void;
  sortBy: SortOptionType;
  onSortByChange: (sort: SortOptionType) => void;
  totalCount: number;
  filteredCount: number;
  onResetFilters: () => void;
}

export function ClientsFilterToolbar({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  priorityFilter,
  onPriorityFilterChange,
  followUpFilter,
  onFollowUpFilterChange,
  sortBy,
  onSortByChange,
  totalCount,
  filteredCount,
  onResetFilters,
}: ClientsFilterToolbarProps) {
  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    statusFilter !== "ALL" ||
    priorityFilter !== "ALL" ||
    followUpFilter !== "ALL" ||
    sortBy !== "last_activity_desc";

  return (
    <div className="space-y-3 rounded-lg border border-zinc-200 bg-white p-3.5 shadow-xs">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Search bar */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <Input
            type="search"
            placeholder="Search by name, phone, goal, preference..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="h-9 pl-9 pr-8 text-xs bg-zinc-50/50 border-zinc-200 focus-visible:bg-white"
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange("")}
              className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-zinc-600"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Filter controls row */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Status select */}
          <div className="w-[140px]">
            <Select
              value={statusFilter}
              onValueChange={(val) =>
                onStatusFilterChange(val as LeadStatusType | "ALL" | "FOLLOW_UP_DUE")
              }
            >
              <SelectTrigger size="sm" className="h-9 w-full text-xs bg-white border-zinc-200">
                <SlidersHorizontal className="h-3 w-3 mr-1 text-zinc-400 shrink-0" />
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent className="text-xs">
                <SelectItem value="ALL">All Statuses</SelectItem>
                <SelectItem value="NEW">New</SelectItem>
                <SelectItem value="INTERESTED">Interested</SelectItem>
                <SelectItem value="TRIAL_BOOKED">Trial Booked</SelectItem>
                <SelectItem value="CONVERTED">Joined (Member)</SelectItem>
                <SelectItem value="LOST">Lost</SelectItem>
                <SelectItem value="FOLLOW_UP_DUE">Follow-up Due</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Priority select */}
          <div className="w-[125px]">
            <Select
              value={priorityFilter}
              onValueChange={(val) => onPriorityFilterChange(val as PriorityType | "ALL")}
            >
              <SelectTrigger size="sm" className="h-9 w-full text-xs bg-white border-zinc-200">
                <SelectValue placeholder="Priority" />
              </SelectTrigger>
              <SelectContent className="text-xs">
                <SelectItem value="ALL">All Priorities</SelectItem>
                <SelectItem value="HIGH">High Priority</SelectItem>
                <SelectItem value="MEDIUM">Medium Priority</SelectItem>
                <SelectItem value="LOW">Low Priority</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Follow-up filter */}
          <div className="w-[135px]">
            <Select
              value={followUpFilter}
              onValueChange={(val) => onFollowUpFilterChange(val as FollowUpFilterType)}
            >
              <SelectTrigger size="sm" className="h-9 w-full text-xs bg-white border-zinc-200">
                <SelectValue placeholder="Follow-up" />
              </SelectTrigger>
              <SelectContent className="text-xs">
                <SelectItem value="ALL">All Follow-ups</SelectItem>
                <SelectItem value="REQUIRED">Requires Follow-up</SelectItem>
                <SelectItem value="PENDING">Pending Schedule</SelectItem>
                <SelectItem value="COMPLETED">Completed</SelectItem>
                <SelectItem value="NONE">No Follow-up</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Sort By */}
          <div className="w-[155px]">
            <Select value={sortBy} onValueChange={(val) => onSortByChange(val as SortOptionType)}>
              <SelectTrigger size="sm" className="h-9 w-full text-xs bg-white border-zinc-200">
                <ArrowUpDown className="h-3 w-3 mr-1 text-zinc-400 shrink-0" />
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent className="text-xs">
                <SelectItem value="last_activity_desc">Recent Activity</SelectItem>
                <SelectItem value="created_desc">Newest Enquiries</SelectItem>
                <SelectItem value="created_asc">Oldest Enquiries</SelectItem>
                <SelectItem value="priority_desc">Priority (High-Low)</SelectItem>
                <SelectItem value="name_asc">Name (A to Z)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Reset Filters button */}
          {hasActiveFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onResetFilters}
              className="h-9 text-xs text-zinc-600 hover:text-zinc-950 px-2 cursor-pointer inline-flex items-center gap-1"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* Results counter bar */}
      <div className="flex items-center justify-between pt-1 border-t border-zinc-100 text-[11px] text-zinc-500">
        <span>
          Showing <strong className="font-semibold text-zinc-900">{filteredCount}</strong> of{" "}
          <strong className="font-semibold text-zinc-900">{totalCount}</strong> enquiries
        </span>
        {hasActiveFilters && (
          <span className="text-amber-600 font-medium">Filtered view active</span>
        )}
      </div>
    </div>
  );
}
