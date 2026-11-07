import "dotenv/config";

const ALLOWED_SYNTHETIC_PREFIXES = ["+91987650", "+91999900"];

/**
 * Validates that test suites are executing against an authorized, safe test environment.
 * Prevents accidental execution or destructive cleanup against a production database.
 */
export function ensureSafeTestDatabase(): void {
  // Reject production environment variables immediately
  const isProduction =
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production";

  if (isProduction) {
    throw new Error(
      "SAFETY VIOLATION: Automated test suites must NEVER execute in a production environment."
    );
  }

  const testDbUrl = process.env.TEST_DATABASE_URL;
  const allowDevDb =
    process.env.ALLOW_DEV_DB_TESTING === "true" ||
    process.env.ALLOW_TEST_ON_DEV === "true";

  if (!testDbUrl && !allowDevDb) {
    throw new Error(
      "[DATABASE SAFETY CHECK FAILED]\n" +
      "Automated test suites cannot run without a dedicated test database.\n" +
      "To protect database records, configure TEST_DATABASE_URL in your .env or environment.\n" +
      "Example: TEST_DATABASE_URL=postgresql://user:pass@ep-test-branch.neon.tech/neondb\n\n" +
      "If you are intentionally executing isolated development test suites with synthetic test numbers,\n" +
      "set ALLOW_DEV_DB_TESTING=true in your environment.\n" +
      "Destructive cleanup has been halted.\n"
    );
  }

  // If a dedicated test database is configured, route Prisma to it
  if (testDbUrl) {
    process.env.DATABASE_URL = testDbUrl;
  }
}

/**
 * Validates that an array of phone numbers strictly contains designated synthetic test numbers
 * before executing any database cleanup.
 */
export function validateSyntheticTestPhones(
  phones: string[],
  customAllowed: string[] = []
): void {
  const allowedSet = new Set(customAllowed);

  for (const phone of phones) {
    if (allowedSet.has(phone)) continue;
    if (phone === "invalid_phone_12345" || phone === "invalid_not_a_phone") continue;

    const isSynthetic = ALLOWED_SYNTHETIC_PREFIXES.some((prefix) =>
      phone.startsWith(prefix)
    );

    if (!isSynthetic) {
      throw new Error(
        `SAFETY VIOLATION: Refusing to delete non-synthetic phone number "${phone}" from database. ` +
        `Test cleanup can only operate on designated synthetic test numbers.`
      );
    }
  }
}

