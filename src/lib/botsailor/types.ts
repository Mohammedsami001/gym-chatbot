/**
 * Type definitions for BotSailor WhatsApp chatbot webhook integration.
 */

export interface BotSailorInboundPayload {
  // Phone identifier (any of these common field names)
  phone?: string;
  phone_number?: string;
  whatsapp_number?: string;
  whatsapp_id?: string;
  mobile?: string;
  user_phone?: string;
  subscriber_id?: string;
  from?: string;
  sender?: string;
  sender_phone?: string;

  // Name identifiers
  name?: string;
  full_name?: string;
  customer_name?: string;
  first_name?: string;
  last_name?: string;

  // Demographics
  age?: number | string;
  gender?: string;

  // Primary fitness goal / inquiry
  goal?: string;
  fitness_goal?: string;
  primary_goal?: string;

  // Incoming message text if BotSailor triggers on incoming message
  message?: string;
  text?: string;
  message_text?: string;
  body?: string;
  content?: string;

  // Questionnaire answers or custom fields from BotSailor flow
  custom_fields?: Record<string, unknown>;
  answers?: Record<string, unknown>;
  variables?: Record<string, unknown>;
  input_data?: Record<string, unknown>;
  labels?: string[];

  // Trial / appointment booking fields (optional)
  trial_date?: string;
  appointment_date?: string;
  trial_requested_for?: string;
  slot?: string;
  trial_slot?: string;
  time_slot?: string;
  preferred_time?: string;
  notes?: string;
  trial_notes?: string;

  // Gym tenant target (optional in single-gym, recommended for multi-tenant)
  gym_id?: string;
  gymId?: string;
  gym_slug?: string;
  gymSlug?: string;
  gym?: string;

  // Catch-all for additional custom parameters from BotSailor HTTP action
  [key: string]: unknown;
}

export type BotSailorEventType =
  | "INCOMING_MESSAGE"
  | "BUTTON_CLICK"
  | "CUSTOMER_DETAILS_SUBMISSION"
  | "UNKNOWN";

export interface ParsedBotSailorData {
  phoneE164: string;
  name: string | null;
  age: number | null;
  gender: "MALE" | "FEMALE" | "OTHER" | "PREFER_NOT_TO_SAY" | null;
  fitnessGoal: string | null;
  submittedName?: string | null;
  submittedAge?: number | null;
  submittedGender?: "MALE" | "FEMALE" | "OTHER" | "PREFER_NOT_TO_SAY" | null;
  submittedFitnessGoal?: string | null;
  messageText: string | null;
  subscriberId?: string | null;
  eventType: BotSailorEventType;
  answers: Record<string, unknown>;
  subscriberCustomFields?: Record<string, unknown>;
  trialBooking?: {
    requestedFor: Date;
    slot?: string;
    notes?: string;
  } | null;
  targetGymIdentifier?: string | null;
  rawPayload: Record<string, unknown>;
}

export interface BotSailorIngestResult {
  success: boolean;
  status: "success" | "skipped";
  action: "created" | "updated" | "skipped";
  message: string;
  reason?: string;
  gymId: string;
  gymName: string;
  customerId?: string;
  leadId?: string;
  customerPhone: string;
  customerName?: string | null;
  leadStatus?: string;
  leadPriority?: string;
  trialBooked?: boolean;
  answersCount?: number;
  eventType?: BotSailorEventType;
}

export interface BotSailorRecentEvent {
  id: string;
  type: string;
  status: "SUCCESS" | "SKIPPED" | "FAILED";
  description: string;
  phoneE164?: string;
  customerName?: string;
  createdAt: string;
  timeAgo: string;
}

export interface BotSailorIntegrationStats {
  isConfigured: boolean;
  webhookUrl: string;
  totalSubmissions: number;
  totalSuccess: number;
  totalSkipped: number;
  totalFailed: number;
  lastSuccessAt: string | null;
  lastReceivedAt: string | null;
  recentEvents: BotSailorRecentEvent[];
}
