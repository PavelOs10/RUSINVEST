export const FLEET_PROBLEM_CATEGORIES = [
  { value: "engine", label: "Двигатель", color: "#dc2626", bg: "bg-red-500" },
  { value: "transmission", label: "Трансмиссия", color: "#e11d48", bg: "bg-rose-500" },
  { value: "brakes", label: "Тормоза", color: "#ef4444", bg: "bg-red-500" },
  { value: "chassis", label: "Ходовая", color: "#f59e0b", bg: "bg-amber-500" },
  { value: "tires", label: "Шины", color: "#f97316", bg: "bg-orange-500" },
  { value: "electrical", label: "Электрика", color: "#10b981", bg: "bg-emerald-500" },
  { value: "body", label: "Кузов", color: "#eab308", bg: "bg-yellow-500" },
  { value: "trailer", label: "Прицеп", color: "#f97316", bg: "bg-orange-500" },
  { value: "documents", label: "Документы", color: "#22c55e", bg: "bg-green-500" },
  { value: "other", label: "Другое", color: "#64748b", bg: "bg-slate-500" },
] as const;

export const FLEET_PROBLEM_PRIORITIES = [
  { value: "low", label: "Низкий", textClass: "text-emerald-700", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { value: "medium", label: "Средний", textClass: "text-amber-700", badgeClass: "bg-amber-50 text-amber-800 border-amber-200" },
  { value: "high", label: "Высокий", textClass: "text-orange-700", badgeClass: "bg-orange-50 text-orange-800 border-orange-200" },
  { value: "critical", label: "Критический", textClass: "text-red-700", badgeClass: "bg-red-50 text-red-700 border-red-200" },
] as const;

export const FLEET_PROBLEM_STATUSES = [
  { value: "open", label: "Обнаружено" },
  { value: "detected", label: "Обнаружено" },
  { value: "accepted", label: "Принято в работу" },
  { value: "in_progress", label: "В работе" },
  { value: "awaiting_trip_return", label: "Ожидает возвращения из рейса" },
  { value: "planned", label: "Запланировано" },
  { value: "in_repair", label: "В ремонте" },
  { value: "waiting_parts", label: "Ожидание запчастей" },
  { value: "waiting_service", label: "Ожидание сервиса" },
  { value: "diagnostics", label: "Диагностика" },
  { value: "resolved", label: "Устранено" },
  { value: "closed", label: "Закрыта" },
  { value: "cancelled", label: "Отменено" },
] as const;

export const FLEET_REPAIR_CLASSES = [
  { value: "minor", label: "Мелкий ремонт" },
  { value: "standard", label: "Обычный ремонт" },
  { value: "complex", label: "Сложный ремонт" },
  { value: "major_unit", label: "Крупный агрегатный" },
  { value: "planned_to", label: "Плановое ТО" },
  { value: "custom", label: "Индивидуальный срок" },
] as const;

export const OPERATION_PERMISSIONS = [
  { value: "allowed", label: "Разрешена" },
  { value: "until_trip_end", label: "Разрешена до завершения текущего рейса" },
  { value: "banned", label: "Запрещена" },
] as const;

export const SLA_PAUSE_REASONS = [
  { value: "in_trip", label: "Автомобиль находится в рейсе" },
  { value: "waiting_parts", label: "Ожидание запчастей" },
  { value: "waiting_service", label: "Ожидание стороннего сервиса" },
  { value: "waiting_insurance", label: "Ожидание страховой" },
  { value: "waiting_approval", label: "Ожидание согласования ремонта" },
  { value: "other", label: "Иная причина" },
] as const;

export const FLEET_PROBLEM_SOURCES = [
  { value: "manual", label: "Вручную" },
  { value: "pre_trip_inspection", label: "Предрейсовый осмотр" },
  { value: "post_trip_inspection", label: "Послерейсовый осмотр" },
  { value: "driver_mobile", label: "Водитель в рейсе" },
  { value: "planned_maintenance", label: "Плановое обслуживание" },
  { value: "telematics", label: "Рекомендация телематики" },
  { value: "accident", label: "ДТП / страховой случай" },
] as const;

export const FLEET_PROBLEM_EXECUTOR_TYPES = [
  { value: "mechanic", label: "Собственный механик" },
  { value: "external", label: "Внешний сервис / СТО" },
] as const;

export const ACTIVE_PROBLEM_STATUSES = [
  "open",
  "detected",
  "accepted",
  "in_progress",
  "awaiting_trip_return",
  "planned",
  "in_repair",
  "waiting_parts",
  "waiting_service",
  "diagnostics",
] as const;
export const BAN_ACTIVE_STATUSES = [...ACTIVE_PROBLEM_STATUSES, "resolved"] as const;

export type FleetProblemStatus = (typeof FLEET_PROBLEM_STATUSES)[number]["value"];
export type FleetProblemPriority = (typeof FLEET_PROBLEM_PRIORITIES)[number]["value"];
export type FleetProblemCategory = (typeof FLEET_PROBLEM_CATEGORIES)[number]["value"];
export type FleetProblemSource = (typeof FLEET_PROBLEM_SOURCES)[number]["value"];

export function labelFrom<T extends { value: string; label: string }>(list: readonly T[], value?: string | null) {
  return list.find((o) => o.value === value)?.label || value || "—";
}

export function getFleetProblemStatusLabel(v?: string | null) {
  return labelFrom(FLEET_PROBLEM_STATUSES, v);
}

export function getFleetProblemCategory(v?: string | null) {
  return FLEET_PROBLEM_CATEGORIES.find((o) => o.value === v) || FLEET_PROBLEM_CATEGORIES[FLEET_PROBLEM_CATEGORIES.length - 1];
}

export function getFleetProblemPriority(v?: string | null) {
  return FLEET_PROBLEM_PRIORITIES.find((o) => o.value === v) || FLEET_PROBLEM_PRIORITIES[1];
}

export function isFleetProblemOverdue(item: { status: string; dueDate?: string | Date | null }) {
  if (!ACTIVE_PROBLEM_STATUSES.includes(item.status as (typeof ACTIVE_PROBLEM_STATUSES)[number])) return false;
  if (!item.dueDate) return false;
  return new Date(item.dueDate).getTime() < Date.now();
}

export function dueLabel(dueDate?: string | Date | null, status?: string) {
  if (!dueDate) return { text: "Срок не задан", overdue: false, days: null as number | null };
  const due = new Date(dueDate);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const dueDay = new Date(due);
  dueDay.setHours(0, 0, 0, 0);
  const days = Math.round((dueDay.getTime() - start.getTime()) / 86400000);
  const closed = status === "closed" || status === "resolved";
  if (!closed && days < 0) {
    const n = Math.abs(days);
    return { text: n === 1 ? "Просрочено на 1 день" : `Просрочено на ${n} дн.`, overdue: true, days };
  }
  if (days === 0) return { text: "Срок сегодня", overdue: false, days };
  if (days === 1) return { text: "Осталось 1 день", overdue: false, days };
  return { text: `Осталось ${days} дн.`, overdue: false, days };
}

export function inspectionItemToCategory(itemId: string): FleetProblemCategory {
  if (itemId.includes("tire") || itemId.includes("шин")) return "tires";
  if (itemId.includes("brake") || itemId.includes("тормоз")) return "brakes";
  if (itemId.includes("light") || itemId.includes("элект") || itemId.includes("свет")) return "electrical";
  if (itemId.includes("doc") || itemId.includes("документ")) return "documents";
  if (itemId.includes("body") || itemId.includes("кузов")) return "body";
  if (itemId.includes("engine") || itemId.includes("двигат")) return "engine";
  return "other";
}

export function formatMinutes(min: number | null | undefined) {
  if (min == null || !Number.isFinite(min)) return "—";
  const n = Math.max(0, Math.round(min));
  if (n < 60) return `${n} мин`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  if (h < 24) return m ? `${h} ч ${m} мин` : `${h} ч`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh ? `${d} д ${rh} ч` : `${d} д`;
}

export function sourceFromInspectionTitle(title?: string | null): FleetProblemSource {
  const t = (title || "").toLowerCase();
  if (t.includes("после")) return "post_trip_inspection";
  return "pre_trip_inspection";
}
