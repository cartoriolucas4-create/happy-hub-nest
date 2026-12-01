const STORAGE_KEY = "minha-barbearia:affiliate-attribution";
const ATTRIBUTION_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const VALID_CODE = /^[A-Z0-9]{6,32}$/;

type StoredAttribution = {
  code: string;
  capturedAt: number;
  expiresAt: number;
};

function readStoredAttribution(): StoredAttribution | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<StoredAttribution>;
    if (
      typeof value.code !== "string" ||
      !VALID_CODE.test(value.code) ||
      typeof value.expiresAt !== "number" ||
      value.expiresAt <= Date.now()
    ) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return {
      code: value.code,
      capturedAt: typeof value.capturedAt === "number" ? value.capturedAt : Date.now(),
      expiresAt: value.expiresAt,
    };
  } catch {
    return null;
  }
}

/**
 * Captures first-touch affiliate attribution before route changes can discard
 * query parameters. The server still validates the code against an active
 * affiliate profile before attaching it to a payable order.
 */
export function captureAffiliateAttribution(search?: string): string | null {
  if (typeof window === "undefined") return null;

  const existing = readStoredAttribution();
  if (existing) return existing.code;

  try {
    const params = new URLSearchParams(search ?? window.location.search);
    const incoming = [
      params.get("indicacao"),
      params.get("ref"),
      params.get("referral"),
      params.get("affiliate_code"),
      params.get("affiliate"),
    ]
      .map((value) => value?.trim().toUpperCase() ?? "")
      .find((value) => VALID_CODE.test(value));

    if (!incoming) return null;

    const now = Date.now();
    const attribution: StoredAttribution = {
      code: incoming,
      capturedAt: now,
      expiresAt: now + ATTRIBUTION_TTL_MS,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(attribution));
    return incoming;
  } catch {
    // Private browsing or storage restrictions must not break the purchase flow.
    return null;
  }
}

export function getAffiliateAttribution(): string | null {
  return readStoredAttribution()?.code ?? null;
}
