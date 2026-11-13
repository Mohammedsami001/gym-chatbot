import { Suspense } from "react";
import { connection } from "next/server";
import { requirePageAuth } from "@/runtime/auth";
import { findGymById } from "@/repo/gym-repo";
import { listAllMembershipPlansForGym } from "@/lib/gym-data";
import { OnboardingWizard } from "./OnboardingWizard";

async function OnboardingContent() {
  await connection();
  const auth = await requirePageAuth("/onboarding");
  const gymDetails = await findGymById(auth.gym.id);
  const rawPlans = await listAllMembershipPlansForGym(auth.gym.id);

  const plans = rawPlans.map((p) => ({
    id: p.id,
    name: p.name,
    price: Number(p.price),
    durationLabel: p.durationLabel,
    benefits: Array.isArray(p.benefits) ? (p.benefits as string[]) : [],
  }));

  return (
    <main className="min-h-screen bg-zinc-50/50 px-4 py-12 antialiased selection:bg-zinc-950 selection:text-white">
      <div className="text-center mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
          Welcome to GymFlow, {auth.gym.name}
        </h1>
        <p className="mt-1 text-xs text-zinc-500">
          Complete the guided setup below to connect your WhatsApp chatbot and initialize your CRM workspace.
        </p>
      </div>

      <OnboardingWizard
        gym={{
          id: auth.gym.id,
          name: auth.gym.name,
          slug: auth.gym.slug,
          contactPhone: gymDetails?.contactPhone,
          address: gymDetails?.address,
          operatingHours: gymDetails?.operatingHours,
          description: gymDetails?.description,
        }}
        integration={
          gymDetails?.botSailorIntegration
            ? {
                status: gymDetails.botSailorIntegration.status,
                displayPhoneNumber: gymDetails.botSailorIntegration.displayPhoneNumber,
                metaPortfolioId: gymDetails.botSailorIntegration.metaPortfolioId,
                webhookTokenPrefix: gymDetails.botSailorIntegration.webhookTokenPrefix,
              }
            : null
        }
        plans={plans}
      />
    </main>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-50/50">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-zinc-950 border-t-transparent" />
        </div>
      }
    >
      <OnboardingContent />
    </Suspense>
  );
}
