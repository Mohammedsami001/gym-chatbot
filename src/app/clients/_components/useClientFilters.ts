"use client";

import { useMemo, useState } from "react";
import {
  CLIENT_STATUS_LABELS,
  CLIENT_TRIAL_STATUS_LABELS,
  type LeadStatusType,
  type PriorityType,
  type SerializedClient,
} from "./types";
import type { ClientsSummaryMetrics } from "./ClientsSummaryCards";
import type { FollowUpFilterType, SortOptionType } from "./ClientsFilterToolbar";

interface UseClientFiltersParams {
  clients: SerializedClient[];
  initialMetrics?: ClientsSummaryMetrics;
}

export function useClientFilters({ clients, initialMetrics }: UseClientFiltersParams) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<LeadStatusType | "ALL" | "FOLLOW_UP_DUE">("ALL");
  const [priorityFilter, setPriorityFilter] = useState<PriorityType | "ALL">("ALL");
  const [followUpFilter, setFollowUpFilter] = useState<FollowUpFilterType>("ALL");
  const [sortBy, setSortBy] = useState<SortOptionType>("last_activity_desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const summaryMetrics: ClientsSummaryMetrics = useMemo(() => {
    if (initialMetrics) return initialMetrics;
    const totalClients = clients.length;
    const activePipeline = clients.filter(
      (c) => c.status === "NEW" || c.status === "INTERESTED"
    ).length;
    const trialBooked = clients.filter((c) => c.status === "TRIAL_BOOKED").length;
    const converted = clients.filter((c) => c.status === "CONVERTED").length;
    const lost = clients.filter((c) => c.status === "LOST").length;
    const followUpsDue = clients.filter(
      (c) => c.followUpRequired && c.followUpStatus !== "COMPLETED"
    ).length;
    const highPriority = clients.filter((c) => c.effectivePriority === "HIGH").length;
    return {
      totalClients,
      activePipeline,
      trialBooked,
      converted,
      lost,
      followUpsDue,
      highPriority,
    };
  }, [clients, initialMetrics]);

  const filteredClients = useMemo(() => {
    return clients.filter((c) => {
      // 1. Search text
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const name = (c.customer.name || "").toLowerCase();
        const phone = c.customer.phoneE164.toLowerCase();
        const goal = c.fitnessGoal.toLowerCase();
        const pref = (c.membershipPreference || "").toLowerCase();
        const status = (CLIENT_STATUS_LABELS[c.status] || "").toLowerCase();
        const priority = c.effectivePriority.toLowerCase();
        const trialStatus = c.latestTrial
          ? (CLIENT_TRIAL_STATUS_LABELS[c.latestTrial.status] || "").toLowerCase()
          : "";
        const matchesSearch =
          name.includes(q) ||
          phone.includes(q) ||
          goal.includes(q) ||
          pref.includes(q) ||
          status.includes(q) ||
          priority.includes(q) ||
          trialStatus.includes(q);
        if (!matchesSearch) return false;
      }

      // 2. Status
      if (statusFilter !== "ALL") {
        if (statusFilter === "FOLLOW_UP_DUE") {
          if (!c.followUpRequired || c.followUpStatus === "COMPLETED") return false;
        } else if (c.status !== statusFilter) {
          return false;
        }
      }

      // 3. Priority
      if (priorityFilter !== "ALL") {
        if (c.effectivePriority !== priorityFilter) return false;
      }

      // 4. Follow-up
      if (followUpFilter !== "ALL") {
        if (followUpFilter === "REQUIRED" && !c.followUpRequired) return false;
        if (followUpFilter === "PENDING" && (!c.followUpRequired || c.followUpStatus !== "PENDING"))
          return false;
        if (followUpFilter === "COMPLETED" && c.followUpStatus !== "COMPLETED") return false;
        if (followUpFilter === "NONE" && c.followUpRequired) return false;
      }

      return true;
    });
  }, [clients, searchQuery, statusFilter, priorityFilter, followUpFilter]);

  const sortedClients = useMemo(() => {
    const list = [...filteredClients];
    switch (sortBy) {
      case "created_desc":
        return list.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      case "created_asc":
        return list.sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
      case "priority_desc": {
        const rank: Record<PriorityType, number> = { HIGH: 3, MEDIUM: 2, LOW: 1 };
        return list.sort((a, b) => rank[b.effectivePriority] - rank[a.effectivePriority]);
      }
      case "name_asc":
        return list.sort((a, b) =>
          (a.customer.name || "zzz").localeCompare(b.customer.name || "zzz")
        );
      case "last_activity_desc":
      default:
        return list.sort((a, b) => {
          const timeA = new Date(a.lastCustomerActivityAt || a.updatedAt || a.createdAt).getTime();
          const timeB = new Date(b.lastCustomerActivityAt || b.updatedAt || b.createdAt).getTime();
          return timeB - timeA;
        });
    }
  }, [filteredClients, sortBy]);

  const paginatedClients = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedClients.slice(start, start + pageSize);
  }, [sortedClients, currentPage, pageSize]);

  const resetFilters = () => {
    setSearchQuery("");
    setStatusFilter("ALL");
    setPriorityFilter("ALL");
    setFollowUpFilter("ALL");
    setSortBy("last_activity_desc");
    setCurrentPage(1);
  };

  return {
    searchQuery,
    setSearchQuery: (q: string) => {
      setSearchQuery(q);
      setCurrentPage(1);
    },
    statusFilter,
    setStatusFilter: (s: LeadStatusType | "ALL" | "FOLLOW_UP_DUE") => {
      setStatusFilter(s);
      setCurrentPage(1);
    },
    priorityFilter,
    setPriorityFilter: (p: PriorityType | "ALL") => {
      setPriorityFilter(p);
      setCurrentPage(1);
    },
    followUpFilter,
    setFollowUpFilter: (f: FollowUpFilterType) => {
      setFollowUpFilter(f);
      setCurrentPage(1);
    },
    sortBy,
    setSortBy,
    currentPage,
    setCurrentPage,
    pageSize,
    setPageSize: (size: number) => {
      setPageSize(size);
      setCurrentPage(1);
    },
    summaryMetrics,
    filteredClients,
    sortedClients,
    paginatedClients,
    resetFilters,
  };
}
