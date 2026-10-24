/**
 * WhatsApp Cloud API Configuration
 * Centralized, validated environment variable handling
 */

export const DEFAULT_GRAPH_API_VERSION = "v22.0";
export const DEFAULT_GRAPH_API_BASE_URL = "https://graph.facebook.com";

export interface WhatsAppEnvironmentConfig {
  apiVersion: string;
  apiBaseUrl: string;
  verifyToken: string | null;
  appSecret: string | null;
  encryptionKey: string | null;
  systemAccessToken: string | null;
}

export function getWhatsAppConfig(): WhatsAppEnvironmentConfig {
  return {
    apiVersion: process.env.WHATSAPP_GRAPH_API_VERSION?.trim() || DEFAULT_GRAPH_API_VERSION,
    apiBaseUrl: process.env.WHATSAPP_API_BASE_URL?.trim() || DEFAULT_GRAPH_API_BASE_URL,
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN?.trim() || null,
    appSecret: process.env.WHATSAPP_APP_SECRET?.trim() || null,
    encryptionKey: process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY?.trim() || null,
    systemAccessToken: process.env.WHATSAPP_SYSTEM_ACCESS_TOKEN?.trim() || null,
  };
}

/**
 * Builds the full Graph API endpoint URL for sending messages.
 */
export function buildGraphApiMessagesUrl(phoneNumberId: string, apiVersion?: string): string {
  const config = getWhatsAppConfig();
  const version = apiVersion || config.apiVersion;
  const baseUrl = config.apiBaseUrl.replace(/\/+$/, "");
  return `${baseUrl}/${version}/${phoneNumberId}/messages`;
}
