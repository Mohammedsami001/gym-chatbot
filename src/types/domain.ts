/**
 * Pure domain types and DTO contracts shared across layers (Types layer).
 * Decoupled from Prisma runtime clients and Next.js framework modules.
 */

export type Gender = "MALE" | "FEMALE" | "OTHER" | "PREFER_NOT_TO_SAY";

export type Priority = "HIGH" | "MEDIUM" | "LOW";

export type LeadStatus = "NEW" | "INTERESTED" | "TRIAL_BOOKED" | "CONVERTED" | "LOST";

export type TrialStatus =
  "PENDING" | "CONTACTED" | "CONFIRMED" | "RESCHEDULED" | "COMPLETED" | "DECLINED" | "NO_SHOW";

export type EnquirySessionStatus = "ACTIVE" | "COMPLETED" | "ABANDONED";

export type SessionLifecycleAction =
  | "CREATED_FIRST_SESSION"
  | "REUSED_ACTIVE_SESSION"
  | "RESTARTED_AFTER_ABANDONMENT"
  | "RESTARTED_AFTER_COMPLETION"
  | "REUSED_COMPLETED_SESSION";

export interface AbandonExpiredSessionsResult {
  success: boolean;
  cutoffAt: string;
  evaluatedCount: number;
  abandonedCount: number;
  skippedCount: number;
  affectedGymIds: string[];
  abandonedSessionIds: string[];
}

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
