export const TIRE_READ_ROLES = ["carrier_owner", "admin", "dispatcher"] as const;
export const TIRE_WRITE_ROLES = ["carrier_owner", "admin"] as const;

export const TIRE_STATUSES = [
  { value: "new", label: "Новая" },
  { value: "installed", label: "Установлена" },
  { value: "warehouse", label: "На складе" },
  { value: "reserve", label: "В резерве" },
  { value: "repair", label: "В ремонте" },
  { value: "restored", label: "Восстановлена" },
  { value: "written_off", label: "Списана" },
] as const;

export const TIRE_SEASONS = [
  { value: "лето", label: "Летняя" },
  { value: "зима", label: "Зимняя" },
  { value: "всесезон", label: "Всесезонная" },
] as const;

export const TIRE_PURPOSES = [
  { value: "рулевая", label: "Рулевая" },
  { value: "ведущая", label: "Ведущая" },
  { value: "прицепная", label: "Прицепная" },
  { value: "универсальная", label: "Универсальная" },
] as const;

export const TIRE_CONDITIONS = [
  { value: "new", label: "Новая" },
  { value: "good", label: "В норме" },
  { value: "wear", label: "Износ" },
  { value: "uneven", label: "Неравномерный износ" },
  { value: "damage", label: "Повреждение" },
  { value: "hernia", label: "Грыжа" },
  { value: "cut", label: "Порез" },
] as const;

export const TIRE_CONSTRUCTIONS = [
  { value: "радиальная", label: "Радиальная" },
  { value: "диагональная", label: "Диагональная" },
] as const;

export const TIRE_SIZES = [
  "205/65 R17.5","205/75 R17.5","215/75 R17.5","225/75 R17.5","235/75 R17.5","245/70 R17.5","245/75 R17.5",
  "8 R17.5","8.5 R17.5","9.5 R17.5","10 R17.5",
  "225/70 R19.5","245/70 R19.5","255/60 R19.5","265/70 R19.5","285/70 R19.5","305/70 R19.5",
  "385/50 R19.5","385/55 R19.5","385/65 R19.5","435/50 R19.5","445/45 R19.5",
  "245/75 R22.5","255/70 R22.5","265/75 R22.5","275/70 R22.5","275/80 R22.5","295/55 R22.5","295/60 R22.5",
  "295/75 R22.5","295/80 R22.5","305/60 R22.5","305/70 R22.5","315/45 R22.5","315/60 R22.5","315/70 R22.5","315/80 R22.5",
  "355/50 R22.5","365/70 R22.5","385/55 R22.5","385/65 R22.5","425/65 R22.5","445/50 R22.5","445/65 R22.5",
  "455/40 R22.5","455/45 R22.5","455/55 R22.5","495/45 R22.5",
  "9 R22.5","10 R22.5","11 R22.5","12 R22.5","13 R22.5",
  "285/75 R24.5","305/75 R24.5","11 R24.5","12 R24.5",
] as const;

export const DEFAULT_TIRE_SIZE = "315/70 R22.5";

