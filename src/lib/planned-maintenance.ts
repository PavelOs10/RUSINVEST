import {
  DEFAULT_AVG_DAILY_HOURS,
  DEFAULT_AVG_DAILY_KM,
  DEFAULT_REMIND_BEFORE_DAYS,
  DEFAULT_REMIND_BEFORE_HOURS,
  DEFAULT_REMIND_BEFORE_KM,
  type ControlType,
  type MaintenanceStatus,
  type OdometerSource,
} from "@/lib/planned-maintenance-options";

export type ReminderIntervals = {
  enabled: boolean;
  intervalKm?: number | null;
  intervalEngineHours?: number | null;
  intervalMonths?: number | null;
  remindBeforeKm?: number | null;
  remindBeforeHours?: number | null;
  remindBeforeDays?: number | null;
  lastDoneAt?: Date | string | null;
  lastDoneOdometer?: number | null;
  lastDoneEngineHours?: number | null;
  nextDueAt?: Date | string | null;
  nextDueOdometer?: number | null;
  nextDueEngineHours?: number | null;
};

export type VehicleCounters = {
  odometerKm?: number | null;
  engineHours?: number | null;
  gpsEnabled?: boolean | null;
  odometerSource?: string | null;
  odometerUpdatedAt?: Date | string | null;
  engineHoursUpdatedAt?: Date | string | null;
  avgDailyKm?: number | null;
  counterType?: string | null;
};

export type CriterionKind = ControlType;

export type CriterionView = {
  kind: CriterionKind;
  remaining: number;
  warnAt: number;
  dueWindow: number;
  daysUntil: number;
  nextValueLabel: string;
  remainingLabel: string;
};

const MS_DAY = 24 * 60 * 60 * 1000;

export function asDate(v: Date | string | null | undefined): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function addMonths(date: Date, months: number) {
  const d = new Date(date.getTime());
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) d.setDate(0);
  return d;
}

export function daysBetween(from: Date, to: Date) {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / MS_DAY);
}

export function computeNextDue(input: ReminderIntervals, fallbackStart?: { at?: Date | null; odometer?: number | null; hours?: number | null }) {
  const lastAt = asDate(input.lastDoneAt) || fallbackStart?.at || null;
  const lastOdo = input.lastDoneOdometer ?? fallbackStart?.odometer ?? null;
  const lastHours = input.lastDoneEngineHours ?? fallbackStart?.hours ?? null;

  let nextDueAt = asDate(input.nextDueAt);
  let nextDueOdometer = input.nextDueOdometer ?? null;
  let nextDueEngineHours = input.nextDueEngineHours ?? null;

  if (input.intervalMonths && lastAt && !nextDueAt) {
    nextDueAt = addMonths(lastAt, input.intervalMonths);
  }
  if (input.intervalKm && lastOdo != null && nextDueOdometer == null) {
    nextDueOdometer = lastOdo + input.intervalKm;
  }
  if (input.intervalEngineHours && lastHours != null && nextDueEngineHours == null) {
    nextDueEngineHours = lastHours + input.intervalEngineHours;
  }

  return { nextDueAt, nextDueOdometer, nextDueEngineHours };
}

export function nextDueAfterCompletion(input: {
  intervalKm?: number | null;
  intervalEngineHours?: number | null;
  intervalMonths?: number | null;
  performedAt: Date;
  odometerKm?: number | null;
  engineHours?: number | null;
}) {
  return {
    lastDoneAt: input.performedAt,
    lastDoneOdometer: input.odometerKm ?? null,
    lastDoneEngineHours: input.engineHours ?? null,
    nextDueAt: input.intervalMonths ? addMonths(input.performedAt, input.intervalMonths) : null,
    nextDueOdometer:
      input.intervalKm && input.odometerKm != null ? input.odometerKm + input.intervalKm : null,
    nextDueEngineHours:
      input.intervalEngineHours && input.engineHours != null
        ? input.engineHours + input.intervalEngineHours
        : null,
  };
}

function fmtKm(n: number) {
  return `${Math.abs(Math.round(n)).toLocaleString("ru-RU")} км`;
}
function fmtHours(n: number) {
  return `${Math.abs(Math.round(n * 10) / 10).toLocaleString("ru-RU")} м/ч`;
}
function fmtDays(n: number) {
  const abs = Math.abs(Math.round(n));
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  const word = mod10 === 1 && mod100 !== 11 ? "день" : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? "дня" : "дней";
  return `${abs} ${word}`;
}

