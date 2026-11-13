import "@/runtime/cache";
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  findBotSailorIntegrationByTokenHash,
  touchBotSailorLastWebhook,
} from "@/repo/botsailor-repo";
import {
  BotSailorIngestionError,
  validateBotSailorSecret,
  parseBotSailorPayload,
  ingestBotSailorSubmission,
  recordBotSailorFailedActivity,
  resolveGym,
  extractExplicitSource,
  extractDiagnosticKeys,
} from "@/lib/botsailor/service";
import type { BotSailorInboundPayload, BotSailorSource } from "@/lib/botsailor/types";
import {
  MAX_WEBHOOK_BODY_BYTES,
  readBoundedUtf8Body,
} from "@/runtime/http/read-bounded-body";
import {
  beginWebhookEventProcessing,
  markWebhookEventFailed,
  markWebhookEventSuccess,
  recordImmediateFailedWebhookEvent,
} from "@/service/webhooks/lifecycle";
import {
  extractDeliveryHeaderNonce,
  sanitizeErrorMessage,
} from "@/service/webhooks/fingerprint";
import { classifyWebhookFailure } from "@/config/webhook";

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
      sourceType:
        typeof candidate.sourceType === "string"
          ? (candidate.sourceType as BotSailorSource)
          : undefined,
      diagnosticKeys:
        candidate.diagnosticKeys && typeof candidate.diagnosticKeys === "object"
          ? (candidate.diagnosticKeys as ErrorWithIngestionMeta["diagnosticKeys"])
          : undefined,
      statusCode: typeof candidate.statusCode === "number" ? candidate.statusCode : undefined,
    };
  }
  return {};
}

function extractProvidedSecret(request: NextRequest, searchParams: URLSearchParams): string | null {
  const headerSecret =
    request.headers.get("x-botsailor-secret") || request.headers.get("x-webhook-secret");
  if (headerSecret) return headerSecret;

  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }

  const querySecret = searchParams.get("secret") || searchParams.get("token");
  if (querySecret) return querySecret;

  return null;
}

function sanitizeSafeQueryParams(searchParams: URLSearchParams): Record<string, string> {
  const safe: Record<string, string> = {};
  for (const [key, val] of searchParams.entries()) {
    const lower = key.toLowerCase();
    if (lower === "secret" || lower === "token" || lower.includes("password")) {
      continue;
    }
    safe[key] = val;
  }
  return safe;
}

