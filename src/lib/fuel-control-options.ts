export const FUEL_READ_ROLES = ["carrier_owner", "admin", "dispatcher"] as const;
export const FUEL_WRITE_ROLES = ["carrier_owner", "admin"] as const;

export const FUEL_SOURCES = [
  { value: "fuel_card", label: "Топливная карта" },
  { value: "partner_azs", label: "Партнёр АЗС" },
  { value: "rusinvest_finance", label: "РУСИНВЕСТ Финансирование" },
  { value: "glonass_dut", label: "ГЛОНАСС-ДУТ" },
  { value: "import_xls", label: "Импорт XLS" },
  { value: "manual", label: "Внесено вручную" },
] as const;

export const FUEL_STATUSES = [
  { value: "confirmed", label: "Подтверждена" },
  { value: "needs_review", label: "Требует проверки" },
  { value: "deviation", label: "Отклонение" },
  { value: "error", label: "Ошибка" },
  { value: "cancelled", label: "Отменена" },
] as const;

export const FUEL_KINDS = [
  { value: "refuel", label: "Заправка" },
  { value: "detected_refuel", label: "Обнаружена заправка" },
  { value: "drain_suspect", label: "Возможный слив" },
  { value: "idle", label: "Холостой ход" },
  { value: "adjustment", label: "Корректировка" },
] as const;

export const FUEL_LEVEL_SOURCES = [
  { value: "dut", label: "ДУТ" },
  { value: "can", label: "CAN" },
  { value: "calculated", label: "Расчётный" },
] as const;

export const FUEL_ALERT_KINDS = [
  { value: "possible_drain", label: "Возможный слив" },
  { value: "overconsumption", label: "Аномальный расход" },
  { value: "impossible_volume", label: "Невозможный объём" },
  { value: "card_dut_mismatch", label: "Несовпадение карта/ДУТ" },
  { value: "odometer_mismatch", label: "Расхождение пробега" },
  { value: "telematics_stale", label: "Нет данных телематики" },
  { value: "detected_refuel", label: "Обнаружена заправка" },
  { value: "amount_mismatch", label: "Расхождение суммы" },
] as const;

/** Подсказки для строки разбора операции: почему помечена и что делать. */
export const FUEL_FLAG_HINTS = [
  {
    key: "amount_mismatch",
    label: "Сумма не сходится",
    action: "Проверьте чек: сумма не равна объёму × цену. Можно пересчитать автоматически.",
  },
  {
    key: "impossible_volume",
    label: "Невозможный объём",
    action: "Проверьте объём баков и уровень до заправки — возможна ошибка ввода.",
  },
  {
    key: "card_dut_mismatch",
    label: "Карта не сходится с ДУТ",
    action: "Сверьте чек и данные ДУТ, при подтверждении расхождения создайте проблему.",
  },
  {
    key: "possible_drain",
    label: "Возможный слив",
    action: "Проверьте стоянку и маршрут. Это сигнал на проверку, а не обвинение.",
  },
  {
    key: "overconsumption",
    label: "Расход выше нормы",
    action: "Сверьте норму, условия рейса и просроченное ТО.",
  },
  {
    key: "odometer_gap",
    label: "Расхождение пробега",
    action: "Проверьте показание одометра или отметьте «не учитывать пробег».",
  },
  {
    key: "telematics_stale",
    label: "Нет данных телематики",
    action: "Проверьте связь с трекером — уровень топлива считается расчётным.",
  },
  {
    key: "detected_refuel",
    label: "Заправка без транзакции",
    action: "Найдите чек или транзакцию карты и привяжите к операции.",
  },
] as const;

export const FUEL_FILE_KINDS = [
  { value: "receipt", label: "Чек" },
  { value: "column", label: "Фото колонки" },
  { value: "odometer", label: "Фото одометра" },
  { value: "photo", label: "Фото" },
  { value: "document", label: "Файл" },
] as const;

export const FUEL_TYPE_FILTERS = [
  { value: "ДТ", label: "ДТ" },
  { value: "АИ-92", label: "АИ-92" },
  { value: "АИ-95", label: "АИ-95" },
  { value: "АИ-98", label: "АИ-98" },
  { value: "СУГ", label: "СУГ" },
] as const;

export const OVERCONSUMPTION_PCT = 15;
export const MERGE_WINDOW_MS = 30 * 60 * 1000;
export const STALE_TELEMATICS_HOURS = 6;
export const IDLE_L_PER_HOUR = 2.5;
export const DRAIN_MIN_LITERS = 25;
export const DRAIN_PARKING_MIN = 8;
/** Допустимое расхождение «объём × цена» и суммы операции, ₽. */
export const AMOUNT_MISMATCH_RUB = 1;

export function expectedAmountRub(volumeLiters: number, pricePerLiter: number | null | undefined): number | null {
  if (pricePerLiter == null || !Number.isFinite(Number(pricePerLiter)) || !(volumeLiters > 0)) return null;
  return Math.round(volumeLiters * Number(pricePerLiter) * 100) / 100;
}

/** Сумма не сходится с объёмом × ценой (допуск ~1 ₽). */
export function amountMismatchInfo(
  volumeLiters: number,
  pricePerLiter: number | null | undefined,
  totalAmount: number | null | undefined,
  tolerance = AMOUNT_MISMATCH_RUB
) {
  const expected = expectedAmountRub(volumeLiters, pricePerLiter);
  const entered = totalAmount == null || !Number.isFinite(Number(totalAmount)) ? null : Number(totalAmount);
  const mismatch = expected != null && entered != null && Math.abs(expected - entered) > tolerance;
  return { expected, entered, mismatch };
}

