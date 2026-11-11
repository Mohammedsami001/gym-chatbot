import { prisma } from "@/lib/prisma";
import {
  Prisma,
  type WebhookEvent,
  type WebhookEventStatus,
  type WebhookFailureCategory,
  type WebhookProvider,
  type WebhookRecoveryAttempt,
  type WebhookRecoveryStatus,
  type WebhookRecoveryTrigger,
} from "@/generated/prisma/client";
import { UNRESOLVED_TENANT_SCOPE_KEY } from "@/config/webhook";

export function toTenantScopeKey(gymId: string | null | undefined): string {
  return gymId && gymId.trim().length > 0 ? gymId.trim() : UNRESOLVED_TENANT_SCOPE_KEY;
}

export function isWebhookUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    return true;
  }
  const rec = err as { code?: unknown; cause?: unknown; message?: unknown };
  if (rec.code === "P2002") return true;
  if (rec.cause && typeof rec.cause === "object") {
    if ((rec.cause as { code?: unknown }).code === "P2002") return true;
  }
  if (typeof rec.message === "string" && rec.message.includes("Unique constraint failed")) {
    return true;
  }
  return false;
}

export async function findWebhookEventByDedupeKey(
  tenantScopeKey: string,
  provider: WebhookProvider,
  dedupeKey: string
): Promise<WebhookEvent | null> {
  return prisma.webhookEvent.findUnique({
    where: {
      tenantScopeKey_provider_dedupeKey: {
        tenantScopeKey,
        provider,
        dedupeKey,
      },
    },
  });
}

export async function findInFlightWebhookEvent(
  tenantScopeKey: string,
  provider: WebhookProvider,
  eventType: string,
  fingerprint: string
): Promise<WebhookEvent | null> {
  return prisma.webhookEvent.findFirst({
    where: {
      tenantScopeKey,
      provider,
      eventType,
      fingerprint,
      status: "PROCESSING",
    },
    orderBy: { receivedAt: "desc" },
  });
}

export async function tryCreateWebhookEventAsProcessing(data: {
  gymId: string | null;
  tenantScopeKey: string;
  provider: WebhookProvider;
  sourceType: string;
  eventType: string;
  providerEventId: string | null;
  fingerprint: string;
  dedupeKey: string | null;
  phoneE164?: string | null;
  diagnosticKeys?: Prisma.InputJsonValue;
  sanitizedPayload?: Prisma.InputJsonValue;
  maxAttempts?: number;
  now: Date;
}): Promise<{ created: true; event: WebhookEvent } | { created: false; uniqueConflict: true }> {
  try {
    const event = await prisma.webhookEvent.create({
      data: {
        gymId: data.gymId,
        tenantScopeKey: data.tenantScopeKey,
        provider: data.provider,
        sourceType: data.sourceType,
        eventType: data.eventType,
        providerEventId: data.providerEventId,
        fingerprint: data.fingerprint,
        dedupeKey: data.dedupeKey,
        phoneE164: data.phoneE164 ?? null,
        status: "PROCESSING",
        attemptCount: 1,
        maxAttempts: data.maxAttempts ?? 5,
        receivedAt: data.now,
        lockedAt: data.now,
        lastAttemptAt: data.now,
        diagnosticKeys: data.diagnosticKeys,
        sanitizedPayload: data.sanitizedPayload,
      },
    });
    return { created: true, event };
  } catch (err) {
    if (isWebhookUniqueConstraintError(err)) {
      return { created: false, uniqueConflict: true };
    }
    throw err;
  }
}

export async function claimWebhookEventAtomically(params: {
  eventId: string;
  allowedStatuses: WebhookEventStatus[];
  now: Date;
  staleLockCutoff: Date;
  enforceAttemptLimit: boolean;
}): Promise<WebhookEvent | null> {
  const { eventId, allowedStatuses, now, staleLockCutoff, enforceAttemptLimit } = params;

  const existing = await prisma.webhookEvent.findUnique({
    where: { id: eventId },
    select: { id: true, attemptCount: true, maxAttempts: true, status: true, lockedAt: true },
  });
  if (!existing) return null;
  if (enforceAttemptLimit && existing.attemptCount >= existing.maxAttempts) {
    return null;
  }

  const nonProcessingStatuses = allowedStatuses.filter((s) => s !== "PROCESSING");
  const orConditions: Prisma.WebhookEventWhereInput[] = [];
  if (nonProcessingStatuses.length > 0) {
    orConditions.push({ status: { in: nonProcessingStatuses } });
  }
  if (allowedStatuses.includes("PROCESSING")) {
    orConditions.push({
      status: "PROCESSING",
      OR: [{ lockedAt: null }, { lockedAt: { lt: staleLockCutoff } }],
    });
  }
  if (orConditions.length === 0) return null;

  try {
    const updated = await prisma.webhookEvent.updateMany({
      where: {
        id: eventId,
        ...(enforceAttemptLimit ? { attemptCount: { lt: existing.maxAttempts } } : {}),
        OR: orConditions,
      },
      data: {
        status: "PROCESSING",
        lockedAt: now,
        lastAttemptAt: now,
        attemptCount: { increment: 1 },
        nextRetryAt: null,
      },
    });

    if (updated.count !== 1) {
      return null;
    }

    return prisma.webhookEvent.findUnique({ where: { id: eventId } });
  } catch (err) {
    if (isWebhookUniqueConstraintError(err)) {
      return null;
    }
    throw err;
  }
}

