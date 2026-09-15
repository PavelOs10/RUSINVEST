export const INSPECTION_READ_ROLES = ["carrier_owner", "admin", "dispatcher", "driver_light"] as const;
export const INSPECTION_WRITE_ROLES = ["carrier_owner", "admin", "driver_light"] as const;
export const INSPECTION_ADMIN_ROLES = ["carrier_owner", "admin"] as const;

export const INSPECTION_DEFAULT_TZ = "Europe/Moscow";
export const INSPECTION_EXTRAS_PROVIDER = "inspection_org_extras";

export const INSPECTION_TYPES = [
  { value: "pre_trip", label: "Предрейсовый" },
  { value: "post_trip", label: "Послерейсовый" },
  { value: "daily", label: "Ежедневный" },
  { value: "unscheduled", label: "Внеплановый" },
  { value: "receive", label: "Приём ТС" },
  { value: "handover", label: "Передача ТС" },
  { value: "periodic", label: "Периодический" },
  { value: "custom", label: "Свой шаблон" },
] as const;

export const INSPECTION_TEMPLATE_TYPES = INSPECTION_TYPES.filter((t) => t.value !== "periodic" && t.value !== "custom");

export const INSPECTION_RESULTS = [
  { value: "ok", label: "Без замечаний", tone: "ok" },
  { value: "remarks", label: "С обычными замечаниями", tone: "remark" },
  { value: "critical", label: "С критическими замечаниями", tone: "critical" },
  { value: "missed", label: "Пропущен", tone: "missed" },
] as const;

export const INSPECTION_RESULT_FILTERS = [
  { value: "ok", label: "Без замечаний" },
  { value: "remarks", label: "С обычными замечаниями" },
  { value: "critical", label: "С критическими замечаниями" },
] as const;

export const INSPECTION_FILTER_TABS = [
  { value: "all", label: "Все" },
  { value: "ok", label: "Без замечаний" },
  { value: "remarks", label: "С замечаниями" },
  { value: "critical", label: "Критические" },
  { value: "missed", label: "Просроченные" },
] as const;

export const INSPECTION_LIFECYCLE_FILTERS = [
  { value: "assigned", label: "Назначен" },
  { value: "in_progress", label: "В работе" },
  { value: "completed", label: "Завершён" },
  { value: "cancelled", label: "Отменён" },
] as const;

export const INSPECTION_DATE_FIELDS = [
  { value: "due", label: "По сроку выполнения" },
  { value: "completed", label: "По дате прохождения" },
  { value: "assigned", label: "По дате назначения" },
] as const;

export const INSPECTION_PERIOD_PRESETS = [
  { value: "today", label: "Сегодня" },
  { value: "yesterday", label: "Вчера" },
  { value: "days7", label: "7 дней" },
  { value: "month", label: "Месяц" },
] as const;

export const INSPECTION_KPI_KEYS = [
  "pending_today",
  "done_today",
  "remarks_today",
  "critical_today",
  "overdue",
] as const;

export type InspectionKpiKey = (typeof INSPECTION_KPI_KEYS)[number];
export type InspectionPeriodPreset = (typeof INSPECTION_PERIOD_PRESETS)[number]["value"];
export type InspectionDateField = (typeof INSPECTION_DATE_FIELDS)[number]["value"];
export type InspectionAnswerType = "state" | "number" | "text";
export type InspectionRequireRule = "optional" | "always" | "on_remark";

export const INSPECTION_ANSWER_TYPES = [
  { value: "state", label: "Состояние" },
  { value: "number", label: "Число" },
  { value: "text", label: "Текст" },
] as const;

export const INSPECTION_REQUIRE_RULES = [
  { value: "optional", label: "Не обязательно" },
  { value: "always", label: "Всегда" },
  { value: "on_remark", label: "При замечании" },
] as const;

export const INSPECTION_VEHICLE_KINDS = [
  { value: "any", label: "Любая техника" },
  { value: "truck", label: "Тягач" },
  { value: "trailer", label: "Полуприцеп" },
] as const;

export const INSPECTION_ITEM_RESULTS = [
  { value: "ok", label: "В норме", tone: "ok" },
  { value: "remark", label: "Есть замечание", tone: "remark" },
  { value: "critical", label: "Критическая проблема", tone: "critical" },
] as const;

export const INSPECTION_ITEM_PRIORITIES = [
  { value: "low", label: "Низкий" },
  { value: "medium", label: "Средний" },
  { value: "high", label: "Высокий" },
  { value: "critical", label: "Критический" },
] as const;

export const INSPECTION_GROUPS = [
  { key: "tractor", label: "Тягач" },
  { key: "wheels", label: "Колёса" },
  { key: "lights", label: "Свет" },
  { key: "fluids", label: "Жидкости" },
  { key: "cabin", label: "Кабина" },
  { key: "trailer", label: "Прицеп" },
  { key: "documents", label: "Документы" },
] as const;

