# Testing Strategy

## Current Test Landscape
GymFlow currently contains `20` integration test scripts in `scripts/test-*.ts` executed via `npx tsx`, plus shared database safety helper [`scripts/test-db-safety.ts`](../../scripts/test-db-safety.ts). There is no Jest/Vitest/Playwright runner configured yet (`package.json` has no `test` script).

### Current Inventory & DB Safety Status
- **Protected by `ensureSafeTestDatabase()` (`5` scripts)**:
  - `test-botsailor-webhook.ts`
  - `test-pr1-1-data-integrity.ts`
  - `test-pr2-1-phone-extraction.ts`
  - `test-pr2-event-sources.ts`
  - `test-pr3-customer-data-integrity.ts` (`33` scenarios; verified `33/33` passing on `a67193a`)
- **Missing `ensureSafeTestDatabase()` (`15` scripts — Target for Stage 3)**:
  - `test-auth-and-authorization.ts`, `test-cache-and-performance.ts`, `test-chatbot-setup.ts`, `test-conversation-engine.ts`, `test-delete-client.ts`, `test-deployed-botsailor.ts`, `test-first-touch-leads.ts`, `test-lead-actions.ts`, `test-leads-page.ts`, `test-name-greeting-flow.ts`, `test-phase6-customer-journeys.ts`, `test-plan-actions.ts`, `test-tenant-isolation.ts`, `test-trial-actions.ts`, `test-whatsapp-integration.ts`.
  - *Warning*: `test-deployed-botsailor.ts` targets a hardcoded live Vercel preview/prod URL by default unless `--url=` or `BOTSAILOR_WEBHOOK_URL` is overridden. Never run it casually or with `--cleanup` against production!

## Mandatory Database Safety Policy
1. **Isolated Test Database (`TEST_DATABASE_URL`)**: Integration tests should execute against a dedicated Neon test branch or local PostgreSQL instance.
2. **Production Lockout**: `ensureSafeTestDatabase()` immediately throws if `NODE_ENV === "production"` or `VERCEL_ENV === "production"`, and blocks cleanup unless `TEST_DATABASE_URL` or explicit `ALLOW_DEV_DB_TESTING=true` is present.
3. **Synthetic Phone Ranges**: Destructive test teardown must validate phone numbers via `validateSyntheticTestPhones()` restricting deletions strictly to `+91987650xxxx` or `+91999900xxxx`.

## Target Verification Architecture (Stages 2–3)
- **Offline Unit & Architecture Tests (Fast CI Gate)**: Pure tests requiring no database (payload parsers, validators, priority scoring, `architecture-check.ts` layer checks).
- **Database Integration Tests (Isolated Neon Test Branch)**: Full lifecycle suites verifying:
  - Customer creation, phone normalization, and multi-tenant isolation (`[gymId, phoneE164]`)
  - Lead lifecycle transitions, staff priority overrides, closed lead protection, and safe PII deletion
  - BotSailor ingestion, subscriber cache quarantine, echo deduplication, and conversational trial rules
  - Meta WhatsApp HMAC verification, inbound locking, questionnaire flow, and outbox monotonicity
  - Auth session hashing, scrypt checks, lockout thresholds, and cross-tenant action rejections
- **Strict Verification Rule**: Never mark any entry in `feature_list.json` as `"verified"` from code inspection alone; execute the matching test suite after the final edit and record observed pass counts.
