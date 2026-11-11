# BotSailor Integration

BotSailor connects WhatsApp chatbot flows to GymFlow via `POST /api/webhook/botsailor` ([`route.ts`](../../src/app/api/webhook/botsailor/route.ts)), processed by [`src/service/botsailor/`](../../src/service/botsailor/ingestion.ts) (re-exported cleanly via [`service.ts`](../../src/lib/botsailor/service.ts)) and [`activity-matcher.ts`](../../src/lib/botsailor/activity-matcher.ts). *(This specification reflects verified post-PR 3 + Stage 4 modularized behavior.)*

## Authentication & Multi-Tenant Routing
- **Secret Validation (`validateBotSailorSecret`)**: Accepts `X-BotSailor-Secret`, `X-Webhook-Secret`, `Authorization: Bearer <token>`, or `?secret=` / `?token=` query string (supported because BotSailor provides a single webhook URL field). Compared with `BOTSAILOR_WEBHOOK_SECRET` or per-gym `BOTSAILOR_WEBHOOK_SECRET_<SLUG>` using `crypto.timingSafeEqual` inside [`tenant-resolver.ts`](../../src/service/botsailor/tenant-resolver.ts).
- **Gym Resolution (`resolveGym`)**: Resolves `?gym=` / `?gym_slug=` / `body.gym_slug`, verifying allowlists (`BOTSAILOR_AUTHORIZED_GYMS` / `DEFAULT_GYM_SLUG` / `BOTSAILOR_GYM_SLUG` via [`src/config/env.ts`](../../src/config/env.ts)) or tenant-specific secrets, failing closed (`403` / `400`) on ambiguous multi-tenant setups with zero hardcoded demo slug fallbacks.

## Event Source Classification
[`resolveBotSailorClassification()`](../../src/service/botsailor/classifier.ts) resolves events cleanly across webhooks:
1. **`incoming_message` (`INCOMING_MESSAGE`)**: First-touch WhatsApp greetings or conversational replies. Never creates synthetic `AnswerHistory` rows from cached `subscriber.custom_fields`.
2. **`button_click` (`BUTTON_CLICK`)**: Interactive button or menu/list clicks. Differentiates engagement intent:
   - `"Provide Details"` / `"Skip"` $\to$ keeps `NEW` until real data arrives
   - `"Membership Plans"` / `"Book free trial"` $\to$ escalates `NEW` $\to$ `INTERESTED` (`MEDIUM`)
   - `"Select Plan"` $\to$ escalates to `HIGH` priority
   - `#Button Reply#<Title>` echoes deduplicate cleanly against genuine button clicks within a `15,000ms` correlation window.
3. **`customer_details` (`CUSTOMER_DETAILS_SUBMISSION`)**: Explicit questionnaire submissions (`answers`, `input_data`, `form_data`, `variables`, root fields, or explicit `?source=customer_details` flow payloads). Empty questionnaire submissions log clean event descriptions without `(0 answers recorded)`.
4. **`NON_CUSTOMER_EVENT` & Retries**: Outgoing bot echoes (`from_me`, `direction: "outbound"`, `sender_type: "bot"`), delivery/read status callbacks (`message_status`, `read_receipt`, `status: "delivered" | "read"`), and duplicate `eventId` deliveries are logged/acknowledged as `status: skipped` without creating `Customer`/`Lead`/`EnquirySession` rows or extending `lastCustomerActivityAt`.
5. **`UNKNOWN`**: Recorded diagnostically as `BOTSAILOR_UNKNOWN_EVENT` (`status: skipped`) without creating an `ACTIVE` `EnquirySession`, extending `lastCustomerActivityAt`, altering demographics, or completing sessions.

## Data Integrity & Conversational Matching Invariants
- **Phone Normalization**: Extracts and validates strict E.164 integers across compound IDs (e.g., BotSailor subscriber IDs like `919967337892-484383` via [`phone-extractor.ts`](../../src/service/botsailor/phone-extractor.ts)). Phone keys (`EXCLUDED_ANSWER_KEYS`) are never recorded as questionnaire answers.
- **Verified vs Fallback Isolation** ([`profile-resolver.ts`](../../src/service/leads/profile-resolver.ts)):
  - Historical `subscriber.custom_fields` cannot overwrite verified customer names, ages, genders, or completed form submissions.
  - Genuine incoming conversational answers (age, gender, fitness goals including vernacular like `"Bodyy"`) override imported fallback profiles and create tracked revisions in active sessions, while preserving completed form data from casual chatter (`"Tomorrow"`, `"Do you offer weight loss?"`).
