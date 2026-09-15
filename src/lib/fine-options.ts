/**
 * Справочники и хелперы раздела «Штрафы».
 * В схеме одна колонка `status` (unpaid | paid | appealed | cancelled).
 * Платёж / обжалование / синхронизация выводятся отдельно и не смешиваются в UI.
 */

export type FineRecordStatus = "unpaid" | "paid" | "appealed" | "cancelled";

export const FINE_STATUSES: FineRecordStatus[] = ["unpaid", "paid", "appealed", "cancelled"];

const FINE_RECORD_STATUS_LABELS: Record<FineRecordStatus, string> = {
  unpaid: "Не оплачен",
  paid: "Оплачен",
  appealed: "Обжалуется",
  cancelled: "Отменён",
};

export const FINE_STATUS_OPTIONS: { value: FineRecordStatus; label: string }[] =
  FINE_STATUSES.map((value) => ({ value, label: FINE_RECORD_STATUS_LABELS[value] }));

export const FINE_STATUS_FILTER_OPTIONS = [
  { value: "", label: "Все статусы" },
  ...FINE_STATUS_OPTIONS,
];

/** Жизненный цикл записи штрафа — отдельное поле фильтра, не статус оплаты. */
export type FineLifecycleStatus = "new" | "needs_review" | "confirmed" | "closed" | "cancelled";

export const FINE_LIFECYCLE_OPTIONS: { value: FineLifecycleStatus; label: string }[] = [
  { value: "new", label: "Новый" },
  { value: "needs_review", label: "Требует проверки" },
  { value: "confirmed", label: "Подтверждён" },
  { value: "closed", label: "Закрыт" },
  { value: "cancelled", label: "Отменён" },
];

export type FinePaymentStatus = "unpaid" | "payable" | "in_progress" | "paid" | "overdue";

export const FINE_PAYMENT_STATUS_OPTIONS: { value: FinePaymentStatus; label: string }[] = [
  { value: "unpaid", label: "Не оплачено" },
  { value: "payable", label: "К оплате" },
  { value: "in_progress", label: "Оплата в процессе" },
  { value: "paid", label: "Оплачено" },
  { value: "overdue", label: "Просрочено" },
];

export type FineAppealStatus = "none" | "preparing" | "filed" | "in_review" | "granted" | "denied";

export const FINE_APPEAL_STATUS_OPTIONS: { value: FineAppealStatus; label: string }[] = [
  { value: "none", label: "Не обжалуется" },
  { value: "preparing", label: "Подготовка" },
  { value: "filed", label: "Подано" },
  { value: "in_review", label: "На рассмотрении" },
  { value: "granted", label: "Удовлетворено" },
  { value: "denied", label: "Отказано" },
];

export type FineSyncStatus = "actual" | "pending" | "error" | "manual";

export const FINE_SYNC_STATUS_LABELS: Record<FineSyncStatus, string> = {
  actual: "Актуально",
  pending: "Ожидается обновление",
  error: "Ошибка интеграции",
  manual: "Ручной ввод",
};

export type FineTab =
  | "all"
  | "payable"
  | "overdue"
  | "appealed"
  | "paid"
  | "cancelled"
  | "attention";

export const FINE_TABS: { value: FineTab; label: string }[] = [
  { value: "all", label: "Все" },
  { value: "payable", label: "К оплате" },
  { value: "overdue", label: "Просроченные" },
  { value: "appealed", label: "Обжалуются" },
  { value: "paid", label: "Оплаченные" },
  { value: "cancelled", label: "Отменённые" },
  { value: "attention", label: "Требуют внимания" },
];

export type FineKpiKey = "all" | "total_sum" | "payable" | "paid" | "attention" | "overdue";

export type FinePeriodPreset = "today" | "week" | "month" | "quarter" | "year" | "custom";

export const FINE_PERIOD_PRESETS: { value: FinePeriodPreset; label: string }[] = [
  { value: "today", label: "Сегодня" },
  { value: "week", label: "Неделя" },
  { value: "month", label: "Месяц" },
  { value: "quarter", label: "Квартал" },
  { value: "year", label: "Год" },
  { value: "custom", label: "Свой период" },
];

export const FINE_SEARCH_PLACEHOLDER =
  "Поиск по № штрафа, постановлению, УИН, ТС, водителю, рейсу, адресу или сумме";

