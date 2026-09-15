export const WORK_ORDER_STATUSES = [
  { value: "start", label: "Начало" },
  { value: "in_progress", label: "В работе" },
  { value: "done", label: "Выполнено" },
  { value: "cancelled", label: "Отменено" },
] as const;

export const TIRE_STATUSES = [
  { value: "new", label: "Новая" },
  { value: "installed", label: "Установлена" },
  { value: "warehouse", label: "На складе" },
  { value: "reserve", label: "В резерве" },
  { value: "repair", label: "В ремонте" },
  { value: "restored", label: "Восстановлена" },
  { value: "written_off", label: "Списана" },
] as const;

export const DRIVER_INSPECTION_STATUSES = [
  { value: "all", label: "Все ОК" },
  { value: "action_required", label: "Требует действий" },
  { value: "problem_open", label: "Проблема открыта" },
  { value: "resolved", label: "Решено" },
  { value: "closed", label: "Закрыто" },
] as const;

export {
  PORT_PASS_TYPES,
  PORT_OBJECTS,
  PORT_PASS_OBJECT_TYPES,
  PORT_PASS_STATUSES,
  PORT_PASS_PAYMENT_STATUSES,
} from "@/lib/port-pass-options";

export const SECURITY_CHECK_STATUSES = [
  { value: "pending", label: "Ожидание" },
  { value: "clear", label: "Без рисков" },
  { value: "risk", label: "Риск" },
  { value: "error", label: "Ошибка" },
] as const;

export const FINANCING_KINDS = [
  { value: "working_capital", label: "Оборотные средства" },
  { value: "taxes", label: "Налоги и платежи" },
  { value: "cash_gap", label: "Кассовый разрыв" },
  { value: "fuel_repair", label: "ГСМ и ремонт" },
  // kind'ы прошлых версий модуля финансирования — нужны для подписей старых заявок
  { value: "credit_line", label: "Кредитная линия" },
  { value: "payroll_gap", label: "Зарплатные разрывы" },
  { value: "fleet_development", label: "Развитие автопарка" },
  { value: "express", label: "Деньги на рейс (архив)" },
  { value: "leasing", label: "Лизинг" },
] as const;

export const LEASING_VEHICLE_KINDS = [
  { value: "truck", label: "Тягачи" },
  { value: "trailer", label: "Прицепы" },
] as const;

export function labelFrom<T extends { value: string; label: string }>(opts: readonly T[], v?: string | null) {
  return opts.find((o) => o.value === v)?.label || v || "—";
}
