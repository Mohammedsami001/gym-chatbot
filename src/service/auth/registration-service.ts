import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth/password";
import { getInitialQuestionnaireConfig } from "@/lib/chatbot-schema";
import type { Prisma } from "@/generated/prisma/client";
import type { AccountRole } from "@/types";

export interface RegisterGymInput {
  ownerName: string;
  email: string;
  password: string;
  gymName: string;
  contactPhone?: string | null;
  address?: string | null;
  description?: string | null;
}

export interface RegisterGymResult {
  gym: {
    id: string;
    slug: string;
    name: string;
  };
  account: {
    id: string;
    email: string;
    name: string | null;
    role: AccountRole;
  };
  rawWebhookToken: string;
}

/**
 * Normalizes an arbitrary phone input to an E.164-style string if valid,
 * otherwise returns null or the cleaned digits.
 */
function normalizeContactPhone(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  return `+${digits}`;
}

/**
 * Generates a URL-safe unique slug for a gym based on its name.
 */
async function generateUniqueGymSlug(name: string): Promise<string> {
  const base =
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "gym";

  // Check if base slug is available
  const existing = await prisma.gym.findUnique({
    where: { slug: base },
    select: { id: true },
  });

  if (!existing) {
    return base;
  }

  // Append random suffix
  for (let i = 0; i < 5; i++) {
    const candidate = `${base}-${crypto.randomBytes(2).toString("hex")}`;
    const match = await prisma.gym.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!match) {
      return candidate;
    }
  }

  return `${base}-${Date.now().toString(36)}`;
}

/**
 * Registers a new gym and its owner account atomically with full starter assets:
 * - Gym profile with unique slug
 * - GymAccount with role OWNER
 * - BotSailorIntegration with initial status REQUESTED and secure token hash
 * - Published starter QuestionnaireVersion v1
 * - Starter MembershipPlan options
 */
export async function registerNewGym(input: RegisterGymInput): Promise<RegisterGymResult> {
  const email = input.email.toLowerCase().trim();
  const ownerName = input.ownerName.trim();
  const gymName = input.gymName.trim();
  const password = input.password;

  // 1. Validations
  if (!ownerName || ownerName.length < 2) {
    throw new Error("Owner name must be at least 2 characters long.");
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("A valid email address is required.");
  }
  if (!password || password.length < 8) {
    throw new Error("Password must be at least 8 characters long.");
  }
  if (!gymName || gymName.length < 2) {
    throw new Error("Gym name must be at least 2 characters long.");
  }

  // 2. Check for existing account
  const existingAccount = await prisma.gymAccount.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existingAccount) {
    throw new Error("An account with this email address already exists.");
  }

  // 3. Prepare credentials & integration token
  const passwordHash = await hashPassword(password);
  const rawWebhookToken = `whsec_${crypto.randomBytes(24).toString("hex")}`;
  const webhookTokenHash = crypto.createHash("sha256").update(rawWebhookToken).digest("hex");
  const webhookTokenPrefix = rawWebhookToken.slice(0, 10);
  const slug = await generateUniqueGymSlug(gymName);
  const phoneE164 = normalizeContactPhone(input.contactPhone);

  // 4. Atomic transaction
  const result = await prisma.$transaction(async (tx) => {
    // A. Create Gym
    const gym = await tx.gym.create({
      data: {
        name: gymName,
        slug,
        contactEmail: email,
        contactPhone: phoneE164,
        address: input.address?.trim() || null,
        description: input.description?.trim() || null,
        status: "ACTIVE",
      },
    });

    // B. Create Owner Account
    const account = await tx.gymAccount.create({
      data: {
        gymId: gym.id,
        email,
        passwordHash,
        name: ownerName,
        role: "OWNER",
        status: "ACTIVE",
      },
    });

    // C. Create BotSailorIntegration record
    await tx.botSailorIntegration.create({
      data: {
        gymId: gym.id,
        status: "REQUESTED",
        phoneE164,
        displayPhoneNumber: input.contactPhone?.trim() || null,
        webhookTokenHash,
        webhookTokenPrefix,
      },
    });

    // D. Create Published Starter Questionnaire v1
    const starterConfig = getInitialQuestionnaireConfig();
    await tx.questionnaireVersion.create({
      data: {
        gymId: gym.id,
        version: 1,
        status: "PUBLISHED",
        publishedAt: new Date(),
        config: starterConfig as unknown as Prisma.InputJsonValue,
      },
    });

    // E. Create Starter Membership Plans
    await tx.membershipPlan.createMany({
      data: [
        {
          gymId: gym.id,
          name: "Monthly Unlimited",
          description: "Full unlimited access to all gym equipment, facilities, and locker rooms.",
          durationDays: 30,
          durationLabel: "1 Month",
          price: 2500,
          currency: "INR",
          benefits: [
            "Unlimited gym access",
            "Free fitness assessment",
            "Locker room & shower access",
          ],
          trialOffer: "1-day free trial workout pass",
          isActive: true,
        },
        {
          gymId: gym.id,
          name: "Quarterly Pro",
          description: "Most popular 3-month fitness program with dedicated guidance.",
          durationDays: 90,
          durationLabel: "3 Months",
          price: 6500,
          offerPrice: 6000,
          currency: "INR",
          benefits: [
            "Unlimited gym access",
            "1 Free Personal Training consultation",
            "Locker room & shower access",
            "Free body composition check",
          ],
          trialOffer: "1-day free trial workout pass",
          isActive: true,
        },
        {
          gymId: gym.id,
          name: "Annual Elite",
          description: "Best value year-round fitness membership for committed members.",
          durationDays: 365,
          durationLabel: "12 Months",
          price: 22000,
          offerPrice: 18000,
          currency: "INR",
          benefits: [
            "Unlimited 24/7 gym access",
            "Diet & nutrition consultation",
            "5 Personal Training sessions",
            "2 Free guest passes",
            "Locker room & steam bath access",
          ],
          trialOffer: "1-day free trial workout pass",
          isActive: true,
        },
      ],
    });

    return { gym, account };
  });

  return {
    gym: {
      id: result.gym.id,
      slug: result.gym.slug,
      name: result.gym.name,
    },
    account: {
      id: result.account.id,
      email: result.account.email,
      name: result.account.name,
      role: result.account.role as AccountRole,
    },
    rawWebhookToken,
  };
}

export interface InviteStaffInput {
  gymId: string;
  name: string;
  email: string;
  password: string;
  role?: "STAFF" | "OWNER";
}

/**
 * Invites / creates a new staff or owner account for a specific gym.
 */
export async function inviteStaffAccount(input: InviteStaffInput) {
  const email = input.email.toLowerCase().trim();
  const name = input.name.trim();
  const role = input.role || "STAFF";

  if (!name || name.length < 2) {
    throw new Error("Staff name must be at least 2 characters long.");
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("A valid email address is required.");
  }
  if (!input.password || input.password.length < 8) {
    throw new Error("Password must be at least 8 characters long.");
  }

  const existingAccount = await prisma.gymAccount.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existingAccount) {
    throw new Error("An account with this email address already exists.");
  }

  const passwordHash = await hashPassword(input.password);

  const account = await prisma.gymAccount.create({
    data: {
      gymId: input.gymId,
      email,
      passwordHash,
      name,
      role,
      status: "ACTIVE",
    },
    select: {
      id: true,
      gymId: true,
      email: true,
      name: true,
      role: true,
      status: true,
      createdAt: true,
    },
  });

  return account;
}
