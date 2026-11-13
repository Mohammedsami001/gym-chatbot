import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/runtime/auth";
import { listWebhookEventsForGym } from "@/service/webhooks/recovery";
import type { WebhookEventLifecycleStatus, WebhookProviderType } from "@/types";

const ALLOWED_STATUSES = new Set<WebhookEventLifecycleStatus>([
  "RECEIVED",
  "PROCESSING",
  "SUCCESS",
  "FAILED",
]);
const ALLOWED_PROVIDERS = new Set<WebhookProviderType>(["BOTSAILOR", "META_CLOUD"]);

/**
 * GET /api/admin/webhooks/events
 * Tenant-scoped, authenticated webhook event inspection endpoint (PR5 backend foundation for PR7).
 */
export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(request);
  if (!auth || !auth.gym) {
    return NextResponse.json(
      { success: false, error: "Unauthorized: Dashboard authentication required." },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawStatus = searchParams.get("status")?.toUpperCase() as WebhookEventLifecycleStatus | undefined;
  const rawProvider = searchParams.get("provider")?.toUpperCase() as WebhookProviderType | undefined;
  const rawRetryable = searchParams.get("retryable");
  const rawLimit = Number(searchParams.get("limit") || "50");

  const status = rawStatus && ALLOWED_STATUSES.has(rawStatus) ? rawStatus : undefined;
  const provider = rawProvider && ALLOWED_PROVIDERS.has(rawProvider) ? rawProvider : undefined;
  const isRetryable =
    rawRetryable === "true" ? true : rawRetryable === "false" ? false : undefined;
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(rawLimit, 100)) : 50;

  const events = await listWebhookEventsForGym({
    gymId: auth.gym.id,
    status,
    provider,
    isRetryable,
    limit,
  });

  return NextResponse.json(
    {
      success: true,
      events,
    },
    { status: 200 }
  );
}
