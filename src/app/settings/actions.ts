"use server";

import { revalidatePath } from "next/cache";
import { requireOwnerActionAuth } from "@/runtime/auth";
import { updateGymProfile } from "@/repo/gym-repo";
import { inviteStaffAccount } from "@/service/auth/registration-service";

export interface SettingsActionResult {
  success: boolean;
  error?: string;
}

export async function updateGymProfileAction(
  _prevState: SettingsActionResult | null,
  formData: FormData
): Promise<SettingsActionResult> {
  const auth = await requireOwnerActionAuth();

  const name = formData.get("name")?.toString().trim();
  const contactEmail = formData.get("contactEmail")?.toString().trim();
  const contactPhone = formData.get("contactPhone")?.toString().trim();
  const address = formData.get("address")?.toString().trim();
  const operatingHours = formData.get("operatingHours")?.toString().trim();
  const description = formData.get("description")?.toString().trim();

  if (name && name.length < 2) {
    return { success: false, error: "Gym name must be at least 2 characters long." };
  }

  try {
    await updateGymProfile(auth.gym.id, {
      name,
      contactEmail,
      contactPhone,
      address,
      operatingHours,
      description,
    });
    revalidatePath("/settings");
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update gym profile.",
    };
  }
}

export async function inviteStaffAction(
  _prevState: SettingsActionResult | null,
  formData: FormData
): Promise<SettingsActionResult> {
  const auth = await requireOwnerActionAuth();

  const name = formData.get("name")?.toString().trim() ?? "";
  const email = formData.get("email")?.toString().trim() ?? "";
  const password = formData.get("password")?.toString() ?? "";
  const role = (formData.get("role")?.toString().trim() as "STAFF" | "OWNER") || "STAFF";

  if (!name || name.length < 2) {
    return { success: false, error: "Staff member name must be at least 2 characters long." };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { success: false, error: "A valid email address is required." };
  }
  if (!password || password.length < 8) {
    return { success: false, error: "Password must be at least 8 characters long." };
  }

  try {
    await inviteStaffAccount({
      gymId: auth.gym.id,
      name,
      email,
      password,
      role,
    });
    revalidatePath("/settings");
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to invite staff member.",
    };
  }
}

