import type { LeadStatus, Priority } from "@/types";

export interface SerializedPlan {
  id: string;
  name: string;
  price: number;
  currency: string;
  durationDays: number | null;
  durationLabel: string | null;
}

export interface SerializedActivity {
  id: string;
  type: string;
  description: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface SerializedFollowUp {
  id: string;
  status: string;
  scheduledAt: string | null;
  notes: string | null;
  createdAt: string;
  completedAt: string | null;
  isAutomatic: boolean;
  createdById: string | null;
  completedById: string | null;
}

export interface SerializedLeadDetail {
  id: string;
  status: LeadStatus;
  calculatedPriority: Priority;
  priorityOverride: Priority | null;
  effectivePriority: Priority;
  enquiryProgress: string;
  enquiryProgressOverride: string | null;
  followUpRequired: boolean;
  followUpStatus: string | null;
  followUpScheduledAt: string | null;
  followUpNotes: string | null;
  convertedAt: string | null;
  conversionNotes: string | null;
  convertedPlan: SerializedPlan | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  customer: {
    id: string;
    name: string | null;
    phoneE164: string;
    age: number | null;
    gender: string | null;
    createdAt: string;
  };
  enquirySessions: Array<{
    id: string;
    status: string;
    startedAt: string;
    lastCustomerActivityAt?: string;
    abandonedAt?: string | null;
    completedAt?: string | null;
    answers: Array<{
      id: string;
      questionKey: string;
      value: unknown;
    }>;
  }>;
  trialRequests: Array<{
    id: string;
    requestedFor: string;
    status: string;
    notes: string | null;
  }>;
  activities: SerializedActivity[];
  followUps: SerializedFollowUp[];
  fitnessGoal: string;
}
