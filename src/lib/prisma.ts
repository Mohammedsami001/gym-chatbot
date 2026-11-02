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

const rawConnectionString = process.env.DATABASE_URL;

if (!rawConnectionString) {
  throw new Error("DATABASE_URL is not configured");
}

const connectionString = sanitizeConnectionString(rawConnectionString);

const adapter = new PrismaPg({ connectionString });

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
