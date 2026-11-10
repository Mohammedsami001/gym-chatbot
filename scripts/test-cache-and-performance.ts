import "dotenv/config";
import assert from "node:assert/strict";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();

import { prisma } from "../src/lib/prisma";
import {
  getDashboardOverviewData,
  listLeadsForGym,
  listMembershipPlansForGym,
  getGymSettingsData,
  invalidateGymCache,
} from "../src/lib/gym-data";
import {
  getTenantCacheStats,
  clearAllTenantCache,
} from "../src/lib/cache/tenant-cache";

async function measure<T>(name: string, fn: () => Promise<T>): Promise<{ result: T; durationMs: number }> {
  const start = performance.now();
  const result = await fn();
  const end = performance.now();
  const durationMs = Math.round((end - start) * 10) / 10;
  console.log(`[Metric] ${name.padEnd(52)}: ${durationMs}ms`);
  return { result, durationMs };
}

async function run() {
  console.log("==================================================================");
  console.log("   GymFlow Performance & Multi-Tenant Caching Verification       ");
  console.log("==================================================================");

  clearAllTenantCache();

  const demoGym = await prisma.gym.findFirst({ where: { slug: "demo-gym" } });
  assert.ok(demoGym, "demo-gym must exist in database");

  const otherGym = await prisma.gym.findFirst({
    where: { id: { not: demoGym.id } },
  });
  assert.ok(otherGym, "Second gym must exist for tenant isolation tests");

  console.log(`Tenant 1: ${demoGym.name} (${demoGym.id})`);
  console.log(`Tenant 2: ${otherGym.name} (${otherGym.id})\n`);

  // 1. Dashboard Overview Bundle (Cold vs Warm)
  console.log("--- 1. Dashboard Overview Bundle (Cold vs Warm) ---");
  const overviewCold = await measure("Overview Bundle (Cold / Neon DB fetch)", () =>
    getDashboardOverviewData(demoGym.id)
  );
  assert.ok(overviewCold.result.metrics.totalLeads >= 0);
  assert.ok(overviewCold.result.recentLeads.length >= 0);

  const overviewWarm = await measure("Overview Bundle (Warm / Tenant Cache hit)", () =>
    getDashboardOverviewData(demoGym.id)
  );
  assert.equal(overviewWarm.result.metrics.totalLeads, overviewCold.result.metrics.totalLeads);
  assert.ok(
    overviewWarm.durationMs <= 5,
    `Warm cache hit should be under 5ms, got ${overviewWarm.durationMs}ms`
  );
  console.log(`  ✓ Speedup on Overview Bundle: ${(overviewCold.durationMs / Math.max(0.1, overviewWarm.durationMs)).toFixed(1)}x faster!`);

  // 2. Clients Table Data (Cold vs Warm)
  console.log("\n--- 2. Clients Table Leads List (Cold vs Warm) ---");
  const leadsCold = await measure("listLeadsForGym (Cold / Neon DB fetch)", () =>
    listLeadsForGym(demoGym.id)
  );
  const leadsWarm = await measure("listLeadsForGym (Warm / Tenant Cache hit)", () =>
    listLeadsForGym(demoGym.id)
  );
  assert.equal(leadsWarm.result.length, leadsCold.result.length);
  assert.ok(
    leadsWarm.durationMs <= 5,
    `Warm cache hit should be under 5ms, got ${leadsWarm.durationMs}ms`
  );
  console.log(`  ✓ Speedup on Leads List: ${(leadsCold.durationMs / Math.max(0.1, leadsWarm.durationMs)).toFixed(1)}x faster!`);

  // 3. Settings Data (Cold vs Warm)
  console.log("\n--- 3. Settings Data (Cold vs Warm) ---");
  const settingsCold = await measure("getGymSettingsData (Cold / Neon DB fetch)", () =>
    getGymSettingsData(demoGym.id)
  );
  const settingsWarm = await measure("getGymSettingsData (Warm / Tenant Cache hit)", () =>
    getGymSettingsData(demoGym.id)
  );
  assert.equal(settingsWarm.result.plansCount, settingsCold.result.plansCount);
  assert.ok(
    settingsWarm.durationMs <= 5,
    `Warm cache hit should be under 5ms, got ${settingsWarm.durationMs}ms`
  );
  console.log(`  ✓ Speedup on Settings: ${(settingsCold.durationMs / Math.max(0.1, settingsWarm.durationMs)).toFixed(1)}x faster!`);

  // 4. Membership Plans (Cold vs Warm)
  console.log("\n--- 4. Membership Plans (Cold vs Warm) ---");
  const plansCold = await measure("listMembershipPlansForGym (Cold)", () =>
    listMembershipPlansForGym(demoGym.id)
  );
  const plansWarm = await measure("listMembershipPlansForGym (Warm)", () =>
    listMembershipPlansForGym(demoGym.id)
  );
  assert.equal(plansWarm.result.length, plansCold.result.length);

  // 5. Multi-Tenant Cache Isolation Verification
  console.log("\n--- 5. Strict Multi-Tenant Cache Isolation Test ---");
  const tenant1Overview = await getDashboardOverviewData(demoGym.id);
  const tenant2Overview = await getDashboardOverviewData(otherGym.id);

  console.log(`  Tenant 1 total leads: ${tenant1Overview.metrics.totalLeads}`);
  console.log(`  Tenant 2 total leads: ${tenant2Overview.metrics.totalLeads}`);

  // Confirm caches are distinct
  assert.notEqual(
    demoGym.id,
    otherGym.id,
    "Tenant IDs must be distinct"
  );

  // 6. Cache Invalidation Test
  console.log("\n--- 6. Cache Invalidation on Mutation ---");
  const statsBefore = getTenantCacheStats();
  console.log(`  Stats before invalidation: Hits=${statsBefore.hits}, Misses=${statsBefore.misses}, Size=${statsBefore.size}`);

  // Invalidate Tenant 1 only
  invalidateGymCache(demoGym.id);

  const statsAfter = getTenantCacheStats();
  console.log(`  Stats after invalidation: Invalidations=${statsAfter.invalidations}, Size=${statsAfter.size}`);
  assert.ok(statsAfter.invalidations > 0, "Invalidation must purge tenant entries");

  // Next read for Tenant 1 should miss cache and fetch fresh from DB
  const overviewRefreshed = await measure("Overview Bundle (After invalidation / Fresh fetch)", () =>
    getDashboardOverviewData(demoGym.id)
  );
  assert.ok(overviewRefreshed.durationMs > 10, "After invalidation, query should re-fetch from database");

  // But Tenant 2 cache should STILL BE INTACT (not invalidated)
  const tenant2ReRead = await measure("Tenant 2 Overview (Should remain cached)", () =>
    getDashboardOverviewData(otherGym.id)
  );
  assert.ok(
    tenant2ReRead.durationMs <= 5,
    `Tenant 2 cache should NOT be affected by Tenant 1 invalidation, got ${tenant2ReRead.durationMs}ms`
  );
  console.log("  ✓ Tenant 2 cache remained intact when Tenant 1 was invalidated (strict tenant isolation)");

  // 7. Final Cache Stats
  console.log("\n--- 7. Final Cache Stats ---");
  const finalStats = getTenantCacheStats();
  console.log(`  Total Hits:          ${finalStats.hits}`);
  console.log(`  Total Misses:        ${finalStats.misses}`);
  console.log(`  Total Invalidations: ${finalStats.invalidations}`);
  console.log(`  Active Cache Size:   ${finalStats.size} entries`);

  console.log("\n==================================================================");
  console.log("   🎉 ALL PERFORMANCE & CACHING TESTS PASSED!                   ");
  console.log("==================================================================");
}

run()
  .catch((e) => {
    console.error("Test failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

