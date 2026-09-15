const DADATA_FIND_PARTY_URL = "https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/party";
const DADATA_SUGGEST_PARTY_URL = "https://suggestions.dadata.ru/suggestions/api/4_1/rs/suggest/party";
const DADATA_SUGGEST_ADDRESS_URL = "https://suggestions.dadata.ru/suggestions/api/4_1/rs/suggest/address";

export type DaDataCompanyLookup = {
  inn: string;
  ogrn?: string;
  kpp?: string;
  companyName: string;
  city?: string;
  address?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  status?: string;
};

type DaDataPartyData = {
  inn?: string;
  ogrn?: string;
  kpp?: string;
  type?: "LEGAL" | "INDIVIDUAL";
  name?: {
    full_with_opf?: string | null;
    short_with_opf?: string | null;
    full?: string | null;
    short?: string | null;
  };
  fio?: {
    surname?: string | null;
    name?: string | null;
    patronymic?: string | null;
  };
  management?: {
    name?: string | null;
    post?: string | null;
  } | null;
  address?: {
    value?: string | null;
    unrestricted_value?: string | null;
    data?: {
      city?: string | null;
      settlement?: string | null;
      city_with_type?: string | null;
      settlement_with_type?: string | null;
      region?: string | null;
      region_with_type?: string | null;
      region_type?: string | null;
    } | null;
  } | null;
  state?: {
    status?: string | null;
  } | null;
  phones?: Array<{ value?: string | null; source?: string | null } | string> | null;
  emails?: Array<{ value?: string | null; source?: string | null } | string> | null;
};

type DaDataSuggestion = {
  value?: string;
  unrestricted_value?: string;
  data?: DaDataPartyData;
};

type DaDataFindResponse = {
  suggestions?: DaDataSuggestion[];
};

export function normalizeInn(value: string) {
  return value.replace(/\D/g, "");
}

export function isValidInn(value: string) {
  const inn = normalizeInn(value);
  return inn.length === 10 || inn.length === 12;
}

function getDaDataCredentials() {
  const apiKey = process.env.DADATA_API_KEY;
  const secretKey = process.env.DADATA_SECRET_KEY;
  if (!apiKey || !secretKey) {
    throw new Error("DADATA_API_KEY / DADATA_SECRET_KEY не настроены");
  }
  return { apiKey, secretKey };
}

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Действующая",
  LIQUIDATING: "Ликвидируется",
  LIQUIDATED: "Ликвидирована",
  BANKRUPT: "Банкротство",
  REORGANIZING: "В процессе реорганизации",
};

function formatIpName(fio?: DaDataPartyData["fio"]) {
  if (!fio) return "";
  const parts = [fio.surname, fio.name, fio.patronymic].filter(Boolean);
  return parts.length ? `ИП ${parts.join(" ")}` : "";
}

function pickCity(address?: DaDataPartyData["address"]): string | undefined {
  const data = address?.data;
  if (!data) return undefined;
  if (data.city) return data.city;
  if (data.settlement) return data.settlement;
  // Города федерального значения: город указан в region
  if (data.region_type === "г" || data.region_with_type?.startsWith("г ")) {
    return data.region || undefined;
  }
  return undefined;
}

function pickPhone(phones?: DaDataPartyData["phones"]): string | undefined {
  if (!phones?.length) return undefined;
  const raw = typeof phones[0] === "string" ? phones[0] : phones[0]?.value;
  if (!raw) return undefined;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("8")) return `7${digits.slice(1)}`;
  if (digits.length === 10) return `7${digits}`;
  if (digits.length === 11 && digits.startsWith("7")) return digits;
  return digits || undefined;
}

function pickEmail(emails?: DaDataPartyData["emails"]): string | undefined {
  if (!emails?.length) return undefined;
  const raw = typeof emails[0] === "string" ? emails[0] : emails[0]?.value;
  return raw?.trim().toLowerCase() || undefined;
}

function parsePartySuggestion(suggestion: DaDataSuggestion): DaDataCompanyLookup | null {
  const data = suggestion.data;
  if (!data?.inn) return null;

  const inn = normalizeInn(data.inn);
  if (!isValidInn(inn)) return null;

  const companyName =
    data.name?.short_with_opf ||
    data.name?.full_with_opf ||
    data.name?.short ||
    data.name?.full ||
    suggestion.value ||
    formatIpName(data.fio);

  if (!companyName) return null;

  const statusCode = data.state?.status || undefined;
  const contactPerson =
    data.management?.name ||
    (data.type === "INDIVIDUAL" ? formatIpName(data.fio).replace(/^ИП\s+/, "") : undefined);

  return {
    inn,
    ogrn: data.ogrn || undefined,
    kpp: data.kpp || undefined,
    companyName,
    city: pickCity(data.address),
    address: data.address?.unrestricted_value || data.address?.value || undefined,
    contactPerson: contactPerson || undefined,
    phone: pickPhone(data.phones),
    email: pickEmail(data.emails),
    status: statusCode ? STATUS_LABELS[statusCode] || statusCode : undefined,
  };
}

