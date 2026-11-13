"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  verifyPassword,
  createSession,
  invalidateSession,
  checkAccountLock,
  recordFailedLogin,
  resetFailedLogins,
} from "@/lib/auth";
import {
  setSessionCookie,
  clearSessionCookie,
  getSessionTokenFromCookie,
} from "@/runtime/auth";

export interface LoginActionResult {
  success: boolean;
  error?: string;
}

/**
 * Server Action for authenticating a gym owner.
 * Supports login via registered gym email OR unique gym slug.
 */
export async function loginAction(
  _prevState: LoginActionResult | null,
  formData: FormData
): Promise<LoginActionResult> {
  const identifier = (formData.get("identifier") as string)?.trim();
  const password = formData.get("password") as string;
  const callbackUrl = (formData.get("callbackUrl") as string)?.trim() || "/";

  if (!identifier || !password) {
    return {
      success: false,
      error: "Please enter your gym email (or slug) and password.",
    };
  }

  // 1. Resolve GymAccount by email OR gym slug
  const normalizedIdentifier = identifier.toLowerCase();
  const account = await prisma.gymAccount.findFirst({
    where: {
      OR: [
        { email: normalizedIdentifier },
        { gym: { slug: normalizedIdentifier } },
      ],
    },
    include: {
      gym: true,
    },
  });

  if (!account) {
    // Avoid user enumeration
    return {
      success: false,
      error: "Invalid login credentials. Please verify your email/slug and password.",
    };
  }

  // 2. Check brute force lockout
  const lockStatus = checkAccountLock(account);
  if (lockStatus.isLocked) {
    return {
      success: false,
      error: `This account is temporarily locked due to multiple failed attempts. Please try again in ${lockStatus.remainingMinutes} minute(s).`,
    };
  }

  // 3. Verify password
  const isValidPassword = await verifyPassword(password, account.passwordHash);

  if (!isValidPassword) {
    const lockResult = await recordFailedLogin(account.id, account.failedLoginAttempts);
    if (lockResult.isLocked) {
      return {
        success: false,
        error: `Account locked due to 5 consecutive failed login attempts. Please try again in ${lockResult.remainingMinutes} minutes.`,
      };
    }
    return {
      success: false,
      error: "Invalid login credentials. Please verify your email/slug and password.",
    };
  }

  // 4. Verify account and gym status
  if (account.status !== "ACTIVE") {
    return {
      success: false,
      error: "Your account has been deactivated. Please contact support.",
    };
  }

  if (account.role !== "SUPERADMIN" && !account.gym) {
    return {
      success: false,
      error: "No gym associated with this account. Please contact support.",
    };
  }

  if (account.gym && account.gym.status !== "ACTIVE") {
    return {
      success: false,
      error: "Your gym account has been deactivated. Please contact support.",
    };
  }

  // 5. Reset failed logins on success
  await resetFailedLogins(account.id);

  // 6. Gather client metadata
  const headerStore = await headers();
  const userAgent = headerStore.get("user-agent") ?? undefined;
  const forwardedFor = headerStore.get("x-forwarded-for");
  const ipAddress = forwardedFor ? forwardedFor.split(",")[0].trim() : undefined;

  // 7. Create database session & set HTTP-only cookie
  const { sessionToken, expiresAt } = await createSession({
    gymAccountId: account.id,
    gymId: account.gymId,
    userAgent,
    ipAddress,
  });

  await setSessionCookie(sessionToken, expiresAt);

  // 8. Safe redirect (ensure internal callback URL)
  const defaultRedirect = account.role === "SUPERADMIN" ? "/admin" : "/";
  const safeCallback = callbackUrl.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : defaultRedirect;
  redirect(safeCallback);
}

/**
 * Server Action for logging out of the gym dashboard.
 * Clears database session and HTTP-only cookie.
 */
export async function logoutAction(): Promise<void> {
  const token = await getSessionTokenFromCookie();
  if (token) {
    await invalidateSession(token);
  }
  await clearSessionCookie();
  redirect("/login");
}
