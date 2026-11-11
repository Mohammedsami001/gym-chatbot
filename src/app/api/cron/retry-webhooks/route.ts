import "@/runtime/cache";
import { NextRequest, NextResponse } from "next/server";
import { verifyCronBearerToken } from "@/runtime/auth/cron";
import { processDueWebhookRetries } from "@/service/webhooks/retry";
import { invalidateGymCache } from "@/lib/gym-data";
import { sanitizeErrorMessage } from "@/service/webhooks/fingerprint";

async function handleRetryWebhooksRequest(request: NextRequest) {
  const auth = verifyCronBearerToken(request);
  if (!auth.authorized) {
    return NextResponse.json(
      {
        success: false,
        error: auth.reason || "Unauthorized cron request.",
      },
      { status: auth.statusCode }
    );
  }

  try {
    const result = await processDueWebhookRetries();

    for (const gymId of result.affectedGymIds) {
      invalidateGymCache(gymId);
    }

    return NextResponse.json(
      {
        success: true,
        evaluatedCount: result.evaluatedCount,
        succeededCount: result.succeededCount,
        rescheduledCount: result.rescheduledCount,
        exhaustedCount: result.exhaustedCount,
        skippedConcurrentCount: result.skippedConcurrentCount,
        affectedGymCount: result.affectedGymIds.length,
      },
      { status: 200 }
    );
  } catch (err: unknown) {
    const safeMsg = sanitizeErrorMessage(err instanceof Error ? err.message : String(err));
    console.error("[Cron] Failed to process due webhook retries:", safeMsg);
    return NextResponse.json(
      {
        success: false,
        error: safeMsg,
      },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  return handleRetryWebhooksRequest(request);
}

export async function POST(request: NextRequest) {
  return handleRetryWebhooksRequest(request);
}

