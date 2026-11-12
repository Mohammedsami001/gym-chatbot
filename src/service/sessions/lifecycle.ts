import { computeSessionInactivityCutoff, SESSION_INACTIVITY_TIMEOUT_MS } from "@/config/session";
import { Prisma, type EnquirySession } from "@/generated/prisma/client";
import type { SessionLifecycleAction } from "@/types";
import { createAutomaticAbandonmentFollowUpInTx } from "@/service/leads/followup-service";

export function isPrismaUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    return true;
  }
  const maybeRecord = err as { code?: unknown; cause?: unknown };
  if (maybeRecord.code === "P2002") return true;
  if (maybeRecord.cause && typeof maybeRecord.cause === "object") {
    return (maybeRecord.cause as { code?: unknown }).code === "P2002";
  }
  return false;
}

export function isRetryableSessionTransactionError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    (err.code === "P2034" || err.code === "P2002")
  ) {
    return true;
  }
  const maybeRecord = err as { code?: unknown; cause?: unknown };
  if (maybeRecord.code === "P2034" || maybeRecord.code === "P2002") return true;
  if (maybeRecord.cause && typeof maybeRecord.cause === "object") {
    const causeCode = (maybeRecord.cause as { code?: unknown }).code;
    return causeCode === "P2034" || causeCode === "P2002";
  }
  return false;
}

/**
 * Retries a transactional unit when concurrent webhooks collide on unique constraints
 * (e.g. partial unique ACTIVE session index, Customer phone, Lead customerId) or P2034 conflicts.
 */
export async function runWithSessionConcurrencyRetry<T>(
  operation: () => Promise<T>,
  maxRetries = 4
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (err) {
      if (isRetryableSessionTransactionError(err) && attempt < maxRetries) {
        attempt += 1;
        await new Promise((resolve) => setTimeout(resolve, 15 * attempt));
        continue;
      }
      throw err;
    }
  }
}

/**
 * Pure check determining whether an ACTIVE session has exceeded the inactivity window.
 */
export function isSessionInactivityExpired(
  lastCustomerActivityAt: Date,
  now: Date = new Date(),
  inactivityTimeoutMs: number = SESSION_INACTIVITY_TIMEOUT_MS
): boolean {
  const cutoff = computeSessionInactivityCutoff(now, inactivityTimeoutMs);
  return lastCustomerActivityAt.getTime() <= cutoff.getTime();
}

export interface ExpireSessionIfInactiveParams {
  tx: Prisma.TransactionClient;
  session: Pick<
    EnquirySession,
    "id" | "gymId" | "customerId" | "leadId" | "status" | "lastCustomerActivityAt"
  >;
  cutoff: Date;
  abandonedAt: Date;
  reasonSource: "CRON_INACTIVITY_SWEEP" | "INBOUND_EXPIRY_GUARD";
  eventCreatedAt?: Date;
}

/**
 * Atomically transitions an inactive ACTIVE session to ABANDONED if it has not received
 * customer-originated activity since the cutoff. Preserves Customer, Lead, answers, and prior events.
 */
export async function expireSessionIfInactiveInTx(
  params: ExpireSessionIfInactiveParams
): Promise<{ abandoned: boolean }> {
  const { tx, session, cutoff, abandonedAt, reasonSource, eventCreatedAt } = params;

  if (session.status !== "ACTIVE" || session.lastCustomerActivityAt.getTime() > cutoff.getTime()) {
    return { abandoned: false };
  }

  const updated = await tx.enquirySession.updateMany({
    where: {
      id: session.id,
      status: "ACTIVE",
      lastCustomerActivityAt: { lte: cutoff },
    },
    data: {
      status: "ABANDONED",
      abandonedAt,
    },
  });

  if (updated.count !== 1) {
    return { abandoned: false };
  }

  await tx.activityEvent.create({
    data: {
      gymId: session.gymId,
      customerId: session.customerId,
      leadId: session.leadId,
      sessionId: session.id,
      type: "ENQUIRY_SESSION_ABANDONED",
      description: "Enquiry session automatically abandoned after 24 hours of customer inactivity",
      createdAt: eventCreatedAt ?? abandonedAt,
      metadata: {
        reason: "INACTIVITY_24H",
        source: reasonSource,
        lastCustomerActivityAt: session.lastCustomerActivityAt.toISOString(),
        abandonedAt: abandonedAt.toISOString(),
      },
    },
  });

  await createAutomaticAbandonmentFollowUpInTx({
    tx,
    gymId: session.gymId,
    leadId: session.leadId,
    customerId: session.customerId,
    sessionId: session.id,
    abandonedAt,
  });

  return { abandoned: true };
}

export interface ResolveActiveSessionTxParams {
  tx: Prisma.TransactionClient;
  gymId: string;
  customerId: string;
  leadId: string;
  questionnaireVersionId?: string | null;
  initialQuestionKey?: string | null;
  now?: Date;
  inactivityTimeoutMs?: number;
  allowCompletedReuse?: boolean;
  touchCustomerActivity?: boolean;
}

export interface ResolvedActiveSessionTxResult {
  session: EnquirySession;
  action: SessionLifecycleAction;
  isNewSession: boolean;
  restartedAfterAbandonment: boolean;
  previousAbandonedSessionId: string | null;
  eventBaseTimestamp: Date;
}

/**
 * Resolves the current EnquirySession for a genuine customer-originated interaction:
 * - Enforces inline 24h expiry if the currently ACTIVE session is stale
 * - Creates a new ACTIVE session for first-time or returning customers cleanly
 * - Advances lastCustomerActivityAt ONLY for genuine customer interactions
 */
