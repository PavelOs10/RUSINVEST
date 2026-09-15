const FOCUS_BASE_URL = process.env.KONTUR_FOCUS_BASE_URL || "https://focus-api.kontur.ru";

export type FocusCompanyLookup = {
  inn: string;
  ogrn?: string;
  kpp?: string;
  companyName: string;
  city?: string;
  address?: string;
  contactPerson?: string;
  phone?: string;
  status?: string;
};

type TopoValue = { topoShortName?: string; topoFullName?: string; topoValue?: string };

type ParsedAddress = {
  oneLineFormatOfAddress?: string;
  city?: TopoValue;
  regionName?: TopoValue;
};

type FocusHead = {
  fio?: string;
};

type FocusLegalEntity = {
  kpp?: string;
  legalName?: { short?: string; readable?: string };
  legalAddress?: { parsedAddressRF?: ParsedAddress };
  heads?: FocusHead[];
  status?: { statusString?: string };
  fio?: string;
};

type FocusReqItem = {
  inn?: string;
  ogrn?: string;
  UL?: FocusLegalEntity;
  IP?: FocusLegalEntity;
};

export function normalizeInn(value: string) {
  return value.replace(/\D/g, "");
}

export function isValidInn(value: string) {
  const inn = normalizeInn(value);
  return inn.length === 10 || inn.length === 12;
}

function parseFocusReqItem(item: FocusReqItem): FocusCompanyLookup | null {
  const inn = item.inn ? normalizeInn(item.inn) : "";
  if (!inn) return null;

  const entity = item.UL || item.IP;
  if (!entity) return null;

  const parsed = entity.legalAddress?.parsedAddressRF;
  const companyName =
    entity.legalName?.readable ||
    entity.legalName?.short ||
    (entity.fio ? `ИП ${entity.fio}` : "");

  if (!companyName) return null;

  // Для городов федерального значения (Москва, Санкт-Петербург, Севастополь)
  // Контур.Фокус не заполняет отдельное поле "city" — населённый пункт указан
  // в самом регионе (regionName с topoShortName "г."/"город").
  const isFederalCityRegion =
    parsed?.regionName?.topoShortName === "г." || parsed?.regionName?.topoFullName === "город";
  const city = parsed?.city?.topoValue || (isFederalCityRegion ? parsed?.regionName?.topoValue : undefined);

  return {
    inn,
    ogrn: item.ogrn,
    kpp: entity.kpp,
    companyName,
    city,
    address: parsed?.oneLineFormatOfAddress,
    contactPerson: entity.heads?.[0]?.fio || entity.fio,
    status: entity.status?.statusString,
  };
}

type FocusContactsItem = {
  contactPhones?: { phones?: string[] };
};

/** Приводит телефон из выдачи Фокуса (обычно "8XXXXXXXXXX") к формату с кодом +7. */
function normalizeFocusPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("8")) return `7${digits.slice(1)}`;
  if (digits.length === 10) return `7${digits}`;
  return digits;
}

async function fetchCompanyPhone(inn: string): Promise<string | undefined> {
  try {
    const contacts = (await fetchFocusMethod("contacts", inn)) as FocusContactsItem | null;
    const phones = contacts?.contactPhones?.phones;
    if (!phones || phones.length === 0) return undefined;
    return normalizeFocusPhone(phones[0]);
  } catch {
    // Телефон — вспомогательные данные, при ошибке просто не заполняем поле.
    return undefined;
  }
}

function getFocusApiKey() {
  const apiKey = process.env.KONTUR_FOCUS_API_KEY;
  if (!apiKey) {
    throw new Error("KONTUR_FOCUS_API_KEY не настроен");
  }
  return apiKey;
}

function redactFocusSecrets(text: string) {
  const key = process.env.KONTUR_FOCUS_API_KEY;
  if (!key) return text;
  return text.split(key).join("[redacted]");
}

export type FocusFetchErrorCode = "network" | "http" | "missing_key";

export class FocusFetchError extends Error {
  code: FocusFetchErrorCode;

  constructor(code: FocusFetchErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export async function fetchFocusMethod(method: string, innInput: string): Promise<Record<string, unknown> | null> {
  const inn = normalizeInn(innInput);
  if (!isValidInn(inn)) return null;

  const url = new URL(`${FOCUS_BASE_URL}/api3/${method}`);
  url.searchParams.set("inn", inn);
  url.searchParams.set("key", getFocusApiKey());

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    const reason = redactFocusSecrets(error instanceof Error ? `${error.name} ${error.message}` : "unknown");
    console.error(`[kontur-focus] ${method} network error for inn=${inn}: ${reason}`);
    const { logIntegrationExchange } = await import("@/lib/platform-integrations");
    await logIntegrationExchange({
      provider: "kontur_focus",
      status: "error",
      errorClass: "network",
      summary: `${method} network`,
      meta: { method, inn },
    });
    throw new FocusFetchError(
      "network",
      "Сервер не может подключиться к Контур.Фокус (таймаут сети). Возможно, IP хостинга заблокирован — напишите в focus-api@kontur.ru с просьбой добавить IP сервера в whitelist"
    );
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error(`[kontur-focus] ${method} HTTP ${response.status} for inn=${inn}: ${body.slice(0, 120)}`);
    const { logIntegrationExchange } = await import("@/lib/platform-integrations");
    await logIntegrationExchange({
      provider: "kontur_focus",
      status: "error",
      errorClass: "http",
      summary: `${method} HTTP ${response.status}`,
      meta: { method, inn },
    });
    if (response.status === 403) {
      throw new FocusFetchError("http", "Ключ Контур.Фокус отклонён (403). Проверьте KONTUR_FOCUS_API_KEY и привязку IP на стороне Контура");
    }
    throw new FocusFetchError("http", `Контур.Фокус вернул ошибку ${response.status}`);
  }

  const data = (await response.json()) as Record<string, unknown>[] | Record<string, unknown>;
  const { logIntegrationExchange } = await import("@/lib/platform-integrations");
  await logIntegrationExchange({
    provider: "kontur_focus",
    status: "ok",
    summary: `${method} ok`,
    meta: { method, inn },
  });
  if (Array.isArray(data)) return (data[0] as Record<string, unknown>) || null;
  return data;
}

export async function lookupCompanyByInn(innInput: string): Promise<FocusCompanyLookup | null> {
  const inn = normalizeInn(innInput);
  if (!isValidInn(inn)) {
    throw new Error("ИНН должен содержать 10 или 12 цифр");
  }

  getFocusApiKey();
  let item: FocusReqItem | null;
  try {
    item = (await fetchFocusMethod("req", inn)) as FocusReqItem | null;
  } catch (error) {
    if (error instanceof FocusFetchError) throw error;
    throw new Error("Сервер не может подключиться к Контур.Фокус");
  }
  if (!item) {
    throw new Error("Компания с таким ИНН не найдена в Контур.Фокус");
  }

  const parsed = parseFocusReqItem(item);
  if (!parsed) return null;

  // Официальный e-mail компании Контур.Фокус не предоставляет (в ЕГРЮЛ его нет),
  // а вот агрегированные телефоны доступны отдельным методом — подтягиваем их.
  parsed.phone = await fetchCompanyPhone(inn);

  return parsed;
}
