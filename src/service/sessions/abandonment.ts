import {
  computeSessionInactivityCutoff,
  DEFAULT_SESSION_ABANDON_BATCH_SIZE,
  SESSION_INACTIVITY_TIMEOUT_MS,
} from "@/config/session";
import { prisma } from "@/lib/prisma";
import type { AbandonExpiredSessionsResult } from "@/types";
import { expireSessionIfInactiveInTx } from "./lifecycle";

export interface AbandonInactiveSessionsParams {
  now?: Date;
  inactivityTimeoutMs?: number;
  batchSize?: number;
  gymId?: string;
  maxSessions?: number;
}

/**
 * Idempotently sweeps eligible ACTIVE EnquirySessions whose lastCustomerActivityAt has
 * exceeded the 24-hour inactivity window, transitioning them to ABANDONED without altering
 * Leads, Customers, historical AnswerHistory, or existing ActivityEvents.
 */
export async function abandonInactiveSessions(
  params: AbandonInactiveSessionsParams = {}
): Promise<AbandonExpiredSessionsResult> {
  const {
    now = new Date(),
    inactivityTimeoutMs = SESSION_INACTIVITY_TIMEOUT_MS,
    batchSize = DEFAULT_SESSION_ABANDON_BATCH_SIZE,
    gymId,
    maxSessions = 5000,
  } = params;

  const cutoff = computeSessionInactivityCutoff(now, inactivityTimeoutMs);
  const safeBatchSize = Math.max(1, Math.min(batchSize, 500));

  let evaluatedCount = 0;
  let abandonedCount = 0;
  let skippedCount = 0;
  const affectedGymIdSet = new Set<string>();
  const abandonedSessionIds: string[] = [];
  const skippedIdsThisRun = new Set<string>();

  while (evaluatedCount < maxSessions) {
    const candidates = await prisma.enquirySession.findMany({
      where: {
        status: "ACTIVE",
        lastCustomerActivityAt: { lte: cutoff },
        ...(gymId ? { gymId } : {}),
        ...(skippedIdsThisRun.size > 0 ? { id: { notIn: Array.from(skippedIdsThisRun) } } : {}),
      },
      orderBy: [{ lastCustomerActivityAt: "asc" }, { id: "asc" }],
      take: Math.min(safeBatchSize, maxSessions - evaluatedCount),
      select: {
        id: true,
        gymId: true,
        customerId: true,
        leadId: true,
        status: true,
        lastCustomerActivityAt: true,
      },
    });

    if (candidates.length === 0) {
      break;
    }

    for (const candidate of candidates) {
      evaluatedCount += 1;

      const outcome = await prisma.$transaction(async (tx) => {
        return expireSessionIfInactiveInTx({
          tx,
          session: candidate,
          cutoff,
          abandonedAt: now,
          reasonSource: "CRON_INACTIVITY_SWEEP",
        });
      });

      if (outcome.abandoned) {
        abandonedCount += 1;
        affectedGymIdSet.add(candidate.gymId);
        abandonedSessionIds.push(candidate.id);
      } else {
        skippedCount += 1;
        skippedIdsThisRun.add(candidate.id);
      }
    }
  }

  return {
    success: true,
    cutoffAt: cutoff.toISOString(),
    evaluatedCount,
    abandonedCount,
    skippedCount,
    affectedGymIds: Array.from(affectedGymIdSet),
    abandonedSessionIds,
  };
}
