export const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export function licensePresentation(expiresAt: string | null | undefined, now: number, status?: string) {
  const expiration = expiresAt ? Date.parse(expiresAt) : NaN;
  const remainingMs = Number.isFinite(expiration) ? expiration - now : null;
  const expired = status === "expired" || (remainingMs !== null && remainingMs <= 0);
  const urgent = expired || (remainingMs !== null && remainingMs <= 30 * DAY_MS);
  const bannersAllowed =
    remainingMs !== null &&
    remainingMs > 30 * DAY_MS &&
    status !== "expired" &&
    status !== "blocked" &&
    status !== "suspended";
  return { remainingMs, expired, urgent, bannersAllowed };
}

/**
 * When the license is safely valid, prioritize active ads over the countdown.
 * Each active banner gets a one-hour slot; the list repeats in its stable
 * sort order. The countdown is shown by the caller only when no eligible
 * banner is returned (or banners are not allowed by the license rules).
 */
export function selectDashboardBanner<T>(
  banners: readonly T[],
  expiresAt: string | null | undefined,
  now: number,
  status?: string,
): T | null {
  if (!licensePresentation(expiresAt, now, status).bannersAllowed || banners.length === 0) {
    return null;
  }

  const hourSlot = Math.floor(now / HOUR_MS);
  return banners[hourSlot % banners.length] ?? null;
}
