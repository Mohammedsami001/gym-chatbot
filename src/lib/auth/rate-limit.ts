import { prisma } from "@/lib/prisma";
import type { GymAccount } from "@/generated/prisma/client";

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MINUTES = 15;

export interface LockStatus {
  isLocked: boolean;
  remainingMinutes?: number;
}

/**
 * Checks if an account is currently locked out due to repeated failed attempts.
 */
export function checkAccountLock(account: Pick<GymAccount, "lockedUntil">): LockStatus {
  if (!account.lockedUntil) {
    return { isLocked: false };
  }

  const now = Date.now();
  const lockExpiry = account.lockedUntil.getTime();

  if (lockExpiry > now) {
    const remainingMs = lockExpiry - now;
    const remainingMinutes = Math.max(1, Math.ceil(remainingMs / (60 * 1000)));
    return { isLocked: true, remainingMinutes };
  }

  return { isLocked: false };
}

/**
 * Records a failed login attempt. Locks the account for 15 minutes if attempts reach threshold.
 */
export async function recordFailedLogin(
  accountId: string,
  currentAttempts: number
): Promise<LockStatus> {
  const newAttempts = currentAttempts + 1;
  const isNowLocked = newAttempts >= MAX_FAILED_ATTEMPTS;
  const lockedUntil = isNowLocked
    ? new Date(Date.now() + LOCKOUT_DURATION_MINUTES * 60 * 1000)
    : null;

  await prisma.gymAccount.update({
    where: { id: accountId },
    data: {
      failedLoginAttempts: newAttempts,
      lockedUntil,
    },
  });

  if (isNowLocked) {
    return { isLocked: true, remainingMinutes: LOCKOUT_DURATION_MINUTES };
  }

  return { isLocked: false };
}

/**
 * Resets failed login count and removes lockout upon successful authentication.
 */
export async function resetFailedLogins(accountId: string): Promise<void> {
  await prisma.gymAccount.update({
    where: { id: accountId },
    data: {
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: new Date(),
    },
  });
}
