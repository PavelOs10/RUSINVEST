"use client";

import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { AnchoredPopover } from "@/components/ui/anchored-popover";

const BRAND = "#9B1F22";
const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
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
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function splitValue(value: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(value || "");
  if (!m) return { date: "", hour: "00", minute: "00" };
  return { date: `${m[1]}-${m[2]}-${m[3]}`, hour: m[4] || "00", minute: m[5] || "00" };
}

function isoToText(iso: string, withTime: boolean) {
  const { date, hour, minute } = splitValue(iso);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return "";
  const dateText = `${m[3]}.${m[2]}.${m[1]}`;
  return withTime ? `${dateText} ${hour}:${minute}` : dateText;
}

function maskDate(raw: string, withTime: boolean) {
  const digits = raw.replace(/\D/g, "").slice(0, withTime ? 12 : 8);
  const date = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join(".");
  if (!withTime || digits.length <= 8) return date;
  const time = [digits.slice(8, 10), digits.slice(10, 12)].filter(Boolean).join(":");
  return `${date} ${time}`;
}

function textToIso(text: string, withTime: boolean) {
  const digits = text.replace(/\D/g, "");
  if (digits.length < 8) return "";
  const day = Number(digits.slice(0, 2));
  const month = Number(digits.slice(2, 4));
  const year = Number(digits.slice(4, 8));
  const check = new Date(year, month - 1, day);
  if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) return "";
  const date = `${digits.slice(4, 8)}-${digits.slice(2, 4)}-${digits.slice(0, 2)}`;
  if (!withTime) return date;
  const hour = digits.length >= 10 ? digits.slice(8, 10) : "00";
  const minute = digits.length >= 12 ? digits.slice(10, 12) : "00";
  return `${date}T${hour}:${minute}`;
}

