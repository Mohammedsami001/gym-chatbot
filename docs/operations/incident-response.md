# Incident Response Runbook

## 1. BotSailor Webhook Returning 401 / 403 / 500
- **Symptoms**: Leads not appearing on `/clients`; `BOTSAILOR_WEBHOOK_FAILED` events logged in `ActivityEvent` (`/settings` integration feed or `/leads/[leadId]` timeline).
- **Diagnosis**:
  1. Check `401`: Confirm BotSailor outbound webhook header (`X-BotSailor-Secret` / `Authorization: Bearer`) or query `?secret=` matches `BOTSAILOR_WEBHOOK_SECRET` (or `BOTSAILOR_WEBHOOK_SECRET_<SLUG>`) in Vercel Preview/Production environment variables.
  2. Check `403`: Confirm target `?gym=<slug>` is listed in `BOTSAILOR_AUTHORIZED_GYMS` or matches `DEFAULT_GYM_SLUG`.
  3. Check `BOTSAILOR_UNKNOWN_EVENT`: Review sanitized `rawKeys` in event metadata to determine why `resolveBotSailorClassification()` could not classify source/event. Do **not** log customer PII in production fixes.
- **Verification**: Send a synthetic test webhook against a local/test instance using `TEST_DATABASE_URL` (`+91987650xxxx`).

## 2. Meta Cloud API Signature Failures or Missing Messages
- **Symptoms**: Meta webhooks returning `401` or `403`, or outbound replies stuck in `FAILED`.
- **Diagnosis**:
  1. `GET` challenge `403`: Verify `WHATSAPP_VERIFY_TOKEN` matches Meta Developer Portal.
  2. `POST` `401`: Verify `WHATSAPP_APP_SECRET` matches Meta App Secret and webhook receives unmodified raw bytes.
  3. Events ignored (`200` but no lead created): Confirm `WhatsAppIntegration` exists in DB matching Meta's `phoneNumberId` with `isActive = true` and `Gym.status = "ACTIVE"`.
  4. Outbound `FAILED`: Inspect `OutboundWhatsAppMessage.errorMessage` and confirm valid `encryptedToken` (or `WHATSAPP_SYSTEM_ACCESS_TOKEN`) plus `WHATSAPP_TOKEN_ENCRYPTION_KEY`.

## 3. Compromised Dashboard Account or Session Secret
1. Immediately rotate compromised `BOTSAILOR_WEBHOOK_SECRET`, `WHATSAPP_APP_SECRET`, or password via `scripts/provision-gym-login.ts`.
2. Invalidate all active dashboard sessions for an affected gym using `invalidateAllGymSessions(gymId)` (`src/lib/auth/session.ts`) or deleting matching `DashboardSession` rows cleanly scoped by `gymId`.
3. Never delete production `Customer` / `Lead` / `AnswerHistory` rows manually unless executing an explicit tenant deletion request.

## 4. Database Lockout / Transaction Retries
- `ingestBotSailorSubmission()` runs up to `3` conflict retries on unique-key races. Persistent transaction errors under burst traffic require checking Neon compute limits and Prisma connection pooling (`DATABASE_URL` `-pooler` vs `DIRECT_URL`).

## 5. Failed Webhook Recovery & Retry Exhaustion (`WebhookEvent`)
- **Symptoms**: Customers report missed replies or failed BotSailor/Meta bookings after transient PostgreSQL/network or upstream Meta Graph API (`429`/`5xx`) outages.
- **Inspecting Failures Safely**:
  - Staff can list failed events (with masked phone numbers, redacted error messages, attempt counts, and `WebhookRecoveryAttempt` audit logs) via authenticated `GET /api/admin/webhooks/events?status=FAILED` or [`listWebhookEventsForGym`](../../src/service/webhooks/recovery.ts) (Settings UI recovery panel + Server Actions planned in PR7 under `/settings`).
  - Automatic retries skip `VALIDATION`, `AUTH`, and `PERMANENT` failures to avoid infinite retry loops and only retry `TRANSIENT` events up to `MAX_WEBHOOK_RETRY_ATTEMPTS = 5` via Vercel Cron (`0 3 * * *` -> `/api/cron/retry-webhooks`).
- **Manual Staff Replay**: Once underlying outages are resolved, trigger `POST /api/admin/webhooks/events/<eventId>/retry` (or `retryWebhookEventForGym` from PR7 Server Actions) as an authenticated staff account for that gym. Compare-and-swap locking (`WebhookEvent_inflight_lock_key`) guarantees concurrent manual/cron retries cannot double-execute, and all attempts append a `WebhookRecoveryAttempt` + `ActivityEvent` audit record.
