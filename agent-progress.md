# GymFlow — Agent Progress Log

This file serves as persistent session memory across AI-assisted engineering sessions. Update it after completing coherent tasks, PRs, or verifications. Do not treat it as a replacement for Git history.

---

## Current Implementation State (as of 2026-11-10)
- **Default Branch (`main`)**: `ba062be` (includes PR #16 `feat/pr3-customer-data-integrity` merged cleanly).
- **Active Harness Initiative Branch**: `chore/harness-memory-and-docs` (all Stages 0–6 complete; stacked on `main` at `ba062be`, ready for PR review & merge).
- **Core Application Features**:
  - Multi-tenant dashboard authentication (scrypt + SHA-256 DB sessions + brute-force lockout).
  - Gym CRM (`/clients`, `/leads/[leadId]`, `/trials`, `/plans`, `/chatbot-setup`, `/preview`, `/settings`).
  - Dual WhatsApp ingestion: Meta Cloud API webhook + conversation state machine (`/api/webhook/whatsapp`) and BotSailor multi-source webhook ingestion (`/api/webhook/botsailor`) with conversational trial booking and data-integrity protections.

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

## Known Issues & Active Technical Debt Queue
- **Remaining Medium/Large Legacy Files**: Non-blocking `[LARGE_FILE]` warnings remain (`500`–`732` lines) in `src/app/trials/TrialsTable.tsx` and legacy `src/lib/` files, alongside warning-level unused `package.json` dependencies (`@neondatabase/serverless`, `server-only`) and `4` unused shadcn/ui primitives.
- **Seed-Dependent Legacy Integration Scripts**: `7` older scripts (`test-chatbot-setup`, `test-auth-and-authorization`, `test-whatsapp-integration`, `test-conversation-engine`, `test-lead-actions`, `test-trial-actions`, `test-plan-actions`) require demo gym rows (`apex-fitness` from `prisma/seed.ts`) on a dedicated seeded test branch; self-seeding PR/isolation suites (`8` scripts) pass standalone.
- **Local CLI Constraints**: `gh` (GitHub CLI) and `rg` (ripgrep) are not installed in this environment.

## Important Discoveries
- Next.js `16.4` `next dev` automatically maintains the `<!-- BEGIN/END:nextjs-agent-rules -->` marker block inside `AGENTS.md` via `node_modules/next/dist/server/lib/generate-agent-files.js`; removing or editing inside those markers creates noisy dirty diffs.
- Windows `core.autocrlf = true` converts checked-out LF files to CRLF unless `.gitattributes` enforces `eol=lf` matching `.prettierrc`.
- ESM static `import` hoisting executes `import { prisma }` BEFORE top-level calls; lazy `Proxy` initialization in `src/lib/prisma.ts` resolves both `TEST_DATABASE_URL` override timing and DB-free offline unit tests cleanly.

## Last Successful Verification
- **Devin PR Review Fix Verification (`2026-11-10` on `chore/harness-memory-and-docs`)**:
  - `npm run pr-check`: All `11` gates passed (`format:check`, `test:arch`, `code-health`, `docs-check`, `test:db-safety`, `typecheck`, `lint`, `prisma validate`, `unit-tests` [`10/10`], `npm audit --omit=dev` [`0` vulnerabilities], `npm run build`).
  - `npx tsx scripts/test-botsailor-webhook.ts` & `npx tsx scripts/engineering/test-summary.ts --integration --match=test-pr` passed against `TEST_DATABASE_URL`, including regression tests for production Prisma singleton caching, preference messages not overwriting gender, and oversized Unicode byte-limit `413` rejection.

## Next Recommended Task
- Open a PR from `chore/harness-memory-and-docs` targeting `main` via GitHub UI (`gh` is not installed locally), wait for `.github/workflows/ci.yml` + review checks, and squash/merge cleanly.
