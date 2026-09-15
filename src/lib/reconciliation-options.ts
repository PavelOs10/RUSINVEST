import { moscowDayEndExclusive, moscowDayStart, moscowTodayIso } from "@/lib/fleet-summary-period";

export const RECONCILIATION_STATUSES = [
  "draft",
  "generated",
  "sent",
  "pending_approval",
  "discrepancy",
  "agreed",
  "signed",
  "cancelled",
] as const;

export type ReconciliationStatus = (typeof RECONCILIATION_STATUSES)[number];

export const RECONCILIATION_STATUS_LABELS: Record<ReconciliationStatus, string> = {
  draft: "Черновик",
  generated: "Сформирован",
  sent: "Отправлен",
  pending_approval: "На согласовании",
  discrepancy: "Есть расхождения",
  agreed: "Согласован",
  signed: "Подписан",
  cancelled: "Аннулирован",
};

export const RECONCILIATION_STATUS_BADGE: Record<ReconciliationStatus, string> = {
  draft: "draft",
  generated: "issued",
  sent: "issued",
  pending_approval: "pending_approval",
  discrepancy: "needs_data",
  agreed: "approved",
  signed: "completed",
  cancelled: "cancelled",
};

/** Основной stepper без ветки расхождений. */
export const RECONCILIATION_STATUS_FLOW: ReconciliationStatus[] = [
  "generated",
  "sent",
  "pending_approval",
  "agreed",
  "signed",
];

export const RECONCILIATION_EVENT_LABELS: Record<string, string> = {
  generated: "Акт сформирован",
  reformulated: "Сформирована новая версия",
  sent: "Акт отправлен",
  carrier_confirmed: "Подтверждён перевозчиком",
  discrepancy_reported: "Сообщено о расхождении",
  taken_in_work: "Взято в работу",
  resolved: "Расхождение исправлено",
  agreed: "Согласован РУСИНВЕСТ",
  signed: "Акт подписан",
  cancelled: "Аннулирован",
};

export const RECONCILIATION_ROLE_LABELS: Record<string, string> = {
  admin: "Администратор РУСИНВЕСТ",
  dispatcher: "Диспетчер РУСИНВЕСТ",
  carrier_owner: "Руководитель перевозчика",
};

export function getReconciliationEventLabel(type: string) {
  return RECONCILIATION_EVENT_LABELS[type] || type;
}

export function getReconciliationRoleLabel(role?: string | null) {
  if (!role) return "Система";
  return RECONCILIATION_ROLE_LABELS[role] || role;
}

export function getReconciliationNextAction(status: string, hasOpenDiscrepancy = false): string {
  if (hasOpenDiscrepancy || status === "discrepancy") return "Исправить расхождения и сформировать новую версию";
  if (status === "generated" || status === "draft") return "Отправить акт контрагенту";
  if (status === "sent") return "Подтвердить акт со стороны перевозчика";
  if (status === "pending_approval") return "Ожидается согласование РУСИНВЕСТ";
  if (status === "agreed") return "Ожидается подписание";
  if (status === "signed") return "Действий не требуется";
  if (status === "cancelled") return "Акт аннулирован";
  return "Выберите действие";
}

export function eventToneClass(type: string) {
  if (type === "agreed" || type === "signed" || type === "resolved") return "border-emerald-200 bg-emerald-50/70";
  if (type === "generated" || type === "reformulated" || type === "sent") return "border-sky-200 bg-sky-50/70";
  if (type === "carrier_confirmed" || type === "taken_in_work") return "border-amber-200 bg-amber-50/70";
  if (type === "discrepancy_reported") return "border-orange-200 bg-orange-50/80";
  if (type === "cancelled") return "border-slate-200 bg-slate-100";
  return "border-border bg-surface-elevated";
}

export const DISCREPANCY_STATUSES = ["reported", "in_progress", "resolved", "rejected"] as const;
export type DiscrepancyStatus = (typeof DISCREPANCY_STATUSES)[number];

export const DISCREPANCY_STATUS_LABELS: Record<DiscrepancyStatus, string> = {
  reported: "Сообщено",
  in_progress: "В работе",
  resolved: "Исправлено",
  rejected: "Отклонено",
};

export const HISTORY_FILTERS = [
  { id: "all", label: "Все" },
  { id: "pending_approval", label: "На согласовании" },
  { id: "agreed", label: "Согласованные" },
  { id: "discrepancy", label: "Расхождения" },
] as const;

export type HistoryFilterId = (typeof HISTORY_FILTERS)[number]["id"];

export const PERIOD_PRESETS = [
  { id: "current_month", label: "Текущий месяц" },
  { id: "last_month", label: "Прошлый месяц" },
  { id: "quarter", label: "Квартал" },
  { id: "custom", label: "Свой период" },
] as const;

export type ReconciliationPeriodPreset = (typeof PERIOD_PRESETS)[number]["id"];

const pad2 = (n: number) => String(n).padStart(2, "0");

const MONTH_NAMES = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
];
const QUARTER_ROMAN = ["I", "II", "III", "IV"] as const;

function clampToToday(iso: string, today: string) {
  return iso > today ? today : iso;
}

export function getQuarterRange(year: number, quarter: 1 | 2 | 3 | 4, now = new Date()): { from: string; to: string } {
  const today = moscowTodayIso(now);
  const qStartMonth = (quarter - 1) * 3 + 1;
  const qEndMonth = qStartMonth + 2;
  const last = new Date(Date.UTC(year, qEndMonth, 0)).getUTCDate();
  return {
    from: `${year}-${pad2(qStartMonth)}-01`,
    to: clampToToday(`${year}-${pad2(qEndMonth)}-${pad2(last)}`, today),
  };
}

