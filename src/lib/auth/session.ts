import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { Gym, GymAccount, DashboardSession } from "@/generated/prisma/client";

export const SESSION_COOKIE_NAME = "gymflow_session";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // 7 days

/**
 * Derives a SHA-256 hash of a raw session token.
 * Only the hash is stored in PostgreSQL to protect against database exposure.
 */
export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export interface SessionVerificationResult {
  session: DashboardSession;
  gym: Gym | null;
  account: GymAccount;
}

/**
 * Creates a new authenticated dashboard session for a gym account.
 * Returns the raw token to be delivered via HTTP-only cookie.
 */
export async function createSession(params: {
  gymAccountId: string;
  gymId?: string | null;
  userAgent?: string;
  ipAddress?: string;
}): Promise<{ sessionToken: string; expiresAt: Date; session: DashboardSession }> {
  const { gymAccountId, gymId, userAgent, ipAddress } = params;

  // Generate 256 bits of cryptographic entropy
  const rawToken = crypto.randomBytes(32).toString("hex");
  const sessionTokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);

  const session = await prisma.dashboardSession.create({
    data: {
      gymAccountId,
      gymId: gymId ?? null,
      sessionTokenHash,
      expiresAt,
      userAgent: userAgent ? userAgent.substring(0, 500) : null,
      ipAddress: ipAddress ? ipAddress.substring(0, 100) : null,
    },
  });

  return {
    sessionToken: rawToken,
    expiresAt,
    session,
  };
}

/**
 * Validates a raw session token from a cookie against PostgreSQL.
 * Confirms that the session has not expired and the gym account/gym remains active.
 */
export async function verifySessionToken(
  rawToken: string
): Promise<SessionVerificationResult | null> {
  if (!rawToken || typeof rawToken !== "string" || rawToken.length < 32) {
    return null;
  }

  const sessionTokenHash = hashSessionToken(rawToken);

  const session = await prisma.dashboardSession.findUnique({
    where: { sessionTokenHash },
    include: {
      gym: true,
      account: true,
    },
  });

  if (!session) {
    return null;
  }

  // Check expiration
  if (session.expiresAt.getTime() <= Date.now()) {
    // Lazy cleanup of expired session
    await prisma.dashboardSession.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }

  // Verify account is active
  if (session.account.status !== "ACTIVE") {
    return null;
  }

  // Verify gym is active if associated with a gym
  if (session.gym && session.gym.status !== "ACTIVE") {
    return null;
  }

  // Update lastActiveAt at most once every 15 minutes to reduce database writes
  const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000);
  if (session.lastActiveAt < fifteenMinutesAgo) {
    await prisma.dashboardSession.update({
      where: { id: session.id },
      data: { lastActiveAt: new Date() },
    }).catch(() => {});
  }

  return {
    session,
    gym: session.gym ?? null,
    account: session.account,
  };
}

/**
 * Deletes a session from the database on logout.
 */
export async function invalidateSession(rawToken: string): Promise<void> {
  if (!rawToken) return;
  const sessionTokenHash = hashSessionToken(rawToken);
  await prisma.dashboardSession.deleteMany({
    where: { sessionTokenHash },
  }).catch(() => {});
}

/**
 * Invalidates all active sessions for a gym (e.g. security reset or password change).
 */
export async function invalidateAllGymSessions(gymId: string): Promise<void> {
  await prisma.dashboardSession.deleteMany({
    where: { gymId },
  }).catch(() => {});
}
