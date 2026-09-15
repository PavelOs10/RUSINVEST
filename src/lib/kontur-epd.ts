/**
 * Обмен ЭПД через аккредитованного оператора ИС ЭПД (Контур).
 *
 * РУСИНВЕСТ не отправляет документы в ГИС ЭПД напрямую — по требованию
 * заказчика весь обмен идёт через API оператора. Пока в окружении не заданы
 * ключ и адрес оператора, обмен недоступен: черновики не создаются, статусы
 * никогда не выставляются «успешными» вслепую.
 */

export const EPD_OPERATOR_NAME = "Контур";
export const EPD_OPERATOR_API_KEY_ENV = "KONTUR_EPD_API_KEY";
export const EPD_OPERATOR_BASE_URL_ENV = "KONTUR_EPD_BASE_URL";

export type EpdOperatorStatus = {
  operatorName: string;
  connected: boolean;
  /** Переменные окружения, которых не хватает для подключения оператора. */
  missingEnv: string[];
};

export function getEpdOperatorStatus(): EpdOperatorStatus {
  const missingEnv: string[] = [];
  if (!process.env[EPD_OPERATOR_API_KEY_ENV]) missingEnv.push(EPD_OPERATOR_API_KEY_ENV);
  if (!process.env[EPD_OPERATOR_BASE_URL_ENV]) missingEnv.push(EPD_OPERATOR_BASE_URL_ENV);
  return {
    operatorName: EPD_OPERATOR_NAME,
    connected: missingEnv.length === 0,
    missingEnv,
  };
}

export class EpdOperatorError extends Error {
  code: "not_configured" | "network" | "http";

  constructor(code: "not_configured" | "network" | "http", message: string) {
    super(message);
    this.code = code;
  }
}

export type EpdDraftPayload = {
  documentKind: string;
  orderNumber: string;
  mappingVersion?: string;
  participants: Array<{ role: string; name: string; inn: string }>;
  driverName: string;
  vehicle: string;
  trailer: string;
  cargo: string;
  containerNumber: string;
  points: Array<{ role: string; address: string; plannedDate: string }>;
};

export interface EpdProviderInterface {
  createDocument(payload: EpdDraftPayload): Promise<Record<string, unknown>>;
  sendDocument(externalId: string): Promise<Record<string, unknown>>;
  getStatus(externalId: string): Promise<Record<string, unknown>>;
  sign(externalId: string, payload?: Record<string, unknown>): Promise<Record<string, unknown>>;
  cancel(externalId: string, reason?: string): Promise<Record<string, unknown>>;
  correct(externalId: string, payload: Record<string, unknown>): Promise<Record<string, unknown>>;
  getErrors(externalId: string): Promise<Record<string, unknown>>;
}

function requireOperator() {
  const status = getEpdOperatorStatus();
  if (!status.connected) {
    throw new EpdOperatorError(
      "not_configured",
      `Оператор ИС ЭПД не подключён. Задайте ${status.missingEnv.join(" и ")} в окружении — до этого обмен ЭПД недоступен, документы оформляются на бумаге`
    );
  }
  return {
    baseUrl: String(process.env[EPD_OPERATOR_BASE_URL_ENV]).replace(/\/+$/, ""),
    apiKey: String(process.env[EPD_OPERATOR_API_KEY_ENV]),
  };
}

async function konturRequest(path: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const { baseUrl, apiKey } = requireOperator();
  const url = `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${apiKey}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
      cache: "no-store",
      signal: init.signal ?? AbortSignal.timeout(20_000),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : "unknown";
    console.error(`[kontur-epd] ${init.method || "GET"} ${path} network error: ${reason}`);
    throw new EpdOperatorError(
      "network",
      "Оператор ИС ЭПД не отвечает. Проверьте доступность API оператора"
    );
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error(`[kontur-epd] ${init.method || "GET"} ${path} HTTP ${response.status}: ${body.slice(0, 200)}`);
    throw new EpdOperatorError(
      "http",
      `Оператор ИС ЭПД вернул ошибку ${response.status}`
    );
  }

  if (response.status === 204) return {};
  return (await response.json().catch(() => ({}))) as Record<string, unknown>;
}

export class KonturEpdProvider implements EpdProviderInterface {
  createDocument(payload: EpdDraftPayload) {
    return konturRequest("/drafts", { method: "POST", body: JSON.stringify(payload) });
  }

  sendDocument(externalId: string) {
    return konturRequest(`/documents/${encodeURIComponent(externalId)}/send`, { method: "POST" });
  }

  getStatus(externalId: string) {
    return konturRequest(`/documents/${encodeURIComponent(externalId)}`);
  }

  sign(externalId: string, payload?: Record<string, unknown>) {
    return konturRequest(`/documents/${encodeURIComponent(externalId)}/sign`, {
      method: "POST",
      body: JSON.stringify(payload || {}),
    });
  }

  cancel(externalId: string, reason?: string) {
    return konturRequest(`/documents/${encodeURIComponent(externalId)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason: reason || "" }),
    });
  }

  correct(externalId: string, payload: Record<string, unknown>) {
    return konturRequest(`/documents/${encodeURIComponent(externalId)}/correct`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  getErrors(externalId: string) {
    return konturRequest(`/documents/${encodeURIComponent(externalId)}/errors`);
  }
}

export const epdProvider: EpdProviderInterface = new KonturEpdProvider();

/**
 * Создаёт черновик документа у оператора. Никаких заглушек: если оператор не
 * подключён или ответил ошибкой — ошибка возвращается наверх как есть.
 */
export async function createEpdDraft(payload: EpdDraftPayload) {
  return epdProvider.createDocument(payload);
}

export function extractEpdExternalId(result: Record<string, unknown> | null | undefined): string | null {
  if (!result) return null;
  for (const key of ["id", "externalId", "documentId", "uuid", "draftId"]) {
    const value = result[key];
    if (value != null && String(value).trim()) return String(value);
  }
  return null;
}
