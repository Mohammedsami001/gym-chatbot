import { prisma } from "@/lib/prisma";
import type { GymStatus } from "@/generated/prisma/client";
import type { GymProfileUpdateInput } from "@/types";

export async function findGymById(id: string) {
  return prisma.gym.findUnique({
    where: { id },
    include: {
      botSailorIntegration: true,
      accounts: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          status: true,
          lastLoginAt: true,
          createdAt: true,
        },
      },
    },
  });
}

export async function findGymBySlug(slug: string) {
  return prisma.gym.findUnique({
    where: { slug },
    include: {
      botSailorIntegration: true,
    },
  });
}

export async function findGymAccountByEmail(email: string) {
  return prisma.gymAccount.findUnique({
    where: { email: email.toLowerCase().trim() },
    include: {
      gym: {
        include: {
          botSailorIntegration: true,
        },
      },
    },
  });
}

export async function updateGymProfile(gymId: string, data: GymProfileUpdateInput) {
  return prisma.gym.update({
    where: { id: gymId },
    data: {
      name: data.name?.trim(),
      contactEmail: data.contactEmail?.trim(),
      contactPhone: data.contactPhone?.trim(),
      address: data.address?.trim(),
      description: data.description?.trim(),
      operatingHours: data.operatingHours?.trim(),
      logoUrl: data.logoUrl?.trim(),
      ...(data.onboardingCompletedAt !== undefined
        ? { onboardingCompletedAt: data.onboardingCompletedAt }
        : {}),
    },
  });
}

export async function updateGymStatus(gymId: string, status: GymStatus) {
  return prisma.gym.update({
    where: { id: gymId },
    data: { status },
  });
}

export async function listGymAccountsForGym(gymId: string) {
  return prisma.gymAccount.findMany({
    where: { gymId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      lastLoginAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function listAllGymsForSuperAdmin() {
  return prisma.gym.findMany({
    include: {
      botSailorIntegration: true,
      accounts: {
        where: { role: "OWNER" },
        take: 1,
        select: {
          id: true,
          name: true,
          email: true,
          status: true,
          lastLoginAt: true,
        },
      },
      _count: {
        select: {
          leads: true,
          customers: true,
          trialRequests: true,
          accounts: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}
