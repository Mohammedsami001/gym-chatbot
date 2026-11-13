# GymFlow — Agent Progress Log

This file serves as persistent session memory across AI-assisted engineering sessions. Update it after completing coherent tasks, PRs, or verifications. Do not treat it as a replacement for Git history.

---

## Current Implementation State (as of 2026-11-13)

- **Default Branch (`main`)**: `e3df710` (includes PR #22 `feat/pr8-e2e-production-readiness` merged cleanly).
- **Active Feature Branch**: `feat/multi-tenant-saas-milestone1` (branched cleanly from `main` at `e3df710`).
- **Core Application Features**:
  - Multi-tenant SaaS transformation: Self-service gym owner registration, unique slug generation, starter questionnaire & plans provisioning, and guided onboarding wizard.
  - Guided Meta Authorization Lifecycle: 8 explicit lifecycle states (`REQUESTED`, `AWAITING_META_AUTHORIZATION`, `META_AUTHORIZED`, `BOTSAILOR_SETUP`, `TESTING`, `CONNECTED`, `FAILED`, `DISCONNECTED`) with admin notes, audit timestamps, and strict Meta asset ownership protections.
  - Multi-seat RBAC: `SUPERADMIN`, `OWNER`, and `STAFF` account roles with strict tenant scoping.
  - Database-driven BotSailor Webhook Routing: Constant-time SHA-256 token hash lookup (`BotSailorIntegration`), zero hardcoded demo fallbacks, and backward compatibility for legacy env secrets.
  - Platform Super Admin Console (`/admin`): Cross-tenant KPI overview, gym activation/suspension toggles, and BotSailor routing configuration modal with token regeneration.
  - Gym CRM (`/clients`, `/leads/[leadId]`, `/trials`, `/plans`, `/chatbot-setup`, `/preview`, `/settings`) with shadcn/ui components, 360° slide-over client detail drawer, multi-criteria filtering, and follow-up management.
  - Dual WhatsApp ingestion: Meta Cloud API webhook + conversation state machine (`/api/webhook/whatsapp`) and BotSailor multi-source webhook ingestion (`/api/webhook/botsailor`) with conversational trial booking, session lifecycle, and idempotency/retry protections.

## Completed Work

1. **PR #1–#16 Feature Delivery (Merged on `main`)**:
   - Multi-tenant database schema, auth, CRM UI, plan/trial/questionnaire CRUD, WhatsApp outbox/idempotency, and BotSailor PR 1 / 1.1 / 2 / 2.1 / 3 customer data integrity & conversational trial booking.
2. **Stage 0 — Baseline Audit Completed (`2026-11-10`)**:
   - Audited repository architecture, 15 engineering surfaces, 7 harness engineering areas, dependency graph, dead code, lint baseline, DB test safety, and Antigravity environment constraints.
3. **Stage 1 — Persistent Memory & Hygiene (`chore/harness-memory-and-docs`, Verified & Ready for PR)**:
   - Un-ignored version-controlled `docs/` in `.gitignore` (keeping `*.pdf`, `*.html`, `*REPORT.md` ignored).
   - Moved `"shadcn"` CSS/CLI package from runtime `dependencies` to `devDependencies` (`src/app/globals.css` imports `shadcn/tailwind.css` at CSS build time), reducing production `npm audit --omit=dev` from `6 vulnerabilities` to `0 vulnerabilities`.
   - Updated `.env.example` with complete env var coverage (`BOTSAILOR_WEBHOOK_SECRET_<GYM_SLUG>`, `BOTSAILOR_GYM_SLUG`, `BOTSAILOR_WEBHOOK_URL`, `TEST_PHONE`).
   - Authored root `AGENTS.md` (preserving Next.js auto-generated rules block), `README.md`, `feature_list.json`, `agent-progress.md`, ADRs `0001`–`0006`, and structured `docs/`.

4. **Stage 2A — Baseline Lint Repair, Formatting & Mechanical Architecture Enforcement (`2026-11-10`)**:
   - Eliminated all `49` ESLint errors and `8` warnings (`npm run lint` -> `0 errors, 0 warnings`), installed `prettier` + `.editorconfig`, added ESLint `no-restricted-imports`, and built `scripts/engineering/architecture-check.ts`.
5. **Stage 2B — Strict Six-Layer Boundaries, Read-Path Purity, Deduplication & Dead-Code Removal (`2026-11-10`)**:
   - Created `src/types/`, `src/config/env.ts`, `src/repo/whatsapp-repo.ts`, `src/service/providers.ts`, `src/service/parsers/customer-fields.ts`, `src/service/leads/profile-resolver.ts`, `src/lib/ui-formatters.ts`, `src/runtime/cache.ts`, `src/runtime/gym-queries.ts`, and `src/runtime/auth/`.
   - Reduced Stage 2B architectural allowlist to `0` (`architecture-check.ts --strict` passes across all `112` files with `0` cycles and `0` errors).
   - Removed DB writes from GET read paths (`findLeadForGym` read-only + `getChatbotSetupStateForGym` virtual unsaved draft), added idempotent CLI `scripts/backfill-activity-sync.ts`, hardened `resolveGym` / `recordBotSailorFailedActivity`, deduplicated `parseGender` / `parseAge` / `parseButtonReplyEcho` / UI formatters / profile resolver, relocated simulator actions to `src/app/preview/actions.ts`, and deleted `10` verified dead/relocated files (`LeadsTable.tsx`, `ChatbotSimulator.tsx`, `simulator/actions.ts`, `Sidebar.tsx`, `DashboardHeader.tsx`, `team-switcher.tsx`, `nav-main.tsx`, `nav-projects.tsx`, `lib/auth/{cookies,guards}.ts`).
6. **Stage 3 — Automated Engineering Workflows, DB Safety & CI/CD Gates (`2026-11-10`)**:
   - Upgraded `src/lib/prisma.ts` to lazy `Proxy` initialization keyed on `DATABASE_URL` so offline unit tests require zero DB connection and `ensureSafeTestDatabase()` (`TEST_DATABASE_URL`) always swaps the connection before client construction despite ESM import hoisting.
   - Added `ensureSafeTestDatabase()` across all remaining `scripts/test-*.ts` scripts (`20/20` audited with `0` violations by `scripts/engineering/db-safety-check.ts`) and hardened `scripts/test-deployed-botsailor.ts` (`localhost` default, `--allow-remote-target` opt-in, cleanup safety guard).
   - Created zero-DB `scripts/unit-tests.ts` (`8` test suites) and composed workflows `scripts/engineering/{health-check,test-summary,pr-readiness}.ts` saving detailed logs to `.harness-logs/` (git-ignored).
   - Updated `package.json` (`typecheck`, `format:check`, `test:unit`, `test:arch`, `test:db-safety`, `test:summary`, `test:integration`, `health`, `pr-check`) and added `.github/workflows/ci.yml`.

7. **Stage 4 — Monolith Decomposition & Continuous Entropy Management (`2026-11-10`)**:
   - Decomposed `src/lib/botsailor/service.ts` into 14 focused modules under `src/service/botsailor/` (`40`-line re-export barrel preserved at `src/lib/botsailor/service.ts`).
   - Split oversized UI Client Components (`ChatbotSetupManager.tsx`, `ClientsTable.tsx`, `PlansManager.tsx`, `LeadDetailClient.tsx`) into colocated `_components/` modules while extending ESLint `gymflow/ui-client-clean-boundaries` across `src/app/**/_components/**`.
   - Consolidated locale/currency formatting into `src/config/locale.ts` (eliminating duplicate `formatCurrency`/`formatDate` in `src/lib/plan-mutations.ts`) and removed dead `src/components/SignOutButton.tsx` and `src/lib/utils.ts`.
   - Added `scripts/engineering/{code-health,docs-check}.ts`, integrated both into `npm run pr-check` (11 gates), and created `.github/workflows/maintenance.yml`.
8. **Stage 5 — Antigravity Agent Tooling, Workspace Rules & Progressive Skills (`2026-11-10`)**:
   - Authored [`docs/engineering/agent-tooling.md`](docs/engineering/agent-tooling.md) inventorying all Antigravity tools across 9 categories plus an honest capabilities audit (documenting native `model_decision`/progressive skills/lazy MCP support vs unsupported raw API `cache_control` headers).
   - Created scoped workspace rules under `.agents/rules/` (`01-core-safety.md` [`always_on`], `02-architecture-layers.md` [`model_decision`], `03-botsailor-domain.md` [`model_decision`]).
   - Created 4 on-demand workflow skills under `.agents/skills/` (`gymflow-pr-workflow`, `gymflow-db-ops`, `gymflow-architecture-check`, `gymflow-code-health`) and hardened `docs-check.ts` backticked link detection (`183` relative links verified).
9. **Stage 6 — Final Verification, Cross-OS Hygiene & Doc Sign-Off (`2026-11-10`)**:
   - Updated [`AGENTS.md`](AGENTS.md) (`49` lines, Next.js markers preserved), [`README.md`](README.md), [`adr-index.md`](docs/decisions/adr-index.md) (ADR-0006 `Accepted`), and `docs/` references to reflect final post-refactor paths (`src/service/botsailor/*`, `src/runtime/auth/*`, `src/config/locale.ts`, `.agents/*`, `code-health.ts`, `docs-check.ts`, and seed-fixture vs self-seeding integration suites).
   - Added [`.gitattributes`](.gitattributes) normalizing `eol=lf` across Windows dev hosts and Linux CI containers so `prettier --check` passes reliably across checkouts.
10. **Devin PR Review Hardening (`2026-11-10`)**:
    - Cached [`getPrismaClient()`](src/lib/prisma.ts) unconditionally in production as well as dev/test (keyed by sanitized `DATABASE_URL`) and added `$disconnect()` cleanup on runtime connection-string switches so production queries reuse one singleton pool cleanly.
    - Hardened [`parseGender()`](src/service/parsers/customer-fields.ts) to require explicit complete opt-out phrases (`prefer not to say`, `prefer_not_to_say`, `pnts`, etc.) instead of `val.includes("prefer")` so conversational preferences (`"I prefer evenings"`) never overwrite customer gender.
    - Replaced buffered `rawText.length` checks across both [`botsailor/route.ts`](src/app/api/webhook/botsailor/route.ts) and [`whatsapp/route.ts`](src/app/api/webhook/whatsapp/route.ts) with streaming UTF-8 byte enforcement via [`readBoundedUtf8Body()`](src/runtime/http/read-bounded-body.ts).
11. **PR4 — Enquiry Session Lifecycle (`feat/pr4-enquiry-session-lifecycle`, `2026-11-11`)**:
    - Migrated [`EnquirySession`](prisma/schema.prisma) via [`20261111005000_enquiry_session_lifecycle`](prisma/migrations/20261111005000_enquiry_session_lifecycle/migration.sql) adding `lastCustomerActivityAt`, `[status, lastCustomerActivityAt]` cron index, and Prisma 7 `partialIndexes` partial unique active lock `EnquirySession_gymId_customerId_active_key` (`WHERE ("status" = 'ACTIVE')`).
    - Implemented shared lifecycle engine ([`src/service/sessions/lifecycle.ts`](src/service/sessions/lifecycle.ts)) and idempotent batch abandonment sweeper ([`src/service/sessions/abandonment.ts`](src/service/sessions/abandonment.ts)), paired with Hobby-compatible Vercel Cron ([`vercel.json`](vercel.json) -> [`/api/cron/abandon-sessions`](src/app/api/cron/abandon-sessions/route.ts) guarded by [`verifyCronBearerToken`](src/runtime/auth/cron.ts) and exempted from cookie redirects in [`src/proxy.ts`](src/proxy.ts)).
    - Hardened BotSailor ([`classifier.ts`](src/service/botsailor/classifier.ts), [`ingestion.ts`](src/service/botsailor/ingestion.ts), [`ingestion-persistence.ts`](src/service/botsailor/ingestion-persistence.ts), [`ingestion-helpers.ts`](src/service/botsailor/ingestion-helpers.ts)) and Meta WhatsApp ([`session-manager.ts`](src/lib/conversation/session-manager.ts), [`customer-lead.ts`](src/lib/conversation/customer-lead.ts)) to filter non-customer events (`NON_CUSTOMER_EVENT`, `UNKNOWN`, `eventId` retries, button echoes, delivery/read receipts), execute inline 24h expiry, prevent stale abandoned-session trial carryover, and handle concurrent webhooks via `P2002`/`P2034` retries.
    - Extended multi-session profile/goal summary resolution ([`profile-resolver.ts`](src/service/leads/profile-resolver.ts), [`gym-data.ts`](src/lib/gym-data.ts)) and [`LeadGoalAndSessionsCard.tsx`](src/app/leads/[leadId]/_components/LeadGoalAndSessionsCard.tsx) without copying historical `AnswerHistory` rows across sessions.
    - Verified all `17` scenarios in [`scripts/test-pr4-session-lifecycle.ts`](scripts/test-pr4-session-lifecycle.ts), updated PR2 `Test 10` (`UNKNOWN` non-session invariant), and added PR4 unit coverage in [`scripts/unit-tests.ts`](scripts/unit-tests.ts).
12. **PR5 — Webhook Reliability, Idempotency & Recovery (`feat/pr5-webhook-reliability`, `2026-11-11`)**:
    - Migrated [`prisma/schema.prisma`](prisma/schema.prisma) via [`20261111214500_webhook_reliability_and_recovery`](prisma/migrations/20261111214500_webhook_reliability_and_recovery/migration.sql) adding durable `WebhookEvent` (with `[tenantScopeKey, provider, dedupeKey]` uniqueness and partial `PROCESSING` in-flight lock `WebhookEvent_inflight_lock_key`), `WebhookRecoveryAttempt` (`onDelete: Cascade`), and `InboundWhatsAppMessage` (`lockedAt`, `attemptCount`, `updatedAt`).
    - Implemented six-layer reliability stack: retry/classification config ([`src/config/webhook.ts`](src/config/webhook.ts)), atomic compare-and-swap repo ([`src/repo/webhook-repo.ts`](src/repo/webhook-repo.ts)), canonical SHA-256 identity & secret/PII scrubbing ([`fingerprint.ts`](src/service/webhooks/fingerprint.ts)), lifecycle tracking ([`lifecycle.ts`](src/service/webhooks/lifecycle.ts)), stored-envelope replay ([`executor.ts`](src/service/webhooks/executor.ts)), cron retry runner ([`retry.ts`](src/service/webhooks/retry.ts)), and staff recovery service ([`recovery.ts`](src/service/webhooks/recovery.ts)).
    - Integrated BotSailor (`403` slug mismatch check, bounded body error logging, replayable secrets-free ingestion) and Meta Cloud API (`value.messages`, `value.statuses` delivery deduplication, `hasTransientFailure` -> `TransientWebhookError`), plus Hobby-compatible cron [`/api/cron/retry-webhooks`](src/app/api/cron/retry-webhooks/route.ts) (`0 3 * * *` in [`vercel.json`](vercel.json)), client-deletion purge in [`lead-mutations.ts`](src/lib/lead-mutations.ts), and authenticated backend recovery endpoints (`/api/admin/webhooks/events`, `/api/admin/webhooks/events/[eventId]/retry` guarded by [`requireApiAuth`](src/runtime/auth/guards.ts)).
    - Authored [ADR-0008](docs/decisions/architecture-decisions/0008-webhook-idempotency-retry-and-recovery.md), updated architecture/integration/operations docs, and added PR5 integration suite [`scripts/test-pr5-webhook-reliability.ts`](scripts/test-pr5-webhook-reliability.ts) + PR5 unit tests in [`scripts/unit-tests.ts`](scripts/unit-tests.ts).
13. **PR6 — CRM Business Logic, Lead Lifecycle & Follow-up Management (`feat/pr6-crm-business-logic`, `2026-11-13`)**:
    - Migrated [`prisma/schema.prisma`](prisma/schema.prisma) via [`20261113003000_crm_lifecycle_and_followup`](prisma/migrations/20261113003000_crm_lifecycle_and_followup/migration.sql) adding `EnquiryProgress` and `FollowUpStatus` enums, `Lead` lifecycle and follow-up tracking fields (`enquiryProgress`, `enquiryProgressOverride`, `followUpRequired`, `followUpStatus`, `followUpScheduledAt`, `followUpNotes`, with multi-column index `[gymId, followUpStatus, followUpScheduledAt]`), `EnquirySession.progress`, and durable `FollowUp` model (with relations, audit fields, and indexes on `[gymId, status, scheduledAt]`, `[leadId, createdAt]`, `[customerId, status]`).
    - Implemented CRM domain services:
      - [`progress-resolver.ts`](src/service/leads/progress-resolver.ts): Strictly monotonic ascending progress ranking (`GREETING_ONLY` < `EXPLORING_MEMBERSHIP` < `DETAILS_PENDING` < `DETAILS_SUBMITTED` < `TRIAL_REQUESTED` < `TRIAL_PENDING_CONFIRMATION`) via `advanceEnquiryProgress` and `determineSessionProgress` preventing out-of-order webhook regression while honoring staff `enquiryProgressOverride`.
      - [`followup-service.ts`](src/service/leads/followup-service.ts): Incomplete enquiry eligibility evaluation (`evaluateAbandonmentFollowUpEligibility`), atomic abandonment follow-up creation in transaction (`createAutomaticAbandonmentFollowUpInTx`) with deduplication against existing `PENDING` records, manual scheduling (`createManualFollowUpInTx`), staff completion (`completeFollowUpInTx`), notes/date updates (`updateFollowUpInTx`), and tenant-isolated querying/serialization (`listFollowUpsForLead`, `serializeFollowUp`).
      - [`lifecycle.ts`](src/service/sessions/lifecycle.ts): Wired automatic follow-up creation into `expireSessionIfInactiveInTx` when sessions transition to `ABANDONED`; initializes new sessions with `progress: "GREETING_ONLY"`.
    - Hardened conversation engine & webhook ingestion:
      - Initial lead creation starts at `NEW` status, `LOW` priority, and `GREETING_ONLY` progress in [`customer-lead.ts`](src/lib/conversation/customer-lead.ts) and [`ingestion-helpers.ts`](src/service/botsailor/ingestion-helpers.ts).
      - Membership plans and trial exploration elevate status to `INTERESTED` and priority to `MEDIUM` in [`intent-handler.ts`](src/lib/conversation/intent-handler.ts) and [`ingestion.ts`](src/service/botsailor/ingestion.ts). Plan selection elevates priority to `HIGH`.
      - Monotonic priority never automatically downgrades; staff `priorityOverride` is strictly preserved.
      - Staff `LOST` and `CONVERTED` statuses are preserved against ordinary incoming messages. Valid new trial bookings reopen `LOST` leads to `TRIAL_BOOKED` in [`trial-service.ts`](src/lib/conversation/trial-service.ts) and log `LEAD_REOPENED` in `ActivityEvent`.
      - Ordinary incoming messages never auto-complete follow-ups. Staff conversion in [`lead-mutations.ts`](src/lib/lead-mutations.ts) marks `CONVERTED` and clears `followUpRequired`. Client deletion cascades `followUp` purge safely.
    - Dashboard UI & Server Actions:
      - Server Actions (`createFollowUpAction`, `completeFollowUpAction`, `updateFollowUpAction`) in [`src/app/leads/[leadId]/actions.ts`](src/app/leads/[leadId]/actions.ts) guarded by `requireActionAuth()`.
      - Dedicated `<LeadFollowUpCard />` component ([`LeadFollowUpCard.tsx`](src/app/leads/[leadId]/_components/LeadFollowUpCard.tsx), 433 lines) for scheduling, note editing, completion, and chronological history.
      - Integrated enquiry progress badges and follow-up alerts in `/clients` table and client detail sheet ([`ClientsListTable.tsx`](src/app/clients/_components/ClientsListTable.tsx), [`ClientDetailSheet.tsx`](src/app/clients/_components/ClientDetailSheet.tsx), [`page.tsx`](src/app/clients/page.tsx)), plus lead detail header and cards ([`LeadDetailClient.tsx`](src/app/leads/[leadId]/LeadDetailClient.tsx), [`page.tsx`](src/app/leads/[leadId]/page.tsx)).
    - Authored [ADR-0009](docs/decisions/architecture-decisions/0009-crm-lifecycle-enquiry-progress-and-followup-management.md), updated `feature_list.json` (`FEAT-CRM-LIFECYCLE-AND-FOLLOWUP`), added 20 unit tests in [`scripts/unit-tests.ts`](scripts/unit-tests.ts), and authored comprehensive 24-scenario integration suite in [`scripts/test-pr6-crm-lifecycle.ts`](scripts/test-pr6-crm-lifecycle.ts).
14. **PR7 — Complete Clients CRM Dashboard & Management Experience (`feat/pr7-clients-crm-dashboard`, `2026-11-13`)**:
    - Decomposed oversized `ClientsTable.tsx` (previously `501` lines) into modular sub-components under `src/app/clients/_components/` while strictly enforcing standard shadcn/ui primitives (`Table`, `Sheet`, `Dialog`, `Tabs`, `DropdownMenu`, `Select`, `Badge`, `Button`, `Input`, `Textarea`, `Card`, `Skeleton`), reducing `ClientsTable.tsx` to `273` lines:
      - [`ClientsSummaryCards.tsx`](src/app/clients/_components/ClientsSummaryCards.tsx) (`105` lines): 5 compact KPI metrics (Total Enquiries, Active Pipeline, Free Trials, Converted Members, Follow-ups Due) with interactive status filtering.
      - [`ClientsFilterToolbar.tsx`](src/app/clients/_components/ClientsFilterToolbar.tsx) (`185` lines): Multi-criteria filtering (Free-text search, Lead Status, Priority, Follow-up requirement, Sort Order) and filter reset.
      - [`ClientsPagination.tsx`](src/app/clients/_components/ClientsPagination.tsx) (`86` lines): Configurable rows per page (10, 25, 50, 100), count indicator, and previous/next page navigation.
      - [`ClientsListTable.tsx`](src/app/clients/_components/ClientsListTable.tsx) (`245` lines): Extended columns for Customer Name (with initials avatar), WhatsApp Phone, Demographics, Goal & Plan Preference, Lead Status, Priority, Follow-up Status, Last Activity, and Actions.
      - [`ClientDetailSheet.tsx`](src/app/clients/_components/ClientDetailSheet.tsx) (`366` lines): 360° slide-over customer context organized into four tabs: `Overview`, `Journey` ([`SheetSessionsSection.tsx`](src/app/clients/_components/SheetSessionsSection.tsx)), `Follow-ups` ([`SheetFollowUpSection.tsx`](src/app/clients/_components/SheetFollowUpSection.tsx)), and `Timeline` ([`SheetTimelineSection.tsx`](src/app/clients/_components/SheetTimelineSection.tsx)).
      - Custom hooks [`useClientFilters.ts`](src/app/clients/_components/useClientFilters.ts) (`176` lines) and [`useClientDialogs.ts`](src/app/clients/_components/useClientDialogs.ts) (`275` lines).
    - Enhanced queries & data helpers:
      - Extended `listLeadsForGym` in [`src/lib/gym-data.ts`](src/lib/gym-data.ts) to pre-fetch `trialRequests` (up to 5), `activities` (up to 25), `enquirySessions` (up to 5 with answers), `followUps` (up to 5), and `convertedPlan` within generational tenant cache (`gym-leads`), eliminating secondary round-trips when viewing drawer details.
      - Added `extractMembershipPreference` and `extractMembershipPreferenceFromSessionList` in [`src/service/leads/profile-resolver.ts`](src/service/leads/profile-resolver.ts) prioritizing converted plans, questionnaire answers, and activity descriptions.
      - Added `getClientsSummaryMetricsForGym` in [`src/lib/gym-data.ts`](src/lib/gym-data.ts) and [`src/runtime/gym-queries.ts`](src/runtime/gym-queries.ts).
    - Testing & Verification:
      - Authored [`scripts/test-pr7-clients-dashboard.ts`](scripts/test-pr7-clients-dashboard.ts) covering all 9 integration test suites (data extraction, metrics calculation, demographic/preference resolution, multi-criteria filtering, sorting, pagination slicing, follow-up mutations, strict tenant isolation, and synthetic test teardown).
      - Added offline unit test case 21 in [`scripts/unit-tests.ts`](scripts/unit-tests.ts).
      - Executed `npm run pr-check` passing all 11 gates.
    - Authored [ADR-0010](docs/decisions/architecture-decisions/0010-clients-crm-dashboard-experience.md), registered in [`adr-index.md`](docs/decisions/adr-index.md), and updated [`feature_list.json`](feature_list.json).
15. **PR8 — End-to-End Testing, Production Readiness & System Verification (`feat/pr8-e2e-production-readiness`, `2026-11-13`)**:
    - Authored isolated, self-seeding end-to-end integration test suite [`scripts/test-pr8-e2e-production-readiness.ts`](scripts/test-pr8-e2e-production-readiness.ts) verifying customer journey Scenarios A through J against real database fixtures using synthetic phones (`+919876508xxx`):
      - **Scenario A (First-time customer):** "Hi" webhook creates `Customer`, `Lead` (`NEW`), `ACTIVE` `EnquirySession`, and initial `ActivityEvent` with immediate reflection in Clients dashboard.
      - **Scenario B (Membership enquiry):** Plan exploration elevates status to `INTERESTED`, priority to `MEDIUM`, and advances progress to `EXPLORING_MEMBERSHIP`.
      - **Scenario C (Questionnaire submission & profile precedence):** Questionnaire details update customer profile fields, record `AnswerHistory`, and strictly enforce questionnaire name precedence over pushname.
      - **Scenario D (Free trial booking vs click distinction):** Button clicks do not falsely create trial requests; explicit date/slot bookings transition lead to `TRIAL_BOOKED`, priority to `HIGH`, create `TrialRequest`, and advance progress to `TRIAL_REQUESTED`.
      - **Scenario E (Returning customer multi-session continuity):** Returning customer reuses existing `Customer` and `Lead` records while isolating in a fresh `ACTIVE` `EnquirySession`.
      - **Scenario F (24h session abandonment & follow-up scheduling):** Running session abandonment transitions inactive sessions ($\ge 24\text{h}$) to `ABANDONED`, automatically creates pending `FollowUp` for incomplete enquiries, and exempts leads with booked trials.
      - **Scenario G (Staff manual follow-up management):** Staff creation, notes update, completion, and protection against premature customer message reopening.
      - **Scenario H (Lead lifecycle, priority overrides & trial reopening):** Staff priority overrides are preserved against incoming message recalculations, `LOST` leads are not reopened by regular chatter, valid trial bookings reopen `LOST` leads to `TRIAL_BOOKED`, and `CONVERTED` leads are protected.
      - **Scenario I (Webhook reliability, idempotency & Meta Cloud API):** Duplicate webhook events deduplicate with 0 duplicate mutations, Meta Cloud API challenge verification succeeds, inbound Meta messages process cleanly, and invalid HMAC signatures return 401.
      - **Scenario J (Clients CRM dashboard queries & strict tenant isolation):** Clients dashboard queries pre-fetch complete relation trees and strictly enforce tenant isolation (0 cross-tenant data leakage).
    - Registered `scripts/test-pr7-clients-dashboard.ts` and `scripts/test-pr8-e2e-production-readiness.ts` in [`scripts/engineering/test-summary.ts`](scripts/engineering/test-summary.ts).
    - Added Test Case 22 in [`scripts/unit-tests.ts`](scripts/unit-tests.ts) covering state machine transitions, priority protection, and monotonic progress offline.
    - Authored [ADR-0011](docs/decisions/architecture-decisions/0011-e2e-testing-production-readiness-and-stabilisation.md) and registered in [`adr-index.md`](docs/decisions/adr-index.md).
    - Updated [`feature_list.json`](feature_list.json) with `FEAT-E2E-PRODUCTION-READINESS`.
    - Executed `npm run pr-check` passing all 11 gates.

## Known Issues & Active Technical Debt Queue

- **Remaining Medium/Large Legacy Files**: Non-blocking `[LARGE_FILE]` warnings remain (`500`–`732` lines) in `src/app/trials/TrialsTable.tsx` and legacy `src/lib/` files, alongside warning-level unused `package.json` dependencies (`@neondatabase/serverless`, `server-only`) and `3` unused shadcn/ui primitives.
- **Seed-Dependent Legacy Integration Scripts**: `7` older scripts (`test-chatbot-setup`, `test-auth-and-authorization`, `test-whatsapp-integration`, `test-conversation-engine`, `test-lead-actions`, `test-trial-actions`, `test-plan-actions`) require demo gym rows (`apex-fitness` from `prisma/seed.ts`) on a dedicated seeded test branch; self-seeding PR/isolation suites (`10` scripts) pass standalone.
- **Local CLI Constraints**: `gh` (GitHub CLI) and `rg` (ripgrep) are not installed in this environment.

## Important Discoveries

- Next.js `16.4` `next dev` automatically maintains the `<!-- BEGIN/END:nextjs-agent-rules -->` marker block inside `AGENTS.md` via `node_modules/next/dist/server/lib/generate-agent-files.js`; removing or editing inside those markers creates noisy dirty diffs.
- Windows `core.autocrlf = true` converts checked-out LF files to CRLF unless `.gitattributes` enforces `eol=lf` matching `.prettierrc`.
- ESM static `import` hoisting executes `import { prisma }` BEFORE top-level calls; lazy `Proxy` initialization in `src/lib/prisma.ts` resolves both `TEST_DATABASE_URL` override timing and DB-free offline unit tests cleanly.

## Last Successful Verification

- **Multi-Tenant SaaS Transformation — Milestone 1 (`2026-11-13` on `feat/multi-tenant-saas-milestone1`)**:
  - `npm run pr-check`: All 11 gates passed (Format check, Architecture boundaries, Code health, Docs check, DB safety, TypeScript, ESLint, Prisma validate, Offline unit tests, Production dependency audit, Production Next.js build).
  - Integration suite: `scripts/test-multi-tenant-saas.ts` (all 6 multi-tenant scenarios passed cleanly).
  - Offline unit tests: `scripts/unit-tests.ts` (all 23 unit tests passed).
  - Neon PostgreSQL migration: `20261113160000_multi_tenant_saas_foundation` applied.
  - Backfill script: `scripts/backfill-saas-integration.ts` executed.
  - Super Admin provisioned: `scripts/provision-superadmin.ts` (`admin@gymflow.com`).

## Next Recommended Task

- Present Multi-Tenant SaaS Milestone 1 completion summary to the user, commit, push, and open PR.
