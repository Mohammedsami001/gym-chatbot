import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME } from "@/lib/auth/session";

/**
 * Sets an HTTP-only, secure, SameSite=Lax session cookie.
 */
export async function setSessionCookie(rawToken: string, expiresAt: Date): Promise<void> {
  try {
    const cookieStore = await cookies();
    cookieStore.set({
      name: SESSION_COOKIE_NAME,
      value: rawToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
    });
  } catch {
    // Fallback if executed outside of Next.js HTTP request context
  }
}

/**
 * Retrieves the session token from the incoming request cookies.
 */
export async function getSessionTokenFromCookie(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    const cookie = cookieStore.get(SESSION_COOKIE_NAME);
    return cookie?.value ?? null;
  } catch {
    // Return null if called outside of request context (e.g. standalone test scripts)
    return null;
  }
}

/**
 * Clears the session cookie on logout.
 */
export async function clearSessionCookie(): Promise<void> {
  try {
    const cookieStore = await cookies();
    cookieStore.delete({
      name: SESSION_COOKIE_NAME,
      path: "/",
    });
  } catch {
    // Fallback
  }
}

