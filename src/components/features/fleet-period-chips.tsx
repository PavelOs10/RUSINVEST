"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { cn } from "@/lib/utils";
import {
  moscowTodayIso,
  resolveFleetSummaryPeriod,
  type FleetSummaryPeriodKey,
} from "@/lib/fleet-summary-period";

export const FLEET_PERIOD_CHIPS: { key: FleetSummaryPeriodKey; short: string }[] = [
  { key: "today", short: "Сегодня" },
  { key: "7d", short: "7д" },
  { key: "30d", short: "30д" },
  { key: "90d", short: "90д" },
  { key: "month", short: "Месяц" },
  { key: "quarter", short: "Квартал" },
  { key: "year", short: "Год" },
  { key: "custom", short: "Свой период" },
];

const MONTHS = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function lastDay(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function clipToToday(iso: string, today: string) {
  return iso > today ? today : iso;
}

export function formatPeriodRange(fromIso: string, toIso: string) {
  if (!fromIso || !toIso) return "";
  const fmt = (iso: string) => {
    const [y, m, d] = iso.split("-");
    return `${d}.${m}.${y}`;
  };
  return `${fmt(fromIso)} — ${fmt(toIso)}`;
}

export function periodChipCaption(key: FleetSummaryPeriodKey, fromIso: string, toIso: string) {
  if (!fromIso) return FLEET_PERIOD_CHIPS.find((p) => p.key === key)?.short || key;
  const [y, m] = fromIso.split("-").map(Number);
  if (key === "month") return `${MONTHS[m - 1] || "Месяц"} ${y}`;
  if (key === "quarter") {
    const q = Math.floor((m - 1) / 3) + 1;
    return `${["I", "II", "III", "IV"][q - 1] || q} кв. ${y}`;
  }
  if (key === "year") return String(y);
  return FLEET_PERIOD_CHIPS.find((p) => p.key === key)?.short || key;
}

export function rangeForFleetPeriod(
  key: FleetSummaryPeriodKey,
  extra?: { year?: number; month?: number; quarter?: number; from?: string; to?: string }
): { from: string; to: string } {
  const today = moscowTodayIso();
  if (key === "custom" && extra?.from && extra?.to) {
    const [a, b] = extra.from <= extra.to ? [extra.from, extra.to] : [extra.to, extra.from];
    return { from: a, to: b };
  }
  if (key === "year") {
    const y = extra?.year || Number(today.slice(0, 4));
    const from = `${y}-01-01`;
    const end = `${y}-12-31`;
    return { from, to: y === Number(today.slice(0, 4)) ? clipToToday(end, today) : end };
  }
  if (key === "month") {
    const y = extra?.year || Number(today.slice(0, 4));
    const month = extra?.month || Number(today.slice(5, 7));
    const from = `${y}-${pad2(month)}-01`;
    const end = `${y}-${pad2(month)}-${pad2(lastDay(y, month))}`;
    return { from, to: clipToToday(end, today) };
  }
  if (key === "quarter") {
    const y = extra?.year || Number(today.slice(0, 4));
    const q = extra?.quarter || Math.floor((Number(today.slice(5, 7)) - 1) / 3) + 1;
    const startMonth = (q - 1) * 3 + 1;
    const endMonth = startMonth + 2;
    const from = `${y}-${pad2(startMonth)}-01`;
    const end = `${y}-${pad2(endMonth)}-${pad2(lastDay(y, endMonth))}`;
    return { from, to: clipToToday(end, today) };
  }
  const resolved = resolveFleetSummaryPeriod({ period: key });
  return { from: resolved.fromIso, to: resolved.toIso };
}

export function FleetPeriodChips({
  period,
  from,
  to,
  onChange,
  size = "md",
}: {
  period: FleetSummaryPeriodKey;
  from: string;
  to: string;
  onChange: (next: { period: FleetSummaryPeriodKey; from: string; to: string }) => void;
  size?: "sm" | "md";
}) {
  const [picker, setPicker] = useState<"month" | "quarter" | "year" | "custom" | null>(null);
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [draftYear, setDraftYear] = useState(() => Number((from || moscowTodayIso()).slice(0, 4)));
  const [draftMonth, setDraftMonth] = useState(() => Number((from || moscowTodayIso()).slice(5, 7)));
  const [draftQuarter, setDraftQuarter] = useState(() => Math.floor((Number((from || moscowTodayIso()).slice(5, 7)) - 1) / 3) + 1);
  const wrapRef = useRef<HTMLDivElement>(null);
  const today = moscowTodayIso();
  const years = useMemo(() => {
    const y = Number(today.slice(0, 4));
    return [y, y - 1, y - 2, y - 3, y - 4];
  }, [today]);

  useEffect(() => {
    setDraftFrom(from);
    setDraftTo(to);
    if (from) {
      setDraftYear(Number(from.slice(0, 4)));
      setDraftMonth(Number(from.slice(5, 7)));
      setDraftQuarter(Math.floor((Number(from.slice(5, 7)) - 1) / 3) + 1);
    }
  }, [from, to]);

  useEffect(() => {
    if (!picker) return;
    function onDown(e: MouseEvent) {
      if (wrapRef.current?.contains(e.target as Node)) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest?.("[data-anchored-popover]")) return;
      setPicker(null);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [picker]);

  function applyPreset(key: FleetSummaryPeriodKey) {
    if (key === "custom") {
      setDraftFrom(from || rangeForFleetPeriod("30d").from);
      setDraftTo(to || rangeForFleetPeriod("30d").to);
      setPicker("custom");
      return;
    }
    if (key === "month" || key === "quarter" || key === "year") {
      const range = rangeForFleetPeriod(key);
      onChange({ period: key, from: range.from, to: range.to });
      setPicker(key);
      return;
    }
    const range = rangeForFleetPeriod(key);
    setPicker(null);
    onChange({ period: key, from: range.from, to: range.to });
  }

  const chip = size === "sm" ? "rounded-full px-2 py-0.5 text-[11px]" : "rounded-full px-3 py-1.5 text-sm";

  return (
    <div ref={wrapRef} className="relative flex flex-wrap items-center gap-1">
      <div className={cn("flex flex-wrap gap-1 rounded-full border border-border bg-surface-hover/40 p-1", size === "sm" && "p-0.5")}>
        {FLEET_PERIOD_CHIPS.map((p) => {
          const active = period === p.key;
          const label = active && from && to ? periodChipCaption(p.key, from, to) : p.short;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => applyPreset(p.key)}
              className={cn(
                chip,
                "font-medium transition",
                active ? "bg-brand text-white shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {label}
            </button>
          );
        })}
      </div>
      {picker === "custom" && (
        <div className="absolute left-0 top-full z-30 mt-1.5 w-[260px] rounded-xl border border-border bg-surface p-3 shadow-lg">
          <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="w-5 shrink-0">С</span>
            <DateInput
              value={draftFrom}
              onChange={(e) => setDraftFrom((e.target as HTMLInputElement).value)}
              className="min-w-0 flex-1 space-y-0"
              inputClassName="h-8 rounded-lg px-2 py-1 text-xs"
            />
          </label>
          <label className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="w-5 shrink-0">По</span>
            <DateInput
              value={draftTo}
              onChange={(e) => setDraftTo((e.target as HTMLInputElement).value)}
              className="min-w-0 flex-1 space-y-0"
              inputClassName="h-8 rounded-lg px-2 py-1 text-xs"
            />
          </label>
          <Button
            size="sm"
            className="mt-3 w-full"
            onClick={() => {
              if (!draftFrom || !draftTo) return;
              const [a, b] = draftFrom <= draftTo ? [draftFrom, draftTo] : [draftTo, draftFrom];
              onChange({ period: "custom", from: a, to: b });
              setPicker(null);
            }}
          >
            Применить
          </Button>
        </div>
      )}
      {picker === "month" && (
        <div className="absolute left-0 top-full z-30 mt-1.5 w-[280px] rounded-xl border border-border bg-surface p-3 shadow-lg">
          <select
            className="mb-2 w-full rounded-lg border border-border bg-surface px-2 py-1.5 text-sm"
            value={draftYear}
            onChange={(e) => setDraftYear(Number(e.target.value))}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-3 gap-1">
            {MONTHS.map((name, i) => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  const month = i + 1;
                  const range = rangeForFleetPeriod("month", { year: draftYear, month });
                  onChange({ period: "month", from: range.from, to: range.to });
                  setPicker(null);
                }}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-xs hover:bg-surface-hover",
                  draftMonth === i + 1 && period === "month" ? "bg-brand text-white" : "text-foreground"
                )}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      )}
      {picker === "quarter" && (
        <div className="absolute left-0 top-full z-30 mt-1.5 w-[240px] rounded-xl border border-border bg-surface p-3 shadow-lg">
          <select
            className="mb-2 w-full rounded-lg border border-border bg-surface px-2 py-1.5 text-sm"
            value={draftYear}
            onChange={(e) => setDraftYear(Number(e.target.value))}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-1">
            {([1, 2, 3, 4] as const).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  const range = rangeForFleetPeriod("quarter", { year: draftYear, quarter: q });
                  onChange({ period: "quarter", from: range.from, to: range.to });
                  setPicker(null);
                }}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-sm hover:bg-surface-hover",
                  draftQuarter === q && period === "quarter" ? "bg-brand text-white" : "text-foreground"
                )}
              >
                {["I", "II", "III", "IV"][q - 1]} кв.
              </button>
            ))}
          </div>
        </div>
      )}
      {picker === "year" && (
        <div className="absolute left-0 top-full z-30 mt-1.5 w-[180px] rounded-xl border border-border bg-surface p-2 shadow-lg">
          {years.map((y) => (
            <button
              key={y}
              type="button"
              onClick={() => {
                const range = rangeForFleetPeriod("year", { year: y });
                onChange({ period: "year", from: range.from, to: range.to });
                setPicker(null);
              }}
              className={cn(
                "block w-full rounded-lg px-3 py-1.5 text-left text-sm hover:bg-surface-hover",
                Number((from || "").slice(0, 4)) === y && period === "year" ? "bg-brand text-white" : ""
              )}
            >
              {y}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
