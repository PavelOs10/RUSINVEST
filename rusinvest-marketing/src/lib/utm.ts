const UTM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "yclid",
  "gclid",
] as const;

export type UtmParams = Partial<Record<(typeof UTM_KEYS)[number], string>>;

export function readUtmFromSearch(search: string): UtmParams {
  const params = new URLSearchParams(search);
  const result: UtmParams = {};

  for (const key of UTM_KEYS) {
    const value = params.get(key);
    if (value) result[key] = value;
  }

  return result;
}

export function appendUtm(url: string, utm: UtmParams): string {
  const target = new URL(url);
  for (const [key, value] of Object.entries(utm)) {
    if (value) target.searchParams.set(key, value);
  }
  return target.toString();
}

export function getStoredUtm(): UtmParams {
  if (typeof window === "undefined") return {};
  try {
    const raw = sessionStorage.getItem("rusinvest_utm");
    return raw ? (JSON.parse(raw) as UtmParams) : {};
  } catch {
    return {};
  }
}

export function storeUtm(utm: UtmParams) {
  if (typeof window === "undefined") return;
  if (Object.keys(utm).length === 0) return;
  sessionStorage.setItem("rusinvest_utm", JSON.stringify(utm));
}
