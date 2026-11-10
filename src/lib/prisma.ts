import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

function sanitizeConnectionString(url: string): string {
  // pg-connection-string emits a security warning when sslmode is 'require', 'prefer', or 'verify-ca'
  // without uselibpqcompat=true. Replacing with 'sslmode=verify-full' aligns with recommended behavior
  // and eliminates the noisy console error overlay in Next.js development and production.
  if (url.includes("sslmode=require") && !url.includes("uselibpqcompat=")) {
    return url.replace("sslmode=require", "sslmode=verify-full");
  }
  return url;
}

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaConnectionUrl?: string;
};

/**
 * Lazily instantiates (or returns cached) PrismaClient on first query access.
 * Caches one singleton client per sanitized connection URL across all environments
 * (production, development, and test) and explicitly disconnects any superseded client
 * if `DATABASE_URL` switches at runtime (e.g., `ensureSafeTestDatabase()`).
 */
export function getPrismaClient(): PrismaClient {
  const rawConnectionString = process.env.DATABASE_URL;
  if (!rawConnectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  const connectionString = sanitizeConnectionString(rawConnectionString);

  if (globalForPrisma.prisma && globalForPrisma.prismaConnectionUrl === connectionString) {
    return globalForPrisma.prisma;
  }

  const previousClient = globalForPrisma.prisma;
  const adapter = new PrismaPg({ connectionString });
  const client = new PrismaClient({ adapter });

  globalForPrisma.prisma = client;
  globalForPrisma.prismaConnectionUrl = connectionString;

  if (previousClient) {
    void previousClient.$disconnect().catch((err) => {
      console.error("[Prisma] Failed to disconnect superseded client:", err);
    });
  }

  return client;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrismaClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
