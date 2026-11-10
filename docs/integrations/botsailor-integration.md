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
4. **`UNKNOWN`**: Recorded diagnostically as `BOTSAILOR_UNKNOWN_EVENT` (`status: skipped`) without altering demographics or completing sessions.

## Data Integrity & Conversational Matching Invariants
- **Phone Normalization**: Extracts and validates strict E.164 integers across compound IDs (e.g., BotSailor subscriber IDs like `919967337892-484383` via [`phone-extractor.ts`](../../src/service/botsailor/phone-extractor.ts)). Phone keys (`EXCLUDED_ANSWER_KEYS`) are never recorded as questionnaire answers.
- **Verified vs Fallback Isolation** ([`profile-resolver.ts`](../../src/service/leads/profile-resolver.ts)):
  - Historical `subscriber.custom_fields` cannot overwrite verified customer names, ages, genders, or completed form submissions.
  - Genuine incoming conversational answers (age, gender, fitness goals including vernacular like `"Bodyy"`) override imported fallback profiles and create tracked revisions in active sessions, while preserving completed form data from casual chatter (`"Tomorrow"`, `"Do you offer weight loss?"`).
- **Conversational & Explicit Free-Trial Rules** ([`payload-trial.ts`](../../src/service/botsailor/payload-trial.ts)):
  - General questionnaire fields (`date` + `preferred_time`) alone do **not** book a trial; explicit trial keys (`trial_date`, `trial_slot`, `appointment_date`, `booking_date`) or affirmative flags (`book_trial`, `trial_booked`, `trial: "yes"`) are required.
  - Conversational booking requires both an explicit date message (`parseDateFromText`, e.g., `2026-11-11`) and an **unconsumed** trial intent strictly after any prior `BOTSAILOR_TRIAL_REQUESTED` event. Follow-up date messages after booking never overwrite pending trials.
  - Closed leads (`LOST`, `CONVERTED`, or `closedAt !== null`) are never reopened automatically.

## Verification
Verified by `33/33` tests in [`scripts/test-pr3-customer-data-integrity.ts`](../../scripts/test-pr3-customer-data-integrity.ts) plus [`scripts/test-botsailor-webhook.ts`](../../scripts/test-botsailor-webhook.ts) and [`scripts/unit-tests.ts`](../../scripts/unit-tests.ts).
