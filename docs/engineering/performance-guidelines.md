# Performance & Caching Guidelines

## Caching Architecture
GymFlow layers two caching mechanisms across `src/runtime/gym-queries.ts`, `src/lib/gym-data.ts`, `src/runtime/cache.ts`, and `src/lib/cache/tenant-cache.ts`:
1. **Per-Request Memoization (`react` `cache`)**: Deduplicates repeated data loader calls (`getCurrentGym`, `getDashboardOverviewData`, `listLeadsForGym`, `getSidebarMetricsForGym`, `getGymSettingsData`) within a single RSC render pass (`src/runtime/gym-queries.ts`).
2. **In-Memory Generational Tenant Cache (`getOrSetTenantCache`)**:
   - Keys strictly prefixed as `tenant:<gymId>:<subKey>`.
   - Default TTLs: `30,000ms` (leads, dashboard metrics, trials) and `60,000ms` (plans, settings bundle).
   - **In-Flight Promise Coalescing (`store.inFlight`)**: Concurrent cache misses on the same instance share one PostgreSQL query.
   - **Generation Tracking (`store.generations`)**: Prevents stale in-flight queries from writing outdated results back into cache if `invalidateTenantCache(gymId)` ran mid-flight.
   - **Next.js App Router Invalidation**: Calls `revalidateTag(\`gym-\${gymId}\`, "max")` on invalidation; Server Actions also call `revalidatePath(...)` for affected pages.

## Serverless Consistency Caveat
Because `store.entries` lives in Node process memory (`globalThis.__gymflow_tenant_cache__`), Vercel deployments running multiple concurrent serverless Lambdas do not share `Map` state across instances. A webhook processed on Lambda A invalidates Lambda A immediately, while Lambda B may serve stale data until its 30s–60s TTL expires or its instance recycles. When strong immediate cross-instance freshness is needed in future scaling, move `tenant-cache.ts` behind a Redis/Upstash provider implementing the same `CacheProvider` interface.

## Database & Build Performance Practices
- Always maintain composite `gymId` indexes (`[gymId, status, updatedAt]`, `[gymId, createdAt]`, `[gymId, status, requestedFor]`) when introducing new list filters (`prisma/schema.prisma`).
- Prefer narrow `select`/`include` projections over unbounded relation trees (`listLeadsForGym` bounds `activities` to `10`, `enquirySessions` to `1`, `trialRequests` to `1`).
- Execute independent dashboard queries concurrently via `Promise.all(...)` (`src/app/page.tsx`, `plans/page.tsx`, `trials/page.tsx`).
- Never execute synchronous database writes inside GET/SSR renders (`findLeadForGym()` and `getChatbotSetupStateForGym()` are pure read paths; explicit sync runs via `scripts/backfill-activity-sync.ts`).
