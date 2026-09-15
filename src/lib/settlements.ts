import { decimalToNumber } from "@/lib/utils";

export const SETTLEMENT_STATUSES = [
  "accrued",
  "awaiting_docs",
  "available",
  "paying",
  "partial",
  "paid",
  "offset",
  "review",
  "overdue",
] as const;

export type SettlementStatus = (typeof SETTLEMENT_STATUSES)[number];

export const SETTLEMENT_STATUS_LABELS: Record<SettlementStatus, string> = {
  accrued: "Начислено",
  awaiting_docs: "Ожидает документов",
  available: "Доступно к выплате",
  paying: "На выплате",
  partial: "Частично выплачено",
  paid: "Выплачено",
  offset: "Зачёт",
  review: "Требует проверки",
  overdue: "Просрочено",
};

export const SETTLEMENT_QUICK_FILTERS = [
  { id: "all", label: "Все" },
  { id: "available", label: "Доступно к выплате" },
  { id: "paying", label: "На выплате" },
  { id: "partial", label: "Частично выплачено" },
  { id: "paid", label: "Выплачено" },
  { id: "offsets", label: "Зачёты" },
  { id: "attention", label: "Требуют внимания" },
] as const;

export type SettlementQuickFilter = (typeof SETTLEMENT_QUICK_FILTERS)[number]["id"];

export const SETTLEMENT_PERIODS = [
  { id: "today", label: "Сегодня" },
  { id: "week", label: "Неделя" },
  { id: "month", label: "Месяц" },
  { id: "quarter", label: "Квартал" },
  { id: "year", label: "Год" },
  { id: "custom", label: "Свой период" },
] as const;

export const OPERATION_TYPE_LABELS: Record<string, string> = {
  accrual: "Начисление",
  payment: "Выплата",
  financing: "Финансирование",
  offset: "Зачёт",
  adjustment: "Корректировка",
  refund: "Возврат",
  extra: "Доплата",
  withholding: "Удержание",
};

export const SETTLEMENT_CATEGORY_LABELS: Record<string, string> = {
  transport: "Перевозка",
  idle: "Простой",
  extra: "Дополнительные услуги",
  gsm: "ГСМ",
  platon: "Платон",
  avtodor: "Автодор",
  parts: "Запчасти",
  repair: "Ремонт",
  maintenance: "ТО",
  fast_payout_fee: "Услуга быстрой выплаты",
  other: "Прочее",
};

export const DISCREPANCY_STATUS_LABELS: Record<string, string> = {
  reported: "Сообщение",
  in_progress: "Принято в работу",
  checking: "Проверка",
  adjusted: "Корректировка",
  rejected: "Отказ",
  closed: "Закрыто",
};

export const DISCREPANCY_EVENT_LABELS: Record<string, string> = {
  reported: "Сообщение",
  taken: "Принято в работу",
  checking: "Проверка",
  adjusted: "Корректировка",
  rejected: "Отказ",
  closed: "Закрыто",
};

export const OPEN_DISCREPANCY_STATUSES = new Set(["reported", "in_progress", "checking"]);

export const FAST_PAYOUT_FEE_METHOD = "fast_payout_fee";

export function money(value: unknown) {
  return Math.round(decimalToNumber(value as never) * 100) / 100;
}

export function daysBetween(from: Date, to = new Date()) {
  const ms = to.getTime() - from.getTime();
  return Math.floor(ms / 86400000);
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function mapTripMoneyCategory(category: string) {
  if (category === "gsm") return "gsm";
  if (category === "platon") return "platon";
  if (category === "avtodor") return "avtodor";
  if (category === "spare_parts" || category === "tires") return "parts";
  if (category === "repair") return "repair";
  if (category === "maintenance") return "maintenance";
  return "other";
}

export function categoryHref(category: string, tripId: string) {
  if (category === "gsm") return `/carrier/fleet/fuel?tripId=${tripId}`;
  if (category === "platon" || category === "avtodor") return `/carrier/financing/express?tripId=${tripId}`;
  if (category === "parts" || category === "repair" || category === "maintenance") {
    return `/carrier/financing/express?tripId=${tripId}`;
  }
  return `/carrier/financing/express?tripId=${tripId}`;
}

export function isRusinvestSettlementTrip(order: {
  orderSource?: string | null;
  linkedPlatformOrderId?: string | null;
}) {
  return order.orderSource !== "carrier_own" || Boolean(order.linkedPlatformOrderId);
}

export class SettlementError extends Error {
  constructor(
    message: string,
    public httpStatus = 400
  ) {
    super(message);
    this.name = "SettlementError";
  }
}

export function parseSettlementsSearchParams(sp: URLSearchParams) {
  const pick = (key: string) => sp.get(key) || undefined;
  return {
    q: pick("q"),
    period: pick("period") || "month",
    periodFrom: pick("periodFrom"),
    periodTo: pick("periodTo"),
    filter: pick("filter") || "all",
    status: pick("status"),
    container: pick("container"),
    route: pick("route"),
    hasInvoice: pick("hasInvoice"),
    hasUpd: pick("hasUpd"),
    amountFrom: pick("amountFrom"),
    amountTo: pick("amountTo"),
    completedFrom: pick("completedFrom"),
    completedTo: pick("completedTo"),
    paidFrom: pick("paidFrom"),
    paidTo: pick("paidTo"),
    hasFinancing: pick("hasFinancing"),
    offsetType: pick("offsetType"),
    overdue: pick("overdue"),
    fastPayout: pick("fastPayout"),
    attention: pick("attention"),
    discrepancy: pick("discrepancy"),
    docsStatus: pick("docsStatus"),
    invoiceStatus: pick("invoiceStatus"),
    updStatus: pick("updStatus"),
  };
}
