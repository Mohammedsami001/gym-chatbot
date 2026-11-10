# GymFlow — Agent Progress Log

This file serves as persistent session memory across AI-assisted engineering sessions. Update it after completing coherent tasks, PRs, or verifications. Do not treat it as a replacement for Git history.

---

## Current Implementation State (as of 2026-11-10)
- **Default Branch (`main`)**: `ba062be` (includes PR #16 `feat/pr3-customer-data-integrity` merged cleanly).
- **Active Harness Initiative Branch**: `chore/harness-memory-and-docs` (stacked Stage 1 -> Stage 2A complete; starting Stage 2B).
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
   - Eliminated all `49` ESLint errors and `8` warnings (`npm run lint` -> `0 errors, 0 warnings`).
   - Replaced `any` types in `src/lib/botsailor/service.ts`, `src/app/api/webhook/botsailor/route.ts`, and `scripts/test-*.ts`; fixed `ClientsTable.tsx` React 19 `react-hooks/set-state-in-effect`; added `512KB` payload ceiling and guarded error logging on `botsailor/route.ts`.
   - Installed `prettier` (`devDependencies`), configured `.prettierrc`, `.prettierignore`, and `.editorconfig`.
   - Added ESLint `no-restricted-imports` layer rules (`eslint.config.mjs`) and AST + cycle checker [`scripts/engineering/architecture-check.ts`](scripts/engineering/architecture-check.ts) (`0` cycles, `0` un-tracked boundary errors, `13` documented Stage 2B allowlisted items).

## Known Issues & Active Technical Debt Queue
- **Remaining Stage 2B Architectural Exceptions (13 allowlisted edges)**: Tracked explicitly in `scripts/engineering/architecture-check.ts` (`clients/page.tsx`, `leads/[leadId]/page.tsx`, `LeadDetailClient.tsx`, `TrialsTable.tsx`, `PlansManager.tsx`, `WhatsAppPreviewClient.tsx`, `whatsapp/route.ts`, `conversation/types.ts`, `auth/{cookies,guards}.ts`, `cache/tenant-cache.ts`, `gym-data.ts`).
- **Read-Path DB Mutations**: `findLeadForGym()` and `ensureDraftExistsForGym()` still perform DB writes during reads (`Stage 2B` target).
- **Test DB Safety Gap**: `15` of `20` scripts in `scripts/test-*.ts` do not call `ensureSafeTestDatabase()`, and `scripts/test-deployed-botsailor.ts` defaults to production Vercel URL (`Stage 3` target).
- **Zero CI/CD Gates**: `.github/workflows/` does not exist yet (`Stage 3` target).
- **Code Bloat & Dead Code**: `src/lib/botsailor/service.ts` (`~3,000` lines); duplicated parsers; unused `LeadsTable.tsx`, `ChatbotSimulator.tsx`, `components/dashboard/Sidebar.tsx`, `team-switcher.tsx`, `nav-main.tsx`, `nav-projects.tsx` (`Stage 2B` / `Stage 4` targets).
- **Local CLI Constraints**: `gh` (GitHub CLI) and `rg` (ripgrep) are not installed in this environment.

## Important Discoveries
- Next.js `16.4` `next dev` automatically maintains the `<!-- BEGIN/END:nextjs-agent-rules -->` marker block inside `AGENTS.md` via `node_modules/next/dist/server/lib/generate-agent-files.js`; removing or editing inside those markers creates noisy dirty diffs.
- `cn` (`^0.5.1`) is actively used by `src/lib/utils.ts` and all `src/components/ui/*` files (`shadcn-ui/cn` replacement for `clsx + tailwind-merge`), so it must NOT be uninstalled.
- `.gitignore` previously ignored all of `docs/`, hiding architecture specs from version control.
- Running AST architecture verification discovered 3 additional client/framework boundary violations beyond Stage 0 audit: `PlansManager.tsx -> @/lib/plan-mutations`, `TrialsTable.tsx -> @/generated/prisma/client`, and `gym-data.ts -> react`.

## Last Successful Verification
- **Stage 2A Verification (`2026-11-10` on `chore/harness-memory-and-docs`)**:
  - `npx tsx scripts/engineering/architecture-check.ts`: Passed (`107` files scanned, `0` cycles, `0` errors, `13` tracked Stage 2B exceptions).
  - `npx tsc --noEmit`: Passed (`0` errors).
  - `npm run lint`: Passed (`0` errors, `0` warnings).
  - `npx prettier --check eslint.config.mjs scripts/engineering/architecture-check.ts`: Passed.
- **Stage 1 Verification (`2026-11-10`)**:
  - `npx prisma validate --config=prisma7.config.ts`, `npm audit --omit=dev` (`0` vulnerabilities), `npm run build` (`16/16` pages).
- **PR 3 Data Integrity Suite (`npx tsx scripts/test-pr3-customer-data-integrity.ts`)**: Passed `33/33` assertions on `a67193a` (merged into `main` at `ba062be`).

## Next Recommended Task
- **Stage 2B (`chore/harness-memory-and-docs`)**: Eliminate all `13` allowlisted boundary exceptions (`architecture-check.ts --strict` -> `0` errors), remove read-path DB mutations + add `scripts/backfill-activity-sync.ts`, remove verified dead UI files, consolidate duplicate parsers/formatters, and harden multi-tenant `resolveGym`.