export const FINE_ATTENTION_OPTIONS = [
  { value: "no_driver", label: "Без водителя" },
  { value: "overdue", label: "Просрочено" },
  { value: "integration_error", label: "Ошибка интеграции" },
  { value: "needs_check", label: "Требуется проверка" },
] as const;

export type FineAttentionReason = (typeof FINE_ATTENTION_OPTIONS)[number]["value"];

export type FineLike = {
  id: string;
  fineNumber: string;
  article?: string | null;
  status: string;
  paidAt?: string | Date | null;
  dueDate?: string | Date | null;
  amount?: number;
  source?: string | null;
  vehicleId?: string | null;
  driverId?: string | null;
  location?: string | null;
  createdAt?: string | Date;
};

export function getFineStatusLabel(status: string | null | undefined): string {
  if (!status) return "—";
  return FINE_RECORD_STATUS_LABELS[status as FineRecordStatus] ?? status;
}

export function getFineStatusBadge(status: string | null | undefined): string {
  switch (status) {
    case "paid":
      return "paid";
    case "appealed":
      return "under_review";
    case "cancelled":
      return "cancelled";
    case "unpaid":
    default:
      return "unpaid";
  }
}

export function internalFineNo(id: string): string {
  return id.replace(/-/g, "").slice(0, 8).toUpperCase();
}

