import type {
  CalculateErrorPayload,
  CalculateRequest,
  CalculateResponse,
  CitySuggestion,
  PublicOrder,
  PublicOrdersResponse,
} from "@/lib/types";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "";

export class CalculateApiError extends Error {
  readonly code?: string;
  readonly correlationId?: string;
  readonly fields?: Record<string, string>;
  readonly retryAfterSeconds?: number;
  readonly status: number;

  constructor(message: string, options: CalculateErrorPayload & { status: number }) {
    super(message);
    this.name = "CalculateApiError";
    this.status = options.status;
    this.code = options.code;
    this.correlationId = options.correlationId;
    this.fields = options.fields;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export async function fetchPublicOrdersClient(query = ""): Promise<PublicOrdersResponse> {
  const base = API_BASE ? API_BASE.replace(/\/$/, "") : "";
  const res = await fetch(`${base}/api/public/orders${query}`, { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.source !== "production" || !Array.isArray(data.items)) {
    const suffix = data.correlationId ? ` (код: ${data.correlationId})` : "";
    throw new Error(`${data.error || "Не удалось обновить заявки"}${suffix}`);
  }
  return data as PublicOrdersResponse;
}

export async function fetchPublicOrderClient(publicId: string): Promise<{
  order: PublicOrder | null;
  status: number;
  error?: string;
  correlationId?: string;
}> {
  const base = API_BASE ? API_BASE.replace(/\/$/, "") : "";
  const res = await fetch(`${base}/api/public/orders/${encodeURIComponent(publicId)}`, {
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data && typeof data.publicId === "string") {
    return { order: data as PublicOrder, status: res.status };
  }
  return {
    order: null,
    status: res.status,
    error: typeof data.error === "string" ? data.error : undefined,
    correlationId: typeof data.correlationId === "string" ? data.correlationId : undefined,
  };
}

export async function suggestCities(query: string): Promise<CitySuggestion[]> {
  if (!query.trim()) return [];
  const res = await fetch(`/api/suggest/city?q=${encodeURIComponent(query)}`, {
    cache: "no-store",
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { suggestions: CitySuggestion[] };
  return data.suggestions || [];
}

export async function calculateRoute(payload: CalculateRequest): Promise<CalculateResponse> {
  const res = await fetch("/api/calculate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": payload.idempotencyKey,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as CalculateResponse & CalculateErrorPayload;
  if (!res.ok) {
    throw new CalculateApiError(data.error || "Не удалось отправить запрос ставки", {
      status: res.status,
      error: data.error || "Не удалось отправить запрос ставки",
      code: data.code,
      correlationId: data.correlationId,
      fields: data.fields,
      retryAfterSeconds: data.retryAfterSeconds,
    });
  }
  return data as CalculateResponse;
}

export async function sendLead(payload: Record<string, unknown>) {
  const res = await fetch("/api/leads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Не удалось отправить заявку");
  return res.json();
}

export const APP_LOGIN_URL =
  process.env.NEXT_PUBLIC_APP_LOGIN_URL || "https://rusinvestcargo.ru/login";
export const APP_CABINET_URL =
  process.env.NEXT_PUBLIC_APP_CABINET_URL || "https://rusinvestcargo.ru";
export const APP_REGISTER_URL =
  process.env.NEXT_PUBLIC_APP_REGISTER_URL || "https://rusinvestcargo.ru/register";
