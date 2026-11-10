/**
 * Pure domain types and DTO contracts shared across layers (Types layer).
 * Decoupled from Prisma runtime clients and Next.js framework modules.
 */

export type Gender = "MALE" | "FEMALE" | "OTHER" | "PREFER_NOT_TO_SAY";

export type Priority = "HIGH" | "MEDIUM" | "LOW";

export type LeadStatus = "NEW" | "INTERESTED" | "TRIAL_BOOKED" | "CONVERTED" | "LOST";

export type TrialStatus =
  | "PENDING"
  | "CONTACTED"
  | "CONFIRMED"
  | "RESCHEDULED"
  | "COMPLETED"
  | "DECLINED"
  | "NO_SHOW";

export type EnquirySessionStatus = "ACTIVE" | "COMPLETED" | "ABANDONED";

export interface ParsedPlanFeatures {
  facilities: string[];
  benefits: string[];
  allFeatures: string[];
}

export interface SerializedPlan extends ParsedPlanFeatures {
  id: string;
  gymId: string;
  name: string;
  description: string | null;
  durationDays: number | null;
  durationLabel: string | null;
  price: number;
  offerPrice: number | null;
  currency: string;
  trialOffer: string | null;
  isActive: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  formattedPrice: string;
  formattedOfferPrice: string | null;
  formattedUpdatedAt: string;
}