export async function resolveActiveSessionForCustomerTx(
  params: ResolveActiveSessionTxParams
): Promise<ResolvedActiveSessionTxResult> {
  const {
    tx,
    gymId,
    customerId,
    leadId,
    questionnaireVersionId = null,
    initialQuestionKey = null,
    now = new Date(),
    inactivityTimeoutMs = SESSION_INACTIVITY_TIMEOUT_MS,
    allowCompletedReuse = false,
    touchCustomerActivity = true,
  } = params;

  const cutoff = computeSessionInactivityCutoff(now, inactivityTimeoutMs);
  let inlineExpiredSessionId: string | null = null;
  let timelineCursorMs = now.getTime();

  const existingActive = await tx.enquirySession.findFirst({
    where: { gymId, customerId, status: "ACTIVE" },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
  });

  if (existingActive) {
    if (
      isSessionInactivityExpired(existingActive.lastCustomerActivityAt, now, inactivityTimeoutMs)
    ) {
      const expiredRes = await expireSessionIfInactiveInTx({
        tx,
        session: existingActive,
        cutoff,
        abandonedAt: now,
        reasonSource: "INBOUND_EXPIRY_GUARD",
        eventCreatedAt: new Date(timelineCursorMs),
      });
      if (expiredRes.abandoned) {
        inlineExpiredSessionId = existingActive.id;
        timelineCursorMs += 1;
      } else {
        const refreshedActive = await tx.enquirySession.findFirst({
          where: { gymId, customerId, status: "ACTIVE" },
          orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        });
        if (
          refreshedActive &&
          !isSessionInactivityExpired(
            refreshedActive.lastCustomerActivityAt,
            now,
            inactivityTimeoutMs
          )
        ) {
          const updated = await touchSessionIfNeeded(
            tx,
            refreshedActive,
            now,
            questionnaireVersionId,
            touchCustomerActivity
          );
          return {
            session: updated,
            action: "REUSED_ACTIVE_SESSION",
            isNewSession: false,
            restartedAfterAbandonment: false,
            previousAbandonedSessionId: null,
            eventBaseTimestamp: new Date(timelineCursorMs),
          };
        }
      }
    } else {
      const updated = await touchSessionIfNeeded(
        tx,
        existingActive,
        now,
        questionnaireVersionId,
        touchCustomerActivity
      );
      return {
        session: updated,
        action: "REUSED_ACTIVE_SESSION",
        isNewSession: false,
        restartedAfterAbandonment: false,
        previousAbandonedSessionId: null,
        eventBaseTimestamp: new Date(timelineCursorMs),
      };
    }
  }

  const latestPriorSession = await tx.enquirySession.findFirst({
    where: { gymId, customerId },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
  });

  if (
    allowCompletedReuse &&
    latestPriorSession?.status === "COMPLETED" &&
    !isSessionInactivityExpired(
      latestPriorSession.completedAt ?? latestPriorSession.lastCustomerActivityAt,
      now,
      inactivityTimeoutMs
    )
  ) {
    return {
      session: latestPriorSession,
      action: "REUSED_COMPLETED_SESSION",
      isNewSession: false,
      restartedAfterAbandonment: false,
      previousAbandonedSessionId: null,
      eventBaseTimestamp: new Date(timelineCursorMs),
    };
  }

  const newSession = await tx.enquirySession.create({
    data: {
      gymId,
      customerId,
      leadId,
      questionnaireVersionId,
      status: "ACTIVE",
      progress: "GREETING_ONLY",
      currentQuestionKey: initialQuestionKey,
      startedAt: now,
      lastCustomerActivityAt: now,
    },
  });

  const previousAbandonedSessionId =
    inlineExpiredSessionId ||
    (latestPriorSession?.status === "ABANDONED" ? latestPriorSession.id : null);

  let action: SessionLifecycleAction = "CREATED_FIRST_SESSION";
  if (previousAbandonedSessionId) {
    action = "RESTARTED_AFTER_ABANDONMENT";
  } else if (latestPriorSession?.status === "COMPLETED") {
    action = "RESTARTED_AFTER_COMPLETION";
  }

  await tx.activityEvent.create({
    data: {
      gymId,
      customerId,
      leadId,
      sessionId: newSession.id,
      type: "ENQUIRY_SESSION_STARTED",
      description: previousAbandonedSessionId
        ? "New enquiry session started for returning customer after previous abandoned session"
        : action === "RESTARTED_AFTER_COMPLETION"
          ? "New enquiry session started after previous completed session"
          : "New enquiry session started",
      createdAt: new Date(timelineCursorMs),
      metadata: {
        action,
        restartedAfterAbandonment: Boolean(previousAbandonedSessionId),
        previousAbandonedSessionId: previousAbandonedSessionId ?? undefined,
      },
    },
  });

  timelineCursorMs += 1;

  return {
    session: newSession,
    action,
    isNewSession: true,
    restartedAfterAbandonment: Boolean(previousAbandonedSessionId),
    previousAbandonedSessionId,
    eventBaseTimestamp: new Date(timelineCursorMs),
  };
}

async function touchSessionIfNeeded(
  tx: Prisma.TransactionClient,
  session: EnquirySession,
  now: Date,
  questionnaireVersionId: string | null,
  touchCustomerActivity: boolean
): Promise<EnquirySession> {
  const needsActivityBump =
    touchCustomerActivity && now.getTime() > session.lastCustomerActivityAt.getTime();
  const needsVersionAttach = Boolean(questionnaireVersionId && !session.questionnaireVersionId);

  if (!needsActivityBump && !needsVersionAttach) {
    return session;
  }

  return tx.enquirySession.update({
    where: { id: session.id },
    data: {
      ...(needsActivityBump ? { lastCustomerActivityAt: now } : {}),
      ...(needsVersionAttach ? { questionnaireVersionId } : {}),
    },
  });
}