export async function markWebhookEventSuccessRepo(params: {
  eventId: string;
  now: Date;
  customerId?: string | null;
  leadId?: string | null;
  sessionId?: string | null;
  phoneE164?: string | null;
  maxAttemptsOverride?: number;
}): Promise<WebhookEvent> {
  const { eventId, now, customerId, leadId, sessionId, phoneE164, maxAttemptsOverride } = params;
  return prisma.webhookEvent.update({
    where: { id: eventId },
    data: {
      status: "SUCCESS",
      failureCategory: null,
      isRetryable: false,
      lockedAt: null,
      nextRetryAt: null,
      processedAt: now,
      exhaustedAt: null,
      errorCode: null,
      errorMessage: null,
      sanitizedPayload: Prisma.DbNull,
      ...(customerId ? { customerId } : {}),
      ...(leadId ? { leadId } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(phoneE164 ? { phoneE164 } : {}),
      ...(maxAttemptsOverride !== undefined ? { maxAttempts: maxAttemptsOverride } : {}),
    },
  });
}

export async function markWebhookEventFailedRepo(params: {
  eventId: string;
  failureCategory: WebhookFailureCategory;
  isRetryable: boolean;
  nextRetryAt: Date | null;
  exhaustedAt: Date | null;
  errorCode: string | null;
  errorMessage: string;
  diagnosticKeys?: Prisma.InputJsonValue;
}): Promise<WebhookEvent> {
  return prisma.webhookEvent.update({
    where: { id: params.eventId },
    data: {
      status: "FAILED",
      failureCategory: params.failureCategory,
      isRetryable: params.isRetryable,
      lockedAt: null,
      nextRetryAt: params.nextRetryAt,
      exhaustedAt: params.exhaustedAt,
      errorCode: params.errorCode,
      errorMessage: params.errorMessage,
      ...(params.diagnosticKeys !== undefined ? { diagnosticKeys: params.diagnosticKeys } : {}),
    },
  });
}

export async function listDueRetryableWebhookEventsRepo(params: {
  now: Date;
  limit: number;
  gymId?: string;
}): Promise<WebhookEvent[]> {
  return prisma.webhookEvent.findMany({
    where: {
      status: "FAILED",
      isRetryable: true,
      nextRetryAt: { lte: params.now },
      ...(params.gymId ? { gymId: params.gymId } : {}),
    },
    orderBy: [{ nextRetryAt: "asc" }, { receivedAt: "asc" }],
    take: params.limit,
  });
}

export async function findWebhookEventByIdForGymRepo(
  gymId: string,
  eventId: string
): Promise<(WebhookEvent & { recoveryAttempts: WebhookRecoveryAttempt[] }) | null> {
  return prisma.webhookEvent.findFirst({
    where: { id: eventId, gymId },
    include: {
      recoveryAttempts: {
        orderBy: { startedAt: "desc" },
        take: 25,
      },
    },
  });
}

export async function listWebhookEventsForGymRepo(params: {
  gymId: string;
  status?: WebhookEventStatus;
  provider?: WebhookProvider;
  isRetryable?: boolean;
  limit: number;
}): Promise<Array<WebhookEvent & { recoveryAttempts: WebhookRecoveryAttempt[] }>> {
  return prisma.webhookEvent.findMany({
    where: {
      gymId: params.gymId,
      ...(params.status ? { status: params.status } : {}),
      ...(params.provider ? { provider: params.provider } : {}),
      ...(params.isRetryable !== undefined ? { isRetryable: params.isRetryable } : {}),
    },
    include: {
      recoveryAttempts: {
        orderBy: { startedAt: "desc" },
        take: 10,
      },
    },
    orderBy: { receivedAt: "desc" },
    take: params.limit,
  });
}

export async function createWebhookRecoveryAttemptRepo(data: {
  webhookEventId: string;
  gymId: string | null;
  triggerType: WebhookRecoveryTrigger;
  triggeredByAccountId?: string | null;
  attemptNumber: number;
  status: WebhookRecoveryStatus;
  errorMessage?: string | null;
  startedAt: Date;
  finishedAt?: Date | null;
}): Promise<WebhookRecoveryAttempt> {
  return prisma.webhookRecoveryAttempt.create({
    data: {
      webhookEventId: data.webhookEventId,
      gymId: data.gymId,
      triggerType: data.triggerType,
      triggeredByAccountId: data.triggeredByAccountId ?? null,
      attemptNumber: data.attemptNumber,
      status: data.status,
      errorMessage: data.errorMessage ?? null,
      startedAt: data.startedAt,
      finishedAt: data.finishedAt ?? null,
    },
  });
}

export async function finishWebhookRecoveryAttemptRepo(params: {
  attemptId: string;
  status: WebhookRecoveryStatus;
  errorMessage?: string | null;
  finishedAt: Date;
}): Promise<WebhookRecoveryAttempt> {
  return prisma.webhookRecoveryAttempt.update({
    where: { id: params.attemptId },
    data: {
      status: params.status,
      errorMessage: params.errorMessage ?? null,
      finishedAt: params.finishedAt,
    },
  });
}
