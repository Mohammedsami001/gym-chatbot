# ADR-0008: Persistent Webhook Idempotency, Bounded Retries & Staff Recovery

* **Status:** Accepted
* **Date:** 2026-11-11
* **Related Implementation:** [`prisma/schema.prisma`](../../../prisma/schema.prisma), [`src/config/webhook.ts`](../../../src/config/webhook.ts), [`src/repo/webhook-repo.ts`](../../../src/repo/webhook-repo.ts), [`src/service/webhooks/`](../../../src/service/webhooks/lifecycle.ts), [`src/lib/conversation/idempotency.ts`](../../../src/lib/conversation/idempotency.ts), [`src/app/api/cron/retry-webhooks/route.ts`](../../../src/app/api/cron/retry-webhooks/route.ts), [`src/app/api/admin/webhooks/events/route.ts`](../../../src/app/api/admin/webhooks/events/route.ts)

## Context & Problem
Before PR5:
- BotSailor webhooks had only activity-metadata `eventId` checks without an atomic claim lock, leaving simultaneous webhook deliveries race-prone and missing deduplication when no `event_id` was supplied.
- Meta `InboundWhatsAppMessage` had a pre-check + separate create/update pattern vulnerable to `P2002` concurrency races and stuck `FAILED` / stale `PROCESSING` rows, while `value.statuses` delivery/read callbacks lacked persistent deduplication.
- Transient DB/network or Meta outbound errors failed silently or returned 500 without durable replay envelopes, backoff schedules, or tenant-scoped administrative recovery.

## Decision
1. **Persistent `WebhookEvent` + `WebhookRecoveryAttempt` Lifecycle (`RECEIVED -> PROCESSING -> SUCCESS | FAILED`):**
   - Persist webhook attempts with `tenantScopeKey` (`gymId ?? "__unresolved__"`) so PostgreSQL uniqueness constraints apply uniformly to both tenant-resolved and unresolved failures.
   - Prioritize provider event IDs (`pid:<id>`) and deterministic canonical SHA-256 semantic fingerprints (`fp:<hash>`) scoped by `[tenantScopeKey, provider, dedupeKey]`.
   - Enforce an atomic partial unique in-flight lock (`WebhookEvent_inflight_lock_key` on `[tenantScopeKey, provider, eventType, fingerprint] WHERE status = 'PROCESSING'`) while intentionally allowing sequential timestamp-less repeatable customer messages and button clicks (`dedupeKey = null`) to execute normally.
2. **Classified Bounded Retries with Jitter:**
   - [`classifyWebhookFailure`](../../../src/config/webhook.ts) separates retryable `TRANSIENT` errors (Prisma/Postgres/network connectivity or deadlocks, 429/5xx upstream timeouts) from permanent `AUTH`, `VALIDATION`, and `PERMANENT` failures.
   - Transient failures schedule bounded exponential backoff with 0-20% positive jitter (`1m`, `2m`, `4m`, `8m`, capped at `30m`, up to `MAX_WEBHOOK_RETRY_ATTEMPTS = 5`) processed atomically by [`processDueWebhookRetries`](../../../src/service/webhooks/retry.ts) via Hobby-compatible Vercel Cron (`0 3 * * *` -> `/api/cron/retry-webhooks`).
3. **Redacted Storage & Authenticated Staff Recovery (PR7 Foundation):**
   - Recursively scrub secrets/tokens/cookies via [`sanitizeWebhookPayloadForStorage`](../../../src/service/webhooks/fingerprint.ts), redact error strings, mask customer phone numbers (`maskPhoneForDisplay`), and expose tenant-isolated inspection and atomic manual retry endpoints (`GET /api/admin/webhooks/events`, `POST /api/admin/webhooks/events/[eventId]/retry`, backed by [`src/service/webhooks/recovery.ts`](../../../src/service/webhooks/recovery.ts)).
   - **PR7 UI Exposure Plan**: PR7 will add a `/settings` recovery panel (plus colocated Server Actions guarded by `requireActionAuth()`) consuming [`listWebhookEventsForGym`](../../../src/service/webhooks/recovery.ts), `getWebhookEventDetailForGym`, and `retryWebhookEventForGym`.

## Consequences
* **Positive:** Concurrent duplicate webhooks coalesce cleanly without inflating `EnquirySession.lastCustomerActivityAt`, transient failures become durably recoverable without losing PII hygiene, and simultaneous auto/manual retries are prevented by compare-and-swap locks (`WebhookRecoveryAttempt`).
* **Tradeoffs:** Vercel Hobby allows one scheduled retry cron run per day (`0 3 * * *`), so sub-day automatic retries run primarily on the daily schedule or immediately when staff trigger manual recovery.
