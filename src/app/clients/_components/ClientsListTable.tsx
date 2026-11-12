"use client";

import { Users, Eye, Trash2 } from "lucide-react";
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
  CLIENT_TRIAL_STATUS_LABELS,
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
                      ? "Try clearing your search query to see all enquiries."
                      : "Customer enquiries submitted through WhatsApp will automatically populate here."}
                  </p>
                </div>
              </TableCell>
            </TableRow>
          ) : (
            clients.map((client) => {
              const trial = client.latestTrial;
              const priorityStyle = getPriorityBadgeStyle(client.effectivePriority);
              return (
                <TableRow
                  key={client.id}
                  onClick={() => onOpenDetail(client)}
                  className="cursor-pointer hover:bg-zinc-50/80 transition-colors"
                >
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

                  <TableCell className="py-3 font-mono text-xs text-zinc-600">
                    {client.customer.phoneE164}
                  </TableCell>

                  <TableCell className="py-3 text-xs text-zinc-600">
                    {client.customer.age ? `${client.customer.age} yrs` : "—"}{" "}
                    {client.customer.gender && (
                      <span className="text-zinc-400 text-[11px]">
                        ({formatClientGender(client.customer.gender)})
                      </span>
                    )}
                  </TableCell>

                  <TableCell className="py-3 text-xs text-zinc-800">
                    <span className="line-clamp-1">{client.fitnessGoal}</span>
                  </TableCell>

                  <TableCell className="py-3 text-xs text-zinc-500 font-mono">
                    {client.formattedCreatedAt}
                  </TableCell>

                  <TableCell className="py-3">
                    <div className="flex flex-col gap-1 items-start">
                      <div className="flex items-center gap-1.5 flex-wrap">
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
                          {CLIENT_STATUS_LABELS[client.status]}
                        </Badge>
                        {client.followUpRequired && (
                          <span className="inline-flex items-center rounded-md bg-amber-50 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800 border border-amber-200">
                            Follow-up
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-zinc-400 font-mono">
                        {ENQUIRY_PROGRESS_LABELS[client.enquiryProgress] || client.enquiryProgress}
                      </span>
                    </div>
                  </TableCell>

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
                        {CLIENT_TRIAL_STATUS_LABELS[trial.status]}
                      </Badge>
                    ) : (
                      <span className="text-zinc-400 text-xs">—</span>
                    )}
                  </TableCell>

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
