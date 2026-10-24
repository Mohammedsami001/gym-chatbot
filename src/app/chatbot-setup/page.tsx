import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { getGymBySlug } from "@/lib/gym-data";
import {
  ensureDraftExistsForGym,
  listQuestionnaireVersionsForGym,
} from "@/lib/chatbot-config";
import { ChatbotSetupManager } from "./ChatbotSetupManager";
import ChatbotSetupLoading from "./loading";

const DEMO_GYM_SLUG = "apex-fitness";

async function ChatbotSetupContent() {
  await connection();

  const gym = await getGymBySlug(DEMO_GYM_SLUG);

  if (!gym || gym.status !== "ACTIVE") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
        <div className="max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-xs">
          <h1 className="text-xl font-semibold text-zinc-900">
            Demo gym not found
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            Confirm that Apex Fitness has been seeded in your development database.
          </p>
          <Link
            href="/"
            className="mt-6 inline-block rounded-xl bg-zinc-950 px-4 py-2 text-sm font-medium text-white"
          >
            Return to Dashboard
          </Link>
        </div>
      </main>
    );
  }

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
