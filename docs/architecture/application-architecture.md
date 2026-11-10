# Application Architecture

GymFlow runs on Next.js 16 App Router (`cacheComponents: true`, `partialPrefetching: true`, Turbopack) with TypeScript 5 and React 19.

## Repository Layout

| Directory | Responsibility | Notes / Audit Findings |
| :--- | :--- | :--- |
| `src/app/` | Routes, Server Actions (`actions.ts`), API route handlers (`api/webhook/`), Client Components (`*Table.tsx`, `*Manager.tsx`) | Contains redirected routes (`/leads` -> `/clients`, `/simulator` -> `/preview`); `/preview` imports `@/app/simulator/actions`. |
| `src/proxy.ts` | Next.js 16 edge proxy checking `gymflow_session` cookie presence on protected prefixes | Excludes `/api/webhook/*`; actual DB auth validation runs in `requirePageAuth`/`requireActionAuth`. |
| `src/components/` | Shadcn/Radix UI primitives (`ui/`), `DashboardShell`, `AppSidebar`, `NavUser` | Legacy `dashboard/Sidebar.tsx`, `team-switcher.tsx`, `nav-main.tsx`, `nav-projects.tsx` are unused dead scaffolding slated for Stage 2 removal. |
| `src/lib/auth/` | Scrypt hashing (`password.ts`), DB sessions (`session.ts`), lockout (`rate-limit.ts`), cookies (`cookies.ts`), guards (`guards.ts`) | `cookies.ts` wraps `next/headers`; `guards.ts` wraps `react.cache` and `next/navigation`. |
| `src/lib/cache/` | Generational in-memory multi-tenant cache (`tenant-cache.ts`) | Couples `revalidateTag` (`next/cache`) with process-local `Map`. |
| `src/lib/botsailor/` | Webhook payload parser & ingestion (`service.ts`), timeline matcher (`activity-matcher.ts`), payload types (`types.ts`) | `service.ts` is currently `2,984` lines (scheduled for Stage 4 decomposition). |
| `src/lib/conversation/` | Provider-agnostic WhatsApp state machine (`engine.ts`, `question-flow.ts`, `intent-handler.ts`, `session-manager.ts`, `answer-store.ts`, `customer-lead.ts`, `trial-service.ts`, `recommendations.ts`, `idempotency.ts`, `phone.ts`, `types.ts`) | Clean modular design; some helpers (`phone.ts`, `question-flow.ts`, `session-manager.ts`) are reused by BotSailor, while `parseGender` / `trial-service` overlap with `botsailor/`. |
| `src/lib/whatsapp/` | Meta Graph API config (`config.ts`), AES-256-GCM & HMAC-SHA256 (`crypto.ts`), HTTP dispatcher (`adapter.ts`), transactional outbox (`outbound.ts`), payload builders (`payloads.ts`), types (`types.ts`) | Configured for Graph API `v22.0`. |
| `src/lib/*-mutations.ts`, `gym-data.ts`, `chatbot-config.ts`, `chatbot-schema.ts` | Read loaders, mutation workflows, questionnaire validation, priority/status styles (`priority.ts`, `lead-status.ts`) | `findLeadForGym()` and `ensureDraftExistsForGym()` currently perform writes on GET/render paths (scheduled for Stage 2B decoupling). |
| `prisma/` | PostgreSQL schema (`schema.prisma`), SQL migrations (`migrations/`), local demo seed (`seed.ts`) | Generated Prisma Client outputs to `src/generated/prisma` (gitignored). |
| `scripts/` | DB safety guard (`test-db-safety.ts`), owner provisioning (`provision-gym-login.ts`), 20 `test-*.ts` verification scripts | 15 legacy test scripts still omit `ensureSafeTestDatabase()` (scheduled for Stage 3). |

## Cross-Cutting Mechanisms
- **Tenant Resolution**: Dashboard pages/actions obtain `gym.id` via `requirePageAuth()` or `requireActionAuth()` (`src/lib/auth/guards.ts`). Webhooks resolve `gymId` via `WhatsAppIntegration.phoneNumberId` (Meta) or `resolveGym()` + shared/tenant webhook secret (BotSailor).
- **Cache Invalidations**: Mutating operations call `invalidateGymCache(gymId)` (`src/lib/gym-data.ts`), which bumps the tenant generation in `tenant-cache.ts`, deletes matching cached entries, and calls Next.js `revalidateTag`. Server Actions also invoke `revalidatePath(...)` for affected UI routes.
