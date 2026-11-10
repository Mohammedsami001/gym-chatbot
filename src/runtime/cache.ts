import { revalidateTag } from "next/cache";
import { invalidateTenantCache } from "@/lib/cache/tenant-cache";
import { registerTagInvalidator } from "@/service/providers";

// Register Next.js App Router tag revalidation in runtime environments.
registerTagInvalidator((tag: string) => {
  revalidateTag(tag, "max");
});

/**
 * Runtime cache invalidation wrapper guaranteeing both in-memory tenant cache
 * and Next.js tag cache invalidation for a single gym tenant.
 */
export function invalidateGymCacheRuntime(gymId: string): void {
  invalidateTenantCache(gymId);
}

