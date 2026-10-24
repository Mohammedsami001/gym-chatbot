import { Suspense } from "react";
import { connection } from "next/server";
import { requirePageAuth } from "@/lib/auth";
import { ChatbotSimulator } from "./ChatbotSimulator";

async function SimulatorContent() {
  await connection();
  const { gym } = await requirePageAuth("/simulator");

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 selection:bg-emerald-500 selection:text-black">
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
        <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-zinc-400 text-sm">
          Loading GymFlow Simulator...
        </div>
      }
    >
      <SimulatorContent />
    </Suspense>
  );
}
