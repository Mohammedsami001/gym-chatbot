# GymFlow — Agent Progress Log

This file serves as persistent session memory across AI-assisted engineering sessions. Update it after completing coherent tasks, PRs, or verifications. Do not treat it as a replacement for Git history.

---

## Current Implementation State (as of 2026-11-10)
- **Default Branch (`main`)**: `ba062be` (includes PR #16 `feat/pr3-customer-data-integrity` merged cleanly).
- **Active Harness Initiative Branch**: `chore/harness-memory-and-docs` (Stage 1 of Full Codebase Harness Engineering Initiative).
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

## Known Issues & Active Technical Debt Queue
- **ESLint Baseline Failures (49 errors, 8 warnings)**: `@typescript-eslint/no-explicit-any` across `botsailor/service.ts`, `api/webhook/botsailor/route.ts`, `scripts/test-pr*.ts`; `react-hooks/set-state-in-effect` in `src/app/clients/ClientsTable.tsx:183`; unused vars (`Stage 2A` target).
- **Architectural Boundary Violations**: UI pages (`clients/page.tsx`, `leads/[leadId]/page.tsx`) directly import `@/lib/botsailor/activity-matcher`; `LeadDetailClient.tsx` imports `@/generated/prisma/client`; `findLeadForGym` & `ensureDraftExistsForGym` mutate DB on read (`Stage 2B` target).
- **Test DB Safety Gap**: `15` of `20` scripts in `scripts/test-*.ts` do not call `ensureSafeTestDatabase()`, and `scripts/test-deployed-botsailor.ts` defaults to production Vercel URL (`Stage 3` target).
- **Zero CI/CD Gates**: `.github/workflows/` does not exist yet (`Stage 3` target).
- **Code Bloat & Dead Code**: `src/lib/botsailor/service.ts` (`2,984` lines); duplicated `parseGender`, `parseButtonReplyEcho`, age/trial date parsers; unused `LeadsTable.tsx`, `ChatbotSimulator.tsx`, `components/dashboard/Sidebar.tsx`, `team-switcher.tsx`, `nav-main.tsx`, `nav-projects.tsx` (`Stage 2B` / `Stage 4` targets).
- **Local CLI Constraints**: `gh` (GitHub CLI) and `rg` (ripgrep) are not installed in this environment.

## Important Discoveries
- Next.js `16.4` `next dev` automatically maintains the `<!-- BEGIN/END:nextjs-agent-rules -->` marker block inside `AGENTS.md` via `node_modules/next/dist/server/lib/generate-agent-files.js`; removing or editing inside those markers creates noisy dirty diffs.
- `cn` (`^0.5.1`) is actively used by `src/lib/utils.ts` and all `src/components/ui/*` files (`shadcn-ui/cn` replacement for `clsx + tailwind-merge`), so it must NOT be uninstalled.
- `.gitignore` previously ignored all of `docs/`, hiding architecture specs from version control.

## Last Successful Verification
- **Stage 1 Verification (`2026-11-10` on `chore/harness-memory-and-docs`)**:
  - Link/JSON check: `32` markdown files, `15` `feature_list.json` entries, `0` errors (`AGENTS.md`: 53 lines).
  - `npx tsc --noEmit`: Passed (`0` errors).
  - `npx prisma validate --config=prisma7.config.ts`: Passed.
  - `npm audit --omit=dev`: `0` vulnerabilities (`shadcn@^4.23.0` moved to `devDependencies`).
  - `npm run build` (`prisma generate && next build`): Passed (`20.8s` compile, `30.3s` TS, `16/16` pages generated).
- **PR 3 Data Integrity Suite (`npx tsx scripts/test-pr3-customer-data-integrity.ts`)**: Passed `33/33` assertions on `a67193a` (merged into `main` at `ba062be`).

## Next Recommended Task
- Complete verification of Stage 1 (`chore/harness-memory-and-docs`), merge PR 1 into `main`, then begin **Stage 2A (`chore/harness-lint-and-layer-enforcement`)**: fix all 49 ESLint errors, add `.prettierrc`, configure ESLint `no-restricted-imports`, circular dependency detection, and `scripts/engineering/architecture-check.ts`.
