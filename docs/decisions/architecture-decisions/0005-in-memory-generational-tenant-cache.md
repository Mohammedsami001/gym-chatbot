# ADR-0005: In-Memory Generational Tenant Cache with Promise Coalescing

* **Status:** Accepted *(Reconstructed from existing codebase on `2026-11-10`)*
* **Origin:** Reconstructed from `src/lib/cache/tenant-cache.ts`, `src/lib/gym-data.ts`
* **Related Implementation:** [`src/lib/cache/tenant-cache.ts`](../../../src/lib/cache/tenant-cache.ts), [`src/lib/gym-data.ts`](../../../src/lib/gym-data.ts)

## Context & Problem
Dashboard overviews and navigation (`getDashboardOverviewData`, `getSidebarMetricsForGym`, `listLeadsForGym`) run multiple relational queries on every page load. Adding external Redis infrastructure was avoided for MVP cost/simplicity.

## Decision
Implement an in-memory global singleton cache (`globalThis.__gymflow_tenant_cache__`) scoped strictly by `tenant:<gymId>:<subKey>` with:
- Short TTLs (`30s`–`60s`)
- In-flight promise deduplication (`store.inFlight`) for stampede prevention
- Per-tenant generation counters (`store.generations`) so slow in-flight reads never overwrite newer invalidations
- Combined cleanup calling Next.js `revalidateTag(\`gym-\${gymId}\`, "max")`.

## Consequences
* **Positive:** Zero extra infrastructure or cost; protects Neon connections during concurrent dashboard renders; strict key-prefix isolation prevents cross-tenant leakage.
* **Tradeoffs:** Invalidation only clears the active Node/Vercel instance's memory immediately; concurrent serverless instances remain eventually consistent within the 30s–60s TTL window. Direct `next/cache` import couples `tenant-cache.ts` to Next.js runtime (scheduled for provider abstraction in Stage 2).
