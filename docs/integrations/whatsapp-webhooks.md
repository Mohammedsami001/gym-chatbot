# Meta WhatsApp Cloud API Integration

GymFlow provides native Meta WhatsApp Business Cloud API support (Graph API **`v22.0`**) via `/api/webhook/whatsapp` ([`route.ts`](../../src/app/api/webhook/whatsapp/route.ts)), [`src/lib/whatsapp/`](../../src/lib/whatsapp/), and [`src/lib/conversation/`](../../src/lib/conversation/).

## Webhook Endpoints

### Verification Handshake (`GET /api/webhook/whatsapp`)
- Expects Meta query params: `hub.mode=subscribe`, `hub.verify_token`, `hub.challenge`.
- Matches `hub.verify_token` against `WHATSAPP_VERIFY_TOKEN` (`src/lib/whatsapp/config.ts`). Returns raw plain-text `hub.challenge` (`200`), `403` on mismatch, `400` on missing params.

### Event Receiver (`POST /api/webhook/whatsapp`)
- Enforces `MAX_BODY_BYTES = 512 * 1024` (512 KB) via header and raw string length (`413 Payload Too Large`).
- Verifies `X-Hub-Signature-256` (`sha256=<hex>`) HMAC-SHA256 against unmodified raw body using `WHATSAPP_APP_SECRET` + `crypto.timingSafeEqual` (`401 Unauthorized` on failure).
- Ignores non-`whatsapp_business_account` objects cleanly (`200 { status: "ignored" }`).

## Tenant Resolution & Prerequisites
Inbound messages resolve their gym exclusively through `WhatsAppIntegration.phoneNumberId` where `isActive === true` and `gym.status === "ACTIVE"`. Unregistered or disabled integrations are safely ignored with `200 OK`.

## Conversation Engine, Outbox & Webhook Reliability Guarantees
- **Cross-Provider `WebhookEvent` Lifecycle ([`src/service/webhooks/lifecycle.ts`](../../src/service/webhooks/lifecycle.ts))**: Tracks every BotSailor and Meta (`value.messages` and `value.statuses`) webhook through `RECEIVED` $\to$ `PROCESSING` $\to$ `SUCCESS` | `FAILED` with streaming UTF-8 body bounds (`MAX_WEBHOOK_BODY_BYTES = 524,288` in [`read-bounded-body.ts`](../../src/runtime/http/read-bounded-body.ts)), secret redaction (`sanitizeWebhookPayloadForStorage`), and phone masking (`maskPhoneForDisplay`).
- **Two-Layer Duplicate & Concurrency Protection**:
  - `WebhookEvent` enforces unique `[tenantScopeKey, provider, dedupeKey]` (provider ID `pid:...` or canonical SHA-256 semantic `fp:...`) plus a partial unique `PROCESSING` lock (`WebhookEvent_inflight_lock_key`) so sequential repeatable interactions remain preserved while simultaneous duplicates are rejected (`409 Conflict` / skipped) without advancing `lastCustomerActivityAt`.
  - Meta [`conversation/idempotency.ts`](../../src/lib/conversation/idempotency.ts) acquires `InboundWhatsAppMessage` keyed uniquely by `[integrationId, providerMessageId]` (`RECEIVED` $\to$ `PROCESSING` $\to$ `PROCESSED` | `FAILED`) with `P2002` concurrency retry and atomic stale-lock/failed-event reclaim (`lockedAt`, `attemptCount`).
- **Classified Retries & Staff Recovery (PR7 Backend Foundation)**: Transient failures (DB connection/deadlock/timeout codes or upstream 429/5xx indicated via `TransientWebhookError`) schedule bounded exponential backoff with jitter (`MAX_WEBHOOK_RETRY_ATTEMPTS = 5`, `1m` $\to$ `2m` $\to$ `4m` $\to$ `8m`, capped at `30m`) processed via `/api/cron/retry-webhooks`. Staff inspection and manual retry run through tenant-scoped endpoints (`GET /api/admin/webhooks/events`, `POST /api/admin/webhooks/events/[eventId]/retry`) backed by [`src/service/webhooks/recovery.ts`](../../src/service/webhooks/recovery.ts) and audited in `WebhookRecoveryAttempt` (PR7 will connect these services to the `/settings` UI).
- **State Machine (`conversation/engine.ts`, `question-flow.ts`, `intent-handler.ts`)**:
  - Enforces exact 24-hour customer inactivity expiry inline before routing greetings, questionnaire answers, menu selections, or trial bookings across isolated `EnquirySession` rows.
  - Handles global commands (`BACK`, `STARTOVER`, `DELETE`, `PLANS`, `JOIN`, `TRIAL`).
  - Evaluates published `QuestionnaireVersion` questions sequentially with conditional visibility (`conditionalRule`).
  - Scores active `MembershipPlan`s deterministically (`recommendations.ts`) and books trials (`trial-service.ts`).
- **Transactional Outbox (`whatsapp/outbound.ts`)**: Persists `OutboundWhatsAppMessage` (`PENDING`) before calling Graph API `/{apiVersion}/{phoneNumberId}/messages` (`SENT` / `FAILED`).
- **Monotonic Delivery Receipts**: Delivery callbacks update `OutboundWhatsAppMessage` using strict rank ordering (`PENDING`/`FAILED` < `SENT` < `DELIVERED` < `READ`).

## Related Scripts
- `scripts/test-pr5-webhook-reliability.ts`
- `scripts/test-whatsapp-integration.ts`
- `scripts/test-conversation-engine.ts`
- `scripts/test-phase6-customer-journeys.ts`
