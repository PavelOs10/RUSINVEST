export const TRIP_PROBLEM_STATUSES = [
  { value: "open", label: "Открыта" },
  { value: "in_progress", label: "В работе" },
  { value: "waiting", label: "Ожидает" },
  { value: "resolved", label: "Решена" },
  { value: "closed", label: "Закрыта" },
] as const;

export const TRIP_PROBLEM_SEVERITIES = [
  { value: "low", label: "Низкая" },
  { value: "medium", label: "Средняя" },
  { value: "high", label: "Высокая" },
  { value: "critical", label: "Критическая" },
] as const;

export const DISPATCHER_OPS_STATUSES = [
  { value: "on_shift", label: "На смене" },
  { value: "available", label: "Доступен" },
  { value: "busy", label: "Занят" },
  { value: "absent", label: "Отсутствует" },
  { value: "off_shift", label: "Вне смены" },
] as const;

export const ROUTE_CHANGE_STATUSES = [
  { value: "proposed", label: "Предложено" },
  { value: "approved", label: "Применено" },
  { value: "rejected", label: "Отклонено" },
  { value: "superseded", label: "Заменено" },
] as const;

export const OPEN_TRIP_PROBLEM_STATUSES = ["open", "in_progress", "waiting"] as const;

export const ACTIVE_TRIP_STATUSES = [
  "accepted",
  "en_route",
  "at_pickup",
  "loaded",
  "at_dropoff",
  "unloaded",
] as const;

export function labelOf(
  options: readonly { value: string; label: string }[],
  value: string | null | undefined
) {
  return options.find((o) => o.value === value)?.label || value || "—";
}
