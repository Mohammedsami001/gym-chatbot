import { cache } from "react";
import { redirect } from "next/navigation";
import { clearSessionCookie, getSessionTokenFromCookie } from "./cookies";
import { verifySessionToken, type SessionVerificationResult } from "./session";

/**
 * Resolves the authenticated gym, account, and session from the incoming session cookie.
 * Returns null if the user is unauthenticated or the session has expired.
 * Memoized per request pass using React cache.
 */
export const getCurrentGym = cache(async (): Promise<SessionVerificationResult | null> => {
  const token = await getSessionTokenFromCookie();
  if (!token) {
    return null;
  }
  return await verifySessionToken(token);
});

/**
 * Guard for Page Server Components.
 * Redirects unauthenticated users to /login with an optional callbackUrl.
 */
export async function requirePageAuth(callbackPath?: string): Promise<SessionVerificationResult> {
  const auth = await getCurrentGym();
  if (!auth) {
    await clearSessionCookie();
    const searchParams = callbackPath ? `?callbackUrl=${encodeURIComponent(callbackPath)}` : "";
    redirect(`/login${searchParams}`);
  }
  return auth;
}

/**
 * Guard for Server Actions.
 * Throws a clean authorization error if the caller is unauthenticated.
 * Guarantees that gymId is never client-supplied, but strictly derived from the verified session.
 */
export async function requireActionAuth(): Promise<SessionVerificationResult> {
  const auth = await getCurrentGym();
  if (!auth) {
    throw new Error("Unauthorized: You must be logged in to your gym dashboard to perform this action.");
  }
  return auth;
}

/**
 * Defense-in-depth ownership verification.
 * Confirms that a database record explicitly belongs to the authenticated gym.
 * Throws an authorization error if the record belongs to another gym.
 */
export function assertGymOwnership<T extends { gymId: string }>(
  record: T | null | undefined,
  authenticatedGymId: string,
  entityName = "Record"
): T {
  if (!record) {
    throw new Error(`${entityName} not found.`);
  }

  if (record.gymId !== authenticatedGymId) {
    throw new Error(`Unauthorized: Cross-tenant access denied. ${entityName} belongs to another gym.`);
  }

  return record;
}
