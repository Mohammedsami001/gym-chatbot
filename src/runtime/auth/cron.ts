import crypto from "node:crypto";
import { getConfiguredCronSecret } from "@/config/session";

export interface CronAuthVerificationResult {
  authorized: boolean;
  statusCode: 200 | 401 | 500;
  reason?: string;
}

/**
 * Verifies Bearer authentication on scheduled cron requests using constant-time comparison.
 * Fails closed if CRON_SECRET is missing or does not match Authorization: Bearer <secret>.
 */
export function verifyCronBearerToken(request: Request): CronAuthVerificationResult {
  const expectedSecret = getConfiguredCronSecret();
  if (!expectedSecret) {
    return {
      authorized: false,
      statusCode: 500,
      reason: "CRON_SECRET is not configured on the server.",
    };
  }

  const authHeader = request.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const providedSecret = match?.[1]?.trim();

  if (!providedSecret) {
    return {
      authorized: false,
      statusCode: 401,
      reason: "Missing Bearer authorization token.",
    };
  }

  const expectedBuf = Buffer.from(expectedSecret, "utf8");
  const providedBuf = Buffer.from(providedSecret, "utf8");

  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return {
      authorized: false,
      statusCode: 401,
      reason: "Invalid cron authorization token.",
    };
  }

  return {
    authorized: true,
    statusCode: 200,
  };
}
