import type { LeadStatus, Priority, EnquirySessionStatus } from "@/types";
import type { QuestionnaireConfig } from "@/lib/chatbot-schema";

export interface InboundMessagePayload {
  gymId: string;
  fromPhone: string;
  text: string;
  providerMessageId?: string;
  providerTimestamp?: Date | string;
  idempotencyKey?: string;
  integrationId?: string;
}

export interface OutboundMessage {
  text: string;
  quickReplies?: string[];
}

export interface ConversationEngineResult {
  success: boolean;
  messages: OutboundMessage[];
  customerId: string;
  leadId: string;
  leadStatus: LeadStatus;
  calculatedPriority: Priority;
  sessionId: string;
  sessionStatus: EnquirySessionStatus;
  currentQuestionKey: string | null;
  isCompleted: boolean;
  isIdempotentReplay?: boolean;
  recommendation?: {
    planId: string | null;
    planName: string;
    reason: string;
    isExactMatch: boolean;
  };
  trialRequestCreated?: boolean;
  error?: string;
}

export interface ResolvedCustomerAndLead {
  customer: {
    id: string;
    gymId: string;
    phoneE164: string;
    name: string | null;
    age: number | null;
    gender: string | null;
  };
  lead: {
    id: string;
    gymId: string;
    customerId: string;
    status: LeadStatus;
    calculatedPriority: Priority;
    priorityOverride: Priority | null;
    enquiryProgress: string;
  };
  isNewLead: boolean;
  isReopenedLead: boolean;
}

export interface ActiveSessionContext {
  session: {
    id: string;
    gymId: string;
    customerId: string;
    leadId: string;
    questionnaireVersionId: string | null;
    status: EnquirySessionStatus;
    currentQuestionKey: string | null;
    startedAt: Date;
    completedAt: Date | null;
  };
  config: QuestionnaireConfig;
  versionNumber: number;
  currentAnswers: Record<string, unknown>;
  isNewSession?: boolean;
  restartedAfterAbandonment?: boolean;
}
