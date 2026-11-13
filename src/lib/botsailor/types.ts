/**
 * Type definitions for BotSailor WhatsApp chatbot webhook integration.
 */

export interface BotSailorInboundPayload {
  // Phone identifier (any of these common field names, string or numeric)
  phone?: string | number;
  phone_number?: string | number;
  phone_no?: string | number;
  whatsapp_number?: string | number;
  whatsapp_id?: string | number;
  whatsapp_no?: string | number;
  mobile?: string | number;
  mobile_no?: string | number;
  user_phone?: string | number;
  subscriber_id?: string | number;
  chat_id?: string | number;
  from?: string | number;
  sender?: string | number;
  sender_phone?: string | number;
  telephone?: string | number;
  tel?: string | number;
  msisdn?: string | number;
  customer_phone?: string | number;
  subscriber_phone?: string | number;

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
  plan?: string;

  // Incoming message text if BotSailor triggers on incoming message
  message?: string;
  text?: string;
  message_text?: string;
  user_message?: string;
  body?: string;
  content?: string;

  // Nested containers from BotSailor flows and events
  subscriber?: Record<string, unknown>;
  contact?: Record<string, unknown>;
  data?: Record<string, unknown>;
  variables?: Record<string, unknown>;
  input_data?: Record<string, unknown>;
  form_data?: Record<string, unknown>;

  // Questionnaire answers or custom fields from BotSailor flow
  custom_fields?: Record<string, unknown>;
  answers?: Record<string, unknown>;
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
  // Source identifier
  source?: string;
  source_type?: string;
  webhook_source?: string;

  // Event identifiers
  event?: string;
  event_type?: string;
  event_id?: string | number;
  action?: string;
  trigger?: string;
  id?: string | number;
  conversation_id?: string | number;

  // Button fields
  button_text?: string;
  button_title?: string;
  button_payload?: string;
  payload?: string;
  title?: string;

  // Menu / interactive list fields
  menu_title?: string;
  menu_id?: string;
  menu_item?: string;

  // Timestamp
  timestamp?: string | number;
  time?: string | number;

  [key: string]: unknown;
}

export type BotSailorSource =
  | "incoming_message"
  | "button_click"
  | "customer_details"
  | "non_customer"
  | "unknown";

export type BotSailorEventType =
  | "INCOMING_MESSAGE"
  | "BUTTON_CLICK"
  | "CUSTOMER_DETAILS_SUBMISSION"
  | "NON_CUSTOMER_EVENT"
  | "UNKNOWN";

export interface NormalizedBotSailorEvent {
  sourceType: BotSailorSource;
  eventType: BotSailorEventType;
  eventId: string | null;
  targetGymIdentifier: string | null;
  phoneE164: string;
  subscriberId: string | null;
  conversationId: string | null;
  messageText: string | null;
  buttonTitle: string | null;
  buttonPayload: string | null;
  isMenuSelection: boolean;
  menuTitle: string | null;
  submittedAnswers: Record<string, unknown>;
  answers: Record<string, unknown>; // backward-compatible alias to submittedAnswers
  subscriberCustomFields?: Record<string, unknown>;
  name: string | null;
  age: number | null;
  gender: "MALE" | "FEMALE" | "OTHER" | "PREFER_NOT_TO_SAY" | null;
  fitnessGoal: string | null;
  submittedName?: string | null;
  submittedAge?: number | null;
  submittedGender?: "MALE" | "FEMALE" | "OTHER" | "PREFER_NOT_TO_SAY" | null;
  submittedFitnessGoal?: string | null;
  submittedPlan?: string | null;
  trialBooking?: {
    requestedFor: Date;
    slot?: string;
    notes?: string;
  } | null;
  eventTimestamp: Date | null;
  rawPayload: Record<string, unknown>;
}

export type ParsedBotSailorData = NormalizedBotSailorEvent;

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
  sourceType?: BotSailorSource;
  sessionId?: string;
  sessionStatus?: "ACTIVE" | "COMPLETED" | "ABANDONED";
  isNewSession?: boolean;
  restartedAfterAbandonment?: boolean;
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
  status?: string;
  phoneE164?: string | null;
  wabaId?: string | null;
  tokenPrefix?: string | null;
  verifiedAt?: string | null;
  metaAuthorizedAt?: string | null;
  adminNotes?: string | null;
  totalSubmissions: number;
  totalSuccess: number;
  totalSkipped: number;
  totalFailed: number;
  lastSuccessAt: string | null;
  lastReceivedAt: string | null;
  recentEvents: BotSailorRecentEvent[];
}
