# Code Health & Continuous Entropy Management

AI-assisted development accumulates complexity rapidly if left unchecked. GymFlow manages entropy using written Golden Principles ([`coding-standards.md`](../engineering/coding-standards.md)), structural linters (`eslint.config.mjs`, `architecture-check.ts`), and automated health checks (`code-health.ts`, `docs-check.ts`).

## Resolved Baseline Backlog (Stages 2–4)
1. **Lint Debt Elimination (`49 errors, 8 warnings` -> `0`, Stage 2A)**:
   - Replaced explicit `any` types, fixed `react-hooks/set-state-in-effect`, removed unused imports/variables, added Prettier formatting check.
2. **Verified Dead Code Removal (Stages 2B & 4)**:
   - Removed unused `LeadsTable.tsx`, `ChatbotSimulator.tsx`, `DashboardHeader.tsx`, `Sidebar.tsx`, `team-switcher.tsx`, `nav-main.tsx`, `nav-projects.tsx`, `SignOutButton.tsx`, and dead `src/lib/utils.ts`.
3. **Helper & Formatter Deduplication (Stages 2B & 4)**:
   - Consolidated `parseGender`, `parseAgeFromText`, `parseButtonReplyEcho` into [`customer-fields.ts`](../../src/service/parsers/customer-fields.ts) and profile precedence into [`profile-resolver.ts`](../../src/service/leads/profile-resolver.ts).
   - Centralized `formatDate`, `formatDateTime`, `formatCurrency`, and `toSafeISOString` into [`src/config/locale.ts`](../../src/config/locale.ts) (re-exported by [`ui-formatters.ts`](../../src/lib/ui-formatters.ts)).
4. **Monolith Decomposition (Stage 4)**:
   - Decomposed `src/lib/botsailor/service.ts` into `14` cohesive modules (`<= 402` lines) under [`src/service/botsailor/`](../../src/service/botsailor/ingestion.ts).
   - Split `ChatbotSetupManager.tsx`, `ClientsTable.tsx`, `PlansManager.tsx`, and `LeadDetailClient.tsx` into colocated `_components/` modules cleanly without altering UI styling or behavior.

## Remaining Warning-Level Watchlist
- **Medium/Large Legacy Files (`500`–`732` lines)**: [`TrialsTable.tsx`](../../src/app/trials/TrialsTable.tsx) (`732` lines) and legacy `src/lib/` modules (`gym-data.ts`, `chatbot-schema.ts`, `activity-matcher.ts`, `lead-mutations.ts`, `question-flow.ts`, `WhatsAppPreviewClient.tsx`, `plan-mutations.ts`) currently emit non-blocking `[LARGE_FILE]` warnings under `npm run code-health`.
- **Unused Dependencies & Scaffolded UI Primitives**: `code-health.ts` surfaces unimported runtime packages (`@neondatabase/serverless`, `server-only`) and 4 unused shadcn UI primitives (`alert.tsx`, `collapsible.tsx`, `switch.tsx`, `tabs.tsx`) as warnings pending explicit cleanup PRs.

## Automated Maintenance Execution
- **Local & PR Gate**: `npm run code-health` ([`code-health.ts`](../../scripts/engineering/code-health.ts)) and `npm run docs-check` ([`docs-check.ts`](../../scripts/engineering/docs-check.ts)) execute inside `npm run pr-check`.
- **Weekly Scheduled Workflow**: [`.github/workflows/maintenance.yml`](../../.github/workflows/maintenance.yml) runs `health`, `code-health`, `docs-check`, and `npm audit --omit=dev` weekly every Sunday at `03:00 UTC` (plus manual dispatch).
