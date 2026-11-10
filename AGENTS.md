# GymFlow — Agent Entry Point

GymFlow is a multi-tenant WhatsApp lead qualification, free-trial booking, and CRM dashboard for gyms.
Start every session by reading this file, [`agent-progress.md`](./agent-progress.md), [`feature_list.json`](./feature_list.json), and `git status && git log -n 5 --oneline`. Do not rely on chat memory.

## Stack & Runtime
- **Framework**: Next.js 16.4 App Router (`cacheComponents: true`, `partialPrefetching: true`), React 19, TypeScript 5
- **Database**: Neon PostgreSQL + Prisma 7 (`@prisma/adapter-pg`, `prisma7.config.ts`, generated client in `src/generated/prisma`)
- **UI**: Tailwind CSS v4 + Radix UI (`src/components/ui/*` via `cn`)
- **Channels**: BotSailor Outbound Webhooks (`/api/webhook/botsailor`) and Meta WhatsApp Cloud API v22.0 (`/api/webhook/whatsapp`)
- **Agent Workspace**: `.agents/rules/` (`always_on` + `model_decision`) and on-demand `.agents/skills/`

## Architecture & Directory Map
- **Six-Layer Dependency Order (enforced)**: `Types -> Config -> Repo -> Service -> Runtime -> UI`. Lower layers never import higher layers ([`dependency-rules.md`](./docs/architecture/dependency-rules.md)).
- `src/types/`, `src/config/`, `src/repo/`, `src/service/`, `src/runtime/` — Layered domain contracts, config, DB/cache repo wrappers, BotSailor/lead services, and Next.js server/auth runtime
- `src/app/` — Next.js App Router pages, Server Actions (`actions.ts`), colocated `_components/` UI modules, and webhook API routes (`api/webhook/`)
- `src/lib/` — Prisma lazy proxy singleton, WhatsApp state machine, auth/cache core, mutations, and compatibility barrels
- `scripts/engineering/` — `architecture-check.ts`, `db-safety-check.ts`, `code-health.ts`, `docs-check.ts`, `health-check.ts`, `test-summary.ts`, `pr-readiness.ts`

## Core Engineering, Security & Database Rules
1. **Strict Tenant Isolation**: Derive `gymId` strictly from `requirePageAuth()` / `requireActionAuth()` ([`src/runtime/auth/guards.ts`](./src/runtime/auth/guards.ts)) or verified webhook credentials — NEVER trust client-supplied `gymId`.
2. **Database Safety**: NEVER run destructive ops (`migrate reset`, unguarded cleanup, `seed.ts`) against production. Integration tests MUST call `ensureSafeTestDatabase()` (`TEST_DATABASE_URL` or `ALLOW_DEV_DB_TESTING=true` + synthetic phones `+91987650xxxx`).
3. **Read-Path Purity & Secrets**: Never mutate DB rows inside GET/RSC reads or print/commit `.env` secrets or customer PII.
4. **BotSailor Integrity**: Never treat historical `subscriber.custom_fields` as fresh answers; require explicit dates + unconsumed trial intent before booking trials; never reopen `CONVERTED`/`LOST` leads automatically.
5. **Git & CI Workflow**: Branch off `main`; run `npm run pr-check` + relevant integration tests before marking any entry `verified` in `feature_list.json`. Note: `gh` and `rg` are not installed on Windows — use `git grep`.

## Essential Commands
- `npm run dev` — Start local Next.js dev server
- `npm run health` — Fast check (architecture, DB safety, `tsc`, `eslint`, `prisma validate`, unit tests)
- `npm run pr-check` — Full 11-gate PR check (`format:check`, `test:arch`, `code-health`, `docs-check`, `test:db-safety`, `typecheck`, `lint`, `prisma validate`, `test:unit`, `audit`, `build`)
- `npm run code-health` & `npm run docs-check` — Entropy, dead code, markdown link, and `.env.example` checks
- `npx tsx scripts/engineering/test-summary.ts --integration --match=test-pr` — Isolated integration suite (avoid `npm run ... -- --flag` on PowerShell)

## Documentation Index
- **Architecture**: [`system-overview.md`](./docs/architecture/system-overview.md) | [`application-architecture.md`](./docs/architecture/application-architecture.md) | [`dependency-rules.md`](./docs/architecture/dependency-rules.md) | [`data-flow.md`](./docs/architecture/data-flow.md) | [`database-architecture.md`](./docs/architecture/database-architecture.md)
- **Engineering & Tooling**: [`agent-tooling.md`](./docs/engineering/agent-tooling.md) | [`coding-standards.md`](./docs/engineering/coding-standards.md) | [`testing-strategy.md`](./docs/engineering/testing-strategy.md) | [`git-workflow.md`](./docs/engineering/git-workflow.md) | [`error-handling.md`](./docs/engineering/error-handling.md) | [`security-guidelines.md`](./docs/engineering/security-guidelines.md) | [`performance-guidelines.md`](./docs/engineering/performance-guidelines.md)
- **Integrations**: [`botsailor-integration.md`](./docs/integrations/botsailor-integration.md) | [`whatsapp-webhooks.md`](./docs/integrations/whatsapp-webhooks.md) | [`external-services.md`](./docs/integrations/external-services.md)
- **Operations**: [`deployment.md`](./docs/operations/deployment.md) | [`environment-variables.md`](./docs/operations/environment-variables.md) | [`database-migrations.md`](./docs/operations/database-migrations.md) | [`incident-response.md`](./docs/operations/incident-response.md)
- **Decisions & Maintenance**: [`adr-index.md`](./docs/decisions/adr-index.md) | [`code-health.md`](./docs/maintenance/code-health.md) | [`documentation-maintenance.md`](./docs/maintenance/documentation-maintenance.md)

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
