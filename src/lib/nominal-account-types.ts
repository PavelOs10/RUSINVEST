export const LEDGER_TYPES = [
  { value: "trip_income", label: "Доход от рейса", group: "income" },
  { value: "topup", label: "Пополнение", group: "income" },
  { value: "working_capital", label: "Финансирование", group: "settlement" },
  { value: "withdrawal", label: "Вывод средств", group: "expense" },
  { value: "gsm", label: "ГСМ", group: "expense" },
  { value: "platon", label: "Платон", group: "expense" },
  { value: "avtodor", label: "Автодор", group: "expense" },
  { value: "spare_parts", label: "Запчасти", group: "expense" },
  { value: "repair", label: "Ремонт", group: "expense" },
  { value: "trip_money", label: "Деньги на рейс", group: "settlement" },
  { value: "repayment", label: "Погашение", group: "settlement" },
  { value: "offset", label: "Зачёт", group: "settlement" },
  { value: "commission", label: "Комиссия / услуги", group: "expense" },
  { value: "other", label: "Прочее", group: "expense" },
] as const;

export type LedgerType = (typeof LEDGER_TYPES)[number]["value"];
export type LedgerTypeGroup = (typeof LEDGER_TYPES)[number]["group"];

export const LEDGER_TYPE_LABELS: Record<LedgerType, string> = Object.fromEntries(
  LEDGER_TYPES.map((t) => [t.value, t.label])
) as Record<LedgerType, string>;

export const LEDGER_TYPE_GROUPS: { value: LedgerTypeGroup; label: string }[] = [
  { value: "income", label: "Поступления" },
  { value: "expense", label: "Расходы" },
  { value: "settlement", label: "Расчёты" },
];

export const LEDGER_INCOME_TYPES = LEDGER_TYPES.filter((t) => t.group === "income").map((t) => t.value);
export const LEDGER_EXPENSE_TYPES = LEDGER_TYPES.filter((t) => t.group === "expense").map((t) => t.value);
export const LEDGER_SETTLEMENT_TYPES = LEDGER_TYPES.filter((t) => t.group === "settlement").map((t) => t.value);

export const QUICK_TYPE_FILTERS: { value: LedgerType | ""; label: string }[] = [
  { value: "", label: "Все типы" },
  { value: "trip_income", label: "Доход от рейсов" },
  { value: "withdrawal", label: "Вывод" },
  { value: "gsm", label: "ГСМ" },
  { value: "platon", label: "Платон" },
  { value: "avtodor", label: "Автодор" },
  { value: "spare_parts", label: "Запчасти" },
  { value: "repair", label: "Ремонт" },
  { value: "working_capital", label: "Финансирование" },
  { value: "repayment", label: "Погашение" },
  { value: "offset", label: "Зачёт" },
  { value: "commission", label: "Комиссии" },
];

export const HISTORY_PERIODS = [
  { value: "today", label: "Сегодня" },
  { value: "yesterday", label: "Вчера" },
  { value: "7d", label: "7д" },
  { value: "30d", label: "30д" },
  { value: "90d", label: "90д" },
  { value: "month", label: "Этот месяц" },
  { value: "last_month", label: "Прошлый месяц" },
  { value: "year", label: "1 год" },
  { value: "custom", label: "Свой период" },
] as const;

export type HistoryPeriod = (typeof HISTORY_PERIODS)[number]["value"];

export const LEDGER_STATUSES = [
  { value: "processing", label: "В обработке" },
  { value: "executed", label: "Исполнено" },
  { value: "rejected", label: "Отклонено" },
] as const;

export type LedgerStatus = (typeof LEDGER_STATUSES)[number]["value"];

export const CREDIT_TYPES = new Set<LedgerType>(["trip_income", "topup", "working_capital"]);

export function ledgerStatusLabel(status: string, type?: string) {
  if (status === "processing") return "В обработке";
  if (status === "rejected") return "Отклонено";
  if (status === "executed" && type === "withdrawal") return "Исполнено";
  if (status === "executed") return "Проведено";
  return status;
}

export function ledgerTypeLabel(type: string) {
  return LEDGER_TYPE_LABELS[type as LedgerType] ?? type;
}

export function sameTypeSet(a: string[], b: readonly string[]) {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((v) => set.has(v));
}