export function formatKmValue(n?: number | null) {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${Math.round(n).toLocaleString("ru-RU")} км`;
}

export function formatHoursValue(n?: number | null) {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${n.toLocaleString("ru-RU", { maximumFractionDigits: 1 })} м/ч`;
}

export function resolveOdometerSource(vehicle: VehicleCounters): OdometerSource {
  if (vehicle.odometerSource === "glonass" || vehicle.odometerSource === "inspection" || vehicle.odometerSource === "manual") {
    return vehicle.odometerSource;
  }
  if (vehicle.gpsEnabled) return "glonass";
  return "manual";
}

export function intervalLabel(r: ReminderIntervals) {
  const parts: string[] = [];
  if (r.intervalKm) parts.push(`каждые ${Math.round(r.intervalKm).toLocaleString("ru-RU")} км`);
  if (r.intervalEngineHours) parts.push(`каждые ${r.intervalEngineHours.toLocaleString("ru-RU")} м/ч`);
  if (r.intervalMonths) parts.push(`раз в ${r.intervalMonths} мес.`);
  return parts.join(" / ") || "—";
}

export function nextServiceLabel(r: ReminderIntervals) {
  const parts: string[] = [];
  if (r.nextDueOdometer != null) parts.push(formatKmValue(r.nextDueOdometer));
  if (r.nextDueEngineHours != null) parts.push(formatHoursValue(r.nextDueEngineHours));
  const at = asDate(r.nextDueAt);
  if (at) {
    parts.push(
      at.toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", year: "numeric" })
    );
  }
  return parts.join(" / ") || "—";
}

export function lastServiceLabel(r: ReminderIntervals) {
  const parts: string[] = [];
  const at = asDate(r.lastDoneAt);
  if (at) {
    parts.push(
      at.toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", year: "numeric" })
    );
  }
  if (r.lastDoneOdometer != null) parts.push(formatKmValue(r.lastDoneOdometer));
  if (r.lastDoneEngineHours != null) parts.push(formatHoursValue(r.lastDoneEngineHours));
  return parts.join(" · ") || "—";
}

function dueWindowFor(kind: CriterionKind, interval: number | null | undefined) {
  if (kind === "km") return Math.max(200, Math.min(500, (interval || 20000) * 0.02));
  if (kind === "hours") return Math.max(5, Math.min(10, (interval || 200) * 0.05));
  return 2;
}

export function buildCriteria(reminder: ReminderIntervals, vehicle: VehicleCounters, now = new Date()): CriterionView[] {
  const avgKm = vehicle.avgDailyKm && vehicle.avgDailyKm > 0 ? vehicle.avgDailyKm : DEFAULT_AVG_DAILY_KM;
  const avgHours = DEFAULT_AVG_DAILY_HOURS;
  const out: CriterionView[] = [];

  if (reminder.intervalKm || reminder.nextDueOdometer != null) {
    const next = reminder.nextDueOdometer;
    if (next != null && vehicle.odometerKm != null) {
      const remaining = next - vehicle.odometerKm;
      const warnAt = reminder.remindBeforeKm && reminder.remindBeforeKm > 0 ? reminder.remindBeforeKm : DEFAULT_REMIND_BEFORE_KM;
      out.push({
        kind: "km",
        remaining,
        warnAt,
        dueWindow: dueWindowFor("km", reminder.intervalKm),
        daysUntil: remaining / avgKm,
        nextValueLabel: formatKmValue(next),
        remainingLabel: remaining < 0 ? `на ${fmtKm(remaining)}` : fmtKm(remaining),
      });
    }
  }

  if (reminder.intervalEngineHours || reminder.nextDueEngineHours != null) {
    const next = reminder.nextDueEngineHours;
    if (next != null && vehicle.engineHours != null) {
      const remaining = next - vehicle.engineHours;
      const warnAt = reminder.remindBeforeHours && reminder.remindBeforeHours > 0 ? reminder.remindBeforeHours : DEFAULT_REMIND_BEFORE_HOURS;
      out.push({
        kind: "hours",
        remaining,
        warnAt,
        dueWindow: dueWindowFor("hours", reminder.intervalEngineHours),
        daysUntil: remaining / avgHours,
        nextValueLabel: formatHoursValue(next),
        remainingLabel: remaining < 0 ? `на ${fmtHours(remaining)}` : fmtHours(remaining),
      });
    }
  }

  if (reminder.intervalMonths || reminder.nextDueAt) {
    const next = asDate(reminder.nextDueAt);
    if (next) {
      const remaining = daysBetween(now, next);
      const warnAt = reminder.remindBeforeDays && reminder.remindBeforeDays > 0 ? reminder.remindBeforeDays : DEFAULT_REMIND_BEFORE_DAYS;
      out.push({
        kind: "time",
        remaining,
        warnAt,
        dueWindow: dueWindowFor("time", reminder.intervalMonths),
        daysUntil: remaining,
        nextValueLabel: next.toLocaleDateString("ru-RU", {
          timeZone: "Europe/Moscow",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        }),
        remainingLabel: remaining < 0 ? `на ${fmtDays(remaining)}` : fmtDays(remaining),
      });
    }
  }

  return out;
}

