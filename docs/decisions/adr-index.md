# Architecture Decision Records (ADR Index)

> Decisions `0001`–`0005` were **reconstructed from the existing repository code, migrations, and commit history** during the Stage 1 Harness Engineering Initiative so future agents understand _why_ GymFlow is shaped the way it is without inventing historical rationale. New architectural decisions begin at `0006`.

|                                               ID                                                | Title                                                                 | Status   |             Date             | Origin                                                                                  |
| :---------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------- | :------- | :--------------------------: | :-------------------------------------------------------------------------------------- |
|          [0001](./architecture-decisions/0001-nextjs-app-router-and-server-actions.md)          | Next.js App Router with Server Actions and Proxy Guard                | Accepted | 2026-10-23 (Rec. 2026-11-10) | **Reconstructed** from `package.json`, `next.config.ts`, `src/proxy.ts`                 |
|            [0002](./architecture-decisions/0002-postgresql-prisma7-neon-adapter.md)             | Neon PostgreSQL with Prisma ORM 7 PG Adapter & Dual URLs              | Accepted | 2026-10-23 (Rec. 2026-11-10) | **Reconstructed** from `prisma/schema.prisma`, `prisma7.config.ts`, `src/lib/prisma.ts` |
|           [0003](./architecture-decisions/0003-dual-whatsapp-channel-architecture.md)           | Dual WhatsApp Channel Architecture (BotSailor + Meta Cloud API)       | Accepted | 2026-11-06 (Rec. 2026-11-10) | **Reconstructed** from `src/app/api/webhook/`, `git log`, PRs #1–#16                    |
|           [0004](./architecture-decisions/0004-database-sessions-and-scrypt-auth.md)            | Database-Backed Sessions with Scrypt & Per-Account Lockout            | Accepted | 2026-10-24 (Rec. 2026-11-10) | **Reconstructed** from `prisma/migrations/20261024*`, `src/lib/auth/*`                  |
|          [0005](./architecture-decisions/0005-in-memory-generational-tenant-cache.md)           | In-Memory Generational Tenant Cache with Promise Coalescing           | Accepted | 2026-11-01 (Rec. 2026-11-10) | **Reconstructed** from `src/lib/cache/tenant-cache.ts`, `src/lib/gym-data.ts`           |
|              [0006](./architecture-decisions/0006-six-layer-dependency-harness.md)              | Six-Layer One-Way Dependency Harness for GymFlow                      | Accepted |          2026-11-10          | **New Decision** (Stage 1 Proposed; Enforced in Stage 2B)                               |
|       [0007](./architecture-decisions/0007-enquiry-session-lifecycle-and-abandonment.md)        | Enquiry Session Lifecycle & Dual 24-Hour Abandonment Strategy         | Accepted |          2026-11-11          | **New Decision** (PR4 Session Lifecycle)                                                |
|         [0008](./architecture-decisions/0008-webhook-idempotency-retry-and-recovery.md)         | Persistent Webhook Idempotency, Bounded Retries & Staff Recovery      | Accepted |          2026-11-11          | **New Decision** (PR5 Webhook Reliability)                                              |
| [0009](./architecture-decisions/0009-crm-lifecycle-enquiry-progress-and-followup-management.md) | CRM Lead Lifecycle, Monotonic Enquiry Progress & Follow-up Management | Accepted |          2026-11-13          | **New Decision** (PR6 CRM Lifecycle & Follow-up)                                        |
|        [0010](./architecture-decisions/0010-clients-crm-dashboard-experience.md)         | Complete Clients CRM Dashboard & Management Experience                | Accepted |          2026-11-13          | **New Decision** (PR7 Clients CRM Dashboard Experience)                                 |
| [0011](./architecture-decisions/0011-e2e-testing-production-readiness-and-stabilisation.md) | End-to-End Testing, Production Readiness & System Verification        | Accepted |          2026-11-13          | **New Decision** (PR8 End-to-End Testing & Production Readiness)                         |
| [0012](./architecture-decisions/0012-multi-tenant-saas-architecture-and-guided-meta-authorization.md) | Multi-Tenant SaaS Architecture, Guided Meta Authorization & Central BotSailor Operations | Accepted | 2026-11-13 | **New Decision** (Multi-Tenant SaaS Milestone 1) |

## Creating New ADRs

1. Increment the numeric prefix (`0009-<slug>.md`).
2. Document Context, Problem, Options Considered, Decision, Consequences, Date, and Related Implementation.
3. Register the entry in this index.
