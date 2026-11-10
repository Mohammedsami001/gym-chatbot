---
name: gymflow-db-ops
description: >-
  Use this skill when running GymFlow integration test suites, validating
  Prisma schema or migrations, running activity backfills, or auditing test
  script database safety guards.
---

# GymFlow Safe Database Operations & Integration Testing

Prevent accidental mutations against production databases during schema checks, backfills, or integration tests.

## Core Safeguards

- Production DB credentials must NEVER be targeted by [`seed.ts`](../../../prisma/seed.ts), `prisma migrate reset`, or test cleanup utilities.
- Integration test scripts MUST import and call `ensureSafeTestDatabase()` ([`test-db-safety.ts`](../../../scripts/test-db-safety.ts)) BEFORE touching `prisma` queries, and restrict synthetic test phones to `+91987650xxxx`.

## Procedures

1. **Validate Prisma 7 schema offline**:
   `npx prisma validate --config=prisma7.config.ts`
2. **Audit all test scripts statically for DB safety**:
   `npm run test:db-safety`
   Executes [`db-safety-check.ts`](../../../scripts/engineering/db-safety-check.ts) across all `scripts/test-*.ts` scripts.
3. **Run isolated integration tests safely**:
   - Ensure `TEST_DATABASE_URL` points to an isolated test database branch (or explicit local `ALLOW_DEV_DB_TESTING=true` with synthetic phones only).
   - Invoke directly via `npx tsx` (avoid PowerShell `npm run ... -- --flag` argument stripping):
     `npx tsx scripts/engineering/test-summary.ts --integration --match=test-pr3`
     or for individual suites: `npx tsx scripts/test-botsailor-webhook.ts`
4. **Run historical activity synchronization backfill** (operator CLI):
   - Preview safely: `npx tsx scripts/backfill-activity-sync.ts`
   - Apply explicitly: `npx tsx scripts/backfill-activity-sync.ts --apply`
5. **Reference**: [`docs/engineering/testing-strategy.md`](../../../docs/engineering/testing-strategy.md) and [`docs/operations/database-migrations.md`](../../../docs/operations/database-migrations.md).
