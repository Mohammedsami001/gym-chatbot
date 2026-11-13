import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAuth } from "@/runtime/auth";
import { getGymSettingsData } from "@/runtime/gym-queries";
import { getBotSailorIntegrationStats } from "@/lib/botsailor/service";
import { findGymById, listGymAccountsForGym } from "@/repo/gym-repo";
import { DashboardShell } from "@/components/dashboard";
import { SettingsView } from "./SettingsView";
import { Skeleton } from "@/components/ui/skeleton";

async function SettingsContent() {
  await connection();
  const { gym, account } = await requirePageAuth("/settings");

  const [
    gymDetails,
    { whatsAppIntegration, publishedQuestionnaire, plansCount },
    botSailorStats,
    accounts,
  ] = await Promise.all([
    findGymById(gym.id),
    getGymSettingsData(gym.id),
    getBotSailorIntegrationStats(gym.id),
    listGymAccountsForGym(gym.id),
  ]);

  return (
    <DashboardShell
      gym={gym}
      userEmail={account?.email}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950 sm:text-2xl">
            Settings & Workspace
          </h1>
          <p className="mt-1 text-xs text-zinc-500 max-w-2xl">
            Manage your gym administrative team, chatbot qualification workflows,
            and external WhatsApp integrations.
          </p>
        </div>

        <SettingsView
          gym={{
            id: gym.id,
            name: gymDetails?.name || gym.name,
            slug: gymDetails?.slug || gym.slug,
            status: gymDetails?.status || gym.status,
            contactEmail: gymDetails?.contactEmail,
            contactPhone: gymDetails?.contactPhone,
            address: gymDetails?.address,
            operatingHours: gymDetails?.operatingHours,
            description: gymDetails?.description,
          }}
          account={
            account
              ? {
                  id: account.id,
                  email: account.email,
                  role: account.role,
                  createdAt: account.createdAt.toISOString(),
                  lastLoginAt: account.lastLoginAt
                    ? account.lastLoginAt.toISOString()
                    : null,
                }
              : null
          }
          accounts={accounts}
          whatsAppIntegration={whatsAppIntegration}
          publishedQuestionnaire={publishedQuestionnaire}
          plansCount={plansCount}
          botSailorStats={botSailorStats}
        />
      </div>
    </DashboardShell>
  );
}

function SettingsLoading() {
  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48 bg-zinc-200" />
        <Skeleton className="h-4 w-96 bg-zinc-100" />
      </div>
      <div className="space-y-4">
        <Skeleton className="h-40 w-full bg-zinc-100 rounded-lg" />
        <Skeleton className="h-32 w-full bg-zinc-100 rounded-lg" />
        <Skeleton className="h-48 w-full bg-zinc-100 rounded-lg" />
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsLoading />}>
      <SettingsContent />
    </Suspense>
  );
}
