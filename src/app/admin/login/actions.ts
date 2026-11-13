"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { findGymAccountByEmail } from "@/repo/gym-repo";
import { verifyPassword } from "@/lib/auth/password";
import {
  checkAccountLock,
  recordFailedLogin,
  resetFailedLogins,
} from "@/lib/auth/rate-limit";
import { createSession } from "@/lib/auth/session";
import { setSessionCookie, clearSessionCookie } from "@/runtime/auth/cookies";

export interface AdminLoginActionResult {
  success: boolean;
  error?: string;
}

export async function superAdminLoginAction(
  _prevState: AdminLoginActionResult | null,
  formData: FormData
): Promise<AdminLoginActionResult> {
  const email = formData.get("email")?.toString().trim().toLowerCase() ?? "";
  const password = formData.get("password")?.toString() ?? "";
  const callbackUrl = formData.get("callbackUrl")?.toString().trim() ?? "/admin";

  if (!email || !password) {
    return {
      success: false,
      error: "Please enter your administrator email and password.",
    };
  }

  const account = await findGymAccountByEmail(email);
  if (!account) {
    return {
      success: false,
      error: "Invalid administrator credentials.",
    };
  }

  // Check lockout
  const lockStatus = checkAccountLock({ lockedUntil: account.lockedUntil });
  if (lockStatus.isLocked) {
    return {
      success: false,
      error: `Administrator account is temporarily locked. Please try again in ${lockStatus.remainingMinutes} minute(s).`,
    };
  }

  // Verify password
  const isValid = await verifyPassword(password, account.passwordHash);
  if (!isValid) {
    await recordFailedLogin(account.id, account.failedLoginAttempts);
    return {
      success: false,
      error: "Invalid administrator credentials.",
    };
  }

  // Verify role
  if (account.role !== "SUPERADMIN") {
    return {
      success: false,
      error: "Access denied. This portal is strictly for GymFlow platform administrators.",
    };
  }

  if (account.status !== "ACTIVE") {
    return {
      success: false,
      error: "Administrator account has been deactivated.",
    };
  }

  await resetFailedLogins(account.id);

  const headerStore = await headers();
  const userAgent = headerStore.get("user-agent") ?? undefined;
  const forwardedFor = headerStore.get("x-forwarded-for");
  const ipAddress = forwardedFor ? forwardedFor.split(",")[0].trim() : undefined;

  const { sessionToken, expiresAt } = await createSession({
    gymAccountId: account.id,
    gymId: null,
    userAgent,
    ipAddress,
  });

  await setSessionCookie(sessionToken, expiresAt);

  const safeCallback =
    callbackUrl.startsWith("/admin") && !callbackUrl.startsWith("//") ? callbackUrl : "/admin";
  redirect(safeCallback);
}

export async function superAdminLogoutAction(): Promise<void> {
  await clearSessionCookie();
  redirect("/admin/login");
}
