"use client";

import { Users, Eye, Trash2, Clock, CheckCircle2 } from "lucide-react";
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
import { getPriorityBadgeStyle } from "@/lib/priority";
import {
  CLIENT_STATUS_LABELS,
  ENQUIRY_PROGRESS_LABELS,
  formatClientGender,
  getClientInitials,
  type SerializedClient,
} from "./types";

interface ClientsListTableProps {
  clients: SerializedClient[];
  searchQuery: string;
  isDeleting: boolean;
  onOpenDetail: (client: SerializedClient) => void;
  onRequestDelete: (client: SerializedClient) => void;
}

export function ClientsListTable({
  clients,
  searchQuery,
  isDeleting,
  onOpenDetail,
  onRequestDelete,
}: ClientsListTableProps) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white overflow-hidden shadow-xs">
      <Table>
        <TableHeader>
          <TableRow className="bg-zinc-50/80 hover:bg-zinc-50/80 border-b border-zinc-200">
            <TableHead className="w-[190px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
              Customer Name
            </TableHead>
            <TableHead className="w-[130px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
              WhatsApp Phone
            </TableHead>
            <TableHead className="w-[100px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
              Age / Gender
            </TableHead>
            <TableHead className="min-w-[160px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
              Goal &amp; Preference
            </TableHead>
            <TableHead className="w-[120px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
              Lead Status
            </TableHead>
            <TableHead className="w-[85px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
              Priority
            </TableHead>
            <TableHead className="w-[125px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
              Follow-up
            </TableHead>
            <TableHead className="w-[110px] text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
              Last Activity
            </TableHead>
            <TableHead className="w-[85px] text-right text-[11px] font-semibold text-zinc-700 uppercase tracking-wider py-3">
              Action
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {clients.length === 0 ? (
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
                      ? "Try adjusting your search query or clearing active filters."
                      : "Customer enquiries submitted through WhatsApp will automatically populate here."}
                  </p>
                </div>
              </TableCell>
            </TableRow>
          ) : (
            clients.map((client) => {
              const priorityStyle = getPriorityBadgeStyle(client.effectivePriority);

              return (
                <TableRow
                  key={client.id}
                  onClick={() => onOpenDetail(client)}
                  className="cursor-pointer hover:bg-zinc-50/80 transition-colors"
                >
                  {/* Customer Name */}
                  <TableCell className="font-medium py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-100 border border-zinc-200 text-[10px] font-bold text-zinc-700">
                        {getClientInitials(client.customer.name)}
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
                        ({formatClientGender(client.customer.gender)})
                      </span>
                    )}
                  </TableCell>

                  {/* Goal & Preference */}
                  <TableCell className="py-3 text-xs">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-medium text-zinc-900 line-clamp-1">
                        {client.fitnessGoal}
                      </span>
                      <span className="text-[10px] text-zinc-500 line-clamp-1">
                        Plan: {client.membershipPreference}
                      </span>
                    </div>
                  </TableCell>

                  {/* Lead Status */}
                  <TableCell className="py-3">
                    <div className="flex flex-col gap-1 items-start">
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-medium py-0.5 px-2 ${
                          client.status === "CONVERTED"
                            ? "bg-zinc-950 text-white border-zinc-950"
                            : client.status === "TRIAL_BOOKED"
                              ? "bg-amber-50 text-amber-900 border-amber-300"
                              : client.status === "INTERESTED"
                                ? "bg-blue-50 text-blue-900 border-blue-200"
                                : client.status === "LOST"
                                  ? "bg-zinc-100 text-zinc-400 border-zinc-200 line-through"
                                  : "bg-white text-zinc-700 border-zinc-200"
                        }`}
                      >
                        {CLIENT_STATUS_LABELS[client.status]}
                      </Badge>
                      <span className="text-[10px] text-zinc-400 font-mono line-clamp-1">
                        {ENQUIRY_PROGRESS_LABELS[client.enquiryProgress] || client.enquiryProgress}
                      </span>
                    </div>
                  </TableCell>

                  {/* Priority */}
                  <TableCell className="py-3">
                    <Badge
                      variant="outline"
                      style={{
                        backgroundColor: priorityStyle.bg,
                        color: priorityStyle.text,
                        borderColor: priorityStyle.border,
                      }}
                      className={`text-[10px] font-medium py-0.5 px-1.5 border ${priorityStyle.className}`}
                    >
                      {priorityStyle.label}
                    </Badge>
                  </TableCell>

                  {/* Follow-up Status */}
                  <TableCell className="py-3">
                    {client.followUpRequired ? (
                      client.followUpStatus === "COMPLETED" ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                          <CheckCircle2 className="h-3 w-3" />
                          Done
                        </span>
                      ) : client.followUpScheduledAt ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded px-1.5 py-0.5">
                          <Clock className="h-3 w-3" />
                          Scheduled
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded px-1.5 py-0.5">
                          <Clock className="h-3 w-3" />
                          Action Due
                        </span>
                      )
                    ) : (
                      <span className="text-zinc-400 text-xs">—</span>
                    )}
                  </TableCell>

                  {/* Last Activity */}
                  <TableCell className="py-3 text-xs text-zinc-500 font-mono">
                    {client.formattedLastActivity ||
                      client.formattedUpdatedAt ||
                      client.formattedCreatedAt}
                  </TableCell>

                  {/* Actions */}
                  <TableCell className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => onOpenDetail(client)}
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
                          onRequestDelete(client);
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
  );
}
