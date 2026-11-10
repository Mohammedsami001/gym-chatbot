# GymFlow — Agent Entry Point

GymFlow is a multi-tenant WhatsApp lead qualification, free-trial booking, and CRM dashboard for gyms.
Start every session by reading this file, [`agent-progress.md`](./agent-progress.md), [`feature_list.json`](./feature_list.json), and recent git status (`git status && git log -n 5 --oneline`). Do not rely on chat memory.

## Stack & Runtime
- **Framework**: Next.js 16.4 App Router (`cacheComponents: true`, `partialPrefetching: true`), React 19, TypeScript 5
- **Database**: Neon PostgreSQL + Prisma 7 (`@prisma/adapter-pg`, `prisma7.config.ts`, generated client in `src/generated/prisma`)
- **UI**: Tailwind CSS v4 + Radix UI (`src/components/ui/*` via `cn`)
- **Channels**: BotSailor Outbound Webhooks (`/api/webhook/botsailor`) and Meta WhatsApp Cloud API v22.0 (`/api/webhook/whatsapp`)
- **Deployment**: Vercel

## Architecture & Directory Map
- `src/app/` — Next.js App Router pages, Server Actions (`actions.ts`), and webhook API routes (`api/webhook/`)
- `src/proxy.ts` — Route guard checking session cookie presence (excludes `/api/webhook/*`)
- `src/components/` — Reusable UI primitives (`ui/`), shell (`dashboard/`, `app-sidebar.tsx`, `nav-user.tsx`)
- `src/lib/` — Auth, tenant cache, Prisma singleton, mutations, queries (`gym-data.ts`), `botsailor/`, `conversation/`, `whatsapp/`
- `prisma/` — Schema (`schema.prisma`), PostgreSQL migrations (`migrations/`), demo seed (`seed.ts`)
- `scripts/` — CLI provisioning, DB safety helper (`test-db-safety.ts`), integration scripts (`test-*.ts`)
- **Target Layer Hierarchy (Stage 2 enforcement)**: `Types -> Config -> Repo -> Service -> Runtime -> UI`. Lower layers must never import higher layers. See [`docs/architecture/dependency-rules.md`](./docs/architecture/dependency-rules.md).

## Core Engineering, Security & Database Rules
1. **Strict Tenant Isolation**: Derive `gymId` strictly from `requirePageAuth()` / `requireActionAuth()` (`src/lib/auth/guards.ts`) or verified webhook credentials — NEVER trust client-supplied `gymId`.
2. **Database Safety**: NEVER run destructive ops (`migrate reset`, unguarded cleanup, `seed.ts`) against production. Integration tests MUST call `ensureSafeTestDatabase()` (`TEST_DATABASE_URL` or `ALLOW_DEV_DB_TESTING=true` + synthetic phones `+91987650xxxx`).
3. **Secrets & Privacy**: Never read, print, or commit `.env` secrets or customer PII/answers in error logs.
4. **BotSailor Integrity**: Never treat historical `subscriber.custom_fields` as fresh questionnaire answers; never allow casual chat messages to overwrite verified form details; require explicit dates + unconsumed trial intent before booking trials.
5. **Git Workflow**: Branch off latest `main` (`feat/*`, `fix/*`, `chore/*`, `refactor/*`, `ci/*`). One coherent task per PR. Never work directly on `main` or mark a feature `verified` in `feature_list.json` until tests pass cleanly.

## Essential Commands
- `npm run dev` — Start local Next.js dev server
- `npx tsc --noEmit` — TypeScript check
- `npm run lint` — ESLint check (currently fails on baseline debt; tracked for Stage 2 repair)
- `npx prisma validate --config=prisma7.config.ts` — Validate Prisma schema
- `npm run build` — Run `prisma generate && next build`
- `npx tsx scripts/test-pr3-customer-data-integrity.ts` — Run PR 3 BotSailor integration suite (requires `TEST_DATABASE_URL` or `ALLOW_DEV_DB_TESTING=true`)

## Documentation Index
- **Architecture**: [`system-overview.md`](./docs/architecture/system-overview.md) | [`application-architecture.md`](./docs/architecture/application-architecture.md) | [`dependency-rules.md`](./docs/architecture/dependency-rules.md) | [`data-flow.md`](./docs/architecture/data-flow.md) | [`database-architecture.md`](./docs/architecture/database-architecture.md)
- **Engineering**: [`coding-standards.md`](./docs/engineering/coding-standards.md) | [`testing-strategy.md`](./docs/engineering/testing-strategy.md) | [`git-workflow.md`](./docs/engineering/git-workflow.md) | [`error-handling.md`](./docs/engineering/error-handling.md) | [`security-guidelines.md`](./docs/engineering/security-guidelines.md) | [`performance-guidelines.md`](./docs/engineering/performance-guidelines.md)
- **Integrations**: [`botsailor-integration.md`](./docs/integrations/botsailor-integration.md) | [`whatsapp-webhooks.md`](./docs/integrations/whatsapp-webhooks.md) | [`external-services.md`](./docs/integrations/external-services.md)
- **Operations**: [`deployment.md`](./docs/operations/deployment.md) | [`environment-variables.md`](./docs/operations/environment-variables.md) | [`database-migrations.md`](./docs/operations/database-migrations.md) | [`incident-response.md`](./docs/operations/incident-response.md)
- **Decisions & Maintenance**: [`adr-index.md`](./docs/decisions/adr-index.md) | [`code-health.md`](./docs/maintenance/code-health.md) | [`documentation-maintenance.md`](./docs/maintenance/documentation-maintenance.md)

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
