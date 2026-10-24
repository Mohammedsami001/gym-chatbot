"use server";

import { revalidatePath } from "next/cache";
import { getGymBySlug } from "@/lib/gym-data";
import {
  saveDraftQuestionnaireInDb,
  publishQuestionnaireInDb,
  resetDraftToPublishedInDb,
  type QuestionnaireConfig,
  type SerializedQuestionnaireVersion,
} from "@/lib/chatbot-config";

const DEMO_GYM_SLUG = "apex-fitness";

async function resolveTrustedGym() {
  const gym = await getGymBySlug(DEMO_GYM_SLUG);
  if (!gym || gym.status !== "ACTIVE") {
    throw new Error(
      `Active demo gym '${DEMO_GYM_SLUG}' not found in the database. Ensure database is seeded.`
    );
  }
  return gym;
}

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
    const gym = await resolveTrustedGym();
    const result = await saveDraftQuestionnaireInDb({
      gymId: gym.id,
      config,
    });

    if (result.success) {
      revalidatePath("/chatbot-setup");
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
    const gym = await resolveTrustedGym();
    const result = await publishQuestionnaireInDb({
      gymId: gym.id,
    });

    if (result.success) {
      revalidatePath("/chatbot-setup");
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
    const errorMsg = err instanceof Error ? err.message : "Failed to publish questionnaire version.";
    return {
      success: false,
      error: errorMsg,
    };
  }
}

export async function resetDraftToPublishedAction(): Promise<ChatbotSetupActionResult> {
  try {
    const gym = await resolveTrustedGym();
    const result = await resetDraftToPublishedInDb({
      gymId: gym.id,
    });

    if (result.success) {
      revalidatePath("/chatbot-setup");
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
