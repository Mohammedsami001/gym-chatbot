"use client";

import { useState, useTransition } from "react";
import { toggleGymStatusAction } from "../actions";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
  BotSailorSetupModal,
  type BotSailorIntegrationModalData,
} from "./BotSailorSetupModal";
import { Search, Settings, Power, PowerOff, Building2 } from "lucide-react";
import type { GymStatus } from "@/types";

export interface GymAdminItem {
  id: string;
  name: string;
  slug: string;
  status: GymStatus;
  createdAt: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  owner?: {
    id: string;
    name: string | null;
    email: string;
    status: string;
  } | null;
  botSailorIntegration?: {
    id: string;
    status: string;
    phoneE164: string | null;
    displayPhoneNumber: string | null;
    metaPortfolioId: string | null;
    wabaId: string | null;
    botId: string | null;
    webhookTokenPrefix: string;
    adminNotes: string | null;
  } | null;
  _count: {
    leads: number;
    customers: number;
    trialRequests: number;
    accounts: number;
  };
}

interface GymsManagementTableProps {
  gyms: GymAdminItem[];
}

function getIntegrationBadge(status?: string) {
  switch (status) {
    case "CONNECTED":
      return (
        <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] font-mono">
          CONNECTED
        </Badge>
      );
    case "TESTING":
      return (
        <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-[10px] font-mono">
          TESTING
        </Badge>
      );
    case "BOTSAILOR_SETUP":
      return (
        <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200 text-[10px] font-mono">
          BOTSAILOR SETUP
        </Badge>
      );
    case "META_AUTHORIZED":
      return (
        <Badge variant="outline" className="bg-indigo-50 text-indigo-700 border-indigo-200 text-[10px] font-mono">
          META AUTH
        </Badge>
      );
    case "AWAITING_META_AUTHORIZATION":
      return (
        <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 text-[10px] font-mono">
          AWAITING AUTH
        </Badge>
      );
    case "REQUESTED":
      return (
        <Badge variant="outline" className="bg-zinc-100 text-zinc-700 border-zinc-200 text-[10px] font-mono">
          REQUESTED
        </Badge>
      );
    case "FAILED":
      return (
        <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200 text-[10px] font-mono">
          FAILED
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="bg-zinc-100 text-zinc-500 border-zinc-200 text-[10px] font-mono">
          {status || "NONE"}
        </Badge>
      );
  }
}

