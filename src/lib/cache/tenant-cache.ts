import { revalidateTag } from "next/cache";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  tags: string[];
  createdAt: number;
}

interface CacheStats {
  hits: number;
  misses: number;
  invalidations: number;
  size: number;
}

interface GlobalCacheStore {
  entries: Map<string, CacheEntry<unknown>>;
  generations: Map<string, number>;
  inFlight: Map<string, Promise<unknown>>;
  stats: CacheStats;
}

// Global singleton to persist in Node.js runtime across hot reloads / modules
const globalForCache = globalThis as unknown as {
  __gymflow_tenant_cache__?: GlobalCacheStore;
};

const store: GlobalCacheStore = globalForCache.__gymflow_tenant_cache__ ?? {
  entries: new Map(),
  generations: new Map(),
  inFlight: new Map(),
  stats: {
    hits: 0,
    misses: 0,
    invalidations: 0,
    size: 0,
  },
};

if (!store.generations) store.generations = new Map();
if (!store.inFlight) store.inFlight = new Map();

if (process.env.NODE_ENV !== "production") {
  globalForCache.__gymflow_tenant_cache__ = store;
}

/**
 * Generates a strictly isolated tenant cache key.
 * Guarantees that no tenant can ever collide with or access another tenant's cached data.
 */
function buildTenantKey(gymId: string, subKey: string): string {
  if (!gymId || typeof gymId !== "string") {
    throw new Error("Security Error: gymId is required for tenant cache isolation");
  }
  return `tenant:${gymId}:${subKey}`;
}

export interface TenantCacheOptions {
  /** Time to live in milliseconds. Defaults to 30,000ms (30s) */
  ttlMs?: number;
  /** Optional tags for targeted invalidation (e.g. ['gym-leads', 'gym-plans']) */
  tags?: string[];
}

/**
 * Gets or computes a tenant-scoped cached value.
 *
 * @param gymId The verified gym ID from server-side session
 * @param subKey Unique key identifying the query/computation within this gym
 * @param computeFn Async function to run when cache misses or expires
 * @param options TTL and invalidation tags
 */
export async function getOrSetTenantCache<T>(
  gymId: string,
  subKey: string,
  computeFn: () => Promise<T>,
  options: TenantCacheOptions = {}
): Promise<T> {
  const { ttlMs = 30_000, tags = [] } = options;
  const fullKey = buildTenantKey(gymId, subKey);
  const now = Date.now();

  const existing = store.entries.get(fullKey) as CacheEntry<T> | undefined;

  if (existing && existing.expiresAt > now) {
    store.stats.hits++;
    return existing.value;
  }

  // Check if there is an in-flight computation for this key to coalesce concurrent misses
  const pendingPromise = store.inFlight.get(fullKey) as Promise<T> | undefined;
  if (pendingPromise) {
    return pendingPromise;
  }

  // Cache miss or expired
  store.stats.misses++;

  // Capture current generation before starting the async computation
  const capturedGen = store.generations.get(gymId) ?? 0;

  const computePromise = (async () => {
    try {
      const computedValue = await computeFn();

      // Only insert into cache if gym's generation hasn't changed during computeFn await
      const currentGen = store.generations.get(gymId) ?? 0;
      if (currentGen === capturedGen) {
        const allTags = Array.from(new Set([`gym-${gymId}`, ...tags.map((t) => `${t}-${gymId}`)]));
        const computeTime = Date.now();
        store.entries.set(fullKey, {
          value: computedValue,
          expiresAt: computeTime + ttlMs,
          tags: allTags,
          createdAt: computeTime,
        });
        store.stats.size = store.entries.size;
      }

      return computedValue;
    } finally {
      store.inFlight.delete(fullKey);
    }
  })();

  store.inFlight.set(fullKey, computePromise);
  return computePromise;
}

/**
 * Invalidates all cached entries for a specific gym tenant.
 * Can optionally target a specific tag (e.g. 'gym-leads' or 'gym-plans').
 * Never purges another tenant's cached records.
 */
export function invalidateTenantCache(gymId: string, specificTag?: string): void {
  if (!gymId || typeof gymId !== "string") {
    return;
  }

  // Bump the generation for this tenant to immediately invalidate any in-flight reads
  const currentGen = store.generations.get(gymId) ?? 0;
  store.generations.set(gymId, currentGen + 1);

  const targetPrefix = `tenant:${gymId}:`;
  const targetTag = specificTag ? `${specificTag}-${gymId}` : `gym-${gymId}`;

  let purgedCount = 0;
  for (const [key, entry] of store.entries.entries()) {
    if (key.startsWith(targetPrefix)) {
      if (!specificTag || entry.tags.includes(targetTag)) {
        store.entries.delete(key);
        purgedCount++;
      }
    }
  }

  // Clear any matching in-flight promises as well
  for (const [key] of store.inFlight.entries()) {
    if (key.startsWith(targetPrefix)) {
      store.inFlight.delete(key);
    }
  }

  store.stats.invalidations += purgedCount;
  store.stats.size = store.entries.size;

  // Inform Next.js App Router cache if within request context
  try {
    revalidateTag(`gym-${gymId}`, "max");
  } catch {
    // Outside request context
  }
}

/**
 * Returns cache performance statistics for profiling and audit reports.
 */
export function getTenantCacheStats(): CacheStats {
  return {
    ...store.stats,
    size: store.entries.size,
  };
}

/**
 * Clears the entire tenant cache (used in testing).
 */
export function clearAllTenantCache(): void {
  store.entries.clear();
  store.generations.clear();
  store.inFlight.clear();
  store.stats = {
    hits: 0,
    misses: 0,
    invalidations: 0,
    size: 0,
  };
}

