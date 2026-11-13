"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireSuperAdminActionAuth } from "@/runtime/auth";
import { updateGymStatus } from "@/repo/gym-repo";
import { updateBotSailorIntegration, updateBotSailorWebhookToken } from "@/repo/botsailor-repo";
import type { BotSailorIntegrationStatus } from "@/types";
import type { GymStatus } from "@/generated/prisma/client";

export interface SuperAdminActionResult {
  success: boolean;
  error?: string;
  rawToken?: string;
}

export async function toggleGymStatusAction(
  gymId: string,
  newStatus: GymStatus
): Promise<SuperAdminActionResult> {
  await requireSuperAdminActionAuth();
  try {
    await updateGymStatus(gymId, newStatus);
    revalidatePath("/admin");
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to toggle gym status.",
    };
  }
}

export async function updateIntegrationStatusAction(
  _prevState: SuperAdminActionResult | null,
  formData: FormData
): Promise<SuperAdminActionResult> {
  await requireSuperAdminActionAuth();

  const gymId = formData.get("gymId")?.toString().trim();
  const status = formData.get("status")?.toString().trim() as BotSailorIntegrationStatus | undefined;
  const phoneE164 = formData.get("phoneE164")?.toString().trim() || null;
  const botId = formData.get("botId")?.toString().trim() || null;
  const wabaId = formData.get("wabaId")?.toString().trim() || null;
  const metaPortfolioId = formData.get("metaPortfolioId")?.toString().trim() || null;
  const adminNotes = formData.get("adminNotes")?.toString().trim() || null;

  if (!gymId) {
    return { success: false, error: "Gym ID is required." };
  }

  try {
    const metaAuthorizedAt =
      status === "META_AUTHORIZED" || status === "CONNECTED" ? new Date() : undefined;
    const verifiedAt = status === "CONNECTED" ? new Date() : undefined;

    await updateBotSailorIntegration({
      gymId,
      status,
      phoneE164,
      displayPhoneNumber: phoneE164,
      botId,
      wabaId,
      metaPortfolioId,
      adminNotes,
      metaAuthorizedAt,
      verifiedAt,
    });

    revalidatePath("/admin");
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update integration.",
    };
  }
}

export async function regenerateWebhookTokenAction(
  gymId: string
): Promise<SuperAdminActionResult> {
  await requireSuperAdminActionAuth();
  if (!gymId) {
    return { success: false, error: "Gym ID is required." };
  }

  try {
    const rawWebhookToken = `whsec_${crypto.randomBytes(24).toString("hex")}`;
    const webhookTokenHash = crypto.createHash("sha256").update(rawWebhookToken).digest("hex");
    const webhookTokenPrefix = rawWebhookToken.slice(0, 10);

    await updateBotSailorWebhookToken(gymId, webhookTokenHash, webhookTokenPrefix);
    revalidatePath("/admin");
    return {
      success: true,
      rawToken: rawWebhookToken,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to regenerate webhook token.",
    };
  }
}

