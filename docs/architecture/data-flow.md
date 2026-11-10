# System Data Flows

## 1. Dashboard Authentication & Request Flow
1. Browser requests any protected route (`/`, `/clients`, `/leads/[leadId]`, `/trials`, `/plans`, `/chatbot-setup`, `/preview`, `/settings`).
2. `src/proxy.ts` verifies the presence of the `gymflow_session` cookie (allowing `/login` and `/api/webhook/*` through cleanly).
3. Inside `<Suspense>` dynamic Server Components (`await connection()`), `requirePageAuth()` (`src/runtime/auth/guards.ts`) reads the cookie via `src/runtime/auth/cookies.ts`, hashes the raw token (SHA-256), verifies `DashboardSession` in PostgreSQL (`expiresAt > now` and `gym.status === "ACTIVE"`), and redirects to `/login?callbackUrl=...` if invalid.
4. Every Server Action calls `requireActionAuth()` first, deriving `gym.id` exclusively from the DB session rather than client parameters.

## 2. BotSailor Webhook Ingestion Flow (`POST /api/webhook/botsailor`)

```mermaid
flowchart TD
    Req["POST /api/webhook/botsailor\n(<= 512 KB ceiling)"] --> Auth{"validateBotSailorSecret()\nHeader / Bearer / Query"}
    Auth -- Invalid --> R401["HTTP 401 Unauthorized"]
    Auth -- Valid --> Parse["parseBotSailorPayload()\nClassify source, extract phone & answers"]
    Parse --> Qual{"isLeadSubmission()\nValid E.164 Phone?"}
    Qual -- Missing/Invalid Phone --> Skip["Log BOTSAILOR_WEBHOOK_SKIPPED"]
    Qual -- Valid --> Tx["prisma.$transaction (up to 3 conflict retries)"]
    Tx --> Cust["Upsert Customer [gymId, phoneE164]\n(Verified answers > incoming > fallback)"]
    Cust --> Lead["Upsert Lead (Intent Priority & Status)"]
    Lead --> Sess["Reuse ACTIVE/COMPLETED session or create new"]
    Sess --> Answers["Persist AnswerHistory (with isCurrent revisions)"]
    Answers --> Trial["Persist TrialRequest ONLY if explicit trial key/flag OR incoming date + unconsumed trial intent"]
    Trial --> Act["Record ActivityEvent (with 15s #Button Reply# echo dedup)"]
    Act --> Cache["invalidateGymCache(gymId)"]
```

Key integrity protections enforced in `src/service/botsailor/` & `src/lib/botsailor/activity-matcher.ts`:
- Cached `subscriber.custom_fields` never populate `AnswerHistory` or overwrite verified submitted names/demographics.
- Genuine conversational answers update active sessions and override imported fallback demographics (`src/service/leads/profile-resolver.ts`), while completed form submissions remain protected from casual chat follow-ups.
- Trial bookings require an explicit date and unconsumed trial intent (`src/service/botsailor/payload-trial.ts` + `ingestion-persistence.ts`); past booking events consume prior intent so follow-up date messages never silently reschedule existing pending trials.

## 3. Meta WhatsApp Cloud API Flow (`POST /api/webhook/whatsapp`)

![GymFlow WhatsApp Interaction Flow](../diagrams/whatsapp-flow.svg)

1. Verify `content-length` and exact raw body bytes (`<= 512 KB`), then validate `X-Hub-Signature-256` HMAC-SHA256 using `crypto.timingSafeEqual`.
2. Route delivery status callbacks (`sent`, `delivered`, `read`, `failed`) to `updateOutboundMessageStatus()`, enforcing monotonic status priority (`PENDING/FAILED < SENT < DELIVERED < READ`).
3. For inbound messages, resolve active `WhatsAppIntegration` by `phone_number_id`, normalize phone E.164, lock `InboundWhatsAppMessage` by `[integrationId, providerMessageId]` (`idempotency.ts`), run `processInboundMessage()` (`engine.ts`), persist `OutboundWhatsAppMessage` outbox records (`outbound.ts`), dispatch via Meta Graph API (`adapter.ts`), and invalidate tenant cache.

## 4. Read-Path Purity & Explicit Backfill
`findLeadForGym()` (`src/lib/gym-data.ts`) and `getChatbotSetupStateForGym()` (`src/lib/chatbot-config.ts`) execute pure reads without database writes on GET/RSC loads. Legacy un-synced activity timelines are reconciled explicitly out-of-band via `npx tsx scripts/backfill-activity-sync.ts [--apply]`.
