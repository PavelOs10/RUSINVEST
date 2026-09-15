export const MAINTENANCE_READ_ROLES = ["carrier_owner", "admin", "dispatcher"] as const;
export const MAINTENANCE_WRITE_ROLES = ["carrier_owner", "admin"] as const;

/** Справочник сервисных задач (ТЗ п.7). */
export const SERVICE_TASK_CATALOG = [
  { value: "engine_oil", label: "Замена масла двигателя", intervalKm: 20000, intervalMonths: 12, labor: 4500 },
  { value: "oil_filter", label: "Замена масляного фильтра", intervalKm: 20000, intervalMonths: 12, labor: 800 },
  { value: "fuel_filter", label: "Замена топливного фильтра", intervalKm: 40000, intervalMonths: 12, labor: 1200 },
  { value: "air_filter", label: "Замена воздушного фильтра", intervalKm: 40000, intervalMonths: 12, labor: 900 },
  { value: "gearbox_oil", label: "Замена масла КПП", intervalKm: 120000, intervalMonths: 24, labor: 6500 },
  { value: "axle_oil", label: "Замена масла редуктора", intervalKm: 120000, intervalMonths: 24, labor: 4800 },
  { value: "coolant", label: "Замена охлаждающей жидкости", intervalKm: 200000, intervalMonths: 24, labor: 3500 },
  { value: "brake_pads", label: "Замена тормозных колодок", intervalKm: 80000, intervalMonths: 18, labor: 5200 },
  { value: "brake_discs", label: "Замена тормозных дисков", intervalKm: 160000, intervalMonths: 36, labor: 7800 },
  { value: "belts", label: "Замена ремней", intervalKm: 100000, intervalMonths: 24, labor: 4200 },
  { value: "dryer", label: "Обслуживание осушителя", intervalKm: 60000, intervalMonths: 12, labor: 2800 },
  { value: "trailer", label: "Обслуживание прицепа", intervalKm: 40000, intervalMonths: 12, labor: 6000 },
  { value: "tires", label: "Проверка/замена шин", intervalKm: 40000, intervalMonths: 6, labor: 3500 },
  { value: "other", label: "Другие типовые работы", intervalKm: 20000, intervalMonths: 12, labor: 3000 },
] as const;

export type ServiceTaskType = (typeof SERVICE_TASK_CATALOG)[number]["value"] | "custom";

export const MAINTENANCE_STATUSES = [
  { value: "ok", label: "В норме" },
  { value: "soon", label: "Скоро обслуживание" },
  { value: "due", label: "Пора обслужить" },
  { value: "overdue", label: "Просрочено" },
  { value: "paused", label: "Приостановлено" },
] as const;

export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number]["value"];

export const CONTROL_TYPES = [
  { value: "km", label: "Километры" },
  { value: "hours", label: "Моточасы" },
  { value: "time", label: "Время" },
] as const;

export type ControlType = (typeof CONTROL_TYPES)[number]["value"];

export const ODOMETER_SOURCES = [
  { value: "glonass", label: "ГЛОНАСС" },
  { value: "inspection", label: "Осмотр водителя" },
  { value: "manual", label: "Ручной ввод" },
] as const;

export type OdometerSource = (typeof ODOMETER_SOURCES)[number]["value"];

export const STOCK_STATES = [
  { value: "ok", label: "Есть" },
  { value: "low", label: "Недостаточно" },
  { value: "out", label: "Нет в наличии" },
] as const;

export type MaterialStockState = (typeof STOCK_STATES)[number]["value"];

export const DEFAULT_REMIND_BEFORE_KM = 2000;
export const DEFAULT_REMIND_BEFORE_HOURS = 20;
export const DEFAULT_REMIND_BEFORE_DAYS = 14;
export const DEFAULT_AVG_DAILY_KM = 400;
export const DEFAULT_AVG_DAILY_HOURS = 8;

export function serviceTaskLabel(value?: string | null) {
  return SERVICE_TASK_CATALOG.find((t) => t.value === value)?.label || value || "Сервисная задача";
}

export function maintenanceStatusLabel(value?: string | null) {
  return MAINTENANCE_STATUSES.find((s) => s.value === value)?.label || value || "—";
}

export function odometerSourceLabel(value?: string | null) {
  return ODOMETER_SOURCES.find((s) => s.value === value)?.label || value || "ручной ввод";
}

export function controlTypeLabel(value?: string | null) {
  return CONTROL_TYPES.find((s) => s.value === value)?.label || value || "—";
}

export function materialStockLabel(value?: string | null) {
  return STOCK_STATES.find((s) => s.value === value)?.label || value || "—";
}

export function catalogDefaults(taskType?: string | null) {
  return SERVICE_TASK_CATALOG.find((t) => t.value === taskType) || SERVICE_TASK_CATALOG[SERVICE_TASK_CATALOG.length - 1];
}
