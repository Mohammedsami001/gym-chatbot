# Code Health & Continuous Entropy Management

AI-assisted development accumulates complexity rapidly if left unchecked. GymFlow manages entropy using written Golden Principles ([`coding-standards.md`](../engineering/coding-standards.md)), structural linters (Stage 2), and automated periodic health inspections (Stage 4).

## Tracked Code-Health Backlog (Baseline from Stage 0)
1. **Lint Debt Elimination (`49 errors, 8 warnings` -> Stage 2A)**:
   - Replace explicit `any` types in `botsailor/service.ts`, `api/webhook/botsailor/route.ts`, and `test-pr*.ts`.
   - Fix `react-hooks/set-state-in-effect` in `src/app/clients/ClientsTable.tsx:183`.
   - Remove unused imports and variables.
2. **Verified Dead Code Removal (Stage 2B)**:
   - `src/app/leads/LeadsTable.tsx` (335 lines)
   - `src/app/simulator/ChatbotSimulator.tsx` (579 lines) after relocating `simulator/actions.ts` under `/preview`
   - `src/components/dashboard/Sidebar.tsx` (356 lines)
   - Unused shadcn template scaffolding: `team-switcher.tsx`, `nav-main.tsx`, `nav-projects.tsx`
   - Voided unused props in `src/components/app-sidebar.tsx`
3. **Helper & Parser Deduplication (Stage 2B)**:
   - Consolidate duplicate `parseGender`, `parseButtonReplyEcho`, `parseAge`/`parseAgeFromText`, and trial date resolvers across `botsailor/*` and `conversation/*`.
   - Centralize `formatDate`, `formatDateTime`, and `formatCurrency` currently duplicated across 4 UI/mutation files.
4. **Monolith Decomposition (Stage 4)**:
   - Break `src/lib/botsailor/service.ts` (`2,984` lines) into small single-purpose modules cleanly separated across `Types`, `Repo`, and `Service`.
   - Split oversized UI Client Components (`ChatbotSetupManager.tsx` 1,963 lines, `ClientsTable.tsx` 1,643 lines, `PlansManager.tsx` 924 lines, `LeadDetailClient.tsx` 813 lines) into focused subcomponents.

## Maintenance Execution Strategy
- **Stage 4 Scripted Detection**: `scripts/engineering/code-health.ts` will scan for oversized files (`>500` lines), unused exports/files, unused dependencies, circular imports, explicit `any`, and missing test safety guards.
- **Scheduled Maintenance**: Because Antigravity's `schedule` tool only notifies active interactive sessions, autonomous weekly repository hygiene scans run via **GitHub Actions cron** (`.github/workflows/maintenance.yml`), producing small focused PRs rather than silent mass rewrites.