function extractBodyGymIdentifier(anyBody: Record<string, unknown>): string | null {
  const candidate =
    anyBody.gym_slug || anyBody.gymSlug || anyBody.gym_id || anyBody.gymId || anyBody.gym || null;
  return typeof candidate === "string" && candidate.trim() ? candidate.trim() : null;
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
 * Authenticated, size-bounded, idempotent BotSailor webhook endpoint with persistent lifecycle & recovery.
 */
export async function POST(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const requestedGym =
    searchParams.get("gym") || searchParams.get("gym_slug") || searchParams.get("gym_id");

  const providedSecret = extractProvidedSecret(request, searchParams);
  let isAuthorized = validateBotSailorSecret(providedSecret, requestedGym);
  let verifiedGymIdFromToken: string | undefined;

  // If not authorized via environment secret, check database BotSailorIntegration by token
  if (!isAuthorized && providedSecret) {
    const tokenHash = crypto.createHash("sha256").update(providedSecret.trim()).digest("hex");
    const integration = await findBotSailorIntegrationByTokenHash(tokenHash);
    if (integration && integration.gym.status === "ACTIVE") {
      isAuthorized = true;
      verifiedGymIdFromToken = integration.gym.id;
      // Record last webhook timestamp asynchronously
      touchBotSailorLastWebhook(integration.id).catch(() => {});
    }
  }

  if (!isAuthorized) {
    return NextResponse.json(
      {
        success: false,
        error: "Unauthorized: Invalid or missing webhook secret.",
      },
      { status: 401 }
    );
  }

  const bodyRead = await readBoundedUtf8Body(request, MAX_WEBHOOK_BODY_BYTES);
  if (!bodyRead.ok) {
    await recordImmediateFailedWebhookEvent({
      gymId: null,
      provider: "BOTSAILOR",
      sourceType: "unknown",
      eventType: "PAYLOAD_TOO_LARGE",
      error: new Error(bodyRead.error),
      failureCategory: "VALIDATION",
    });
    return NextResponse.json(
      { success: false, error: bodyRead.error },
      { status: bodyRead.status }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(bodyRead.rawText);
  } catch {
    await recordBotSailorFailedActivity({
      errorSummary: "Malformed or non-JSON body received from BotSailor.",
    });
    await recordImmediateFailedWebhookEvent({
      gymId: null,
      provider: "BOTSAILOR",
      sourceType: "unknown",
      eventType: "MALFORMED_JSON",
      error: new Error("Malformed or non-JSON body received from BotSailor."),
      failureCategory: "VALIDATION",
    });

    return NextResponse.json(
      {
        success: false,
        error: "Bad Request: Malformed JSON body in submission.",
      },
      { status: 400 }
    );
  }

  const anyBody: Record<string, unknown> =
    rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : {};
  const bodyGym = extractBodyGymIdentifier(anyBody);

  // Reject conflicting tenant identifiers between URL query param and unverified body payload
  if (requestedGym && bodyGym && requestedGym.trim().toLowerCase() !== bodyGym.toLowerCase()) {
    const mismatchMsg =
      "Forbidden: Conflicting gym identifiers between webhook query parameter and payload body.";
    const diag = extractDiagnosticKeys(anyBody);
    await recordImmediateFailedWebhookEvent({
      gymId: null,
      provider: "BOTSAILOR",
      sourceType: extractExplicitSource(anyBody as BotSailorInboundPayload, anyBody, searchParams, request.headers) || "unknown",
      eventType: "GYM_MISMATCH",
      error: new Error(mismatchMsg),
      failureCategory: "AUTH",
      diagnosticKeys: diag,
    });
    await recordBotSailorFailedActivity({
      errorSummary: mismatchMsg,
      diagnosticKeys: diag,
    });
    return NextResponse.json({ success: false, error: mismatchMsg }, { status: 403 });
  }

  let activeEventId: string | null = null;
  let activeAttemptCount = 1;
  let resolvedGymId: string | null = null;

  if (requestedGym || verifiedGymIdFromToken) {
    try {
      const preGym = await resolveGym(requestedGym, providedSecret, {
        verifiedGymId: verifiedGymIdFromToken,
      });
      resolvedGymId = preGym.id;
    } catch {
      // Let standard ingestion error flow classify invalid or forbidden gym identifiers cleanly
    }
  }

  try {
    const parsedData = parseBotSailorPayload(rawBody, searchParams, request.headers);

    const gym = await resolveGym(parsedData.targetGymIdentifier, providedSecret, {
      verifiedGymId: verifiedGymIdFromToken,
    });
    resolvedGymId = gym.id;

    const diagKeys = extractDiagnosticKeys(anyBody);
    const headerNonce = extractDeliveryHeaderNonce(request.headers);
    const headerSource =
      request.headers.get("x-botsailor-source") || request.headers.get("x-source") || null;

    const lockResult = await beginWebhookEventProcessing({
      gymId: gym.id,
      provider: "BOTSAILOR",
      sourceType: parsedData.sourceType,
      eventType: parsedData.eventType,
      providerEventId: parsedData.eventId,
      phoneE164: parsedData.phoneE164,
      conversationId: parsedData.conversationId,
      subscriberId: parsedData.subscriberId,
      eventTimestamp: parsedData.eventTimestamp,
      deliveryHeaderNonce: headerNonce,
      isRepeatableWithoutDiscriminator:
        parsedData.eventType === "INCOMING_MESSAGE" || parsedData.eventType === "BUTTON_CLICK",
      semanticPayload: {
        messageText: parsedData.messageText,
        buttonTitle: parsedData.buttonTitle,
        buttonPayload: parsedData.buttonPayload,
        isMenuSelection: parsedData.isMenuSelection,
        menuTitle: parsedData.menuTitle,
        submittedAnswers: parsedData.submittedAnswers,
        trialBooking: parsedData.trialBooking,
      },
      diagnosticKeys: diagKeys,
      replayPayload: {
        kind: "botsailor_webhook_v1",
        gymId: gym.id,
        queryParams: sanitizeSafeQueryParams(searchParams),
        headerSource,
        rawBody: parsedData.rawPayload,
      },
    });

    if (lockResult.decision === "DUPLICATE_PROCESSED") {
      return NextResponse.json(
        {
          success: true,
          status: "skipped",
          action: "skipped",
          message: `Duplicate BotSailor webhook event acknowledged cleanly without reprocessing.`,
          reason: "Duplicate webhook event already processed.",
          gymId: gym.id,
          gymName: gym.name,
          customerPhone: parsedData.phoneE164,
          answersCount: 0,
          eventType: parsedData.eventType,
          sourceType: parsedData.sourceType,
          webhookEventId: lockResult.event.id,
        },
        { status: 200 }
      );
    }

    if (lockResult.decision === "DUPLICATE_IN_FLIGHT") {
      return NextResponse.json(
        {
          success: true,
          status: "skipped",
          action: "skipped",
          message: "Concurrent duplicate BotSailor webhook delivery ignored while processing.",
          reason: "Duplicate webhook event is currently in-flight.",
          gymId: gym.id,
          gymName: gym.name,
          customerPhone: parsedData.phoneE164,
          answersCount: 0,
          eventType: parsedData.eventType,
          sourceType: parsedData.sourceType,
        },
        { status: 200 }
      );
    }

    if (lockResult.decision === "DUPLICATE_NON_RETRYABLE_FAILURE") {
      return NextResponse.json(
        {
          success: false,
          error:
            lockResult.event.errorMessage ||
            "Webhook event previously failed permanently and cannot be retried.",
          webhookEventId: lockResult.event.id,
        },
        { status: 400 }
      );
    }

    activeEventId = lockResult.event.id;
    activeAttemptCount = lockResult.event.attemptCount;

    const result = await ingestBotSailorSubmission(parsedData, providedSecret, {
      verifiedGymId: gym.id,
    });

    await markWebhookEventSuccess({
      eventId: activeEventId,
      customerId: result.customerId,
      leadId: result.leadId,
      sessionId: result.sessionId,
      phoneE164: result.customerPhone,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    const rawErrorMessage = err instanceof Error ? err.message : "Internal processing error.";
    const safeErrorMessage = sanitizeErrorMessage(rawErrorMessage);
    const errMeta = getIngestionErrorMeta(err);

    const sourceType =
      errMeta.sourceType ||
      extractExplicitSource(
        anyBody as BotSailorInboundPayload,
        anyBody,
        searchParams,
        request.headers
      ) ||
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
      `[BotSailor Webhook] Ingestion error [source=${sourceType}]: ${safeErrorMessage} (keys: [${topKeysStr}]${nestedStr})`
    );

    const isForbidden =
      rawErrorMessage.includes("Forbidden") ||
      rawErrorMessage.includes("not authorized to submit") ||
      errMeta.statusCode === 403;

    const isClientError =
      errMeta.statusCode === 400 ||
      rawErrorMessage.includes("Missing required field") ||
      rawErrorMessage.includes("Invalid international phone") ||
      rawErrorMessage.includes("Invalid request body") ||
      rawErrorMessage.includes("not found") ||
      rawErrorMessage.includes("Invalid gym identifier");

    const status = isForbidden ? 403 : isClientError ? 400 : 500;

    if (activeEventId) {
      await markWebhookEventFailed({
        eventId: activeEventId,
        attemptCount: activeAttemptCount,
        error: err,
        diagnosticKeys,
      });
    } else {
      const preClassification = classifyWebhookFailure(err);
      await recordImmediateFailedWebhookEvent({
        gymId: resolvedGymId,
        provider: "BOTSAILOR",
        sourceType,
        eventType: isForbidden
          ? "AUTHORIZATION_ERROR"
          : isClientError
            ? "VALIDATION_ERROR"
            : "INGESTION_ERROR",
        error: err,
        failureCategory: isForbidden
          ? "AUTH"
          : isClientError
            ? "VALIDATION"
            : preClassification.category === "TRANSIENT"
              ? "PERMANENT"
              : preClassification.category === "AUTH"
                ? "AUTH"
                : "PERMANENT",
        diagnosticKeys,
        rawSemanticSeed: diagnosticKeys,
      });
    }

    await recordBotSailorFailedActivity({
      gymId: resolvedGymId ?? undefined,
      errorSummary: safeErrorMessage,
      sourceType,
      diagnosticKeys,
    });

    return NextResponse.json(
      {
        success: false,
        error: safeErrorMessage,
      },
      { status }
    );
  }
}
