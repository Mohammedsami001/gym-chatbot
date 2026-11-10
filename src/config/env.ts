/**
 * Validated runtime environment configuration readers (Config layer).
 * Zero hardcoded demo/test tenant identifiers in application config.
 */

export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
}

export function getConfiguredDefaultBotSailorGymSlug(): string | null {
  const configured =
    process.env.BOTSAILOR_GYM_SLUG ||
    process.env.DEFAULT_GYM_SLUG ||
    null;
  const trimmed = configured?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

export function getAuthorizedBotSailorGymSlugs(): string[] {
  const raw = process.env.BOTSAILOR_AUTHORIZED_GYMS
    ? process.env.BOTSAILOR_AUTHORIZED_GYMS
    : [process.env.BOTSAILOR_GYM_SLUG, process.env.DEFAULT_GYM_SLUG]
        .filter((v): v is string => Boolean(v && v.trim()))
        .join(",");

  return Array.from(
    new Set(
      raw
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    )
  );
}
