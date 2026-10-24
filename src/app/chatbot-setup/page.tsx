import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAuth } from "@/lib/auth";
import {
  ensureDraftExistsForGym,
  listQuestionnaireVersionsForGym,
} from "@/lib/chatbot-config";
import { ChatbotSetupManager } from "./ChatbotSetupManager";
import ChatbotSetupLoading from "./loading";

async function ChatbotSetupContent() {
  await connection();
  const { gym } = await requirePageAuth("/chatbot-setup");

  // Ensure initial draft exists if first visit
  const { draft, published } = await ensureDraftExistsForGym(gym.id, gym.name);
  const allVersions = await listQuestionnaireVersionsForGym(gym.id);

  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-900">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <ChatbotSetupManager
          gymName={gym.name}
          gymSlug={gym.slug}
          initialDraft={draft}
          initialPublished={published}
          initialVersions={allVersions}
        />
      </div>
    </main>
  );
}

export default function ChatbotSetupPage() {
  return (
    <Suspense fallback={<ChatbotSetupLoading />}>
      <ChatbotSetupContent />
    </Suspense>
  );
}