export function GymsManagementTable({ gyms }: GymsManagementTableProps) {
  const [search, setSearch] = useState("");
  const [selectedIntegration, setSelectedIntegration] =
    useState<BotSailorIntegrationModalData | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [isToggling, startToggleTransition] = useTransition();

  const filteredGyms = gyms.filter((g) => {
    const term = search.toLowerCase();
    return (
      g.name.toLowerCase().includes(term) ||
      g.slug.toLowerCase().includes(term) ||
      (g.owner?.email.toLowerCase().includes(term) ?? false) ||
      (g.owner?.name?.toLowerCase().includes(term) ?? false)
    );
  });

  const handleToggleStatus = (gymId: string, currentStatus: GymStatus) => {
    const nextStatus: GymStatus = currentStatus === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    if (!confirm(`Are you sure you want to mark this gym as ${nextStatus}?`)) {
      return;
    }
    startToggleTransition(async () => {
      await toggleGymStatusAction(gymId, nextStatus);
    });
  };

  const openIntegrationModal = (gym: GymAdminItem) => {
    setSelectedIntegration({
      id: gym.botSailorIntegration?.id || "",
      gymId: gym.id,
      gymName: gym.name,
      gymSlug: gym.slug,
      status: gym.botSailorIntegration?.status || "REQUESTED",
      phoneE164: gym.botSailorIntegration?.phoneE164 ?? null,
      displayPhoneNumber: gym.botSailorIntegration?.displayPhoneNumber ?? null,
      metaPortfolioId: gym.botSailorIntegration?.metaPortfolioId ?? null,
      wabaId: gym.botSailorIntegration?.wabaId ?? null,
      botId: gym.botSailorIntegration?.botId ?? null,
      webhookTokenPrefix: gym.botSailorIntegration?.webhookTokenPrefix || "whsec_none",
      adminNotes: gym.botSailorIntegration?.adminNotes ?? null,
    });
    setModalOpen(true);
  };

  return (
    <Card className="border-zinc-200 bg-white shadow-none">
      <CardHeader className="p-4 pb-3 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-zinc-900" />
            <CardTitle className="text-sm font-bold text-zinc-950">
              Registered Gym Tenants ({gyms.length})
            </CardTitle>
          </div>
          <CardDescription className="text-xs text-zinc-500">
            Platform-wide tenant administration, account activation, and central BotSailor routing.
          </CardDescription>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
          <Input
            placeholder="Search gym, slug, or owner..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 pl-8 text-xs border-zinc-200"
          />
        </div>
      </CardHeader>

      <CardContent className="p-0 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="border-zinc-100 hover:bg-transparent">
              <TableHead className="text-xs font-semibold text-zinc-600">Gym Tenant</TableHead>
              <TableHead className="text-xs font-semibold text-zinc-600">Owner Contact</TableHead>
              <TableHead className="text-xs font-semibold text-zinc-600">Status</TableHead>
              <TableHead className="text-xs font-semibold text-zinc-600">WhatsApp / BotSailor</TableHead>
              <TableHead className="text-xs font-semibold text-zinc-600 text-center">Leads</TableHead>
              <TableHead className="text-xs font-semibold text-zinc-600 text-center">Staff</TableHead>
              <TableHead className="text-xs font-semibold text-zinc-600 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-zinc-100">
            {filteredGyms.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-xs text-zinc-500">
                  No gyms matching search criteria.
                </TableCell>
              </TableRow>
            ) : (
              filteredGyms.map((g) => (
                <TableRow key={g.id} className="hover:bg-zinc-50/50">
                  <TableCell className="py-3">
                    <span className="font-bold text-xs text-zinc-900 block">{g.name}</span>
                    <span className="text-[11px] font-mono text-zinc-500">slug: {g.slug}</span>
                  </TableCell>

                  <TableCell className="py-3">
                    <span className="text-xs font-medium text-zinc-800 block">
                      {g.owner?.name || "Owner"}
                    </span>
                    <span className="text-[11px] font-mono text-zinc-500">
                      {g.owner?.email || g.contactEmail || "No email"}
                    </span>
                  </TableCell>

                  <TableCell className="py-3">
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${
                        g.status === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      }`}
                    >
                      {g.status}
                    </Badge>
                  </TableCell>

                  <TableCell className="py-3">
                    <div className="flex items-center gap-1.5">
                      {getIntegrationBadge(g.botSailorIntegration?.status)}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => openIntegrationModal(g)}
                        title="Configure BotSailor"
                        className="h-6 w-6 text-zinc-500 hover:text-zinc-900"
                      >
                        <Settings className="h-3 w-3" />
                      </Button>
                    </div>
                    {g.botSailorIntegration?.phoneE164 && (
                      <span className="text-[10px] font-mono text-zinc-400 block mt-0.5">
                        {g.botSailorIntegration.phoneE164}
                      </span>
                    )}
                  </TableCell>

                  <TableCell className="py-3 text-center text-xs font-semibold text-zinc-900">
                    {g._count.leads}
                  </TableCell>

                  <TableCell className="py-3 text-center text-xs font-semibold text-zinc-600">
                    {g._count.accounts}
                  </TableCell>

                  <TableCell className="py-3 text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleToggleStatus(g.id, g.status)}
                      disabled={isToggling}
                      className="h-7 text-[11px] border-zinc-200"
                    >
                      {g.status === "ACTIVE" ? (
                        <>
                          <PowerOff className="h-3 w-3 mr-1 text-rose-500" />
                          Suspend
                        </>
                      ) : (
                        <>
                          <Power className="h-3 w-3 mr-1 text-emerald-600" />
                          Activate
                        </>
                      )}
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>

      <BotSailorSetupModal
        integration={selectedIntegration}
        open={modalOpen}
        onOpenChange={setModalOpen}
      />
    </Card>
  );
}