function toIso(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function nearestMinute(minute: string) {
  const n = Number(minute);
  if (!Number.isFinite(n)) return "00";
  const snapped = Math.round(n / 5) * 5;
  return pad(Math.min(55, snapped));
}

/** Дни месяца, выровненные по неделям с понедельника (null — пустая клетка). */
function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = Array.from({ length: offset }, () => null);
  for (let d = 1; d <= days; d += 1) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** Фирменный календарь РУСИНВЕСТ: ручной ввод + выбор даты в окне бордового цвета. */
export function BrandDatePicker({
  value,
  onChange,
  className,
  inputClassName,
  disabled,
  title,
  withTime = false,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  inputClassName?: string;
  disabled?: boolean;
  title?: string;
  withTime?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => isoToText(value, withTime));
  const [synced, setSynced] = useState(value);
  const anchorRef = useRef<HTMLDivElement>(null);
  const parsed = splitValue(value);
  const dateValue = parsed.date;
  const [hour, setHour] = useState(parsed.hour);
  const [minute, setMinute] = useState(nearestMinute(parsed.minute));

  const todayIso = toIso(new Date());

  if (synced !== value) {
    setSynced(value);
    setText(isoToText(value, withTime));
    const next = splitValue(value);
    setHour(next.hour);
    setMinute(nearestMinute(next.minute));
  }

  const [viewYear, setViewYear] = useState(() => Number(dateValue.slice(0, 4)) || new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() =>
    dateValue ? Number(dateValue.slice(5, 7)) - 1 : new Date().getMonth()
  );

  const cells = useMemo(() => monthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  function compose(date: string, nextHour = hour, nextMinute = minute) {
    if (!date) return "";
    return withTime ? `${date}T${nextHour}:${nextMinute}` : date;
  }

  function openPicker() {
    if (disabled) return;
    if (dateValue) {
      setViewYear(Number(dateValue.slice(0, 4)));
      setViewMonth(Number(dateValue.slice(5, 7)) - 1);
    }
    setOpen(true);
  }

  function commit(isoOrDate: string, nextHour = hour, nextMinute = minute) {
    const next = compose(isoOrDate, nextHour, nextMinute);
    setText(isoToText(next, withTime));
    onChange(next);
  }

  function handleType(raw: string) {
    const masked = maskDate(raw, withTime);
    setText(masked);
    if (!masked) {
      onChange("");
      return;
    }
    const iso = textToIso(masked, withTime);
    if (iso) {
      const next = splitValue(iso);
      setHour(next.hour);
      setMinute(nearestMinute(next.minute));
      onChange(iso);
    }
  }

  function shiftMonth(delta: number) {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  }

  return (
    <>
      <div ref={anchorRef} className={cn("relative", className)}>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder={withTime ? "ДД.ММ.ГГГГ ЧЧ:ММ" : "ДД.ММ.ГГГГ"}
          title={title}
          disabled={disabled}
          value={text}
          className={inputClassName}
          onChange={(e) => handleType(e.target.value)}
          onFocus={openPicker}
          onClick={openPicker}
          onBlur={() => {
            if (text && !textToIso(text, withTime)) setText(isoToText(value, withTime));
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Escape") setOpen(false);
          }}
        />
      </div>
      <AnchoredPopover
        anchorRef={anchorRef}
        open={open && !disabled}
        onClose={() => setOpen(false)}
        minWidth={withTime ? 340 : 252}
      >
        <div className={cn("p-2", withTime && "flex gap-2")}>
          <div className={withTime ? "min-w-[228px]" : undefined}>
            <div className="mb-1 flex items-center justify-between">
              <button
                type="button"
                className="rounded-md p-1 text-slate-500 hover:bg-[#F1F5F9] hover:text-slate-700"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => shiftMonth(-1)}
                title="Предыдущий месяц"
              >
                <ChevronLeft size={16} />
              </button>
              <div className="text-[13px] font-semibold text-slate-800">
                {MONTHS[viewMonth]} {viewYear}
              </div>
              <button
                type="button"
                className="rounded-md p-1 text-slate-500 hover:bg-[#F1F5F9] hover:text-slate-700"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => shiftMonth(1)}
                title="Следующий месяц"
              >
                <ChevronRight size={16} />
              </button>
            </div>
            <div className="grid grid-cols-7 gap-0.5">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1 text-center text-[10px] uppercase text-slate-400">
                  {w}
                </div>
              ))}
              {cells.map((day, idx) => {
                if (day === null) return <div key={`empty-${idx}`} className="h-7" />;
                const iso = `${viewYear}-${pad(viewMonth + 1)}-${pad(day)}`;
                const selected = iso === dateValue;
                const isToday = iso === todayIso;
                return (
                  <button
                    key={iso}
                    type="button"
                    className={cn(
                      "h-7 rounded-md text-[12px] tabular-nums transition-colors",
                      selected ? "font-semibold text-white" : "text-slate-700 hover:bg-[#F1F5F9]",
                      !selected && isToday && "border"
                    )}
                    style={
                      selected
                        ? { backgroundColor: BRAND }
                        : isToday
                          ? { borderColor: BRAND, color: BRAND }
                          : undefined
                    }
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      commit(iso);
                      if (!withTime) setOpen(false);
                    }}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5">
              <button
                type="button"
                className="rounded-md px-2 py-1 text-[12px] font-medium hover:bg-[#F1F5F9]"
                style={{ color: BRAND }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const now = new Date();
                  setHour(pad(now.getHours()));
                  setMinute(nearestMinute(pad(now.getMinutes())));
                  commit(todayIso, pad(now.getHours()), nearestMinute(pad(now.getMinutes())));
                  if (!withTime) setOpen(false);
                }}
              >
                Сегодня
              </button>
              <button
                type="button"
                className="rounded-md px-2 py-1 text-[12px] text-slate-500 hover:bg-[#F1F5F9] hover:text-slate-700"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  commit("");
                  setOpen(false);
                }}
              >
                Очистить
              </button>
            </div>
          </div>
          {withTime ? (
            <div className="flex border-l border-slate-100 pl-2">
              <div className="h-56 w-12 overflow-y-auto">
                {HOURS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    className={cn(
                      "flex h-7 w-full items-center justify-center rounded-md text-[12px] tabular-nums",
                      h === hour ? "font-semibold text-white" : "text-slate-700 hover:bg-[#F1F5F9]"
                    )}
                    style={h === hour ? { backgroundColor: BRAND } : undefined}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setHour(h);
                      if (dateValue) commit(dateValue, h, minute);
                    }}
                  >
                    {h}
                  </button>
                ))}
              </div>
              <div className="h-56 w-12 overflow-y-auto">
                {MINUTES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={cn(
                      "flex h-7 w-full items-center justify-center rounded-md text-[12px] tabular-nums",
                      m === minute ? "font-semibold text-white" : "text-slate-700 hover:bg-[#F1F5F9]"
                    )}
                    style={m === minute ? { backgroundColor: BRAND } : undefined}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setMinute(m);
                      if (dateValue) commit(dateValue, hour, m);
                    }}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </AnchoredPopover>
    </>
  );
}
