# ADR-0002: Neon PostgreSQL with Prisma ORM 7 PG Adapter and Dual URLs

* **Status:** Accepted *(Reconstructed from existing codebase on `2026-11-10`; original migrations `2026-10-23`)*
* **Origin:** Reconstructed from `prisma/schema.prisma`, `prisma7.config.ts`, `src/lib/prisma.ts`, `package.json`
* **Related Implementation:** [`prisma/schema.prisma`](../../../prisma/schema.prisma), [`prisma7.config.ts`](../../../prisma7.config.ts), [`src/lib/prisma.ts`](../../../src/lib/prisma.ts)

## Context & Problem
GymFlow stores multi-tenant relational entities (`Gym`, `Customer`, `Lead`, `EnquirySession`, `AnswerHistory`, `MembershipPlan`, `TrialRequest`, `ActivityEvent`, WhatsApp transport logs) in serverless Vercel functions targeting Neon PostgreSQL. Transaction poolers (PgBouncer) reject Prisma migration advisory locks/DDL, whereas stateless Lambdas exhaust direct database connections under webhook concurrency.

## Decision
Use PostgreSQL via Prisma 7.10.1 generating into `src/generated/prisma` (`provider = "prisma-client"`), connecting at runtime through `@prisma/adapter-pg` against pooled `DATABASE_URL` (`sslmode=verify-full` sanitized), while configuring `prisma7.config.ts` to use direct `DIRECT_URL` strictly for CLI migrations. Multi-tenant partitioning uses `gymId` foreign keys and composite unique keys (`[gymId, phoneE164]`) rather than per-tenant schemas.

## Consequences
* **Positive:** Connection pooling works cleanly in serverless Lambdas while Prisma migrations apply cleanly over `DIRECT_URL`; strong relational integrity across `AnswerHistory` revisions and cascade deletions.
* **Tradeoffs:** Client Components cannot directly import runtime Prisma Decimal objects (requiring `Number(...)` serialization); every query/mutation must strictly scope `gymId` in application code because all gyms share tables.