export const DRIVER_CONFIRMATION_TEXT =
  "Подтверждаю, что осмотр выполнен мной и сведения соответствуют фактическому состоянию ТС";

export function labelFrom<T extends { value: string; label: string }>(opts: readonly T[], v?: string | null) {
  return opts.find((o) => o.value === v)?.label || v || "—";
}

export function inspectionTypeLabel(v?: string | null) {
  return labelFrom(INSPECTION_TYPES, v);
}

export function inspectionResultLabel(v?: string | null) {
  return labelFrom(INSPECTION_RESULTS, v);
}

export function itemResultLabel(v?: string | null) {
  if (v === "pending") return "Не проверен";
  if (v === "skipped") return "Пропущен";
  return labelFrom(INSPECTION_ITEM_RESULTS, v);
}

export function formatDurationSec(sec?: number | null) {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return "—";
  const n = Math.round(sec);
  if (n < 60) return `${n} сек`;
  const m = Math.floor(n / 60);
  const s = n % 60;
  if (m < 60) return s ? `${m} мин ${s} сек` : `${m} мин`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm ? `${h} ч ${rm} мин` : `${h} ч`;
}

export function formatKm(n?: number | null) {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${Math.round(n).toLocaleString("ru-RU")} км`;
}

export function sourceFromInspectionType(type?: string | null): "pre_trip_inspection" | "post_trip_inspection" | "driver_mobile" {
  if (type === "post_trip") return "post_trip_inspection";
  if (type === "unscheduled") return "driver_mobile";
  return "pre_trip_inspection";
}

export function assignmentStatusLabel(status?: string | null) {
  if (status === "overdue") return "Просрочен";
  if (status === "needs_review") return "Требует проверки";
  if (status === "in_progress") return "В процессе";
  if (status === "assigned" || status === "pending") return "Ожидает выполнения";
  return labelFrom(INSPECTION_LIFECYCLE_FILTERS, status);
}

export function resolveInspectionTz(tz?: string | null) {
  const value = String(tz || "").trim();
  if (!value) return INSPECTION_DEFAULT_TZ;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date());
    return value;
  } catch {
    return INSPECTION_DEFAULT_TZ;
  }
}

function tzParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

export function ymdInTimeZone(date: Date, timeZone: string) {
  const p = tzParts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

function shiftYmd(ymd: string, days: number) {
  const [y, m, d] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, "0")}-${String(utc.getUTCDate()).padStart(2, "0")}`;
}

export function zonedLocalToUtc(ymd: string, time: string, timeZone: string) {
  const [year, month, day] = ymd.split("-").map(Number);
  const [hour, minute, second] = time.split(":").map((v) => Number(v || 0));
  const guess = Date.UTC(year, month - 1, day, hour || 0, minute || 0, Math.floor(second || 0), Math.round(((second || 0) % 1) * 1000));
  const asTz = tzParts(new Date(guess), timeZone);
  const asUtc = Date.UTC(asTz.year, asTz.month - 1, asTz.day, asTz.hour, asTz.minute, asTz.second);
  return new Date(guess - (asUtc - guess));
}

export function zonedDayBounds(ymd: string, timeZone: string) {
  const start = zonedLocalToUtc(ymd, "00:00:00", timeZone);
  const end = new Date(zonedLocalToUtc(shiftYmd(ymd, 1), "00:00:00", timeZone).getTime() - 1);
  return { start, end };
}

export function inspectionPeriodRange(
  preset: InspectionPeriodPreset | "" | null | undefined,
  timeZone: string,
  now = new Date()
): { from: string; to: string } | null {
  if (!preset) return null;
  const today = ymdInTimeZone(now, timeZone);
  if (preset === "today") return { from: today, to: today };
  if (preset === "yesterday") {
    const y = shiftYmd(today, -1);
    return { from: y, to: y };
  }
  if (preset === "days7") return { from: shiftYmd(today, -6), to: today };
  const parts = today.split("-").map(Number);
  const from = `${parts[0]}-${String(parts[1]).padStart(2, "0")}-01`;
  const nextMonth = parts[1] === 12 ? `${parts[0] + 1}-01-01` : `${parts[0]}-${String(parts[1] + 1).padStart(2, "0")}-01`;
  const last = shiftYmd(nextMonth, -1);
  return { from, to: last };
}

export function csvValues(raw?: string | string[] | null) {
  if (Array.isArray(raw)) return raw.map(String).map((v) => v.trim()).filter(Boolean);
  if (!raw) return [];
  return String(raw)
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

export function plateSearchVariants(q: string) {
  const trimmed = q.trim();
  const noSpace = trimmed.replace(/[\s-]/g, "");
  const compact = noSpace.toUpperCase();
  return [...new Set([trimmed, noSpace, compact].filter((v) => v.length >= 1))];
}
