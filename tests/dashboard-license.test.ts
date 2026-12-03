import { expect, test } from "bun:test";
import { DAILY_PERIODS, DAY_MS, dailyPresentation, licensePresentation, selectDashboardBanner } from "../src/lib/dashboard-license";

const now = Date.parse("2026-12-03T03:00:00Z"); // midnight in São Paulo
const expires = (days: number) => new Date(now + days * DAY_MS).toISOString();
const banners = [
  { id: "a", title: "A", storage_path: "a.jpg", whatsapp_message: "A" },
  { id: "b", title: "B", storage_path: "b.jpg", whatsapp_message: "B" },
  { id: "c", title: "C", storage_path: "c.jpg", whatsapp_message: "C" },
];

test("31 days permits banners and a green countdown", () => {
  expect(licensePresentation(expires(31), now, "active")).toEqual({ remainingMs: 31 * DAY_MS, expired: false, urgent: false, bannersAllowed: true });
});
test("exactly 30 days is red and hides all banners", () => {
  expect(licensePresentation(expires(30), now, "active").urgent).toBe(true);
  expect(selectDashboardBanner(banners, expires(30), now, "active")).toBeNull();
});
test("1 day is red and hides banners", () => {
  expect(licensePresentation(expires(1), now).urgent).toBe(true);
  expect(selectDashboardBanner(banners, expires(1), now)).toBeNull();
});
test("expired license shows expired state and hides banners", () => {
  expect(licensePresentation(expires(-1), now).expired).toBe(true);
  expect(selectDashboardBanner(banners, expires(-1), now)).toBeNull();
});
test("missing or invalid expiration never invents a countdown or displays ads", () => {
  for (const date of [null, undefined, "", "invalid"]) {
    expect(licensePresentation(date, now).remainingMs).toBeNull();
    expect(selectDashboardBanner(banners, date, now)).toBeNull();
  }
});
test("no active banners falls back to countdown during a banner hour", () => {
  expect(dailyPresentation(now).mode).toBe("banner");
  expect(selectDashboardBanner([], expires(31), now)).toBeNull();
});
test("one banner is isolated and reused deterministically", () => {
  const one = banners.slice(0, 1);
  expect(selectDashboardBanner(one, expires(31), now)).toBe(banners[0]);
  expect(selectDashboardBanner(one, expires(31), now + 3 * 3_600_000)).toBe(banners[0]);
});
test("three banners rotate as whole records, never mixed content", () => {
  for (let slot = 0; slot < 6; slot++) {
    const selected = selectDashboardBanner(banners, expires(31), now + slot * 3 * 3_600_000);
    expect(selected).toBe(banners[slot % 3]);
    expect(selected?.title).toBe(selected?.whatsapp_message);
  }
});
test("eleven periods alternate banner 1h and countdown 2h, with countdown after 16h", () => {
  expect(DAILY_PERIODS).toHaveLength(11);
  for (let i = 0; i < 11; i++) {
    const period = DAILY_PERIODS[i];
    if (!period) throw new Error("Missing period");
    expect(period.durationHours).toBe(i % 2 === 0 ? 1 : 2);
    expect(dailyPresentation(now + period.startHour * 3_600_000).mode).toBe(i % 2 === 0 ? "banner" : "countdown");
  }
  expect(dailyPresentation(now + 16 * 3_600_000).mode).toBe("countdown");
  expect(dailyPresentation(now + 23 * 3_600_000).mode).toBe("countdown");
});
test("boundary transitions and refreshes are deterministic", () => {
  expect(selectDashboardBanner(banners, expires(31), now + 3_599_000)).toBe(banners[0]);
  expect(selectDashboardBanner(banners, expires(31), now + 3_600_000)).toBeNull();
  expect(selectDashboardBanner(banners, expires(31), now + 10_800_000)).toBe(banners[1]);
  expect(dailyPresentation(now + DAY_MS)).toEqual(dailyPresentation(now));
});
test("crossing 30 days immediately hides a visible banner", () => {
  const date = new Date(now + 30 * DAY_MS + 1000).toISOString();
  expect(selectDashboardBanner(banners, date, now)).toBe(banners[0]);
  expect(selectDashboardBanner(banners, date, now + 1000)).toBeNull();
  expect(licensePresentation(date, now + 1000).urgent).toBe(true);
});
test("blocked, suspended and expired statuses never promote banners", () => {
  for (const status of ["blocked", "suspended", "expired"]) expect(selectDashboardBanner(banners, expires(31), now, status)).toBeNull();
});