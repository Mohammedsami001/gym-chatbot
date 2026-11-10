import { prisma } from "./prisma";
import type { Prisma } from "@/generated/prisma/client";
import type {
  QuestionnaireConfig,
  SerializedQuestionnaireVersion,
} from "./chatbot-schema";
import {
  getInitialQuestionnaireConfig,
  validateQuestionnaireConfig,
} from "./chatbot-schema";

// Re-export everything from pure schema so server callers can import from either
export * from "./chatbot-schema";

// ============================================================================
// Database Access & Scoped Queries
// ============================================================================

export function serializeQuestionnaireVersion(raw: {
  id: string;
  gymId: string;
  version: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  config: unknown;
  publishedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}): SerializedQuestionnaireVersion {
  return {
    id: raw.id,
    gymId: raw.gymId,
    version: raw.version,
    status: raw.status,
    config: raw.config as QuestionnaireConfig,
    publishedAt: raw.publishedAt ? new Date(raw.publishedAt).toISOString() : null,
    createdAt: new Date(raw.createdAt).toISOString(),
    updatedAt: new Date(raw.updatedAt).toISOString(),
  };
}

export async function getPublishedQuestionnaireVersion(
  gymId: string
): Promise<SerializedQuestionnaireVersion | null> {
  const published = await prisma.questionnaireVersion.findFirst({
    where: {
      gymId,
      status: "PUBLISHED",
    },
    orderBy: { version: "desc" },
  });

  return published ? serializeQuestionnaireVersion(published) : null;
}

export async function getDraftQuestionnaireVersion(
  gymId: string
): Promise<SerializedQuestionnaireVersion | null> {
  const draft = await prisma.questionnaireVersion.findFirst({
    where: {
      gymId,
      status: "DRAFT",
    },
    orderBy: { version: "desc" },
  });

  return draft ? serializeQuestionnaireVersion(draft) : null;
}

export async function listQuestionnaireVersionsForGym(
  gymId: string
): Promise<SerializedQuestionnaireVersion[]> {
  const list = await prisma.questionnaireVersion.findMany({
    where: { gymId },
    orderBy: { version: "desc" },
  });

  return list.map(serializeQuestionnaireVersion);
}

/**
 * Ensures a draft exists for the gym. If no version exists at all, creates version 1 as DRAFT.
 * If published exists but no draft, copies published config into a new draft with version = maxVersion + 1.
 */
export async function ensureDraftExistsForGym(
  gymId: string,
  gymName = "Apex Fitness"
): Promise<{ draft: SerializedQuestionnaireVersion; published: SerializedQuestionnaireVersion | null }> {
  const existingDraft = await getDraftQuestionnaireVersion(gymId);
  const existingPublished = await getPublishedQuestionnaireVersion(gymId);

  if (existingDraft) {
    return { draft: existingDraft, published: existingPublished };
  }

  // No draft exists. Check if there are any versions for this gym.
  const latestVersion = await prisma.questionnaireVersion.findFirst({
    where: { gymId },
    orderBy: { version: "desc" },
  });

  const nextVersionNum = latestVersion ? latestVersion.version + 1 : 1;
  const initialConfig = existingPublished
    ? existingPublished.config
    : getInitialQuestionnaireConfig(gymName);

  const createdDraft = await prisma.questionnaireVersion.create({
    data: {
      gymId,
      version: nextVersionNum,
      status: "DRAFT",
      config: initialConfig as unknown as Prisma.InputJsonValue,
    },
  });

  return {
    draft: serializeQuestionnaireVersion(createdDraft),
    published: existingPublished,
  };
}

/**
 * Pure read-only loader for the Chatbot Setup dashboard page.
 * Returns the persisted draft if one exists, or an unsaved in-memory preview draft
 * without mutating the database on GET requests.
 */
