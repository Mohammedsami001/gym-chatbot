import type { EnquiryProgressType } from "@/types";

export const ENQUIRY_PROGRESS_RANK: Record<EnquiryProgressType, number> = {
  GREETING_ONLY: 1,
  EXPLORING_MEMBERSHIP: 2,
  DETAILS_PENDING: 3,
  DETAILS_SUBMITTED: 4,
  TRIAL_REQUESTED: 5,
  TRIAL_PENDING_CONFIRMATION: 6,
};

/**
 * Returns the higher progress rank between current and candidate progress.
 * Prevents enquiry progress from regressing due to stale or out-of-order webhook events.
 */
export function advanceEnquiryProgress(
  current: EnquiryProgressType | null | undefined,
  candidate: EnquiryProgressType
): EnquiryProgressType {
  if (!current) return candidate;
  const currentRank = ENQUIRY_PROGRESS_RANK[current] ?? 1;
  const candidateRank = ENQUIRY_PROGRESS_RANK[candidate] ?? 1;
  return candidateRank > currentRank ? candidate : current;
}

export interface ProgressEvaluationSessionInput {
  status?: string;
  progress?: EnquiryProgressType | string;
  currentQuestionKey?: string | null;
  answers?: Array<{ questionKey: string; isCurrent?: boolean }>;
  trialRequests?: Array<{ status: string }>;
}

/**
 * Evaluates the actual progress state of an enquiry session based on customer activity.
 */
export function determineSessionProgress(
  session: ProgressEvaluationSessionInput
): EnquiryProgressType {
  // 1. Check for trial requests
  const trials = session.trialRequests ?? [];
  if (trials.length > 0) {
    const hasPending = trials.some((t) => t.status === "PENDING");
    return hasPending ? "TRIAL_PENDING_CONFIRMATION" : "TRIAL_REQUESTED";
  }

  // 2. Check answers
  const answers = session.answers?.filter((a) => a.isCurrent !== false) ?? [];
  if (session.status === "COMPLETED" || answers.length >= 3) {
    return "DETAILS_SUBMITTED";
  }

  if (answers.length > 0 || session.currentQuestionKey) {
    return "DETAILS_PENDING";
  }

  // 3. Fallback to existing recorded progress or GREETING_ONLY
  if (session.progress && session.progress in ENQUIRY_PROGRESS_RANK) {
    return session.progress as EnquiryProgressType;
  }

  return "GREETING_ONLY";
}
