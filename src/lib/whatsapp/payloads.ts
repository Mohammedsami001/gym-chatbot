import type {
  WhatsAppInboundMessage,
  WhatsAppOutboundPayload,
  WhatsAppOutboundTextMessage,
  WhatsAppInteractiveButtonMessage,
  WhatsAppInteractiveListMessage,
} from "./types";
import type { OutboundMessage } from "@/lib/conversation/types";

export interface ParsedInboundContent {
  text: string;
  isInteractiveReply: boolean;
  selectedOptionId?: string;
  isUnsupportedMedia?: boolean;
  mediaType?: string;
}

/**
 * Parses an inbound Meta message into normalized text and optional choice selection.
 */
export function parseInboundMessageContent(
  message: WhatsAppInboundMessage
): ParsedInboundContent {
  // 1. Standard text message
  if (message.type === "text" && message.text?.body) {
    return {
      text: message.text.body.trim(),
      isInteractiveReply: false,
    };
  }

  // 2. Interactive Button Reply
  if (
    message.type === "interactive" &&
    message.interactive?.type === "button_reply" &&
    message.interactive.button_reply
  ) {
    const { id, title } = message.interactive.button_reply;
    return {
      text: id || title,
      isInteractiveReply: true,
      selectedOptionId: id,
    };
  }

  // 3. Interactive List Reply
  if (
    message.type === "interactive" &&
    message.interactive?.type === "list_reply" &&
    message.interactive.list_reply
  ) {
    const { id, title } = message.interactive.list_reply;
    return {
      text: id || title,
      isInteractiveReply: true,
      selectedOptionId: id,
    };
  }

  // 4. Unsupported or Media Messages (image, audio, video, sticker, location, document, etc.)
  const mediaTypes = [
    "image",
    "audio",
    "video",
    "document",
    "sticker",
    "location",
    "contacts",
  ];
  if (mediaTypes.includes(message.type)) {
    return {
      text: "",
      isInteractiveReply: false,
      isUnsupportedMedia: true,
      mediaType: message.type,
    };
  }

  return {
    text: "",
    isInteractiveReply: false,
  };
}

/**
 * Creates the safe fallback message sent when a customer sends an unsupported media message.
 */
export function getUnsupportedMediaFallbackText(mediaType?: string): string {
  const typeLabel = mediaType ? `${mediaType} attachments` : "media attachments";
  return (
    `📎 We received your message, but our automated gym assistant cannot view ${typeLabel}.\n\n` +
    `Please reply with a text answer or number choice to continue your enquiry.`
  );
}

/**
 * Maps an engine OutboundMessage into a valid Meta WhatsApp Cloud API outbound payload.
 * Intelligently chooses between Interactive Buttons, Interactive Lists, or standard Text fallback.
 */
export function mapEngineMessageToWhatsAppPayload(params: {
  recipientPhoneE164: string;
  message: OutboundMessage;
}): WhatsAppOutboundPayload {
  const { recipientPhoneE164, message } = params;
  const rawText = message.text || "";
  const quickReplies = message.quickReplies || [];

  // Meta Cloud API Limits:
  // Interactive button: 1 to 3 buttons, title <= 20 chars, body <= 1024 chars
  // Interactive list: 1 to 10 rows, title <= 24 chars, body <= 1024 chars
  const canUseButtons =
    quickReplies.length >= 1 &&
    quickReplies.length <= 3 &&
    rawText.length <= 1024 &&
    quickReplies.every((opt) => opt.trim().length <= 20);

  if (canUseButtons) {
    const buttonPayload: WhatsAppInteractiveButtonMessage = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: recipientPhoneE164,
      type: "interactive",
      interactive: {
        type: "button",
        body: {
          text: rawText,
        },
        action: {
          buttons: quickReplies.map((opt) => ({
            type: "reply",
            reply: {
              id: opt.trim(),
              title: opt.trim().slice(0, 20),
            },
          })),
        },
      },
    };
    return buttonPayload;
  }

  const canUseList =
    quickReplies.length >= 4 &&
    quickReplies.length <= 10 &&
    rawText.length <= 1024 &&
    quickReplies.every((opt) => opt.trim().length <= 24);

  if (canUseList) {
    const listPayload: WhatsAppInteractiveListMessage = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: recipientPhoneE164,
      type: "interactive",
      interactive: {
        type: "list",
        body: {
          text: rawText,
        },
        action: {
          button: "Choose an option",
          sections: [
            {
              title: "Options",
              rows: quickReplies.map((opt) => ({
                id: opt.trim(),
                title: opt.trim().slice(0, 24),
              })),
            },
          ],
        },
      },
    };
    return listPayload;
  }

  // Standard Text Fallback (supports up to 4096 chars, full formatting)
  const textPayload: WhatsAppOutboundTextMessage = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipientPhoneE164,
    type: "text",
    text: {
      preview_url: false,
      body: rawText,
    },
  };
  return textPayload;
}
