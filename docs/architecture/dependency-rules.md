# Dependency Rules & Target Six-Layer Architecture

To prevent agents and developers from introducing circular imports, UI-coupled business logic, or unguarded database access, GymFlow adopts a strict one-way dependency model adapted for Next.js App Router.

## One-Way Layer Hierarchy

```text
Types ──▶ Config ──▶ Repo ──▶ Service ──▶ Runtime ──▶ UI
```

**Rule:** Modules in any layer may **only** import from the same layer (where non-cyclic within cohesive sub-modules) or layers strictly to its **left**. Lower layers must **never** import higher layers.

| Layer | Responsibility | Permitted Dependencies | Actual Code Locations |
| :--- | :--- | :--- | :--- |
| **1. Types** | Pure domain types, interfaces, enums, constants, pure validation schemas. Zero runtime framework or Prisma imports. | Standard TS primitives & pure Types modules | `src/types/`, `src/lib/botsailor/types.ts`, `src/lib/conversation/types.ts`, `src/lib/whatsapp/types.ts`, `src/lib/chatbot-schema.ts` |
| **2. Config** | Environment parsing/validation, static app constants, URL builders. | `Types`, Node builtins (`dotenv`) | `src/config/`, `src/lib/whatsapp/config.ts` |
| **3. Repo** | PostgreSQL persistence, Prisma queries, transactional helpers. Strictly tenant-scoped (`gymId`). No business policy or UI formatting. | `Types`, `Config`, `prisma`, `@/generated/prisma/client` | `src/repo/`, `src/lib/prisma.ts` |
| **4. Service** | Domain rules, state machines, BotSailor normalization/ingestion, lead profile resolution, parsers, auth crypto/session/ownership logic, tenant cache store. Pure TypeScript decoupled from `next/*` and `react`. | `Types`, `Config`, `Repo`, `Service` providers, `node:crypto` | `src/service/`, `src/lib/botsailor/*`, `src/lib/conversation/*`, `src/lib/whatsapp/*`, `src/lib/auth/*`, `src/lib/cache/*`, `src/lib/{gym-data,lead-mutations,plan-mutations,trial-mutations,chatbot-config}.ts` |
| **5. Runtime** | HTTP route handlers (`api/webhook/*`), Server Actions (`actions.ts`), Next.js `proxy.ts`, Next/React cache/cookie/guard bindings (`src/runtime/`), CLI scripts. | `Types`, `Config`, `Repo`, `Service`, `next/*`, `react` | `src/runtime/`, `src/app/api/*`, `src/app/**/actions.ts`, `src/proxy.ts`, `scripts/*` |
| **6. UI** | App Router Server Pages (`page.tsx`), Client Components (`*Client.tsx`, `*Table.tsx`, `*Manager.tsx`), `src/components/*`, UI formatting & Tailwind style helpers. | `Types`, `UI` primitives, reads via `Runtime` query wrappers & invokes `Runtime` Actions | `src/app/**/page.tsx`, `src/components/*`, `src/hooks/*`, `src/lib/{utils,priority,lead-status,ui-formatters}.ts` |

## Cross-Cutting Provider Interfaces
To keep `Service` modules pure and runnable in unit tests without Next.js HTTP/React shims, cross-cutting capabilities sit behind explicit interfaces bound in `Runtime`:
- **Auth Context Provider**: `requirePageAuth`, `requireActionAuth`, `getCurrentGym`, and session cookie helpers live in `src/runtime/auth/` (`cookies()` / `redirect()` / `React.cache()`), backed by pure service session/scrypt/ownership modules in `src/lib/auth/`.
- **Cache Invalidation Provider**: `Service` & `TenantCache` trigger registered callbacks via `src/service/providers.ts` (`registerTagInvalidator` / `notifyTagInvalidation`), while `src/runtime/cache.ts` binds Next.js `revalidateTag`.
- **Telemetry / Logger Interface**: Standardized `StructuredLogger` (`sanitizeLogContext`) in `src/service/providers.ts` redacts secrets and sensitive keys cleanly.
- **External Transport Provider**: `sendWhatsAppCloudApiMessage` (`src/lib/whatsapp/adapter.ts`) accepts `mockSender` injection for offline tests.

## Enforcement Status
All baseline architectural boundary violations identified in Stage 0 were resolved in Stage 2B:
- **Import cycles**: `0`
- **Allowlisted exceptions**: `0` (strict enforcement enabled cleanly across all 6 layers)
- **ESLint `no-restricted-imports` + `scripts/engineering/architecture-check.ts`**: Block reverse layer dependencies, Next/React leakage into lower layers, direct `@/generated/prisma/*` imports inside Client Components, direct Prisma/matcher usage in Pages/API routes, and deprecated `/simulator/*` or dead UI imports.

## Exceptions Policy
- Any future exception must first try introducing a typed DTO in `src/types/`, a repository query in `src/repo/`, or a provider interface in `src/service/providers.ts`.
- Temporary exceptions require an explicit inline justification, an ADR in [`adr-index.md`](../decisions/adr-index.md), and a tracked debt item in [`agent-progress.md`](../../agent-progress.md).
