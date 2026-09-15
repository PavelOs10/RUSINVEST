export type FleetIdleReason = "loading" | "waitingTrip" | "repair" | "technical" | "other" | "commercial";

export const FLEET_IDLE_REASONS: { key: FleetIdleReason; label: string; color: string }[] = [
  { key: "loading", label: "Погрузка / выгрузка", color: "#38bdf8" },
  { key: "waitingTrip", label: "Ожидание рейса", color: "#818cf8" },
  { key: "repair", label: "Ремонт", color: "#f59e0b" },
  { key: "technical", label: "Технический простой", color: "#fb7185" },
  { key: "other", label: "Прочие", color: "#94a3b8" },
  { key: "commercial", label: "Коммерческий простой", color: "#8b1e1e" },
];
