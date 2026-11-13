import "@/runtime/cache";
import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/runtime/auth";
import {
  getWebhookEventDetailForGym,
  retryWebhookEventForGym,
} from "@/service/webhooks/recovery";

/**
 * POST /api/admin/webhooks/events/[eventId]/retry
 * Authenticated, tenant-isolated manual recovery endpoint for eligible failed webhook events.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  const auth = await requireApiAuth(request);
  if (!auth || !auth.gym) {
    return NextResponse.json(
      { success: false, error: "Unauthorized: Dashboard authentication required." },
      { status: 401 }
    );
  }

  const { eventId } = await context.params;
  const existing = await getWebhookEventDetailForGym({
    gymId: auth.gym.id,
    eventId,
  });

  if (!existing) {
    return NextResponse.json(
      { success: false, error: "Webhook event not found in this gym workspace." },
      { status: 404 }
    );
  }

  const result = await retryWebhookEventForGym({
    gymId: auth.gym.id,
    eventId,
    triggeredByAccountId: auth.account?.id ?? null,
  });

  if (result.conflict) {
    return NextResponse.json(result, { status: 409 });
  }
  if (!result.retried) {
    return NextResponse.json(result, { status: 400 });
  }
  if (!result.success) {
    return NextResponse.json(result, { status: 502 });
  }

  return NextResponse.json(result, { status: 200 });
}
