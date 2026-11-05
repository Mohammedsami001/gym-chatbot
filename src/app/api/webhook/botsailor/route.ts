import { NextRequest, NextResponse } from "next/server";
import {
  validateBotSailorSecret,
  parseBotSailorPayload,
  ingestBotSailorSubmission,
  recordBotSailorFailedActivity,
} from "@/lib/botsailor/service";

/**
 * Extracts authentication secret from request headers or query params.
 */
function extractProvidedSecret(request: NextRequest, searchParams: URLSearchParams): string | null {
  // 1. Check custom headers
  const headerSecret =
    request.headers.get("x-botsailor-secret") ||
    request.headers.get("x-webhook-secret");
  if (headerSecret) return headerSecret;

  // 2. Check Authorization: Bearer <token>
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }

  // 3. Check query parameters (?secret=XYZ or ?token=XYZ)
  const querySecret = searchParams.get("secret") || searchParams.get("token");
  if (querySecret) return querySecret;

  return null;
}

/**
 * GET /api/webhook/botsailor
 * Verification and health probe endpoint.
 */
export async function GET() {
  return NextResponse.json(
    {
      status: "active",
      service: "GymFlow BotSailor Webhook Ingestion API",
      supportedMethod: "POST",
      endpoint: "/api/webhook/botsailor",
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}

/**
 * POST /api/webhook/botsailor
 * Secure endpoint for receiving BotSailor WhatsApp chatbot lead submissions.
 */
export async function POST(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  // 1. Security Check: Validate shared secret from environment
  const providedSecret = extractProvidedSecret(request, searchParams);
  const isAuthorized = validateBotSailorSecret(providedSecret);

  if (!isAuthorized) {
    return NextResponse.json(
      {
        success: false,
        error: "Unauthorized: Invalid or missing webhook secret.",
      },
      { status: 401 }
    );
  }

  // 2. Parse request JSON body safely
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    await recordBotSailorFailedActivity({
      errorSummary: "Malformed or non-JSON body received from BotSailor.",
    });

    return NextResponse.json(
      {
        success: false,
        error: "Bad Request: Malformed JSON body in submission.",
      },
      { status: 400 }
    );
  }

  // 3. Validate & Map BotSailor payload fields
  try {
    const parsedData = parseBotSailorPayload(rawBody, searchParams);

    // 4. Ingest lead, update existing if duplicate phone, and persist to Neon PostgreSQL
    const result = await ingestBotSailorSubmission(parsedData);

    // 5. Return fast, structured JSON response
    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    console.error("BotSailor ingestion error:", err);
    const errorMessage = err instanceof Error ? err.message : "Internal processing error.";

    const isClientError =
      errorMessage.includes("Missing required field") ||
      errorMessage.includes("Invalid international phone") ||
      errorMessage.includes("Invalid request body") ||
      errorMessage.includes("not found") ||
      errorMessage.includes("Invalid gym identifier");

    const status = isClientError ? 400 : 500;

    await recordBotSailorFailedActivity({
      errorSummary: errorMessage,
    });

    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status }
    );
  }
}
