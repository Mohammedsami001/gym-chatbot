import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAuth } from "@/runtime/auth";
import {
  getChatbotSetupStateForGym,
  listQuestionnaireVersionsForGym,
} from "@/lib/chatbot-config";
import { getSidebarMetricsForGym } from "@/runtime/gym-queries";
import { DashboardShell } from "@/components/dashboard";
import { ChatbotSetupManager } from "./ChatbotSetupManager";
import ChatbotSetupLoading from "./loading";

async function ChatbotSetupContent() {
  await connection();
  const { gym, account } = await requirePageAuth("/chatbot-setup");

  const [{ draft, published }, allVersions, sidebarMetrics] = await Promise.all([
    getChatbotSetupStateForGym(gym.id, gym.name),
    listQuestionnaireVersionsForGym(gym.id),
    getSidebarMetricsForGym(gym.id),
  ]);

  return (
    <DashboardShell
      gym={gym}
      userEmail={account?.email}
      pendingTrialsCount={sidebarMetrics.pendingTrialsCount}
      activeLeadsCount={sidebarMetrics.activeLeadsCount}
      isWhatsAppConnected={sidebarMetrics.isWhatsAppConnected}
    >
      <ChatbotSetupManager
        gymName={gym.name}
        gymSlug={gym.slug}
        initialDraft={draft}
        initialPublished={published}
        initialVersions={allVersions}
      />
    </DashboardShell>
  );
}

export default function ChatbotSetupPage() {
  return (
    <Suspense fallback={<ChatbotSetupLoading />}>
      <ChatbotSetupContent />
    </Suspense>
  );
}
