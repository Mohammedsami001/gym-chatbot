import { Building2, CheckCircle2, MessageSquare, Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

interface AdminOverviewKpisProps {
  totalGyms: number;
  activeGyms: number;
  inactiveGyms: number;
  connectedIntegrations: number;
  pendingIntegrations: number;
  totalLeads: number;
}

export function AdminOverviewKpis({
  totalGyms,
  activeGyms,
  inactiveGyms,
  connectedIntegrations,
  pendingIntegrations,
  totalLeads,
}: AdminOverviewKpisProps) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      <Card className="border-zinc-200 bg-white shadow-none">
        <CardContent className="p-4 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-900">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
              Total Gyms
            </p>
            <p className="text-xl font-bold text-zinc-950 mt-0.5">{totalGyms}</p>
            <p className="text-[11px] text-zinc-400">
              {activeGyms} Active • {inactiveGyms} Inactive
            </p>
          </div>
        </CardContent>
      </Card>

      <Card className="border-zinc-200 bg-white shadow-none">
        <CardContent className="p-4 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
              Active Tenants
            </p>
            <p className="text-xl font-bold text-emerald-600 mt-0.5">{activeGyms}</p>
            <p className="text-[11px] text-zinc-400">
              {totalGyms > 0 ? Math.round((activeGyms / totalGyms) * 100) : 0}% operational
            </p>
          </div>
        </CardContent>
      </Card>

      <Card className="border-zinc-200 bg-white shadow-none">
        <CardContent className="p-4 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
              WhatsApp Integrations
            </p>
            <p className="text-xl font-bold text-indigo-600 mt-0.5">
              {connectedIntegrations}
            </p>
            <p className="text-[11px] text-zinc-400">
              {pendingIntegrations} Awaiting Setup / Auth
            </p>
          </div>
        </CardContent>
      </Card>

      <Card className="border-zinc-200 bg-white shadow-none">
        <CardContent className="p-4 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-purple-50 text-purple-600">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
              Platform Leads
            </p>
            <p className="text-xl font-bold text-purple-600 mt-0.5">{totalLeads}</p>
            <p className="text-[11px] text-zinc-400">Across all gym tenants</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
