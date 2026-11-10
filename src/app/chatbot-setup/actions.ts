"use server";

import { revalidatePath } from "next/cache";
import {
  saveDraftQuestionnaireInDb,
  publishQuestionnaireInDb,
  ensureDraftExistsForGym,
  resetDraftToPublishedInDb,
  type QuestionnaireConfig,
  type SerializedQuestionnaireVersion,
} from "@/lib/chatbot-config";

import { requireActionAuth } from "@/runtime/auth";
import { invalidateGymCacheRuntime } from "@/runtime/cache";

export interface ChatbotSetupActionResult {
  success: boolean;
  message?: string;
  error?: string;
  validationErrors?: string[];
  draft?: SerializedQuestionnaireVersion;
  published?: SerializedQuestionnaireVersion;
}

export async function saveDraftAction(
  config: QuestionnaireConfig
): Promise<ChatbotSetupActionResult> {
  try {
    const { gym } = await requireActionAuth();
    const result = await saveDraftQuestionnaireInDb({
      gymId: gym.id,
      config,
    });

    if (result.success) {
      invalidateGymCacheRuntime(gym.id);
      revalidatePath("/chatbot-setup");
      revalidatePath("/settings");
      revalidatePath("/preview");
      revalidatePath("/");
    }

    return {
      success: result.success,
      message: result.message,
      error: result.error,
      validationErrors: result.validationErrors,
      draft: result.draft,
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Failed to save draft questionnaire.";
    return {
      success: false,
      error: errorMsg,
    };
  }
}

export async function publishQuestionnaireAction(): Promise<ChatbotSetupActionResult> {
  try {
    const { gym } = await requireActionAuth();
    await ensureDraftExistsForGym(gym.id, gym.name);
    const result = await publishQuestionnaireInDb({
      gymId: gym.id,
    });

    if (result.success) {
      invalidateGymCacheRuntime(gym.id);
      revalidatePath("/chatbot-setup");
      revalidatePath("/settings");
      revalidatePath("/preview");
      revalidatePath("/");
    }

    return {
      success: result.success,
      message: result.message,
      error: result.error,
      validationErrors: result.validationErrors,
      draft: result.draft,
      published: result.published,
    };
  } catch (err: unknown) {
    const errorMsg =
      err instanceof Error ? err.message : "Failed to publish questionnaire version.";
    return {
      success: false,
      error: errorMsg,
    };
  }
}

export async function resetDraftToPublishedAction(): Promise<ChatbotSetupActionResult> {
  try {
    const { gym } = await requireActionAuth();
    const result = await resetDraftToPublishedInDb({
      gymId: gym.id,
    });

    if (result.success) {
      invalidateGymCacheRuntime(gym.id);
      revalidatePath("/chatbot-setup");
      revalidatePath("/settings");
      revalidatePath("/preview");
      revalidatePath("/");
    }

    return {
      success: result.success,
      message: result.message,
      error: result.error,
      draft: result.draft,
      published: result.published,
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Failed to reset draft questionnaire.";
    return {
      success: false,
      error: errorMsg,
    };
  }
}
