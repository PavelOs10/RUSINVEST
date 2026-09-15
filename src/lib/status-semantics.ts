/**
 * Общая цветовая семантика статусов (ТЗ 21.2.8).
 * Цвет всегда сопровождается текстом — бейдж без подписи не использовать.
 *
 * зелёный — завершено/успех
 * жёлтый — ждёт действия/документов
 * синий — принято/в процессе
 * оранжевый — назначено/ожидается
 * красный — критическая ошибка/отказ
 */

export type StatusTone = "success" | "waiting" | "progress" | "assigned" | "danger" | "neutral";

export const STATUS_TONE_CLASSES: Record<StatusTone, string> = {
  success:
    "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30",
  waiting:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30",
  progress:
    "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-500/30",
  assigned:
    "bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-500/20 dark:text-orange-300 dark:border-orange-500/30",
  danger:
    "bg-red-50 text-red-700 border-red-200 dark:bg-red-500/20 dark:text-red-300 dark:border-red-500/30",
  neutral:
    "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-500/20 dark:text-slate-300 dark:border-slate-500/30",
};

const TONE_BY_STATUS: Record<string, StatusTone> = {
  completed: "success",
  closed: "success",
  approved: "success",
  paid: "success",
  active: "success",
  confirmed: "success",
  done: "success",
  free: "success",
  installed: "success",
  good: "success",
  returned: "success",
  unloaded: "success",

  docs_pending: "waiting",
  awaiting_documents: "waiting",
  under_review: "waiting",
  pending_approval: "waiting",
  pending_review: "waiting",
  awaiting_financial_decision: "waiting",
  awaiting_decision: "waiting",
  unpaid: "waiting",
  needs_review: "waiting",
  at_pickup: "waiting",
  repair: "waiting",
  needs_docs: "waiting",

  accepted: "progress",
  in_progress: "progress",
  en_route: "progress",
  verified: "progress",
  published: "progress",
  issued: "progress",
  warehouse: "progress",
  loaded: "progress",

  assigned: "assigned",
  new: "assigned",
  uploaded: "assigned",
  partial: "assigned",
  suggested: "assigned",
  at_dropoff: "assigned",
  busy: "assigned",
  maintenance: "assigned",
  to_pay: "assigned",

  available: "success",
  paying: "progress",
  review: "assigned",
  accrued: "neutral",
  awaiting_docs: "waiting",
  offset: "progress",

  dispute: "danger",
  issue: "danger",
  rejected: "danger",
  blocked: "danger",
  overdue: "danger",
  refunded: "danger",
  missing: "danger",
  awaiting_upload: "waiting",
  not_uploaded_driver: "waiting",
  required_from_carrier: "waiting",
  error: "danger",
  damage: "danger",
  hernia: "danger",
  cut: "danger",
  deviation: "danger",
};

export function statusTone(status: string): StatusTone {
  return TONE_BY_STATUS[status] || "neutral";
}

export function statusToneClass(status: string): string {
  return STATUS_TONE_CLASSES[statusTone(status)];
}

export const COMPANY_STAFF_ROLE_LABELS: Record<string, string> = {
  director: "Директор",
  dispatcher: "Диспетчер",
  driver: "Водитель",
  administrator: "Администратор",
  accountant: "Бухгалтер",
};

export const COMPANY_STAFF_ROLE_HINTS: Record<string, string> = {
  director: "Полный доступ к компании, финансам и настройкам",
  dispatcher: "Заявки, рейсы и документы. Финансы — только просмотр. У заказчика это роль логиста.",
  driver: "Мобильный кабинет рейса, осмотры и документы водителя",
  administrator: "Сотрудники, настройки, API и интеграции",
  accountant: "Счета, сверка и лимит. Заявки не создаёт, пока директор явно не выдаст право.",
};

export const TAX_REGIME_OPTIONS = [
  { value: "osn", label: "ОСН (общая система)" },
  { value: "usn_income", label: "УСН «доходы»" },
  { value: "usn_income_expense", label: "УСН «доходы минус расходы»" },
  { value: "patent", label: "Патент" },
  { value: "npd", label: "НПД (самозанятый)" },
] as const;

export const VOLUME_OPTIONS = [
  { value: "up_to_10", label: "до 10 контейнеров в месяц" },
  { value: "10_50", label: "10–50 контейнеров в месяц" },
  { value: "50_100", label: "50–100 контейнеров в месяц" },
  { value: "100_plus", label: "100+ контейнеров в месяц" },
] as const;