export function getReconciliationPeriodRange(
  preset: Exclude<ReconciliationPeriodPreset, "custom">,
  now = new Date()
): { from: string; to: string } {
  const today = moscowTodayIso(now);
  const [year, month] = today.split("-").map(Number);
  if (preset === "current_month") {
    return { from: `${year}-${pad2(month)}-01`, to: today };
  }
  if (preset === "last_month") {
    const d = new Date(Date.UTC(year, month - 2, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { from: `${y}-${pad2(m)}-01`, to: `${y}-${pad2(m)}-${pad2(last)}` };
  }
  const quarter = (Math.floor((month - 1) / 3) + 1) as 1 | 2 | 3 | 4;
  return getQuarterRange(year, quarter, now);
}

export function formatIsoRu(iso: string) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}.${m}.${y}`;
}

export function describeReconciliationPeriod(
  preset: ReconciliationPeriodPreset,
  from: string,
  to: string,
  now = new Date()
): { title: string; dates: string; monthsHint?: string; asOf?: string } {
  const today = moscowTodayIso(now);
  const dates = `${formatIsoRu(from)} — ${formatIsoRu(to)}`;
  const asOf = to >= today ? `по состоянию на ${formatIsoRu(today)}` : undefined;
  if (preset === "current_month" || preset === "last_month") {
    const [year, month] = from.split("-").map(Number);
    return { title: `${MONTH_NAMES[month - 1] || ""} ${year}`.trim(), dates, asOf: preset === "current_month" ? asOf : undefined };
  }
  if (preset === "quarter") {
    const [year, month] = from.split("-").map(Number);
    const q = Math.floor((month - 1) / 3);
    const months = [0, 1, 2].map((i) => MONTH_NAMES[q * 3 + i]).join(", ");
    return {
      title: `${QUARTER_ROMAN[q]} квартал ${year}`,
      dates,
      monthsHint: `${months} ${year}`,
      asOf,
    };
  }
  return { title: `Свой период · ${dates}`, dates };
}

export function formatReconciliationUpdatedAt(value: string | Date | null | undefined): string {
  if (!value) return "Нет данных";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Нет данных";
  const time = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  const day = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
  const today = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());
  if (day === today) return `Сегодня, ${time}`;
  return `${day}, ${time}`;
}

export function isPeriodToInFuture(toIso: string, now = new Date()) {
  return Boolean(toIso) && toIso > moscowTodayIso(now);
}

export function parsePeriodBounds(fromIso: string, toIso: string) {
  return {
    start: moscowDayStart(fromIso),
    end: moscowDayEndExclusive(toIso),
  };
}

export function formatReconciliationMoney(value: number, withCurrency = true) {
  const n = Number.isFinite(value) ? value : 0;
  const formatted = new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
  return withCurrency ? `${formatted} ₽` : formatted;
}

export function formatSignedMoney(value: number) {
  const n = Number.isFinite(value) ? value : 0;
  if (n < 0) return `(${formatReconciliationMoney(Math.abs(n))})`;
  return formatReconciliationMoney(n);
}

export function debtDirectionLabel(closing: number) {
  const n = roundMoney(closing);
  if (Math.abs(n) < 0.005) return { kind: "zero" as const, text: "Взаиморасчёты закрыты — 0 ₽" };
  if (n > 0) {
    return {
      kind: "platform_owes" as const,
      text: `РУСИНВЕСТ должен перевозчику — ${formatReconciliationMoney(n)}`,
    };
  }
  return {
    kind: "carrier_owes" as const,
    text: `Перевозчик должен РУСИНВЕСТ — ${formatReconciliationMoney(Math.abs(n))}`,
  };
}

export function roundMoney(value: number) {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

/** Базовый номер акта без суффикса версии. В БД `number` уникален, поэтому v2 хранится как `AS-…-v2`. */
export function reconciliationSeriesNumber(number: string | null | undefined): string {
  if (!number) return "";
  return number.replace(/-v\d+$/, "");
}

export function formatReconciliationActNumber(number: string | null | undefined, version?: number | null) {
  const series = reconciliationSeriesNumber(number);
  if (!series) return number || "без номера";
  if (version == null || version < 1) return series;
  return `${series} · v${version}`;
}

export function getReconciliationStatusLabel(status: string) {
  return RECONCILIATION_STATUS_LABELS[status as ReconciliationStatus] || status;
}

export function getReconciliationStatusBadge(status: string) {
  return RECONCILIATION_STATUS_BADGE[status as ReconciliationStatus] || "draft";
}

export function getDiscrepancyStatusLabel(status: string) {
  return DISCREPANCY_STATUS_LABELS[status as DiscrepancyStatus] || status;
}

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  opening: "Сальдо",
  closing: "Сальдо",
  upd: "УПД",
  act: "Акт",
  invoice: "Счёт",
  accrual: "Начисление",
  payment: "Платёж",
  adjustment: "Корректировка",
  offset: "Зачёт",
};

export const ADJUSTMENT_PAYMENT_METHODS = new Set(["offset", "adjustment", "trip_money_expense"]);

export const V1_VISIBLE_STATUSES: ReconciliationStatus[] = ["generated", "sent", "agreed", "discrepancy"];
