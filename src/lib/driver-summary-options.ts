export const DRIVER_RATING_DEFAULTS = {
  safetyWeight: 0.4,
  economyWeight: 0.25,
  disciplineWeight: 0.2,
  fulfillmentWeight: 0.15,
  speedLimitKmh: 90,
} as const;

export type DriverRatingWeights = {
  safetyWeight: number;
  economyWeight: number;
  disciplineWeight: number;
  fulfillmentWeight: number;
};

export const DRIVER_SUMMARY_STATUSES = [
  { value: "on_trip", label: "В рейсе" },
  { value: "free", label: "Свободен" },
  { value: "attention", label: "Требует внимания" },
  { value: "day_off", label: "Выходной" },
  { value: "no_vehicle", label: "Без ТС" },
  { value: "inactive", label: "Неактивен" },
] as const;

export type DriverSummaryStatus = (typeof DRIVER_SUMMARY_STATUSES)[number]["value"];

export const DRIVER_TRIP_TYPE_FILTERS = [
  { value: "main_container_trip", label: "Контейнерный рейс" },
  { value: "container_return", label: "Возврат контейнера" },
  { value: "backhaul_trip", label: "Обратная загрузка" },
] as const;

export const ACCIDENT_FAULT_PARTIES = [
  { value: "not_established", label: "Не установлена" },
  { value: "driver", label: "Водитель" },
  { value: "other", label: "Иная сторона / внешняя причина" },
] as const;

export const DRIVER_DOC_WATCH_TYPES = [
  { value: "driver_license", label: "Водительское удостоверение" },
  { value: "medical_cert", label: "Медицинская справка / допуск" },
  { value: "skzi_card", label: "Карта СКЗИ / тахограф" },
] as const;

export const DRIVER_DOC_WARN_DAYS = 45;

export const DISCIPLINE_EVENT_TYPES = ["arrived_pickup", "loaded", "arrived_dropoff", "unloaded"] as const;

export const EXTERNAL_DELAY_RE = /склад|терминал|дорог|пробк|контейнер|клиент|очеред|погод|выпуск/i;

export function driverSummaryStatusLabel(status?: string | null) {
  return DRIVER_SUMMARY_STATUSES.find((s) => s.value === status)?.label || status || "—";
}

export function accidentFaultLabel(v?: string | null) {
  return ACCIDENT_FAULT_PARTIES.find((s) => s.value === v)?.label || "Не установлена";
}

export function normalizeRatingWeights(input: Partial<DriverRatingWeights> | null | undefined): DriverRatingWeights {
  const raw = {
    safetyWeight: Number(input?.safetyWeight ?? DRIVER_RATING_DEFAULTS.safetyWeight),
    economyWeight: Number(input?.economyWeight ?? DRIVER_RATING_DEFAULTS.economyWeight),
    disciplineWeight: Number(input?.disciplineWeight ?? DRIVER_RATING_DEFAULTS.disciplineWeight),
    fulfillmentWeight: Number(input?.fulfillmentWeight ?? DRIVER_RATING_DEFAULTS.fulfillmentWeight),
  };
  const sum = raw.safetyWeight + raw.economyWeight + raw.disciplineWeight + raw.fulfillmentWeight;
  if (!Number.isFinite(sum) || sum <= 0) {
    return {
      safetyWeight: DRIVER_RATING_DEFAULTS.safetyWeight,
      economyWeight: DRIVER_RATING_DEFAULTS.economyWeight,
      disciplineWeight: DRIVER_RATING_DEFAULTS.disciplineWeight,
      fulfillmentWeight: DRIVER_RATING_DEFAULTS.fulfillmentWeight,
    };
  }
  return {
    safetyWeight: raw.safetyWeight / sum,
    economyWeight: raw.economyWeight / sum,
    disciplineWeight: raw.disciplineWeight / sum,
    fulfillmentWeight: raw.fulfillmentWeight / sum,
  };
}

export function scoreToStars(score100: number) {
  const clamped = Math.max(0, Math.min(100, score100));
  return Math.round((clamped / 20) * 100) / 100;
}
