/**
 * CRM Domain Types: Enquiry Progress, Follow-up Management, and Staff CRM Actions.
 */

export type EnquiryProgressType =
  | "GREETING_ONLY"
  | "EXPLORING_MEMBERSHIP"
  | "DETAILS_PENDING"
  | "DETAILS_SUBMITTED"
  | "TRIAL_REQUESTED"
  | "TRIAL_PENDING_CONFIRMATION";

export type FollowUpStatusType = "PENDING" | "COMPLETED" | "CANCELLED";

export interface FollowUpSummaryDto {
  id: string;
  gymId: string;
  leadId: string;
  customerId: string | null;
  sessionId: string | null;
  status: FollowUpStatusType;
  scheduledAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  completedById: string | null;
  createdById: string | null;
  isAutomatic: boolean;
}

export interface CreateFollowUpInput {
  gymId: string;
  leadId: string;
  customerId?: string | null;
  sessionId?: string | null;
  scheduledAt?: Date | string | null;
  notes?: string | null;
  createdById?: string | null;
  isAutomatic?: boolean;
}

export interface CompleteFollowUpInput {
  gymId: string;
  leadId: string;
  followUpId: string;
  completedById?: string | null;
  notes?: string | null;
  now?: Date;
}

export interface UpdateFollowUpInput {
  gymId: string;
  leadId: string;
  followUpId: string;
  scheduledAt?: Date | string | null;
  notes?: string | null;
}

export interface FollowUpActionResult {
  success: boolean;
  followUpId?: string;
  message?: string;
  error?: string;
  followUp?: FollowUpSummaryDto;
}

export const ENQUIRY_PROGRESS_LABELS: Record<EnquiryProgressType, string> = {
  GREETING_ONLY: "Greeting Only",
  EXPLORING_MEMBERSHIP: "Exploring Membership",
  DETAILS_PENDING: "Details Pending",
  DETAILS_SUBMITTED: "Details Submitted",
  TRIAL_REQUESTED: "Trial Requested",
  TRIAL_PENDING_CONFIRMATION: "Trial Pending Confirmation",
};

export const FOLLOW_UP_STATUS_LABELS: Record<FollowUpStatusType, string> = {
  PENDING: "Pending",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