export async function lookupCompanyByInn(innInput: string): Promise<DaDataCompanyLookup | null> {
  const inn = normalizeInn(innInput);
  if (!isValidInn(inn)) {
    throw new Error("ИНН должен содержать 10 или 12 цифр");
  }

  const { apiKey, secretKey } = getDaDataCredentials();

  let response: Response;
  try {
    response = await fetch(DADATA_FIND_PARTY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Token ${apiKey}`,
        "X-Secret": secretKey,
      },
      body: JSON.stringify({ query: inn }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : "unknown";
    console.error(`[dadata] findById/party network error for inn=${inn}: ${reason}`);
    throw new Error("Сервер не может подключиться к DaData");
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error(`[dadata] findById/party HTTP ${response.status} for inn=${inn}: ${body.slice(0, 200)}`);
    if (response.status === 401 || response.status === 403) {
      throw new Error("Ключ DaData отклонён. Проверьте DADATA_API_KEY и DADATA_SECRET_KEY");
    }
    throw new Error(`DaData вернула ошибку ${response.status}`);
  }

  const payload = (await response.json()) as DaDataFindResponse;
  const suggestion = payload.suggestions?.[0];
  if (!suggestion) {
    throw new Error("Компания с таким ИНН не найдена в DaData");
  }

  return parsePartySuggestion(suggestion);
}

function getDaDataToken(): string | null {
  const apiKey = process.env.DADATA_API_KEY;
  return apiKey ? apiKey : null;
}

async function dadataSuggest<T>(url: string, body: Record<string, unknown>): Promise<T[]> {
  const apiKey = getDaDataToken();
  if (!apiKey) return [];
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Token ${apiKey}`,
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      console.error(`[dadata] suggest HTTP ${response.status} ${url}`);
      return [];
    }
    const payload = (await response.json()) as { suggestions?: T[] };
    return payload.suggestions || [];
  } catch (error) {
    const reason = error instanceof Error ? error.name : "unknown";
    console.error(`[dadata] suggest network error ${url}: ${reason}`);
    return [];
  }
}

type DaDataAddressData = {
  city?: string | null;
  city_with_type?: string | null;
  settlement?: string | null;
  settlement_with_type?: string | null;
  region?: string | null;
  region_with_type?: string | null;
  street?: string | null;
  street_with_type?: string | null;
  house?: string | null;
  geo_lat?: string | null;
  geo_lon?: string | null;
};

type DaDataAddressSuggestion = {
  value?: string;
  unrestricted_value?: string;
  data?: DaDataAddressData;
};

function stripCityPrefix(value: string, city?: string) {
  let out = value.replace(/^Россия,\s*/i, "").trim();
  if (city) {
    const re = new RegExp(`^(г\\.?\\s*)?${city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*,\\s*`, "i");
    out = out.replace(re, "");
  }
  return out.replace(/^г\s+/i, "").trim();
}

/** Подсказки улица+дом. Город в отдельной колонке — в подписи его не дублируем. */
export async function suggestDaDataStreets(query: string, city?: string, limit = 10): Promise<string[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const locations = city ? [{ city: city.replace(/^г\.?\s+/i, "").split(",")[0].trim() }] : undefined;
  const suggestions = await dadataSuggest<DaDataAddressSuggestion>(DADATA_SUGGEST_ADDRESS_URL, {
    query: city ? `${city.split(",")[0].trim()}, ${q}` : q,
    count: limit,
    from_bound: { value: "street" },
    to_bound: { value: "house" },
    ...(locations ? { locations } : {}),
  });
  const out: string[] = [];
  const seen = new Set<string>();
  for (const s of suggestions) {
    const data = s.data;
    const street = [data?.street_with_type || data?.street, data?.house].filter(Boolean).join(", ");
    const label = street || stripCityPrefix(s.value || s.unrestricted_value || "", city);
    if (!label || seen.has(label)) continue;
    if (!/\d/.test(label) && !/улица|ул\.|проспект|пер\.|шоссе|бульвар|набережная/i.test(label)) continue;
    seen.add(label);
    out.push(label);
    if (out.length >= limit) break;
  }
  return out;
}

/** «Краснодар, Краснодарский край» — чтобы не путать одноимённые города. */
export async function suggestDaDataCities(query: string, limit = 8): Promise<string[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const suggestions = await dadataSuggest<DaDataAddressSuggestion>(DADATA_SUGGEST_ADDRESS_URL, {
    query: q,
    count: limit,
    from_bound: { value: "city" },
    to_bound: { value: "city" },
  });
  const out: string[] = [];
  const seen = new Set<string>();
  for (const s of suggestions) {
    const data = s.data;
    const city = (data?.city || data?.settlement || "").trim();
    const region = (data?.region_with_type || data?.region || "").trim();
    if (!city) continue;
    const label = region && region !== city && !city.includes(region) ? `${city}, ${region}` : city;
    if (seen.has(label)) continue;
    seen.add(label);
    out.push(label);
    if (out.length >= limit) break;
  }
  return out;
}

export async function geocodeDaData(
  query: string
): Promise<{ lat: number; lng: number; label: string } | null> {
  const q = query.trim();
  if (q.length < 2) return null;
  const suggestions = await dadataSuggest<DaDataAddressSuggestion>(DADATA_SUGGEST_ADDRESS_URL, {
    query: q,
    count: 1,
  });
  const hit = suggestions[0];
  const lat = Number(hit?.data?.geo_lat);
  const lng = Number(hit?.data?.geo_lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng, label: hit?.value || q };
}

/** Поиск организации по ИНН или названию. */
export async function suggestCompanies(query: string, limit = 8): Promise<DaDataCompanyLookup[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const inn = normalizeInn(q);
  if (isValidInn(inn)) {
    const one = await lookupCompanyByInn(inn).catch(() => null);
    return one ? [one] : [];
  }
  const suggestions = await dadataSuggest<DaDataSuggestion>(DADATA_SUGGEST_PARTY_URL, {
    query: q,
    count: limit,
  });
  const out: DaDataCompanyLookup[] = [];
  const seen = new Set<string>();
  for (const s of suggestions) {
    const parsed = parsePartySuggestion(s);
    if (!parsed || seen.has(parsed.inn)) continue;
    seen.add(parsed.inn);
    out.push(parsed);
  }
  return out;
}
