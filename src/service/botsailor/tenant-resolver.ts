import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { ParsedBotSailorData } from "@/lib/botsailor/types";
import { getAuthorizedBotSailorGymSlugs, getConfiguredDefaultBotSailorGymSlug } from "@/config/env";
import { invalidateGymCache } from "@/lib/gym-data";
import { BotSailorIngestionError } from "./constants-and-errors";
import { sanitizeErrorMessage } from "@/service/webhooks/fingerprint";

/**
 * Validates the shared BotSailor webhook secret against BOTSAILOR_WEBHOOK_SECRET or gym-specific secrets.
 * Uses timingSafeEqual to protect against timing side-channel attacks.
 */
export function validateBotSailorSecret(
  providedSecret?: string | null,
  gymSlug?: string | null
): boolean {
  if (!providedSecret || typeof providedSecret !== "string" || !providedSecret.trim()) {
    return false;
  }

  const candidateSecrets: string[] = [];

  if (gymSlug) {
    const gymEnvKey = `BOTSAILOR_WEBHOOK_SECRET_${gymSlug.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;
    if (process.env[gymEnvKey]) {
      candidateSecrets.push(process.env[gymEnvKey]!);
    }
  }

  if (process.env.BOTSAILOR_WEBHOOK_SECRET) {
    candidateSecrets.push(process.env.BOTSAILOR_WEBHOOK_SECRET);
  }

  if (candidateSecrets.length === 0) {
    return false;
  }

  const providedBuffer = Buffer.from(providedSecret.trim(), "utf8");

  for (const secret of candidateSecrets) {
    const expectedBuffer = Buffer.from(secret.trim(), "utf8");
    if (
      expectedBuffer.length === providedBuffer.length &&
      crypto.timingSafeEqual(expectedBuffer, providedBuffer)
    ) {
      return true;
    }
  }

  return false;
}

export function isLeadSubmission(parsed: ParsedBotSailorData): {
  isLead: boolean;
  reason?: string;
} {
  if (!parsed.phoneE164 || typeof parsed.phoneE164 !== "string" || !parsed.phoneE164.trim()) {
    return {
      isLead: false,
      reason: "Missing or invalid phone number.",
    };
  }
  return { isLead: true };
}

/**
 * Resolves the destination Gym tenant from an identifier (slug or ID) and validates authorization.
 * Multi-tenant safe: requires explicit identifier or configured default slug when multiple active gyms exist.
 */
export async function resolveGym(
  targetGymIdentifier?: string | null,
  providedSecret?: string | null,
  options?: { verifiedGymId?: string }
) {
  if (options?.verifiedGymId) {
    const verifiedGym = await prisma.gym.findFirst({
      where: {
        id: options.verifiedGymId,
        status: "ACTIVE",
      },
      select: { id: true, name: true, slug: true },
    });
    if (!verifiedGym) {
      throw new BotSailorIngestionError(
        `Invalid gym identifier: Verified gym '${options.verifiedGymId}' not found or inactive.`,
        { statusCode: 400 }
      );
    }
    return verifiedGym;
  }

  if (targetGymIdentifier) {
    const bySlugOrId = await prisma.gym.findFirst({
      where: {
        OR: [{ slug: targetGymIdentifier }, { id: targetGymIdentifier }],
        status: "ACTIVE",
      },
      select: { id: true, name: true, slug: true },
    });

    if (!bySlugOrId) {
      throw new Error(
        `Invalid gym identifier: Gym '${targetGymIdentifier}' not found or inactive.`
      );
    }

    const authorizedGymSlugs = getAuthorizedBotSailorGymSlugs();
    const isDesignatedGym =
      authorizedGymSlugs.includes(bySlugOrId.slug.toLowerCase()) ||
      authorizedGymSlugs.includes(bySlugOrId.id.toLowerCase());

    const hasGymSpecificSecret = Boolean(
      providedSecret &&
      process.env[
        `BOTSAILOR_WEBHOOK_SECRET_${bySlugOrId.slug.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`
      ] &&
      validateBotSailorSecret(providedSecret, bySlugOrId.slug)
    );

    let hasDbTokenMatch = false;
    if (providedSecret) {
      const tokenHash = crypto.createHash("sha256").update(providedSecret.trim()).digest("hex");
      const integration = await prisma.botSailorIntegration.findUnique({
        where: { gymId: bySlugOrId.id },
      });
      if (integration && integration.webhookTokenHash === tokenHash) {
        hasDbTokenMatch = true;
      }
    }

    const isUnambiguousSingleTenant =
      authorizedGymSlugs.length === 0 &&
      (await prisma.gym.count({ where: { status: "ACTIVE" } })) === 1;

    if (
      !isDesignatedGym &&
      !hasGymSpecificSecret &&
      !hasDbTokenMatch &&
      !isUnambiguousSingleTenant
    ) {
      throw new BotSailorIngestionError(
        `Forbidden: Webhook credential is not authorized to submit leads for gym '${targetGymIdentifier}'.`,
        { statusCode: 403 }
      );
    }

    return bySlugOrId;
  }

  // Token-based tenant resolution without explicit gym identifier
  if (providedSecret) {
    const tokenHash = crypto.createHash("sha256").update(providedSecret.trim()).digest("hex");
    const integration = await prisma.botSailorIntegration.findUnique({
      where: { webhookTokenHash: tokenHash },
      include: { gym: { select: { id: true, name: true, slug: true, status: true } } },
    });
    if (integration && integration.gym.status === "ACTIVE") {
      return integration.gym;
    }
  }

  const defaultSlug = getConfiguredDefaultBotSailorGymSlug();
  if (defaultSlug) {
    const defaultBySlug = await prisma.gym.findFirst({
      where: {
        OR: [{ slug: defaultSlug }, { id: defaultSlug }],
        status: "ACTIVE",
      },
      select: { id: true, name: true, slug: true },
    });
    if (!defaultBySlug) {
      throw new BotSailorIngestionError(
        `Invalid gym identifier: Configured default gym '${defaultSlug}' not found or inactive.`,
        { statusCode: 400 }
      );
    }
    return defaultBySlug;
  }

  const activeGyms = await prisma.gym.findMany({
    where: { status: "ACTIVE" },
    take: 2,
    select: { id: true, name: true, slug: true },
  });

  if (activeGyms.length === 0) {
    throw new Error("No active gym found in the system to assign lead.");
  }

  if (activeGyms.length > 1) {
    throw new BotSailorIngestionError(
      "Missing gym identifier: Multiple active gyms exist. Specify ?gym=<slug> or set BOTSAILOR_GYM_SLUG.",
      { statusCode: 400 }
    );
  }

  return activeGyms[0];
}

/**
 * Records a failed webhook event in ActivityEvent for troubleshooting.
 */
export async function recordBotSailorFailedActivity(params: {
  gymId?: string;
  errorSummary: string;
  phoneE164?: string;
  sourceType?: string;
  diagnosticKeys?: {
    topLevel?: string[];
    nested?: Record<string, string[]>;
  };
}) {
  try {
    let resolvedGymId = params.gymId;
    if (!resolvedGymId) {
      const defaultSlug = getConfiguredDefaultBotSailorGymSlug();
      if (defaultSlug) {
        const defaultGym = await prisma.gym.findFirst({
          where: {
            OR: [{ slug: defaultSlug }, { id: defaultSlug }],
            status: "ACTIVE",
          },
          select: { id: true },
        });
        resolvedGymId = defaultGym?.id;
      } else {
        const activeGyms = await prisma.gym.findMany({
          where: { status: "ACTIVE" },
          take: 2,
          select: { id: true },
        });
        if (activeGyms.length === 1) {
          resolvedGymId = activeGyms[0].id;
        }
      }
    }

    if (!resolvedGymId) return;

    const safeSummary = sanitizeErrorMessage(params.errorSummary);

    await prisma.activityEvent.create({
      data: {
        gymId: resolvedGymId,
        type: "BOTSAILOR_WEBHOOK_FAILED",
        description: `BotSailor webhook error: ${safeSummary}`,
        metadata: {
          source: "BOTSAILOR",
          status: "FAILED",
          phoneE164: params.phoneE164 || "unknown",
          sourceType: params.sourceType || "unknown",
          errorSummary: safeSummary,
          diagnosticKeys: params.diagnosticKeys
            ? (params.diagnosticKeys as Prisma.InputJsonValue)
            : undefined,
        },
      },
    });

    invalidateGymCache(resolvedGymId);
  } catch (logErr) {
    console.error("Failed to record BotSailor activity failure:", logErr);
  }
}
