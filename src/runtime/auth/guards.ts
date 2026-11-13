import { cache } from "react";
import { redirect } from "next/navigation";
import { clearSessionCookie, getSessionTokenFromCookie } from "./cookies";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
  type SessionVerificationResult,
} from "@/lib/auth/session";
export { assertGymOwnership } from "@/lib/auth/ownership";

export type GymSessionAuth = SessionVerificationResult & {
  gym: NonNullable<SessionVerificationResult["gym"]>;
};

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
 * Guard for Page Server Components in the gym dashboard.
 * Redirects unauthenticated users to /login with an optional callbackUrl.
 * Redirects platform superadmins without a gym to /admin.
 */
export async function requirePageAuth(callbackPath?: string): Promise<GymSessionAuth> {
  const auth = await getCurrentGym();
  if (!auth) {
    await clearSessionCookie();
    const searchParams = callbackPath ? `?callbackUrl=${encodeURIComponent(callbackPath)}` : "";
    redirect(`/login${searchParams}`);
  }
  if (!auth.gym) {
    if (auth.account.role === "SUPERADMIN") {
      redirect("/admin");
    }
    await clearSessionCookie();
    redirect("/login");
  }
  return auth as GymSessionAuth;
}

/**
 * Guard for Super Admin Server Component Pages (/admin/*).
 * Redirects unauthenticated users to /admin/login.
 * Redirects non-superadmins to /login.
 */
export async function requireSuperAdminAuth(
  callbackPath?: string
): Promise<SessionVerificationResult> {
  const auth = await getCurrentGym();
  if (!auth) {
    await clearSessionCookie();
    const searchParams = callbackPath ? `?callbackUrl=${encodeURIComponent(callbackPath)}` : "";
    redirect(`/admin/login${searchParams}`);
  }
  if (auth.account.role !== "SUPERADMIN") {
    redirect("/login");
  }
  return auth;
}

function extractCookieValueFromHeader(
  cookieHeader: string | null,
  cookieName: string
): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === cookieName) {
      return decodeURIComponent(part.slice(eqIndex + 1).trim());
    }
  }
  return null;
}

/**
 * Guard for authenticated JSON API endpoints.
 * Returns null instead of redirecting so routes can return structured 401 JSON responses.
 */
export async function requireApiAuth(request?: Request): Promise<SessionVerificationResult | null> {
  const fromNextCookies = await getCurrentGym();
  if (fromNextCookies) return fromNextCookies;

  const rawToken = extractCookieValueFromHeader(
    request?.headers.get("cookie") ?? null,
    SESSION_COOKIE_NAME
  );
  if (!rawToken) return null;
  return verifySessionToken(rawToken);
}

/**
 * Guard for Server Actions.
 * Throws a clean authorization error if the caller is unauthenticated.
 * Guarantees that gymId is never client-supplied, but strictly derived from the verified session.
 */
export async function requireActionAuth(): Promise<GymSessionAuth> {
  const auth = await getCurrentGym();
  if (!auth) {
    throw new Error(
      "Unauthorized: You must be logged in to your gym dashboard to perform this action."
    );
  }
  if (!auth.gym) {
    throw new Error("Unauthorized: No active gym associated with this account.");
  }
  return auth as GymSessionAuth;
}

/**
 * Guard for Gym Owner Server Actions (e.g., managing team, billing, integrations).
 * Restricts access to OWNER and platform SUPERADMIN accounts.
 */
export async function requireOwnerActionAuth(): Promise<GymSessionAuth> {
  const auth = await requireActionAuth();
  if (auth.account.role !== "OWNER" && auth.account.role !== "SUPERADMIN") {
    throw new Error("Forbidden: Only gym owners can perform this action.");
  }
  return auth;
}

/**
 * Guard for Super Admin Server Actions (/admin).
 * Throws a clean authorization error if the caller is not a SUPERADMIN.
 */
export async function requireSuperAdminActionAuth(): Promise<SessionVerificationResult> {
  const auth = await getCurrentGym();
  if (!auth || auth.account.role !== "SUPERADMIN") {
    throw new Error("Unauthorized: Super Admin access required.");
  }
  return auth;
}
