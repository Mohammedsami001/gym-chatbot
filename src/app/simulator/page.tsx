import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { ChatbotSimulator } from "./ChatbotSimulator";

async function SimulatorContent() {
  await connection();

  const gyms = await prisma.gym.findMany({
    where: {
      slug: { in: ["apex-fitness", "pulse-gym", "urban-strength"] },
      status: "ACTIVE",
    },
    select: {
      id: true,
      name: true,
      slug: true,
    },
    orderBy: { name: "asc" },
  });

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 selection:bg-emerald-500 selection:text-black">
      <ChatbotSimulator
        gyms={gyms}
        defaultGymSlug="apex-fitness"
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
