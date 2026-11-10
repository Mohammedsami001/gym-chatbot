import "@/runtime/cache";
import { NextRequest, NextResponse } from "next/server";
import {
  BotSailorIngestionError,
  validateBotSailorSecret,
  parseBotSailorPayload,
  ingestBotSailorSubmission,
  recordBotSailorFailedActivity,
  extractExplicitSource,
  extractDiagnosticKeys,
} from "@/lib/botsailor/service";
import type { BotSailorInboundPayload, BotSailorSource } from "@/lib/botsailor/types";

const MAX_BODY_BYTES = 512 * 1024; // 512KB payload ceiling

interface ErrorWithIngestionMeta {
  sourceType?: BotSailorSource;
  diagnosticKeys?: {
    topLevel?: string[];
    nested?: Record<string, string[]>;
  };
  statusCode?: number;
}

function getIngestionErrorMeta(err: unknown): ErrorWithIngestionMeta {
  if (err instanceof BotSailorIngestionError) {
    return {
      sourceType: err.sourceType,
      diagnosticKeys: err.diagnosticKeys,
      statusCode: err.statusCode,
    };
  }
  if (err && typeof err === "object") {
    const candidate = err as Record<string, unknown>;
    return {
      sourceType: typeof candidate.sourceType === "string" ? (candidate.sourceType as BotSailorSource) : undefined,
      diagnosticKeys:
        candidate.diagnosticKeys && typeof candidate.diagnosticKeys === "object"
          ? (candidate.diagnosticKeys as ErrorWithIngestionMeta["diagnosticKeys"])
          : undefined,
      statusCode: typeof candidate.statusCode === "number" ? candidate.statusCode : undefined,
    };
  }
  return {};
}

/**
 * Extracts authentication secret from request headers or query parameters.
 * Note on query authentication (Resolves Devin Issue 6):
 * Header authentication (X-BotSailor-Secret, Authorization: Bearer) is checked first and preferred.
 * Query string authentication (?secret=... or ?token=...) is supported specifically because
 * BotSailor's incoming webhook interface only accepts a single URL field without custom header inputs.
 * All query credentials are scrubbed from diagnostic logs and error reporting.
 */
function extractProvidedSecret(request: NextRequest, searchParams: URLSearchParams): string | null {
  // 1. Check custom headers (preferred)
  const headerSecret =
    request.headers.get("x-botsailor-secret") ||
    request.headers.get("x-webhook-secret");
  if (headerSecret) return headerSecret;

  // 2. Check Authorization: Bearer <token>
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }

  // 3. Fallback to query parameter for single-URL providers like BotSailor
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
  const requestedGym = searchParams.get("gym") || searchParams.get("gym_slug") || searchParams.get("gym_id");

  // 1. Security Check: Validate secret from headers or query params
  const providedSecret = extractProvidedSecret(request, searchParams);
  const isAuthorized = validateBotSailorSecret(providedSecret, requestedGym);

  if (!isAuthorized) {
    return NextResponse.json(
      {
        success: false,
        error: "Unauthorized: Invalid or missing webhook secret.",
      },
      { status: 401 }
    );
  }

  // 2. Enforce payload size limit and parse request JSON body safely
  const contentLength = request.headers.get("content-length");
  if (contentLength && parseInt(contentLength, 10) > MAX_BODY_BYTES) {
    return NextResponse.json(
      { success: false, error: "Payload too large" },
      { status: 413 }
    );
  }

  let rawBody: unknown;
  try {
    const rawText = await request.text();
    if (rawText.length > MAX_BODY_BYTES) {
      return NextResponse.json(
        { success: false, error: "Payload too large" },
        { status: 413 }
      );
    }
    rawBody = JSON.parse(rawText);
  } catch {
    try {
      await recordBotSailorFailedActivity({
        errorSummary: "Malformed or non-JSON body received from BotSailor.",
      });
    } catch (logErr) {
      console.error("[BotSailor Webhook] Failed to record malformed JSON activity:", logErr);
    }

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
    const parsedData = parseBotSailorPayload(rawBody, searchParams, request.headers);

    // 4. Ingest lead with atomic concurrency safety and tenant authorization checks
    const result = await ingestBotSailorSubmission(parsedData, providedSecret);

    // 5. Return fast, structured JSON response
    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    const anyBody: Record<string, unknown> =
      rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
        ? (rawBody as Record<string, unknown>)
        : {};
    const errorMessage = err instanceof Error ? err.message : "Internal processing error.";
    const errMeta = getIngestionErrorMeta(err);

    // PR 2.1 Requirement 3: Safe diagnostics without customer answers, secrets, or PII
    const sourceType =
      errMeta.sourceType ||
      extractExplicitSource(anyBody as BotSailorInboundPayload, anyBody, searchParams, request.headers) ||
      "unknown";
    const diagnosticKeys = errMeta.diagnosticKeys || extractDiagnosticKeys(anyBody);

    const topKeysStr =
      diagnosticKeys.topLevel && diagnosticKeys.topLevel.length > 0
        ? diagnosticKeys.topLevel.join(", ")
        : "none";
    const nestedParts: string[] = [];
    if (diagnosticKeys.nested) {
      for (const [k, keys] of Object.entries(diagnosticKeys.nested)) {
        if (Array.isArray(keys) && keys.length > 0) {
          nestedParts.push(`${k}=[${keys.join(", ")}]`);
        }
      }
    }
    const nestedStr = nestedParts.length > 0 ? `; nested: ${nestedParts.join("; ")}` : "";

    console.error(
      `[BotSailor Webhook] Ingestion error [source=${sourceType}]: ${errorMessage} (keys: [${topKeysStr}]${nestedStr})`
    );

    const isForbidden =
      errorMessage.includes("Forbidden") ||
      errorMessage.includes("not authorized to submit") ||
      errMeta.statusCode === 403;

    const isClientError =
      errMeta.statusCode === 400 ||
      errorMessage.includes("Missing required field") ||
      errorMessage.includes("Invalid international phone") ||
      errorMessage.includes("Invalid request body") ||
      errorMessage.includes("not found") ||
      errorMessage.includes("Invalid gym identifier");

    const status = isForbidden ? 403 : isClientError ? 400 : 500;

    try {
      await recordBotSailorFailedActivity({
        errorSummary: errorMessage,
        sourceType,
        diagnosticKeys,
      });
    } catch (logErr) {
      console.error("[BotSailor Webhook] Failed to record failed activity:", logErr);
    }

    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status }
    );
  }
}