function asTime(value: string | Date | null | undefined): number | null {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

export function isFineOverdue(fine: FineLike): boolean {
  if (fine.status === "paid" || fine.status === "cancelled" || fine.paidAt) return false;
  const due = asTime(fine.dueDate);
  if (due == null) return false;
  return due < Date.now();
}

export function getFineLifecycleStatus(fine: FineLike): FineLifecycleStatus {
  if (fine.status === "cancelled") return "cancelled";
  if (fine.status === "paid" || fine.paidAt) return "closed";
  if (!fine.vehicleId || !fine.driverId) return "needs_review";
  if (fine.status === "appealed") return "confirmed";
  return "new";
}

export function getFinePaymentStatus(fine: FineLike): FinePaymentStatus {
  if (fine.status === "paid" || fine.paidAt) return "paid";
  if (fine.status === "cancelled") return "unpaid";
  if (isFineOverdue(fine)) return "overdue";
  if (fine.status === "appealed") return "unpaid";
  return "payable";
}

export function getFineAppealStatus(fine: FineLike): FineAppealStatus {
  if (fine.status === "cancelled") return "granted";
  if (fine.status === "appealed") return "in_review";
  return "none";
}

export function getFineSyncStatus(fine: FineLike): FineSyncStatus {
  const source = (fine.source || "").trim().toLowerCase();
  if (!source || source === "manual" || source === "ручной") return "manual";
  if (/error|ошибк|fail|сбой/.test(source)) return "error";
  return "actual";
}

export function getFineAttentionReasons(fine: FineLike): FineAttentionReason[] {
  if (fine.status === "paid" || fine.status === "cancelled" || fine.paidAt) {
    const leftover: FineAttentionReason[] = [];
    if (getFineSyncStatus(fine) === "error") leftover.push("integration_error");
    return leftover;
  }
  const reasons: FineAttentionReason[] = [];
  if (!fine.driverId) reasons.push("no_driver");
  if (isFineOverdue(fine)) reasons.push("overdue");
  if (getFineSyncStatus(fine) === "error") reasons.push("integration_error");
  if (!fine.vehicleId) reasons.push("needs_check");
  return reasons;
}

export function isFineNeedsAttention(fine: FineLike): boolean {
  return getFineAttentionReasons(fine).length > 0;
}

export function isFinePayable(fine: FineLike): boolean {
  if (fine.status === "paid" || fine.status === "cancelled" || fine.status === "appealed" || fine.paidAt) {
    return false;
  }
  const pay = getFinePaymentStatus(fine);
  return pay === "payable" || pay === "overdue";
}

export function payableAmount(fine: FineLike): number {
  return Number(fine.amount) || 0;
}

export function matchesFineTab(fine: FineLike, tab: FineTab | string): boolean {
  if (!tab || tab === "all") return true;
  if (tab === "payable") return isFinePayable(fine);
  if (tab === "overdue") return isFineOverdue(fine);
  if (tab === "appealed") return fine.status === "appealed";
  if (tab === "paid") return fine.status === "paid" || Boolean(fine.paidAt);
  if (tab === "cancelled") return fine.status === "cancelled";
  if (tab === "attention") return isFineNeedsAttention(fine);
  return true;
}

export function matchesFineKpi(fine: FineLike, kpi: FineKpiKey | string): boolean {
  if (!kpi || kpi === "all" || kpi === "total_sum") return true;
  if (kpi === "payable") return isFinePayable(fine);
  if (kpi === "paid") return fine.status === "paid" || Boolean(fine.paidAt);
  if (kpi === "overdue") return isFineOverdue(fine);
  if (kpi === "attention") return isFineNeedsAttention(fine);
  return true;
}

export type FineKpiBundle = {
  totalCount: number;
  totalAmount: number;
  payableCount: number;
  payableAmount: number;
  paidCount: number;
  paidAmount: number;
  overdueCount: number;
  overdueAmount: number;
  attentionCount: number;
  attentionReasons: Record<FineAttentionReason, number>;
};

export function emptyFineKpis(): FineKpiBundle {
  return {
    totalCount: 0,
    totalAmount: 0,
    payableCount: 0,
    payableAmount: 0,
    paidCount: 0,
    paidAmount: 0,
    overdueCount: 0,
    overdueAmount: 0,
    attentionCount: 0,
    attentionReasons: { no_driver: 0, overdue: 0, integration_error: 0, needs_check: 0 },
  };
}

export function computeFineKpis(list: FineLike[]): FineKpiBundle {
  const kpis = emptyFineKpis();
  const attentionIds = new Set<string>();
  for (const fine of list) {
    const amount = payableAmount(fine);
    kpis.totalCount += 1;
    kpis.totalAmount += amount;
    if (isFinePayable(fine)) {
      kpis.payableCount += 1;
      kpis.payableAmount += amount;
    }
    if (fine.status === "paid" || fine.paidAt) {
      kpis.paidCount += 1;
      kpis.paidAmount += amount;
    }
    if (isFineOverdue(fine)) {
      kpis.overdueCount += 1;
      kpis.overdueAmount += amount;
    }
    const reasons = getFineAttentionReasons(fine);
    if (reasons.length) {
      attentionIds.add(fine.id);
      for (const reason of reasons) kpis.attentionReasons[reason] += 1;
    }
  }
  kpis.attentionCount = attentionIds.size;
  return kpis;
}

export function formatAttentionStructure(reasons: Record<FineAttentionReason, number>): string {
  const parts: string[] = [];
  if (reasons.no_driver) parts.push(`${reasons.no_driver} без водителя`);
  if (reasons.overdue) parts.push(`${reasons.overdue} просрочено`);
  if (reasons.integration_error) parts.push(`${reasons.integration_error} ошибка интеграции`);
  if (reasons.needs_check) parts.push(`${reasons.needs_check} проверка`);
  return parts.join(" · ");
}

export function getLifecycleLabel(status: FineLifecycleStatus): string {
  return FINE_LIFECYCLE_OPTIONS.find((o) => o.value === status)?.label || status;
}

export function getPaymentStatusLabel(status: FinePaymentStatus): string {
  return FINE_PAYMENT_STATUS_OPTIONS.find((o) => o.value === status)?.label || status;
}

export function getAppealStatusLabel(status: FineAppealStatus): string {
  return FINE_APPEAL_STATUS_OPTIONS.find((o) => o.value === status)?.label || status;
}

function toDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function moscowParts(now = new Date()) {
  const iso = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const [year, month, day] = iso.split("-").map(Number);
  return { year, month, day, iso };
}

/** Диапазон дат (yyyy-mm-dd) для пресета периода. */
export function getPeriodRange(preset: Exclude<FinePeriodPreset, "custom">, now = new Date()): { from: string; to: string } {
  const { year, month, day, iso: to } = moscowParts(now);
  if (preset === "today") return { from: to, to };
  if (preset === "week") {
    const start = new Date(Date.UTC(year, month - 1, day - 6));
    return { from: start.toISOString().slice(0, 10), to };
  }
  if (preset === "month") {
    return { from: `${year}-${String(month).padStart(2, "0")}-01`, to };
  }
  if (preset === "quarter") {
    const qStart = Math.floor((month - 1) / 3) * 3 + 1;
    return { from: `${year}-${String(qStart).padStart(2, "0")}-01`, to };
  }
  return { from: `${year}-01-01`, to };
}

export function formatFineUpdatedAt(value: string | Date | null | undefined): string {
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
  if (day === today) return `сегодня, ${time}`;
  return `${day}, ${time}`;
}

export { toDateInput };
