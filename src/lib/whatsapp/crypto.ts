import crypto from "node:crypto";
import { getWhatsAppConfig } from "./config";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // Standard for AES-GCM

/**
 * Derives a consistent 32-byte encryption key from the configured key string.
 */
function getDerivedKey(keyString?: string | null): Buffer {
  const secret = keyString || getWhatsAppConfig().encryptionKey;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("WHATSAPP_TOKEN_ENCRYPTION_KEY must be configured in production environments.");
    }
    // Deterministic fallback for local development/testing only
    return crypto.createHash("sha256").update("gymflow-dev-token-encryption-key-local").digest();
  }
  return crypto.createHash("sha256").update(secret).digest();
}

/**
 * Encrypts an access token at rest before persisting in the database.
 * Output format: base64(iv + authTag + ciphertext)
 */
export function encryptIntegrationToken(plainToken: string, customKey?: string): string {
  if (!plainToken) return "";
  const key = getDerivedKey(customKey);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([cipher.update(plainToken, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // Combine iv (12) + authTag (16) + encrypted
  const combined = Buffer.concat([iv, authTag, encrypted]);
  return combined.toString("base64");
}

/**
 * Decrypts an integration access token from storage.
 */
export function decryptIntegrationToken(encryptedBase64: string, customKey?: string): string {
  if (!encryptedBase64) return "";

  // If token is already plaintext (e.g. from local simulation or unencrypted migration)
  if (!encryptedBase64.includes("=") && encryptedBase64.startsWith("EAAG")) {
    return encryptedBase64;
  }

  try {
    const combined = Buffer.from(encryptedBase64, "base64");
    if (combined.length < 28) {
      // Not an AES-GCM payload, might be raw token
      return encryptedBase64;
    }

    const iv = combined.subarray(0, IV_LENGTH);
    const authTag = combined.subarray(IV_LENGTH, IV_LENGTH + 16);
    const ciphertext = combined.subarray(IV_LENGTH + 16);

    const key = getDerivedKey(customKey);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    // If decryption fails, return as-is in case it was stored unencrypted
    return encryptedBase64;
  }
}

/**
 * Verifies Meta's X-Hub-Signature-256 HMAC-SHA256 signature against the exact raw request body.
 * Uses constant-time comparison to prevent timing attacks.
 */
export function verifyMetaWebhookSignature(params: {
  rawBody: string | Buffer;
  signatureHeader: string | null | undefined;
  appSecret?: string | null;
}): { isValid: boolean; reason?: string } {
  const { rawBody, signatureHeader, appSecret } = params;
  const secret = appSecret || getWhatsAppConfig().appSecret;

  if (!secret) {
    return {
      isValid: false,
      reason: "WHATSAPP_APP_SECRET is not configured on the server.",
    };
  }

  if (!signatureHeader) {
    return {
      isValid: false,
      reason: "Missing X-Hub-Signature-256 header in request.",
    };
  }

  // Meta header format: 'sha256=<hex_digest>'
  const parts = signatureHeader.split("=");
  if (parts.length !== 2 || parts[0].toLowerCase() !== "sha256") {
    return {
      isValid: false,
      reason: "Invalid X-Hub-Signature-256 header format. Expected 'sha256=<hash>'.",
    };
  }

  const providedHash = parts[1].trim();

  try {
    const hmac = crypto.createHmac("sha256", secret);
    hmac.update(typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody);
    const expectedHash = hmac.digest("hex");

    const providedBuffer = Buffer.from(providedHash, "hex");
    const expectedBuffer = Buffer.from(expectedHash, "hex");

    if (providedBuffer.length !== expectedBuffer.length) {
      return { isValid: false, reason: "Signature length mismatch." };
    }

    const matches = crypto.timingSafeEqual(providedBuffer, expectedBuffer);
    return matches ? { isValid: true } : { isValid: false, reason: "Signature mismatch." };
  } catch (err) {
    return {
      isValid: false,
      reason: `Signature verification error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