export function tireSizeOptions(extra?: Array<string | null | undefined>) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of [...TIRE_SIZES, ...(extra || [])]) {
    const v = String(s || "").trim();
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

export const TIRE_LOCATION_KINDS = [
  { value: "warehouse", label: "Склад" },
  { value: "seasonal", label: "Сезонное хранение" },
  { value: "tire_shop", label: "Шиномонтаж" },
  { value: "repair", label: "Ремонт" },
] as const;

/** Почему сняли шину — не путать с тем, что с ней делать дальше. */
export const TIRE_REMOVE_REASONS = [
  { value: "wear", label: "Износ" },
  { value: "damage", label: "Повреждение" },
  { value: "puncture", label: "Прокол" },
  { value: "seasonal", label: "Сезонная замена" },
  { value: "uneven_wear", label: "Неравномерный износ" },
  { value: "rotation", label: "Перестановка колёс" },
  { value: "need_repair", label: "Необходимость ремонта" },
  { value: "replacement", label: "Замена на другую шину" },
  { value: "diagnostics", label: "Диагностика" },
  { value: "other", label: "Прочее" },
] as const;

/** Старые коды причины снятия — только для подписей в истории. */
const TIRE_REMOVE_REASON_LEGACY = [
  { value: "repair", label: "Необходимость ремонта" },
  { value: "write_off", label: "Списание" },
  { value: "sale", label: "Прочее" },
] as const;

/** Что сделать с шиной после снятия — определяет статус. */
export const TIRE_REMOVE_DESTINATIONS = [
  { value: "warehouse", label: "Вернуть на склад" },
  { value: "repair", label: "Отправить в ремонт" },
  { value: "write_off", label: "Списать" },
  { value: "move_vehicle", label: "Переставить на другое ТС" },
  { value: "move_position", label: "Переставить на другую позицию" },
  { value: "other", label: "Прочее" },
] as const;

export const TIRE_WRITEOFF_REASONS = [
  { value: "wear", label: "Критический износ" },
  { value: "damage", label: "Повреждение, не подлежащее ремонту" },
  { value: "destruction", label: "Разрушение" },
  { value: "limit", label: "Достижение предельного состояния" },
  { value: "other", label: "Прочее" },
] as const;

const TIRE_WRITEOFF_REASON_LEGACY = [
  { value: "sidewall_cut", label: "Боковой порез" },
  { value: "uneven_wear", label: "Неравномерный износ" },
  { value: "accident", label: "Авария" },
  { value: "age", label: "Возраст" },
] as const;

export const TIRE_EVENT_TYPES = [
  { value: "created", label: "Карточка создана" },
  { value: "received", label: "Поступление на склад" },
  { value: "installed", label: "Установлена" },
  { value: "removed", label: "Снята" },
  { value: "rotated", label: "Перестановка" },
  { value: "repaired", label: "Ремонт" },
  { value: "restored", label: "Восстановление / наварка" },
  { value: "measured", label: "Замер протектора" },
  { value: "pressure", label: "Давление / температура" },
  { value: "written_off", label: "Списана" },
  { value: "mileage_correction", label: "Корректировка пробега" },
  { value: "inspection_remark", label: "Замечание по осмотру" },
  { value: "location_change", label: "Смена местонахождения" },
  { value: "updated", label: "Изменение данных" },
] as const;

export const TIRE_ATTENTION_KINDS = [
  { value: "low_tread", label: "Малый остаток протектора" },
  { value: "soon_replace", label: "Скоро замена" },
  { value: "needs_replace", label: "Требует замены" },
  { value: "uneven", label: "Неравномерный износ" },
  { value: "age", label: "Возраст шины" },
  { value: "pressure", label: "Давление вне диапазона" },
  { value: "dual_mismatch", label: "Расхождение в паре" },
  { value: "damage", label: "Повреждение" },
  { value: "mileage", label: "Исчерпан ресурс пробега" },
] as const;

export type WheelSide = "L" | "R";
export type DualKind = "inner" | "outer" | "single";

export type WheelPosition = {
  code: string;
  label: string;
  short: string;
  axleIndex: number;
  axleLabel: string;
  side: WheelSide;
  dual: DualKind;
  pairCode?: string;
};

export const TRUCK_6X4_POSITIONS: WheelPosition[] = [
  { code: "STEER_L", label: "Передняя левая", short: "ПЛ", axleIndex: 0, axleLabel: "Рулевая", side: "L", dual: "single" },
  { code: "STEER_R", label: "Передняя правая", short: "ПП", axleIndex: 0, axleLabel: "Рулевая", side: "R", dual: "single" },
  { code: "D1_L_O", label: "Ведущая 1 левая наружная", short: "В1 ЛН", axleIndex: 1, axleLabel: "Ведущая 1", side: "L", dual: "outer", pairCode: "D1_L_I" },
  { code: "D1_L_I", label: "Ведущая 1 левая внутренняя", short: "В1 ЛВ", axleIndex: 1, axleLabel: "Ведущая 1", side: "L", dual: "inner", pairCode: "D1_L_O" },
  { code: "D1_R_I", label: "Ведущая 1 правая внутренняя", short: "В1 ПВ", axleIndex: 1, axleLabel: "Ведущая 1", side: "R", dual: "inner", pairCode: "D1_R_O" },
  { code: "D1_R_O", label: "Ведущая 1 правая наружная", short: "В1 ПН", axleIndex: 1, axleLabel: "Ведущая 1", side: "R", dual: "outer", pairCode: "D1_R_I" },
  { code: "D2_L_O", label: "Ведущая 2 левая наружная", short: "В2 ЛН", axleIndex: 2, axleLabel: "Ведущая 2", side: "L", dual: "outer", pairCode: "D2_L_I" },
  { code: "D2_L_I", label: "Ведущая 2 левая внутренняя", short: "В2 ЛВ", axleIndex: 2, axleLabel: "Ведущая 2", side: "L", dual: "inner", pairCode: "D2_L_O" },
  { code: "D2_R_I", label: "Ведущая 2 правая внутренняя", short: "В2 ПВ", axleIndex: 2, axleLabel: "Ведущая 2", side: "R", dual: "inner", pairCode: "D2_R_O" },
  { code: "D2_R_O", label: "Ведущая 2 правая наружная", short: "В2 ПН", axleIndex: 2, axleLabel: "Ведущая 2", side: "R", dual: "outer", pairCode: "D2_R_I" },
  { code: "SPARE", label: "Запаска", short: "Зап.", axleIndex: 9, axleLabel: "Запаска", side: "R", dual: "single" },
];

export const TRAILER_3AXLE_POSITIONS: WheelPosition[] = [
  { code: "T1_L_O", label: "Ось 1 левая наружная", short: "1 ЛН", axleIndex: 0, axleLabel: "Ось 1", side: "L", dual: "outer", pairCode: "T1_L_I" },
  { code: "T1_L_I", label: "Ось 1 левая внутренняя", short: "1 ЛВ", axleIndex: 0, axleLabel: "Ось 1", side: "L", dual: "inner", pairCode: "T1_L_O" },
  { code: "T1_R_I", label: "Ось 1 правая внутренняя", short: "1 ПВ", axleIndex: 0, axleLabel: "Ось 1", side: "R", dual: "inner", pairCode: "T1_R_O" },
  { code: "T1_R_O", label: "Ось 1 правая наружная", short: "1 ПН", axleIndex: 0, axleLabel: "Ось 1", side: "R", dual: "outer", pairCode: "T1_R_I" },
  { code: "T2_L_O", label: "Ось 2 левая наружная", short: "2 ЛН", axleIndex: 1, axleLabel: "Ось 2", side: "L", dual: "outer", pairCode: "T2_L_I" },
  { code: "T2_L_I", label: "Ось 2 левая внутренняя", short: "2 ЛВ", axleIndex: 1, axleLabel: "Ось 2", side: "L", dual: "inner", pairCode: "T2_L_O" },
  { code: "T2_R_I", label: "Ось 2 правая внутренняя", short: "2 ПВ", axleIndex: 1, axleLabel: "Ось 2", side: "R", dual: "inner", pairCode: "T2_R_O" },
  { code: "T2_R_O", label: "Ось 2 правая наружная", short: "2 ПН", axleIndex: 1, axleLabel: "Ось 2", side: "R", dual: "outer", pairCode: "T2_R_I" },
  { code: "T3_L_O", label: "Ось 3 левая наружная", short: "3 ЛН", axleIndex: 2, axleLabel: "Ось 3", side: "L", dual: "outer", pairCode: "T3_L_I" },
  { code: "T3_L_I", label: "Ось 3 левая внутренняя", short: "3 ЛВ", axleIndex: 2, axleLabel: "Ось 3", side: "L", dual: "inner", pairCode: "T3_L_O" },
  { code: "T3_R_I", label: "Ось 3 правая внутренняя", short: "3 ПВ", axleIndex: 2, axleLabel: "Ось 3", side: "R", dual: "inner", pairCode: "T3_R_O" },
  { code: "T3_R_O", label: "Ось 3 правая наружная", short: "3 ПН", axleIndex: 2, axleLabel: "Ось 3", side: "R", dual: "outer", pairCode: "T3_R_I" },
];

export const ALL_TIRE_POSITIONS = [...TRUCK_6X4_POSITIONS, ...TRAILER_3AXLE_POSITIONS];

export const DEFAULT_MILEAGE_NORM_KM = 180000;
export const DEFAULT_MIN_TREAD_MM = 4;
export const DEFAULT_INITIAL_TREAD_MM = 16;
export const DEFAULT_PRESSURE_BAR = 8.5;
export const DEFAULT_MIN_PRESSURE_BAR = 7.2;
export const DEFAULT_MAX_PRESSURE_BAR = 9.5;
export const UNEVEN_WEAR_DELTA_MM = 2;
export const DUAL_TREAD_DELTA_MM = 2.5;
export const AGE_WARN_YEARS = 6;
export const SOON_REPLACE_KM = 20000;
export const SOON_REPLACE_RATIO = 0.12;
export const WRITEOFF_PHOTO_PRICE = 40000;
export const ROTATION_SOON_RATIO = 0.1;

export function labelFrom<T extends { value: string; label: string }>(opts: readonly T[], v?: string | null) {
  return opts.find((o) => o.value === v)?.label || v || "—";
}

export function tireStatusLabel(v?: string | null) {
  return labelFrom(TIRE_STATUSES, v);
}

export function tireSeasonLabel(v?: string | null) {
  return labelFrom(TIRE_SEASONS, v);
}

export function tirePurposeLabel(v?: string | null) {
  return labelFrom(TIRE_PURPOSES, v);
}

export function tireConditionLabel(v?: string | null) {
  return labelFrom(TIRE_CONDITIONS, v);
}

export function tireEventLabel(v?: string | null) {
  return labelFrom(TIRE_EVENT_TYPES, v);
}

export function tireRemoveReasonLabel(v?: string | null) {
  return (
    TIRE_REMOVE_REASONS.find((o) => o.value === v)?.label ||
    TIRE_REMOVE_REASON_LEGACY.find((o) => o.value === v)?.label ||
    v ||
    "—"
  );
}

export function tireRemoveDestinationLabel(v?: string | null) {
  return labelFrom(TIRE_REMOVE_DESTINATIONS, v);
}

export function tireWriteoffReasonLabel(v?: string | null) {
  return (
    TIRE_WRITEOFF_REASONS.find((o) => o.value === v)?.label ||
    TIRE_WRITEOFF_REASON_LEGACY.find((o) => o.value === v)?.label ||
    v ||
    "—"
  );
}

/** Старые коды причины → актуальные. Статус по причине больше не выводится. */
export function normalizeRemoveReason(v?: string | null) {
  const s = String(v || "").trim();
  if (s === "repair") return "need_repair";
  if (s === "write_off" || s === "sale") return "other";
  return s;
}

export function statusFromRemoveDestination(destination: string) {
  if (destination === "repair") return "repair";
  if (destination === "write_off") return "written_off";
  return "warehouse";
}

export function destinationFromStatus(status?: string | null) {
  if (status === "repair") return "repair";
  if (status === "written_off") return "write_off";
  return "warehouse";
}

export function isMoveRemoveDestination(destination?: string | null) {
  return destination === "move_vehicle" || destination === "move_position";
}

/** Установить можно: склад / новая / резерв / восстановленная / уже стоящая (перестановка). Нельзя: ремонт и списание. */
export function canInstallTire(status?: string | null) {
  return status !== "repair" && status !== "written_off";
}

/** Выбор со склада для установки на ось. */
export function canPickTireFromStock(status?: string | null) {
  return !!status && !["installed", "repair", "written_off"].includes(status);
}

export function tireLocationLabel(v?: string | null) {
  return labelFrom(TIRE_LOCATION_KINDS, v);
}

export function positionByCode(code?: string | null) {
  if (!code) return null;
  return ALL_TIRE_POSITIONS.find((p) => p.code === code) || null;
}

export function positionLabel(code?: string | null) {
  return positionByCode(code)?.label || code || "—";
}

export function positionsForKind(kind?: string | null): WheelPosition[] {
  return kind === "trailer" ? TRAILER_3AXLE_POSITIONS : TRUCK_6X4_POSITIONS;
}

export function parseDot(dot?: string | null): { week: number; year: number } | null {
  const m = String(dot || "").replace(/\D/g, "");
  if (m.length !== 4) return null;
  const week = Number(m.slice(0, 2));
  const yy = Number(m.slice(2));
  if (!week || week > 53 || Number.isNaN(yy)) return null;
  const year = yy >= 80 ? 1900 + yy : 2000 + yy;
  return { week, year };
}

export function tireAgeYears(opts: { productionYear?: number | null; producedAt?: Date | string | null; dotCode?: string | null }) {
  let year = opts.productionYear || null;
  if (!year && opts.dotCode) year = parseDot(opts.dotCode)?.year || null;
  if (!year && opts.producedAt) year = new Date(opts.producedAt).getFullYear();
  if (!year) return null;
  return Math.max(0, new Date().getFullYear() - year);
}

export function normalizeSeason(v?: string | null) {
  const s = String(v || "").toLowerCase();
  if (s.includes("лет") || s === "summer") return "лето";
  if (s.includes("зим") || s === "winter") return "зима";
  if (s.includes("всес") || s === "all") return "всесезон";
  return v || "";
}
