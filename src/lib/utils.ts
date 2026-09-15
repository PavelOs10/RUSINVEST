import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number | string, currency = "RUB") {
  const value = typeof amount === "string" ? parseFloat(amount) : amount;
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

// Фиксированный пояс — чтобы SSR (UTC) и клиент давали одинаковый текст
// и не возникало рассинхронизации гидрации (React #418).
const DISPLAY_TIME_ZONE = "Europe/Moscow";

export function formatDate(date: Date | string | null | undefined) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: DISPLAY_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(date));
}

export function formatDateTime(date: Date | string | null | undefined) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: DISPLAY_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

export function formatLastUpdated(date: Date | string | null | undefined) {
  if (!date) return "";
  return `Обновлено ${formatDateTime(date)}`;
}

export function decimalToNumber(value: { toNumber?: () => number } | number | null | undefined) {
  if (value == null) return 0;
  if (typeof value === "number") return value;
  if (typeof value === "object" && "toNumber" in value && value.toNumber) {
    return value.toNumber();
  }
  return Number(value);
}

// Денежная конвенция проекта: большинство сумм (Order.ratePrice, Trip.revenue,
// FinanceRecord.*, Invoice.amount) хранятся как Decimal в рублях. Модель Payment
// (история платежей) хранит суммы в копейках (целое число) — эти хелперы переводят
// между представлениями на границе API, чтобы не путать рубли и копейки.
export function rublesToKopecks(rubles: number) {
  return Math.round((Number.isFinite(rubles) ? rubles : 0) * 100);
}

export function kopecksToRubles(kopecks: number) {
  return (Number.isFinite(kopecks) ? kopecks : 0) / 100;
}

/**
 * Обёртка над fetch с клиентским таймаутом (по умолчанию 15с) — используется для
 * запросов к внешним сервисам (напр. поиск компании по ИНН через Контур.Фокус),
 * которые иногда отвечают очень долго. Без таймаута кнопка/спиннер могут "висеть"
 * неопределённо долго, что путает пользователя. При таймауте бросает FetchTimeoutError.
 */
export class FetchTimeoutError extends Error {
  constructor(message = "Превышено время ожидания ответа") {
    super(message);
    this.name = "FetchTimeoutError";
  }
}

export async function fetchWithTimeout(
  input: string | URL | Request,
  init: RequestInit = {},
  timeoutMs = 15_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new FetchTimeoutError();
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