export function governingCriterion(criteria: CriterionView[]): CriterionView | null {
  if (!criteria.length) return null;
  return [...criteria].sort((a, b) => a.daysUntil - b.daysUntil)[0];
}

function statusFromCriterion(c: CriterionView): Exclude<MaintenanceStatus, "paused"> {
  if (c.remaining < 0) return "overdue";
  if (c.remaining <= c.dueWindow) return "due";
  if (c.remaining <= c.warnAt) return "soon";
  return "ok";
}

export function computeMaintenanceStatus(reminder: ReminderIntervals, vehicle: VehicleCounters, now = new Date()): {
  status: MaintenanceStatus;
  criteria: CriterionView[];
  governing: CriterionView | null;
  remainingText: string;
  forecastDays: number | null;
  forecastDate: Date | null;
  forecastText: string | null;
} {
  const criteria = buildCriteria(reminder, vehicle, now);
  if (!reminder.enabled) {
    return {
      status: "paused",
      criteria,
      governing: governingCriterion(criteria),
      remainingText: "Приостановлено",
      forecastDays: null,
      forecastDate: null,
      forecastText: null,
    };
  }
  const governing = governingCriterion(criteria);
  if (!governing) {
    return {
      status: "ok",
      criteria,
      governing: null,
      remainingText: "—",
      forecastDays: null,
      forecastDate: null,
      forecastText: null,
    };
  }
  const status = statusFromCriterion(governing);
  const overdueParts = criteria.filter((c) => c.remaining < 0).map((c) => c.remainingLabel);
  const remainParts = criteria.filter((c) => c.remaining >= 0).map((c) => c.remainingLabel);
  const remainingText =
    status === "overdue"
      ? `Просрочено ${overdueParts.join(" / ")}`
      : remainParts.length
        ? `Осталось ${remainParts.join(" / ")}`
        : governing.remainingLabel;

  const forecastDays = Number.isFinite(governing.daysUntil) ? Math.round(governing.daysUntil) : null;
  const forecastDate =
    forecastDays != null
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + forecastDays)
      : null;
  const forecastText =
    forecastDays == null
      ? null
      : forecastDays < 0
        ? `уже ${fmtDays(forecastDays)} назад`
        : forecastDays === 0
          ? "сегодня"
          : `ориентировочно через ${fmtDays(forecastDays)}`;

  return { status, criteria, governing, remainingText, forecastDays, forecastDate, forecastText };
}

export function notifyThresholdsLabel(r: ReminderIntervals) {
  const parts: string[] = [];
  if (r.remindBeforeKm) parts.push(`${Math.round(r.remindBeforeKm).toLocaleString("ru-RU")} км`);
  if (r.remindBeforeHours) parts.push(`${r.remindBeforeHours.toLocaleString("ru-RU")} м/ч`);
  if (r.remindBeforeDays) parts.push(`${r.remindBeforeDays} дн.`);
  if (!parts.length) {
    parts.push(`${DEFAULT_REMIND_BEFORE_KM.toLocaleString("ru-RU")} км`, `${DEFAULT_REMIND_BEFORE_DAYS} дн.`);
  }
  return `Предупреждать за ${parts.join(" или ")}`;
}

export function isDueWithinDays(
  reminder: ReminderIntervals,
  vehicle: VehicleCounters,
  days: number,
  now = new Date()
) {
  const { status, forecastDays } = computeMaintenanceStatus(reminder, vehicle, now);
  if (status === "paused") return false;
  if (status === "overdue" || status === "due") return true;
  return forecastDays != null && forecastDays >= 0 && forecastDays <= days;
}

export function controlTypesOf(r: ReminderIntervals): ControlType[] {
  const types: ControlType[] = [];
  if (r.intervalKm || r.nextDueOdometer != null) types.push("km");
  if (r.intervalEngineHours || r.nextDueEngineHours != null) types.push("hours");
  if (r.intervalMonths || r.nextDueAt) types.push("time");
  return types;
}
