"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { registerNewGym } from "@/service/auth/registration-service";
import { createSession } from "@/lib/auth/session";
import { setSessionCookie } from "@/runtime/auth/cookies";

export interface RegisterActionResult {
  success: boolean;
  error?: string;
}

export async function registerGymAction(
  _prevState: RegisterActionResult | null,
  formData: FormData
): Promise<RegisterActionResult> {
  const ownerName = formData.get("ownerName")?.toString().trim() ?? "";
  const email = formData.get("email")?.toString().trim() ?? "";
  const password = formData.get("password")?.toString() ?? "";
  const confirmPassword = formData.get("confirmPassword")?.toString() ?? "";
  const gymName = formData.get("gymName")?.toString().trim() ?? "";
  const contactPhone = formData.get("contactPhone")?.toString().trim() || null;

  if (password !== confirmPassword) {
    return {
      success: false,
      error: "Passwords do not match. Please ensure both passwords match.",
    };
  }

  try {
    const { gym, account } = await registerNewGym({
      ownerName,
      email,
      password,
      gymName,
      contactPhone,
    });

    const headerStore = await headers();
    const userAgent = headerStore.get("user-agent") ?? undefined;
    const forwardedFor = headerStore.get("x-forwarded-for");
    const ipAddress = forwardedFor ? forwardedFor.split(",")[0].trim() : undefined;

    const { sessionToken, expiresAt } = await createSession({
      gymAccountId: account.id,
      gymId: gym.id,
      userAgent,
      ipAddress,
    });

    await setSessionCookie(sessionToken, expiresAt);
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Registration failed. Please try again.",
    };
  }

  redirect("/onboarding");
}

