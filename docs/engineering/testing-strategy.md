# Testing Strategy

## Current Test & Verification Landscape
GymFlow separates fast DB-free verification from isolated integration tests and enforces safety programmatically via [`scripts/engineering/db-safety-check.ts`](../../scripts/engineering/db-safety-check.ts).

- **Offline Unit & Static Suite (`npm run pr-check` / GitHub Actions CI)**:
  - `npm run format:check` — Prettier formatting verification across harness scripts, core layers, and refactored UI folders
  - `npm run test:arch` — `scripts/engineering/architecture-check.ts --strict` (six-layer dependency boundaries + zero cycles)
  - `npm run code-health` & `npm run docs-check` — Oversized files, dead code, duplicate helpers, broken links, `feature_list.json`, `.env.example` coverage
  - `npm run test:db-safety` — Static audit confirming all `20` integration scripts in `scripts/test-*.ts` call `ensureSafeTestDatabase()` before Prisma access
  - `npm run test:unit` — Offline DB-free tests in [`scripts/unit-tests.ts`](../../scripts/unit-tests.ts) (`8` test suites covering parsers, profile resolution, E.164 phone extraction, webhook payload parsing, DB safety guards)
  - `npm run typecheck`, `npm run lint`, `npx prisma validate --config=prisma7.config.ts`, `npm audit --omit=dev`, `npm run build`
- **Isolated Database Integration Suites (`20` scripts in `scripts/test-*.ts`)**:
  - **100% DB-Safety Guarded (`20/20`)**: Every integration script imports and invokes `ensureSafeTestDatabase()` (`scripts/test-db-safety.ts`) before Prisma queries (verified via `npm run test:db-safety`).
  - **Self-Seeding Suites (`8` orchestrated suites passing without demo fixtures)**: `test-botsailor-webhook.ts`, `test-pr1-1-data-integrity.ts`, `test-pr2-1-phone-extraction.ts`, `test-pr2-event-sources.ts`, `test-pr3-customer-data-integrity.ts`, `test-delete-client.ts`, `test-cache-and-performance.ts`, `test-tenant-isolation.ts`.
  - **Demo-Fixture-Dependent Suites (`7` suites requiring `apex-fitness` from `prisma/seed.ts`)**: `test-chatbot-setup.ts`, `test-auth-and-authorization.ts`, `test-whatsapp-integration.ts`, `test-conversation-engine.ts`, `test-lead-actions.ts`, `test-trial-actions.ts`, `test-plan-actions.ts` (plus manual journey scripts `test-first-touch-leads.ts`, `test-leads-page.ts`, `test-name-greeting-flow.ts`, `test-phase6-customer-journeys.ts` when run against a seeded isolated DB).
  - `scripts/test-deployed-botsailor.ts` defaults safely to `http://localhost:3000/api/webhook/botsailor` and requires explicit `--allow-remote-target` opt-in for remote targets plus `ensureSafeTestDatabase()` before cleanup.
  - Orchestrate cleanly with `npx tsx scripts/engineering/test-summary.ts --integration [--match=<substr>]` (logs saved in `.harness-logs/`).

## Mandatory Database Safety Policy
1. **Isolated Test Database (`TEST_DATABASE_URL`)**: Integration tests must execute against a dedicated Neon test branch or local PostgreSQL instance.
2. **Production Lockout**: `ensureSafeTestDatabase()` immediately throws if `NODE_ENV === "production"` or `VERCEL_ENV === "production"`, and blocks cleanup unless `TEST_DATABASE_URL` or explicit `ALLOW_DEV_DB_TESTING=true` is present. Lazy `Proxy` initialization in `src/lib/prisma.ts` guarantees `TEST_DATABASE_URL` takes effect even across hoisted ESM imports.
3. **Synthetic Phone Ranges**: Destructive test teardown must validate phone numbers via `validateSyntheticTestPhones()` restricting deletions strictly to `+91987650xxxx` or `+91999900xxxx`.

## Verification Policy
- Never mark any entry in [`feature_list.json`](../../feature_list.json) as `"verified"` from code inspection alone; execute the matching test suite after the final edit and record observed pass counts.
- On Windows PowerShell, invoke filtered runs directly (`npx tsx scripts/engineering/test-summary.ts --integration --match=test-pr`) because PowerShell strips bare `--` before `npm` parses flags.
