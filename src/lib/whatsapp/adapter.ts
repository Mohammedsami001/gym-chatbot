import { buildGraphApiMessagesUrl } from "./config";
import type {
  WhatsAppOutboundPayload,
  WhatsAppGraphApiResponse,
  WhatsAppGraphApiErrorResponse,
} from "./types";

export interface SendWhatsAppMessageParams {
  phoneNumberId: string;
  accessToken: string;
  payload: WhatsAppOutboundPayload;
  timeoutMs?: number;
  mockSender?: (
    phoneNumberId: string,
    payload: WhatsAppOutboundPayload
  ) => Promise<WhatsAppGraphApiResponse>;
}

export interface SendWhatsAppMessageResult {
  success: boolean;
  messageId?: string;
  error?: string;
  errorCode?: number;
  isTransient?: boolean;
}

// Global mock sender hook for automated unit/integration tests
let globalMockSender:
  | ((
      phoneNumberId: string,
      payload: WhatsAppOutboundPayload
    ) => Promise<WhatsAppGraphApiResponse>)
  | null = null;

export function setGlobalWhatsAppMockSender(
  mock:
    | ((
        phoneNumberId: string,
        payload: WhatsAppOutboundPayload
      ) => Promise<WhatsAppGraphApiResponse>)
    | null
) {
  globalMockSender = mock;
}

/**
 * Dispatches an outbound message to Meta's WhatsApp Cloud API.
 * Uses gym-specific credentials and Phone Number ID.
 * Never logs access tokens.
 */
export async function sendWhatsAppCloudApiMessage(
  params: SendWhatsAppMessageParams
): Promise<SendWhatsAppMessageResult> {
  const {
    phoneNumberId,
    accessToken,
    payload,
    timeoutMs = 10000,
    mockSender,
  } = params;

  if (!phoneNumberId || phoneNumberId.trim() === "") {
    return {
      success: false,
      error: "Missing or invalid WhatsApp Phone Number ID.",
      isTransient: false,
    };
  }

  // 1. Check for test mock handler
  const activeMock = mockSender || globalMockSender;
  if (activeMock) {
    try {
      const mockRes = await activeMock(phoneNumberId, payload);
      return {
        success: true,
        messageId: mockRes.messages?.[0]?.id || `mock_msg_${Date.now()}`,
      };
    } catch (mockErr) {
      return {
        success: false,
        error: mockErr instanceof Error ? mockErr.message : String(mockErr),
        isTransient: false,
      };
    }
  }

  if (!accessToken || accessToken.trim() === "") {
    return {
      success: false,
      error: "Missing WhatsApp access token for gym integration.",
      errorCode: 401,
      isTransient: false,
    };
  }

  const endpointUrl = buildGraphApiMessagesUrl(phoneNumberId);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timer);

    const data = await response.json();

    if (response.ok) {
      const successData = data as WhatsAppGraphApiResponse;
      const messageId = successData.messages?.[0]?.id;
      return {
        success: true,
        messageId,
      };
    }

    // Handle Meta Graph API Error
    const errorData = data as WhatsAppGraphApiErrorResponse;
    const metaError = errorData.error;
    const code = metaError?.code;
    const message = metaError?.message || `HTTP ${response.status} from WhatsApp Graph API`;

    // Classify transient vs permanent error
    // Code 130429 = Rate limit hit; Code 131056 = Service temporarily unavailable; 5xx = Server error
    const isTransient =
      response.status >= 500 ||
      code === 130429 ||
      code === 131056 ||
      code === 131051 ||
      code === 2;

    return {
      success: false,
      error: `[Meta Graph API Error ${code || response.status}]: ${message}`,
      errorCode: code || response.status,
      isTransient,
    };
  } catch (err: unknown) {
    clearTimeout(timer);

    if (err instanceof Error && err.name === "AbortError") {
      return {
        success: false,
        error: `WhatsApp Graph API request timed out after ${timeoutMs}ms.`,
        isTransient: true,
      };
    }

    return {
      success: false,
      error: `Network error connecting to WhatsApp Graph API: ${err instanceof Error ? err.message : String(err)}`,
      isTransient: true,
    };
  }
}