export async function getChatbotSetupStateForGym(
  gymId: string,
  gymName = "Apex Fitness"
): Promise<{ draft: SerializedQuestionnaireVersion; published: SerializedQuestionnaireVersion | null }> {
  const [existingDraft, existingPublished] = await Promise.all([
    getDraftQuestionnaireVersion(gymId),
    getPublishedQuestionnaireVersion(gymId),
  ]);

  if (existingDraft) {
    return { draft: existingDraft, published: existingPublished };
  }

  const nowIso = new Date().toISOString();
  const nextVersion = existingPublished ? existingPublished.version + 1 : 1;
  const fallbackConfig = existingPublished
    ? existingPublished.config
    : getInitialQuestionnaireConfig(gymName);

  return {
    draft: {
      id: "unsaved-draft",
      gymId,
      version: nextVersion,
      status: "DRAFT",
      config: fallbackConfig,
      publishedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    published: existingPublished,
  };
}

// ============================================================================
// Mutations (Tenant-Scoped & Transactional)
// ============================================================================

export interface MutationResult {
  success: boolean;
  message?: string;
  error?: string;
  draft?: SerializedQuestionnaireVersion;
  published?: SerializedQuestionnaireVersion;
  validationErrors?: string[];
}

/**
 * Saves edits to the current draft questionnaire.
 * Does not mutate published versions.
 */
export async function saveDraftQuestionnaireInDb(params: {
  gymId: string;
  config: QuestionnaireConfig;
}): Promise<MutationResult> {
  const { gymId, config } = params;

  // Basic sanity validation for draft
  const validation = validateQuestionnaireConfig(config, false);
  if (!validation.isValid) {
    return {
      success: false,
      error: "Draft configuration has structural errors.",
      validationErrors: validation.errors,
    };
  }

  // Find the active draft
  const currentDraft = await prisma.questionnaireVersion.findFirst({
    where: {
      gymId,
      status: "DRAFT",
    },
    orderBy: { version: "desc" },
  });

  if (!currentDraft) {
    // If no draft exists, create one
    const latestVersion = await prisma.questionnaireVersion.findFirst({
      where: { gymId },
      orderBy: { version: "desc" },
    });
    const versionNum = latestVersion ? latestVersion.version + 1 : 1;

    const newDraft = await prisma.questionnaireVersion.create({
      data: {
        gymId,
        version: versionNum,
        status: "DRAFT",
        config: config as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      success: true,
      message: "Draft created and saved successfully.",
      draft: serializeQuestionnaireVersion(newDraft),
    };
  }

  // Update existing draft
  const updatedDraft = await prisma.questionnaireVersion.update({
    where: { id: currentDraft.id },
    data: {
      config: config as unknown as Prisma.InputJsonValue,
    },
  });

  return {
    success: true,
    message: "Draft configuration saved successfully.",
    draft: serializeQuestionnaireVersion(updatedDraft),
  };
}

/**
 * Publishes the current draft.
 * - Validates completeness and integrity.
 * - Archives previous PUBLISHED version.
 * - Marks DRAFT as PUBLISHED with publishedAt timestamp.
 * - Spawns a new DRAFT cloned from the published version for future work.
 * - All executed in a strict transaction.
 */
export async function publishQuestionnaireInDb(params: {
  gymId: string;
}): Promise<MutationResult> {
  const { gymId } = params;

  // Fetch the active draft
  const currentDraft = await prisma.questionnaireVersion.findFirst({
    where: {
      gymId,
      status: "DRAFT",
    },
    orderBy: { version: "desc" },
  });

  if (!currentDraft) {
    return {
      success: false,
      error: "No draft version found to publish.",
    };
  }

  const draftConfig = currentDraft.config as unknown as QuestionnaireConfig;

  // Perform rigorous publication validation
  const validation = validateQuestionnaireConfig(draftConfig, true);
  if (!validation.isValid) {
    return {
      success: false,
      error: "Questionnaire cannot be published due to validation errors.",
      validationErrors: validation.errors,
    };
  }

  // Execute publication transaction
  const result = await prisma.$transaction(async (tx) => {
    // 1. Find existing published version
    const existingPublished = await tx.questionnaireVersion.findFirst({
      where: {
        gymId,
        status: "PUBLISHED",
      },
      orderBy: { version: "desc" },
    });

    // 2. Archive existing published version
    if (existingPublished) {
      await tx.questionnaireVersion.update({
        where: { id: existingPublished.id },
        data: { status: "ARCHIVED" },
      });
    }

    // 3. Mark draft as published
    const publishedRecord = await tx.questionnaireVersion.update({
      where: { id: currentDraft.id },
      data: {
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });

    // 4. Create new DRAFT for subsequent edits
    const nextDraft = await tx.questionnaireVersion.create({
      data: {
        gymId,
        version: currentDraft.version + 1,
        status: "DRAFT",
        config: draftConfig as unknown as Prisma.InputJsonValue,
      },
    });

    // 5. Create activity event audit trail
    await tx.activityEvent.create({
      data: {
        gymId,
        type: "QUESTIONNAIRE_PUBLISHED",
        description: `Published Questionnaire Version ${publishedRecord.version}`,
        metadata: {
          version: publishedRecord.version,
          questionsCount: draftConfig.questions.length,
          publishedAt: publishedRecord.publishedAt?.toISOString(),
        },
      },
    });

    return {
      published: publishedRecord,
      draft: nextDraft,
    };
  });

  return {
    success: true,
    message: `Questionnaire Version ${result.published.version} published successfully!`,
    published: serializeQuestionnaireVersion(result.published),
    draft: serializeQuestionnaireVersion(result.draft),
  };
}

/**
 * Resets the draft configuration back to match the current published version.
 */
export async function resetDraftToPublishedInDb(params: {
  gymId: string;
}): Promise<MutationResult> {
  const { gymId } = params;

  const published = await getPublishedQuestionnaireVersion(gymId);
  if (!published) {
    return {
      success: false,
      error: "No published version exists to revert back to.",
    };
  }

  const currentDraft = await prisma.questionnaireVersion.findFirst({
    where: {
      gymId,
      status: "DRAFT",
    },
    orderBy: { version: "desc" },
  });

  if (!currentDraft) {
    return {
      success: false,
      error: "No active draft found to reset.",
    };
  }

  const updatedDraft = await prisma.questionnaireVersion.update({
    where: { id: currentDraft.id },
    data: {
      config: published.config as unknown as Prisma.InputJsonValue,
    },
  });

  return {
    success: true,
    message: `Draft successfully reset to match Published Version ${published.version}.`,
    draft: serializeQuestionnaireVersion(updatedDraft),
    published,
  };
}
