"use server";

import { redirect } from "next/navigation";
import { requireActionAuth } from "@/runtime/auth";
import { updateGymProfile } from "@/repo/gym-repo";
import { updateBotSailorIntegration } from "@/repo/botsailor-repo";

export interface OnboardingActionResult {
  success: boolean;
  error?: string;
}

export async function completeOnboardingAction(
  _prevState: OnboardingActionResult | null,
  formData: FormData
): Promise<OnboardingActionResult> {
  const auth = await requireActionAuth();

  const contactPhone = formData.get("contactPhone")?.toString().trim() || undefined;
  const address = formData.get("address")?.toString().trim() || undefined;
  const operatingHours = formData.get("operatingHours")?.toString().trim() || undefined;
  const description = formData.get("description")?.toString().trim() || undefined;
  const metaPortfolioId = formData.get("metaPortfolioId")?.toString().trim() || undefined;

  try {
    // 1. Update Gym Profile
    await updateGymProfile(auth.gym.id, {
      contactPhone,
      address,
      operatingHours,
      description,
      onboardingCompletedAt: new Date(),
    });

    // 2. Update BotSailor Integration details
    await updateBotSailorIntegration({
      gymId: auth.gym.id,
      displayPhoneNumber: contactPhone ?? null,
      metaPortfolioId: metaPortfolioId ?? null,
    });
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to save onboarding details.",
    };
  }

  redirect("/");
}

