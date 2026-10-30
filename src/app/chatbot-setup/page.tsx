import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAuth } from "@/lib/auth";
import {
  ensureDraftExistsForGym,
  listQuestionnaireVersionsForGym,
} from "@/lib/chatbot-config";
import { DashboardShell } from "@/components/dashboard";
import { ChatbotSetupManager } from "./ChatbotSetupManager";
import ChatbotSetupLoading from "./loading";

async function ChatbotSetupContent() {
  await connection();
  const { gym, account } = await requirePageAuth("/chatbot-setup");

  // Ensure initial draft exists if first visit
  const { draft, published } = await ensureDraftExistsForGym(gym.id, gym.name);
  const allVersions = await listQuestionnaireVersionsForGym(gym.id);

  return (
    <DashboardShell gym={gym} userEmail={account?.email}>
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
