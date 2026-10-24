/**
 * Meta WhatsApp Cloud API Type Definitions
 * Based on official Meta WhatsApp Business Platform specifications
 */

export interface WhatsAppMetadata {
  display_phone_number: string;
  phone_number_id: string;
}

export interface WhatsAppContact {
  profile: {
    name: string;
  };
  wa_id: string;
}

export interface WhatsAppTextMessage {
  body: string;
}

export interface WhatsAppButtonReply {
  id: string;
  title: string;
}

export interface WhatsAppListReply {
  id: string;
  title: string;
  description?: string;
}

export interface WhatsAppInteractiveReply {
  type: "button_reply" | "list_reply";
  button_reply?: WhatsAppButtonReply;
  list_reply?: WhatsAppListReply;
}

export interface WhatsAppInboundMessage {
  from: string;
  id: string;
  timestamp: string;
  type:
    | "text"
    | "interactive"
    | "image"
    | "audio"
    | "video"
    | "document"
    | "sticker"
    | "location"
    | "contacts"
    | "unknown";
  text?: WhatsAppTextMessage;
  interactive?: WhatsAppInteractiveReply;
  image?: Record<string, unknown>;
  audio?: Record<string, unknown>;
  video?: Record<string, unknown>;
  document?: Record<string, unknown>;
  sticker?: Record<string, unknown>;
  location?: Record<string, unknown>;
  contacts?: Array<Record<string, unknown>>;
  errors?: Array<{
    code: number;
    title: string;
    message: string;
    error_data?: { details: string };
  }>;
}

export interface WhatsAppStatusError {
  code: number;
  title: string;
  message?: string;
  error_data?: {
    details: string;
  };
}

export interface WhatsAppStatusUpdate {
  id: string;
  status: "sent" | "delivered" | "read" | "failed";
  timestamp: string;
  recipient_id: string;
  conversation?: {
    id: string;
    expiration_timestamp?: string;
    origin?: {
      type: string;
    };
  };
  pricing?: {
    billable: boolean;
    pricing_model: string;
    category: string;
  };
  errors?: WhatsAppStatusError[];
}

export interface WhatsAppWebhookValue {
  messaging_product: "whatsapp";
  metadata: WhatsAppMetadata;
  contacts?: WhatsAppContact[];
  messages?: WhatsAppInboundMessage[];
  statuses?: WhatsAppStatusUpdate[];
  errors?: Array<{
    code: number;
    title: string;
    message: string;
  }>;
}

export interface WhatsAppWebhookChange {
  value: WhatsAppWebhookValue;
  field: "messages";
}

export interface WhatsAppWebhookEntry {
  id: string;
  changes: WhatsAppWebhookChange[];
}

export interface WhatsAppWebhookPayload {
  object: "whatsapp_business_account";
  entry: WhatsAppWebhookEntry[];
}

// ============================================================================
// Outbound Graph API Request Payloads
// ============================================================================

export interface WhatsAppOutboundBase {
  messaging_product: "whatsapp";
  recipient_type: "individual";
  to: string;
}

export interface WhatsAppOutboundTextMessage extends WhatsAppOutboundBase {
  type: "text";
  text: {
    preview_url?: boolean;
    body: string;
  };
}

export interface WhatsAppButtonActionItem {
  type: "reply";
  reply: {
    id: string;
    title: string; // Max 20 chars
  };
}

export interface WhatsAppListRow {
  id: string; // Max 200 chars
  title: string; // Max 24 chars
  description?: string; // Max 72 chars
}

export interface WhatsAppListSection {
  title?: string; // Max 24 chars
  rows: WhatsAppListRow[];
}

export interface WhatsAppInteractiveButtonMessage extends WhatsAppOutboundBase {
  type: "interactive";
  interactive: {
    type: "button";
    header?: {
      type: "text";
      text: string; // Max 60 chars
    };
    body: {
      text: string; // Max 1024 chars
    };
    footer?: {
      text: string; // Max 60 chars
    };
    action: {
      buttons: WhatsAppButtonActionItem[]; // 1 to 3 buttons
    };
  };
}

export interface WhatsAppInteractiveListMessage extends WhatsAppOutboundBase {
  type: "interactive";
  interactive: {
    type: "list";
    header?: {
      type: "text";
      text: string; // Max 60 chars
    };
    body: {
      text: string; // Max 1024 chars
    };
    footer?: {
      text: string; // Max 60 chars
    };
    action: {
      button: string; // Max 20 chars (e.g., "Select Option")
      sections: WhatsAppListSection[]; // 1 to 10 sections, up to 10 rows total
    };
  };
}

export type WhatsAppOutboundPayload =
  | WhatsAppOutboundTextMessage
  | WhatsAppInteractiveButtonMessage
  | WhatsAppInteractiveListMessage;

export interface WhatsAppGraphApiResponse {
  messaging_product: "whatsapp";
  contacts?: Array<{
    input: string;
    wa_id: string;
  }>;
  messages: Array<{
    id: string;
  }>;
}

export interface WhatsAppGraphApiErrorResponse {
  error: {
    message: string;
    type: string;
    code: number;
    error_subcode?: number;
    fbtrace_id?: string;
  };
}
