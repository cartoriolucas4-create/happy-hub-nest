export const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

// Eleven alternating periods from midnight occupy 16 hours; the rest is countdown only.
export const DAILY_PERIODS = Array.from({ length: 11 }, (_, index) => ({
  startHour: Math.floor(index / 2) * 3 + (index % 2),
  durationHours: index % 2 === 0 ? 1 : 2,
  mode: index % 2 === 0 ? "banner" as const : "countdown" as const,
}));

export function licensePresentation(expiresAt: string | null | undefined, now: number, status?: string) {
  const expiration = expiresAt ? Date.parse(expiresAt) : NaN;
  const remainingMs = Number.isFinite(expiration) ? expiration - now : null;
  const expired = status === "expired" || (remainingMs !== null && remainingMs <= 0);
  const urgent = expired || (remainingMs !== null && remainingMs <= 30 * DAY_MS);
  const bannersAllowed = remainingMs !== null && remainingMs > 30 * DAY_MS && status !== "expired" && status !== "blocked" && status !== "suspended";
  return { remainingMs, expired, urgent, bannersAllowed };
}

export function dailyPresentation(now: number) {
  const parts = formatter.formatToParts(now);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const elapsed = read("hour") * HOUR_MS + read("minute") * 60_000 + read("second") * 1000;
  const periodIndex = DAILY_PERIODS.findIndex((period) => elapsed >= period.startHour * HOUR_MS && elapsed < (period.startHour + period.durationHours) * HOUR_MS);
  const period = DAILY_PERIODS[periodIndex];
  return { mode: period?.mode ?? "countdown", bannerSlot: Math.floor(Math.max(0, periodIndex) / 2), periodIndex };
}

export function selectDashboardBanner<T>(banners: readonly T[], expiresAt: string | null | undefined, now: number, status?: string): T | null {
  if (!licensePresentation(expiresAt, now, status).bannersAllowed || banners.length === 0) return null;
  const schedule = dailyPresentation(now);
  return schedule.mode === "banner" ? banners[schedule.bannerSlot % banners.length] ?? null : null;
}