- **Conversational & Explicit Free-Trial Rules** ([`payload-trial.ts`](../../src/service/botsailor/payload-trial.ts)):
  - General questionnaire fields (`date` + `preferred_time`) alone do **not** book a trial; explicit trial keys (`trial_date`, `trial_slot`, `appointment_date`, `booking_date`) or affirmative flags (`book_trial`, `trial_booked`, `trial: "yes"`) are required.
  - Conversational booking requires both an explicit date message (`parseDateFromText`, e.g., `2026-11-11`) and an **unconsumed** trial intent strictly after any prior `BOTSAILOR_TRIAL_REQUESTED` event. Follow-up date messages after booking never overwrite pending trials.
  - Closed leads (`LOST`, `CONVERTED`, or `closedAt !== null`) are never reopened automatically.

- **Session Lifecycle & Returning Customers** ([`src/service/sessions/lifecycle.ts`](../../src/service/sessions/lifecycle.ts)):
  - Genuine customer messages, button clicks, menu selections, and form submissions keep the current `ACTIVE` session open and advance `lastCustomerActivityAt` unless the session has been inactive for `>= 24 hours`, in which case it is atomically marked `ABANDONED` and a fresh `ACTIVE` session starts for the returning customer on their existing `Customer` & permanent `Lead`.
  - BotSailor integration is inbound-webhook-only (no outbound BotSailor trigger client exists in GymFlow); GymFlow returns `sessionId`, `sessionStatus`, `isNewSession`, and `restartedAfterAbandonment` in the webhook JSON response while BotSailor's external flow builder orchestrates welcome/menu replies.
  - Abandoned-session trial clicks never carry over into a new session's conversational trial resolution, and historical `AnswerHistory` rows remain strictly scoped per `sessionId`.

## Verification
Verified by `17/17` scenarios in [`scripts/test-pr4-session-lifecycle.ts`](../../scripts/test-pr4-session-lifecycle.ts), `33/33` tests in [`scripts/test-pr3-customer-data-integrity.ts`](../../scripts/test-pr3-customer-data-integrity.ts), [`scripts/test-pr2-event-sources.ts`](../../scripts/test-pr2-event-sources.ts), [`scripts/test-botsailor-webhook.ts`](../../scripts/test-botsailor-webhook.ts), and [`scripts/unit-tests.ts`](../../scripts/unit-tests.ts).

## Webhook Reliability, Retry Policy & Recovery Foundation
- **Idempotency & Concurrency Lock ([`src/service/webhooks/lifecycle.ts`](../../src/service/webhooks/lifecycle.ts))**: Every BotSailor request creates/checks a tenant-scoped `WebhookEvent` record using `pid:<providerEventId>` when `event_id` is supplied, `fp:<sha256>` when stable canonical fields/timestamps distinguish unique deliveries, or an in-flight `PROCESSING` partial unique lock (`WebhookEvent_inflight_lock_key`) so sequential repeatable messages/button clicks still process legitimately while duplicate/simultaneous deliveries skip or return `409 Conflict` without extending `EnquirySession.lastCustomerActivityAt`.
- **Auth & Validation Discipline**: Query/body gym slug mismatches reject with `403 Forbidden`, invalid/missing secrets return `401 Unauthorized`, and malformed/oversized payloads (`> 512 KB`) log redacted `VALIDATION` failures without automatic retry loops.
- **Transient Backoff & Manual Staff Recovery (PR7 Foundation)**: Transient failures (`TRANSIENT`) schedule exponential backoff with jitter (`1m` to `30m`, up to `5` attempts) retried by [`/api/cron/retry-webhooks`](../../src/app/api/cron/retry-webhooks/route.ts) (`0 3 * * *`). Staff inspection and manual replay are exposed cleanly behind authenticated, tenant-isolated backend routes ([`GET /api/admin/webhooks/events`](../../src/app/api/admin/webhooks/events/route.ts), [`POST /api/admin/webhooks/events/[eventId]/retry`](../../src/app/api/admin/webhooks/events/[eventId]/retry/route.ts)) and recovery services ([`src/service/webhooks/recovery.ts`](../../src/service/webhooks/recovery.ts)), ready for PR7 `/settings` UI + Server Action wiring.
