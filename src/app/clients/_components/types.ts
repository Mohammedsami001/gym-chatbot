export type LeadStatusType = "NEW" | "INTERESTED" | "TRIAL_BOOKED" | "CONVERTED" | "LOST";

export type PriorityType = "HIGH" | "MEDIUM" | "LOW";

export type TrialStatusType =
  "PENDING" | "CONTACTED" | "CONFIRMED" | "RESCHEDULED" | "COMPLETED" | "DECLINED" | "NO_SHOW";

export type EnquiryProgressType =
  | "GREETING_ONLY"
  | "EXPLORING_MEMBERSHIP"
  | "DETAILS_PENDING"
  | "DETAILS_SUBMITTED"
  | "TRIAL_REQUESTED"
  | "TRIAL_PENDING_CONFIRMATION";

export type FollowUpStatusType = "PENDING" | "COMPLETED" | "CANCELLED";

export interface SerializedAnswer {
  id: string;
  questionKey: string;
  questionText: string;
  answerValue: string;
  answeredAt: string;
}

export interface SerializedTrial {
  id: string;
  status: TrialStatusType;
  requestedFor: string;
  formattedDate: string;
  notes: string | null;
  createdAt: string;
}

export interface SerializedClient {
  id: string;
  status: LeadStatusType;
  calculatedPriority: PriorityType;
  priorityOverride: PriorityType | null;
  effectivePriority: PriorityType;
  enquiryProgress: EnquiryProgressType;
  followUpRequired: boolean;
  followUpStatus: FollowUpStatusType | null;
  followUpScheduledAt: string | null;
  followUpNotes: string | null;
  createdAt: string;
  formattedCreatedAt: string;
  updatedAt: string;
  formattedUpdatedAt: string;
  customer: {
    id: string;
    name: string | null;
    phoneE164: string;
    age: number | null;
    gender: string | null;
  };
  fitnessGoal: string;
  latestTrial: SerializedTrial | null;
  answers: SerializedAnswer[];
}

export interface SerializedPlan {
  id: string;
  name: string;
  price: number;
  durationLabel: string;
  currency: string;
}

export const CLIENT_STATUS_LABELS: Record<LeadStatusType, string> = {
  NEW: "New",
  INTERESTED: "Interested",
  TRIAL_BOOKED: "Trial Booked",
  CONVERTED: "Joined",
  LOST: "Lost",
};

export const ENQUIRY_PROGRESS_LABELS: Record<EnquiryProgressType, string> = {
  GREETING_ONLY: "Greeting Only",
  EXPLORING_MEMBERSHIP: "Exploring Membership",
  DETAILS_PENDING: "Details Pending",
  DETAILS_SUBMITTED: "Details Submitted",
  TRIAL_REQUESTED: "Trial Requested",
  TRIAL_PENDING_CONFIRMATION: "Trial Confirmation Pending",
};

export const CLIENT_TRIAL_STATUS_LABELS: Record<TrialStatusType, string> = {
  PENDING: "Pending",
  CONTACTED: "Contacted",
  CONFIRMED: "Confirmed",
  RESCHEDULED: "Rescheduled",
  COMPLETED: "Completed",
  DECLINED: "Declined",
  NO_SHOW: "No Show",
};

export function formatClientGender(gender: string | null): string | null {
  if (!gender) return null;
  if (gender === "PREFER_NOT_TO_SAY") return "Unspecified";
  return gender.charAt(0).toUpperCase() + gender.slice(1).toLowerCase();
}

export function getClientInitials(name: string | null): string {
  if (!name) return "CL";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
