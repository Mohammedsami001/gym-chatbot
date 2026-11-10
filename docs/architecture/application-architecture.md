# Application Architecture

GymFlow runs on Next.js 16.4 App Router (`cacheComponents: true`, `partialPrefetching: true`, Turbopack) with TypeScript 5 and React 19, organized cleanly across the six-layer dependency hierarchy (`Types -> Config -> Repo -> Service -> Runtime -> UI`).

## Repository Layout

| Directory | Layer(s) | Responsibility |
| :--- | :--- | :--- |
| `src/types/` | Types | Shared framework-free TypeScript domain interfaces and literal unions (`LeadStatus`, `Priority`, `SerializedPlan`). |
| `src/config/` | Config | Typed environment accessors (`env.ts`) and pure locale/currency formatters (`locale.ts`). |
| `src/repo/` & `src/lib/prisma.ts` | Repo | Lazy `Proxy`-initialized Prisma 7 singleton (`DATABASE_URL`-keyed) and WhatsApp webhook persistence adapter (`whatsapp-repo.ts`). |
| `src/service/botsailor/`, `src/service/` | Service | Decomposed BotSailor ingestion pipeline (`14` focused `<410`-line modules), canonical field parsers (`customer-fields.ts`), profile precedence resolver (`profile-resolver.ts`), and provider registry. |
| `src/lib/` | Service / Legacy | Core domain services (`gym-data.ts`, `*-mutations.ts`, `chatbot-config.ts`, `conversation/`, `whatsapp/`, `auth/{password,session,rate-limit,ownership}.ts`), plus compatibility barrels (`botsailor/service.ts`, `ui-formatters.ts`). |
| `src/runtime/` & `src/proxy.ts` | Runtime | Cookie wrappers (`cookies.ts`), SSR/action auth guards (`guards.ts`), Next.js cache bridge (`cache.ts`), cached dashboard queries (`gym-queries.ts`), and edge proxy session check. |
| `src/app/` & `src/components/` | UI / Runtime | App Router RSC pages (`page.tsx`), Server Actions (`actions.ts`), webhook handlers (`api/webhook/`), Client Components (`*Table.tsx`, `*Manager.tsx`, colocated `_components/`), and Radix/Tailwind UI primitives (`src/components/ui/*`). |
| `prisma/` | Schema | PostgreSQL schema (`schema.prisma`), SQL migrations (`migrations/`), and isolated local seed (`seed.ts`). |
| `scripts/` & `scripts/engineering/` | Ops / Harness | `20` DB-safety-guarded integration scripts, offline `unit-tests.ts`, `backfill-activity-sync.ts`, and composed harness checks (`health-check.ts`, `pr-readiness.ts`, `architecture-check.ts`, `code-health.ts`, `docs-check.ts`, `db-safety-check.ts`, `test-summary.ts`). |

## Cross-Cutting Mechanisms
- **Tenant Resolution**: Dashboard pages/actions obtain `gym.id` via `requirePageAuth()` or `requireActionAuth()` (`src/runtime/auth/guards.ts`). Webhooks resolve `gymId` via `WhatsAppIntegration.phoneNumberId` (Meta) or `resolveGym()` + shared/tenant webhook secret (`src/service/botsailor/tenant-resolver.ts`).
- **Cache Invalidations**: Mutating operations call `invalidateGymCache(gymId)` (`src/runtime/cache.ts` / `src/lib/cache/tenant-cache.ts`), bumping tenant generation, clearing matching entries, and calling `revalidateTag`. Server Actions also invoke `revalidatePath(...)` for affected UI routes.
- **Read-Path Purity**: Dashboard GET renders and RSC loaders (`findLeadForGym`, `getChatbotSetupStateForGym`) perform zero database mutations; explicit activity sync reconciliation runs via [`scripts/backfill-activity-sync.ts`](../../scripts/backfill-activity-sync.ts).
