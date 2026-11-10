# GymFlow — Agent Progress Log

This file serves as persistent session memory across AI-assisted engineering sessions. Update it after completing coherent tasks, PRs, or verifications. Do not treat it as a replacement for Git history.

---

## Current Implementation State (as of 2026-11-10)
- **Default Branch (`main`)**: `ba062be` (includes PR #16 `feat/pr3-customer-data-integrity` merged cleanly).
- **Active Harness Initiative Branch**: `chore/harness-memory-and-docs` (stacked Stage 1 -> Stage 2A -> Stage 2B complete; starting Stage 3).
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

## Known Issues & Active Technical Debt Queue
- **Test DB Safety Gap**: `15` of `20` scripts in `scripts/test-*.ts` do not yet call `ensureSafeTestDatabase()`, and `scripts/test-deployed-botsailor.ts` targets live Vercel URL by default (`Stage 3` target).
- **Zero CI/CD Gates**: `.github/workflows/` does not exist yet (`Stage 3` target).
- **Monolith Decomposition & Oversized UI Components**: `src/lib/botsailor/service.ts` (`~2,970` lines) and oversized UI Client Components (`ChatbotSetupManager.tsx`, `ClientsTable.tsx`, `PlansManager.tsx`) remain (`Stage 4` target).
- **Local CLI Constraints**: `gh` (GitHub CLI) and `rg` (ripgrep) are not installed in this environment.

## Important Discoveries
- Next.js `16.4` `next dev` automatically maintains the `<!-- BEGIN/END:nextjs-agent-rules -->` marker block inside `AGENTS.md` via `node_modules/next/dist/server/lib/generate-agent-files.js`; removing or editing inside those markers creates noisy dirty diffs.
- `cn` (`^0.5.1`) is actively used by `src/lib/utils.ts` and all `src/components/ui/*` files (`shadcn-ui/cn` replacement for `clsx + tailwind-merge`), so it must NOT be uninstalled.
- `.gitignore` previously ignored all of `docs/`, hiding architecture specs from version control.

## Last Successful Verification
- **Stage 2B Verification (`2026-11-10` on `chore/harness-memory-and-docs`)**:
  - `npx tsx scripts/engineering/architecture-check.ts --strict`: Passed (`112` files scanned, `0` cycles, `0` errors, `0` allowlisted exceptions).
  - `npx tsc --noEmit`: Passed (`0` errors).
  - `npm run lint`: Passed (`0` errors, `0` warnings).
  - `npx tsx scripts/test-pr3-customer-data-integrity.ts`: Passed (`33/33` tests including read-only `findLeadForGym` + backfill Test 29).
  - `npx tsx scripts/test-botsailor-webhook.ts`: Passed (multi-tenant 403 blocking & ingestion verified).
  - `npm run build` (`prisma generate && next build`): Passed (`5.1s` compile, `12.8s` TypeScript, `16/16` pages).

## Next Recommended Task
- **Stage 3 (`chore/harness-memory-and-docs`)**: Enforce `ensureSafeTestDatabase()` across all remaining `15` `scripts/test-*.ts` scripts, guard `test-deployed-botsailor.ts`, create `scripts/engineering/{health-check,test-summary,pr-readiness}.ts` + offline `scripts/unit-tests.ts`, update `package.json` workflow scripts, and add `.github/workflows/ci.yml` PR gates.