export function hasAmountMismatch(
  volumeLiters: number,
  pricePerLiter: number | null | undefined,
  totalAmount: number | null | undefined
) {
  return amountMismatchInfo(volumeLiters, pricePerLiter, totalAmount).mismatch;
}

/** Для KPI: при расхождении берём объём × цену, а не ошибочную сумму. */
export function kpiCostAmount(op: {
  volumeLiters: number;
  pricePerLiter: number | null | undefined;
  totalAmount: number | null | undefined;
}) {
  const info = amountMismatchInfo(op.volumeLiters, op.pricePerLiter, op.totalAmount);
  if (info.mismatch && info.expected != null) return info.expected;
  if (info.entered != null) return info.entered;
  return info.expected ?? 0;
}

export function fuelOperationStatusLabel(op: {
  status: string;
  kind?: string | null;
  flags?: Record<string, unknown> | null;
  discrepancyLiters?: number | null;
  volumeLiters?: number;
  pricePerLiter?: number | null;
  totalAmount?: number | null;
}) {
  const flags = op.flags || {};
  const mismatch = flags.amount_mismatch === true || hasAmountMismatch(op.volumeLiters ?? 0, op.pricePerLiter, op.totalAmount);
  if (mismatch) return "Требует проверки / Сумма не сходится";
  const drain = op.kind === "drain_suspect" || flags.possible_drain === true;
  if (drain) {
    const n = op.discrepancyLiters != null ? Math.abs(op.discrepancyLiters) : op.volumeLiters;
    return n != null && n > 0 ? `Подозрение на слив / Отклонение ${Math.round(n * 10) / 10} л` : "Подозрение на слив";
  }
  if (op.status === "deviation" && op.discrepancyLiters != null) {
    return `Отклонение ${Math.round(Math.abs(op.discrepancyLiters) * 10) / 10} л`;
  }
  return fuelStatusLabel(op.status);
}

export function effectiveFuelStatus(op: {
  status: string;
  volumeLiters?: number;
  pricePerLiter?: number | null;
  totalAmount?: number | null;
  flags?: Record<string, unknown> | null;
}) {
  const mismatch = op.flags?.amount_mismatch === true || hasAmountMismatch(op.volumeLiters ?? 0, op.pricePerLiter, op.totalAmount);
  if (mismatch && op.status === "confirmed") return "needs_review";
  return op.status;
}

export type FuelSource = (typeof FUEL_SOURCES)[number]["value"];
export type FuelStatus = (typeof FUEL_STATUSES)[number]["value"];
export type FuelKind = (typeof FUEL_KINDS)[number]["value"];
export type FuelAlertKind = (typeof FUEL_ALERT_KINDS)[number]["value"];

export function labelFrom<T extends { value: string; label: string }>(list: readonly T[], value?: string | null) {
  return list.find((o) => o.value === value)?.label || value || "—";
}

export function fuelSourceLabel(v?: string | null) {
  return labelFrom(FUEL_SOURCES, v);
}

export function fuelStatusLabel(v?: string | null) {
  return labelFrom(FUEL_STATUSES, v);
}

export function fuelKindLabel(v?: string | null) {
  return labelFrom(FUEL_KINDS, v);
}

export function fuelAlertKindLabel(v?: string | null) {
  return labelFrom(FUEL_ALERT_KINDS, v);
}

export function fuelLevelSourceLabel(v?: string | null) {
  return labelFrom(FUEL_LEVEL_SOURCES, v);
}

export function fuelFlagHints(flags?: Record<string, unknown> | null) {
  if (!flags) return [];
  return FUEL_FLAG_HINTS.filter((h) => flags[h.key] === true);
}

export function statusToValidation(status: string) {
  if (status === "confirmed" || status === "cancelled") return "ok";
  return "suspicious";
}

export function validationToStatus(validation: string) {
  if (validation === "suspicious") return "needs_review";
  return "confirmed";
}

export const FUEL_IMPORT_COLUMNS = [
  { key: "refueledAt", label: "Дата/время", aliases: ["дата", "время", "datetime", "refueledat", "date"] },
  { key: "plate", label: "Госномер", aliases: ["госномер", "тс", "номер", "plate", "truck"] },
  { key: "driver", label: "Водитель", aliases: ["водитель", "driver"] },
  { key: "station", label: "АЗС", aliases: ["азс", "станция", "station", "азс/поставщик"] },
  { key: "provider", label: "Поставщик", aliases: ["поставщик", "provider", "партнёр"] },
  { key: "fuelType", label: "Топливо", aliases: ["топливо", "fuel", "тип"] },
  { key: "liters", label: "Литры", aliases: ["литры", "объём", "объем", "л", "liters", "volume"] },
  { key: "price", label: "Цена/л", aliases: ["цена", "цена/л", "price"] },
  { key: "amount", label: "Сумма", aliases: ["сумма", "amount", "стоимость"] },
  { key: "odometer", label: "Пробег", aliases: ["пробег", "одометр", "счётчик", "счетчик", "odometer", "км"] },
  { key: "transactionId", label: "№ операции", aliases: ["транзакция", "номер операции", "transaction", "id"] },
  { key: "source", label: "Источник", aliases: ["источник", "source"] },
  { key: "comment", label: "Комментарий", aliases: ["комментарий", "comment"] },
] as const;

export function guessImportMapping(headers: string[]): Record<string, number | null> {
  const mapping: Record<string, number | null> = {};
  for (const col of FUEL_IMPORT_COLUMNS) {
    const idx = headers.findIndex((h) => {
      const n = h.toLowerCase().replace(/\s+/g, " ").trim();
      return col.aliases.some((a) => n.includes(a) || n === a);
    });
    mapping[col.key] = idx >= 0 ? idx : null;
  }
  return mapping;
}
