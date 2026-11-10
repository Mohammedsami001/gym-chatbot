# Dependency Rules & Target Six-Layer Architecture

To prevent agents and developers from introducing circular imports, UI-coupled business logic, or unguarded database access, GymFlow adopts a strict one-way dependency model adapted for Next.js App Router.

## One-Way Layer Hierarchy

```text
Types ──▶ Config ──▶ Repo ──▶ Service ──▶ Runtime ──▶ UI
```

**Rule:** Modules in any layer may **only** import from the same layer (where non-cyclic within cohesive sub-modules) or layers strictly to its **left**. Lower layers must **never** import higher layers.

| Layer | Responsibility | Permitted Dependencies | Target Code Locations |
| :--- | :--- | :--- | :--- |
| **1. Types** | Pure domain types, interfaces, enums, constants, pure validation schemas. Zero runtime framework or Prisma imports. | Standard TS primitives & pure Types modules | `src/types/`, `src/lib/botsailor/types.ts`, `src/lib/conversation/types.ts`, `src/lib/whatsapp/types.ts`, `src/lib/chatbot-schema.ts` |
| **2. Config** | Environment parsing/validation, static app constants, URL builders. | `Types`, Node builtins (`dotenv`) | `src/config/`, `src/lib/whatsapp/config.ts` |
| **3. Repo** | PostgreSQL persistence, Prisma queries, transactional helpers. Strictly tenant-scoped (`gymId`). No business policy or UI formatting. | `Types`, `Config`, `prisma`, `@/generated/prisma/client` | `src/repo/`, `src/lib/prisma.ts`, data access split from `gym-data.ts` & `*-mutations.ts` |
| **4. Service** | Domain rules, state machines, BotSailor normalization/ingestion, lead scoring, plan recommendations, auth crypto/session logic. Pure TypeScript decoupled from `next/*` request globals. | `Types`, `Config`, `Repo`, injected `Providers`, `node:crypto` | `src/service/`, `src/lib/conversation/*`, `src/lib/botsailor/*`, `src/lib/whatsapp/crypto.ts`, `src/lib/auth/password.ts` |
| **5. Runtime** | HTTP route handlers (`api/webhook/*`), Server Actions (`actions.ts`), Next.js `proxy.ts`, cache/cookie/navigation provider bindings, CLI scripts. | `Types`, `Config`, `Repo`, `Service`, `next/*` | `src/app/api/*`, `src/app/**/actions.ts`, `src/proxy.ts`, `scripts/*` |
| **6. UI** | App Router Server Pages (`page.tsx`), Client Components (`*Client.tsx`, `*Table.tsx`, `*Manager.tsx`), `src/components/*`, UI formatting & Tailwind style helpers. | `Types`, `UI` primitives, reads via `Repo`/`Service` view-model loaders & invokes `Runtime` Actions | `src/app/**/page.tsx`, `src/components/*`, `src/hooks/*`, `src/lib/utils.ts`, UI badge styles (`priority.ts`, `lead-status.ts`) |

## Cross-Cutting Provider Interfaces
To keep `Service` modules pure and runnable in unit tests without Next.js HTTP/React shims, cross-cutting capabilities sit behind explicit interfaces bound in `Runtime`:
- **Auth Context Provider**: `requirePageAuth`, `requireActionAuth` (`src/lib/auth/guards.ts`) adapt Next.js `cookies()` / `redirect()` into verified `{ gym, account, session }`.
- **Cache Invalidation Provider**: `Service` & `Runtime` trigger an injected/decoupled cache invalidator rather than hardcoding `next/cache` `revalidateTag` inside pure domain services.
- **Telemetry / Logger Interface**: Standardized structured error and webhook diagnostic logging without exposing secrets or PII.
- **External Transport Provider**: `sendWhatsAppCloudApiMessage` (`src/lib/whatsapp/adapter.ts`) accepts `mockSender` injection for offline tests.

## Current Baseline Violations (Stage 0 Audit -> Scheduled for Stage 2)
The current codebase has **0 import cycles**, but has the following boundary violations tracked for incremental Stage 2 remediation:
1. `src/app/clients/page.tsx` and `src/app/leads/[leadId]/page.tsx` import `botsailor/activity-matcher` directly and execute customer profile merging inside UI Server Components.
2. `src/app/leads/[leadId]/LeadDetailClient.tsx` (`'use client'`) imports types from `@/generated/prisma/client`.
3. `src/app/preview/WhatsAppPreviewClient.tsx` imports Server Actions from redirected `@/app/simulator/actions`.
4. `src/app/api/webhook/whatsapp/route.ts` directly imports `@/lib/prisma` to query `whatsAppIntegration`.
5. `src/lib/cache/tenant-cache.ts`, `src/lib/auth/cookies.ts`, `src/lib/auth/guards.ts`, and `src/lib/gym-data.ts` import `next/cache`, `next/headers`, `next/navigation`, or `react` inside `src/lib/`.
6. `findLeadForGym()` and `ensureDraftExistsForGym()` execute database writes inside read loaders called on GET renders.

## Exceptions Policy
- **ESLint `no-restricted-imports` + `scripts/engineering/architecture-check.ts`** (introduced in Stage 2) enforce this graph mechanically.
- Any temporary exception requires an explicit inline comment explaining the technical reason and a tracked ADR or cleanup item in [`agent-progress.md`](../../agent-progress.md).
