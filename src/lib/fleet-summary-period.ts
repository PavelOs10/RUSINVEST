/** Периоды сводки по ТС. «Сегодня» считается в Europe/Moscow — как в рейсах. */

export const PERIOD_TIME_ZONE = "Europe/Moscow";

export type FleetSummaryPeriodKey = "today" | "7d" | "30d" | "90d" | "month" | "quarter" | "year" | "custom";

export const FLEET_SUMMARY_PERIODS: { key: FleetSummaryPeriodKey; label: string }[] = [
  { key: "today", label: "Сегодня" },
  { key: "7d", label: "7д" },
  { key: "30d", label: "30д" },
  { key: "90d", label: "90д" },
  { key: "month", label: "Месяц" },
  { key: "quarter", label: "Квартал" },
  { key: "year", label: "1 год" },
  { key: "custom", label: "Свой период" },
];

const pad2 = (n: number) => String(n).padStart(2, "0");

export function moscowTodayIso(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: PERIOD_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function moscowYmd(now = new Date()) {
  const [year, month, day] = moscowTodayIso(now).split("-").map(Number);
  return { year, month, day };
}

function isoFromUtcYmd(year: number, month: number, day: number) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function shiftIsoDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function lastDayOfMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addMonthsYmd(year: number, month: number, delta: number) {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

/** Начало суток Москвы как UTC-момент. */
export function moscowDayStart(iso: string): Date {
  return new Date(`${iso}T00:00:00+03:00`);
}

/** Конец суток Москвы (exclusive next midnight) как UTC-момент. */
export function moscowDayEndExclusive(iso: string): Date {
  return moscowDayStart(shiftIsoDays(iso, 1));
}

export type ResolvedPeriod = {
  key: FleetSummaryPeriodKey;
  fromIso: string;
  toIso: string;
  start: Date;
  end: Date;
  prevFromIso: string;
  prevToIso: string;
  prevStart: Date;
  prevEnd: Date;
  days: number;
  label: string;
};

function inclusiveDays(fromIso: string, toIso: string) {
  const [y1, m1, d1] = fromIso.split("-").map(Number);
  const [y2, m2, d2] = toIso.split("-").map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

function range(fromIso: string, toIso: string, key: FleetSummaryPeriodKey, label: string): ResolvedPeriod {
  const days = inclusiveDays(fromIso, toIso);
  const prevToIso = shiftIsoDays(fromIso, -1);
  const prevFromIso = shiftIsoDays(prevToIso, -(days - 1));
  return {
    key,
    fromIso,
    toIso,
    start: moscowDayStart(fromIso),
    end: moscowDayEndExclusive(toIso),
    prevFromIso,
    prevToIso,
    prevStart: moscowDayStart(prevFromIso),
    prevEnd: moscowDayEndExclusive(prevToIso),
    days,
    label,
  };
}

export function eachIsoDay(fromIso: string, toIso: string): string[] {
  const out: string[] = [];
  let cur = fromIso;
  while (cur <= toIso) {
    out.push(cur);
    cur = shiftIsoDays(cur, 1);
  }
  return out;
}

export function isoFromDateInMoscow(date: Date): string {
  return moscowTodayIso(date);
}

export function resolveFleetSummaryPeriod(input: {
  period?: string | null;
  from?: string | null;
  to?: string | null;
  now?: Date;
}): ResolvedPeriod {
  const now = input.now || new Date();
  const today = moscowTodayIso(now);
  const { year, month } = moscowYmd(now);
  const raw = (input.period || "month").toLowerCase();
  const key = (FLEET_SUMMARY_PERIODS.some((p) => p.key === raw) ? raw : "month") as FleetSummaryPeriodKey;

  const fromIn = input.from && /^\d{4}-\d{2}-\d{2}$/.test(input.from) ? input.from : "";
  const toIn = input.to && /^\d{4}-\d{2}-\d{2}$/.test(input.to) ? input.to : "";

  if (fromIn && toIn && (key === "month" || key === "quarter" || key === "year" || key === "custom")) {
    const [a, b] = fromIn <= toIn ? [fromIn, toIn] : [toIn, fromIn];
    const clipped = b > today ? today : b;
    const label =
      key === "month"
        ? "Месяц"
        : key === "quarter"
          ? "Квартал"
          : key === "year"
            ? "1 год"
            : `${a} — ${clipped}`;
    return range(a, clipped, key, label);
  }

  if (key === "custom") {
    const from = fromIn || shiftIsoDays(today, -29);
    const to = toIn || today;
    const [a, b] = from <= to ? [from, to] : [to, from];
    return range(a, b, "custom", `${a} — ${b}`);
  }

  if (key === "today") return range(today, today, "today", "Сегодня");
  if (key === "7d") return range(shiftIsoDays(today, -6), today, "7d", "7 дней");
  if (key === "30d") return range(shiftIsoDays(today, -29), today, "30d", "30 дней");
  if (key === "90d") return range(shiftIsoDays(today, -89), today, "90d", "90 дней");
  if (key === "year") return range(shiftIsoDays(today, -364), today, "year", "1 год");

  if (key === "quarter") {
    const q = Math.floor((month - 1) / 3);
    const startMonth = q * 3 + 1;
    const endMonth = startMonth + 2;
    const fromIso = isoFromUtcYmd(year, startMonth, 1);
    const toIso = isoFromUtcYmd(year, endMonth, lastDayOfMonth(year, endMonth));
    const clippedTo = toIso > today ? today : toIso;
    return range(fromIso, clippedTo, "quarter", "Квартал");
  }

  const fromIso = isoFromUtcYmd(year, month, 1);
  const monthEnd = isoFromUtcYmd(year, month, lastDayOfMonth(year, month));
  const toIso = monthEnd > today ? today : monthEnd;
  return range(fromIso, toIso, "month", "Месяц");
}

export function previousCalendarMonth(fromIso: string, toIso: string): { fromIso: string; toIso: string } {
  const [year, month] = fromIso.split("-").map(Number);
  const prev = addMonthsYmd(year, month, -1);
  const from = isoFromUtcYmd(prev.year, prev.month, 1);
  const last = lastDayOfMonth(prev.year, prev.month);
  const to = isoFromUtcYmd(prev.year, prev.month, last);
  return { fromIso: from, toIso: to };
}

/**
 * Для месяца/квартала сравниваем с тем же отрезком прошлого календаря (MTD / QTD),
 * а не с полным прошлым месяцем — иначе 1 сентября сравнивается с целым августом.
 */
export function resolvePreviousAnalogous(period: ResolvedPeriod): { start: Date; end: Date; fromIso: string; toIso: string } {
  if (period.key === "month") {
    const [year, month] = period.fromIso.split("-").map(Number);
    const prev = addMonthsYmd(year, month, -1);
    const fromIso = isoFromUtcYmd(prev.year, prev.month, 1);
    const last = lastDayOfMonth(prev.year, prev.month);
    const toDay = Math.min(inclusiveDays(period.fromIso, period.toIso), last);
    const toIso = isoFromUtcYmd(prev.year, prev.month, toDay);
    return { fromIso, toIso, start: moscowDayStart(fromIso), end: moscowDayEndExclusive(toIso) };
  }
  if (period.key === "quarter") {
    const [year, month] = period.fromIso.split("-").map(Number);
    const prev = addMonthsYmd(year, month, -3);
    const fromIso = isoFromUtcYmd(prev.year, prev.month, 1);
    const endMonth = prev.month + 2;
    const endYear = endMonth > 12 ? prev.year + 1 : prev.year;
    const em = endMonth > 12 ? endMonth - 12 : endMonth;
    const qEnd = isoFromUtcYmd(endYear, em, lastDayOfMonth(endYear, em));
    const toIso = shiftIsoDays(fromIso, inclusiveDays(period.fromIso, period.toIso) - 1);
    const clipped = toIso > qEnd ? qEnd : toIso;
    return { fromIso, toIso: clipped, start: moscowDayStart(fromIso), end: moscowDayEndExclusive(clipped) };
  }
  return {
    fromIso: period.prevFromIso,
    toIso: period.prevToIso,
    start: period.prevStart,
    end: period.prevEnd,
  };
}
