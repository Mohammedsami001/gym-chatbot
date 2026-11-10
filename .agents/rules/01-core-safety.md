---
trigger: always_on
---

# GymFlow Non-Negotiable Core Safety Rules

1. **Tenant Isolation**: Derive `gymId` exclusively from [`requirePageAuth()`](../../src/runtime/auth/guards.ts) / [`requireActionAuth()`](../../src/runtime/auth/guards.ts) or verified webhook credentials. Never accept or trust client-supplied `gymId` parameters.
2. **Database Safety**: Never run `prisma migrate reset`, unguarded delete scripts, or [`seed.ts`](../../prisma/seed.ts) against production. Integration test scripts MUST call `ensureSafeTestDatabase()` ([`test-db-safety.ts`](../../scripts/test-db-safety.ts)) before Prisma queries and restrict synthetic phones to `+91987650xxxx`.
3. **Secrets & PII**: Never read `.env` secrets to stdout, commit `.env*` files, or log customer answers/PII in error handlers.
4. **Read-Path Purity**: Never perform DB mutations inside GET endpoints or RSC page renders (`src/app/**/page.tsx`, `findLeadForGym`, `getChatbotSetupStateForGym`). Explicit state repair uses [`backfill-activity-sync.ts`](../../scripts/backfill-activity-sync.ts).
5. **PR Discipline**: Always branch off latest `main`, preserve the Next.js generated rules marker block in [`AGENTS.md`](../../AGENTS.md), and never mark a feature `verified` in [`feature_list.json`](../../feature_list.json) without passing checks.
