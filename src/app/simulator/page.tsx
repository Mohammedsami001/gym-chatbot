import { Suspense } from "react";
import { connection } from "next/server";
import { requirePageAuth } from "@/lib/auth";
import { ChatbotSimulator } from "./ChatbotSimulator";

async function SimulatorContent() {
  await connection();
  const { gym } = await requirePageAuth("/simulator");

  return (
    <main className="min-h-screen bg-zinc-50/60 text-zinc-950 selection:bg-zinc-950 selection:text-white">
      <ChatbotSimulator
        gyms={[gym]}
        defaultGymSlug={gym.slug}
        defaultPhone="+15550009999"
      />
    </main>
  );
}

export default function SimulatorPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-white text-zinc-400 text-xs font-mono">
          Loading GymFlow Simulator...
        </div>
      }
    >
      <SimulatorContent />
    </Suspense>
  );
}
