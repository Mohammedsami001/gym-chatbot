# System Data Flows

## 1. Dashboard Authentication & Request Flow
1. Browser requests any protected route (`/`, `/clients`, `/leads/[leadId]`, `/trials`, `/plans`, `/chatbot-setup`, `/preview`, `/settings`).
2. `src/proxy.ts` verifies the presence of the `gymflow_session` cookie (explicitly forwarding `/login`, `/api/webhook/*`, and `/api/cron/*`, which enforce their own server credentials).
3. Inside `<Suspense>` dynamic Server Components (`await connection()`), `requirePageAuth()` (`src/runtime/auth/guards.ts`) reads the cookie via `src/runtime/auth/cookies.ts`, hashes the raw token (SHA-256), verifies `DashboardSession` in PostgreSQL (`expiresAt > now` and `gym.status === "ACTIVE"`), and redirects to `/login?callbackUrl=...` if invalid.
4. Every Server Action calls `requireActionAuth()` first, deriving `gym.id` exclusively from the DB session rather than client parameters.

## 2. BotSailor Webhook Ingestion Flow (`POST /api/webhook/botsailor`)

```mermaid
flowchart TD
    Req["POST /api/webhook/botsailor\n(<= 512 KB UTF-8 stream)"] --> Auth{"resolveBotSailorGym()\nSecret + Slug Match"}
    Auth -- Invalid / Mismatch --> R401["HTTP 401/403 (AUTH WebhookEvent)"]
    Auth -- Valid --> Lock{"beginWebhookEventProcessing()\nProvider ID / Canonical SHA-256 Lock"}
    Lock -- Duplicate --> SkipDup["HTTP 200 skipped (no timer reset)"]
    Lock -- Concurrent PROCESSING --> Conflict["HTTP 409 Conflict"]
    Lock -- Acquired --> Parse["normalizeBotSailorWebhookPayload()\nClassify source, extract phone & answers"]
    Parse --> Qual{"isLeadSubmission()\nValid E.164 Phone & Customer Event?"}
    Qual -- Non-Customer / Missing Phone --> Skip["Log BOTSAILOR_WEBHOOK_SKIPPED (no session change)"]
    Qual -- Valid --> Tx["prisma.$transaction (with P2002 / P2034 concurrency retry)"]
    Tx --> Cust["Upsert Customer [gymId, phoneE164]\n(Verified answers > incoming > fallback)"]
    Cust --> Lead["Upsert Lead (Intent Priority & Status)"]
    Lead --> Sess["Resolve ACTIVE session (inline 24h expiry -> ABANDONED) or create fresh session"]
    Sess --> Answers["Persist AnswerHistory (with isCurrent revisions)"]
    Answers --> Trial["Persist TrialRequest ONLY if explicit trial key/flag OR incoming date + unconsumed trial intent"]
    Trial --> Act["Record ActivityEvent & markWebhookEventSuccess()"]
    Act --> Cache["invalidateGymCache(gymId)"]
```

Key integrity protections enforced in `src/service/botsailor/` & `src/lib/botsailor/activity-matcher.ts`:
- Cached `subscriber.custom_fields` never populate `AnswerHistory` or overwrite verified submitted names/demographics.
- Genuine conversational answers update active sessions and override imported fallback demographics (`src/service/leads/profile-resolver.ts`), while completed form submissions remain protected from casual chat follow-ups.
- Trial bookings require an explicit date and unconsumed trial intent (`src/service/botsailor/payload-trial.ts` + `ingestion-persistence.ts`); past booking events consume prior intent so follow-up date messages never silently reschedule existing pending trials.

## 3. Meta WhatsApp Cloud API Flow (`POST /api/webhook/whatsapp`)

![GymFlow WhatsApp Interaction Flow](../diagrams/whatsapp-flow.svg)

1. Read bounded UTF-8 body (`<= 512 KB`), verify `X-Hub-Signature-256` HMAC-SHA256 using `crypto.timingSafeEqual`, and persist malformed JSON or oversized payloads as permanent `WebhookEvent` failures.
2. Route delivery status callbacks (`sent`, `delivered`, `read`, `failed`) through `beginWebhookEventProcessing()` (`providerEventId = ${id}:${status}:${timestamp}`) to `updateOutboundMessageStatus()`, enforcing monotonic status priority (`PENDING/FAILED < SENT < DELIVERED < READ`) without modifying `lastCustomerActivityAt`.
3. For inbound messages, resolve active `WhatsAppIntegration` by `phone_number_id`, normalize phone E.164, acquire durable `WebhookEvent` + atomic `InboundWhatsAppMessage` (`idempotency.ts`, handling `P2002` and stale lock reclaim), run `processInboundMessage()` (`engine.ts`), persist `OutboundWhatsAppMessage` outbox records (`outbound.ts`), dispatch via Meta Graph API (`adapter.ts`), surface transient failures via `TransientWebhookError` for retry recovery, and invalidate tenant cache.

## 4. Scheduled Session Abandonment & Webhook Retry Recovery (`vercel.json`)
1. `GET /api/cron/abandon-sessions` (`0 2 * * *`): Validated via `verifyCronBearerToken` (`CRON_SECRET`), [`abandonInactiveSessions()`](../../src/service/sessions/abandonment.ts) batches eligible `ACTIVE` sessions where `lastCustomerActivityAt <= now - 24h`, atomically transitioning them via conditional `updateMany` to `ABANDONED` (`abandonedAt = now`) alongside inline 24h expiry inside [`resolveActiveSessionForCustomerTx()`](../../src/service/sessions/lifecycle.ts).
2. `GET/POST /api/cron/retry-webhooks` (`0 3 * * *`): Validated via `verifyCronBearerToken` (`CRON_SECRET`), [`processDueWebhookRetries()`](../../src/service/webhooks/retry.ts) claims due retryable `FAILED` `WebhookEvent` records (`TRANSIENT`, `nextRetryAt <= now`, `attemptCount < maxAttempts`) via compare-and-swap lock, replays redacted envelopes (`executeStoredWebhookEnvelope()`), records `WebhookRecoveryAttempt` (`AUTO_RETRY`), and enforces bounded exponential backoff + exhaustion (`MAX_WEBHOOK_RETRY_ATTEMPTS = 5`). Staff can inspect failed events and trigger immediate `MANUAL_STAFF_RETRY` via `/api/admin/webhooks/events` and [`src/service/webhooks/recovery.ts`](../../src/service/webhooks/recovery.ts) (dashboard `/settings` panel planned for PR7).

## 5. Read-Path Purity & Explicit Backfill
`findLeadForGym()` (`src/lib/gym-data.ts`) and `getChatbotSetupStateForGym()` (`src/lib/chatbot-config.ts`) execute pure reads without database writes on GET/RSC loads. Legacy un-synced activity timelines are reconciled explicitly out-of-band via `npx tsx scripts/backfill-activity-sync.ts [--apply]`.
