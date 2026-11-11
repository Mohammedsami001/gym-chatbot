import "@/runtime/cache";
import { NextRequest, NextResponse } from "next/server";
import { verifyCronBearerToken } from "@/runtime/auth/cron";
import { abandonInactiveSessions } from "@/service/sessions/abandonment";
import { invalidateGymCache } from "@/lib/gym-data";

async function handleAbandonSessionsRequest(request: NextRequest) {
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
    const result = await abandonInactiveSessions();

    for (const gymId of result.affectedGymIds) {
      invalidateGymCache(gymId);
    }

    return NextResponse.json(
      {
        success: true,
        cutoffAt: result.cutoffAt,
        evaluatedCount: result.evaluatedCount,
        abandonedCount: result.abandonedCount,
        skippedCount: result.skippedCount,
        affectedGymCount: result.affectedGymIds.length,
      },
      { status: 200 }
    );
  } catch (err: unknown) {
    console.error("[Cron] Failed to sweep inactive enquiry sessions:", err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to run session abandonment job.",
      },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  return handleAbandonSessionsRequest(request);
}

export async function POST(request: NextRequest) {
  return handleAbandonSessionsRequest(request);
}

