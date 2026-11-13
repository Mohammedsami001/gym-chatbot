import { Suspense } from "react";
import { connection } from "next/server";
import { requireSuperAdminAuth } from "@/runtime/auth";
import { listAllGymsForSuperAdmin } from "@/repo/gym-repo";
import { superAdminLogoutAction } from "./login/actions";
import { AdminOverviewKpis } from "./_components/AdminOverviewKpis";
import { GymsManagementTable, type GymAdminItem } from "./_components/GymsManagementTable";
import { ShieldCheck, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

async function SuperAdminDashboardContent() {
  await connection();
  const auth = await requireSuperAdminAuth("/admin");
  const rawGyms = await listAllGymsForSuperAdmin();

  const gyms: GymAdminItem[] = rawGyms.map((g) => ({
    id: g.id,
    name: g.name,
    slug: g.slug,
    status: g.status,
    createdAt: g.createdAt.toISOString(),
    contactEmail: g.contactEmail,
    contactPhone: g.contactPhone,
    owner: g.accounts[0]
      ? {
          id: g.accounts[0].id,
          name: g.accounts[0].name,
          email: g.accounts[0].email,
          status: g.accounts[0].status,
        }
      : null,
    botSailorIntegration: g.botSailorIntegration
      ? {
          id: g.botSailorIntegration.id,
          status: g.botSailorIntegration.status,
          phoneE164: g.botSailorIntegration.phoneE164,
          displayPhoneNumber: g.botSailorIntegration.displayPhoneNumber,
          metaPortfolioId: g.botSailorIntegration.metaPortfolioId,
          wabaId: g.botSailorIntegration.wabaId,
          botId: g.botSailorIntegration.botId,
          webhookTokenPrefix: g.botSailorIntegration.webhookTokenPrefix,
          adminNotes: g.botSailorIntegration.adminNotes,
        }
      : null,
    _count: g._count,
  }));

  const totalGyms = gyms.length;
  const activeGyms = gyms.filter((g) => g.status === "ACTIVE").length;
  const inactiveGyms = totalGyms - activeGyms;
  const connectedIntegrations = gyms.filter(
    (g) => g.botSailorIntegration?.status === "CONNECTED"
  ).length;
  const pendingIntegrations = gyms.filter(
    (g) => g.botSailorIntegration && g.botSailorIntegration.status !== "CONNECTED"
  ).length;
  const totalLeads = gyms.reduce((acc, g) => acc + g._count.leads, 0);

  return (
    <div className="min-h-screen bg-zinc-50/50 pb-16 antialiased selection:bg-zinc-950 selection:text-white">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/95 backdrop-blur px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-950 text-white font-bold text-xs">
            GF
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-zinc-950">GymFlow Super Admin</span>
              <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-800 border-amber-200">
                <ShieldCheck className="h-3 w-3 mr-1 text-amber-600" />
                Platform Console
              </Badge>
            </div>
            <p className="text-[11px] text-zinc-500">Multi-tenant operations & integration routing</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-zinc-500 font-mono hidden sm:inline">
            {auth.account.email}
          </span>
          <form action={superAdminLogoutAction}>
            <Button
              type="submit"
              variant="outline"
              size="sm"
              className="h-8 text-xs border-zinc-200"
            >
              <LogOut className="h-3.5 w-3.5 mr-1.5" />
              Sign Out
            </Button>
          </form>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-6 pt-6 space-y-6">
        <AdminOverviewKpis
          totalGyms={totalGyms}
          activeGyms={activeGyms}
          inactiveGyms={inactiveGyms}
          connectedIntegrations={connectedIntegrations}
          pendingIntegrations={pendingIntegrations}
          totalLeads={totalLeads}
        />

        <GymsManagementTable gyms={gyms} />
      </main>
    </div>
  );
}

export default function SuperAdminPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-50/50">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-zinc-950 border-t-transparent" />
        </div>
      }
    >
      <SuperAdminDashboardContent />
    </Suspense>
  );
}
