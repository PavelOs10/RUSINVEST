"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { AnchoredPopover } from "@/components/ui/anchored-popover";

const BRAND = "#9B1F22";
const MINUTE_STEP = 5;
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 / MINUTE_STEP }, (_, i) => String(i * MINUTE_STEP).padStart(2, "0"));

function maskTime(raw: string) {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

function isCompleteTime(text: string) {
  const m = /^(\d{2}):(\d{2})$/.exec(text);
  if (!m) return false;
  return Number(m[1]) <= 23 && Number(m[2]) <= 59;
}

/** Ближайшее вниз кратное шагу — чтобы «Сейчас» попадало в сетку минут. */
function nowValue() {
  const d = new Date();
  const minutes = Math.floor(d.getMinutes() / MINUTE_STEP) * MINUTE_STEP;
  return `${String(d.getHours()).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** Компактное время ЧЧ:ММ: ручной ввод + окно выбора часов и минут. */
export function BrandTimePicker({
  value,
  onChange,
  className,
  inputClassName,
  disabled,
  title,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  inputClassName?: string;
  disabled?: boolean;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value);
  const [synced, setSynced] = useState(value);
  const anchorRef = useRef<HTMLDivElement>(null);
  const hoursRef = useRef<HTMLDivElement>(null);
  const minutesRef = useRef<HTMLDivElement>(null);

  if (synced !== value) {
    setSynced(value);
    setText(value);
  }

  const [hour, minute] = useMemo(() => {
    const m = /^(\d{2}):(\d{2})$/.exec(value);
    return m ? [m[1], m[2]] : ["", ""];
  }, [value]);

  // Прокручиваем колонки к выбранному значению вручную: scrollIntoView двигает
  // ещё и страницу под окном выбора.
  useEffect(() => {
    if (!open) return;
    for (const ref of [hoursRef, minutesRef]) {
      const box = ref.current;
      const active = box?.querySelector<HTMLElement>("[data-active='true']");
      if (box && active) box.scrollTop = active.offsetTop - box.clientHeight / 2 + active.offsetHeight / 2;
    }
  }, [open]);

  function commit(next: string) {
    setText(next);
    onChange(next);
  }

  function handleType(raw: string) {
    const masked = maskTime(raw);
    setText(masked);
    if (!masked) onChange("");
    else if (isCompleteTime(masked)) onChange(masked);
  }

  function handleBlur() {
    if (!text) return;
    if (isCompleteTime(text)) return;
    setText(value);
  }

  return (
    <>
      <div ref={anchorRef} className={cn("relative", className)}>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="—"
          title={title}
          disabled={disabled}
          value={text}
          className={inputClassName}
          onChange={(e) => handleType(e.target.value)}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={handleBlur}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Escape") setOpen(false);
          }}
        />
      </div>
      <AnchoredPopover
        anchorRef={anchorRef}
        open={open && !disabled}
        onClose={() => setOpen(false)}
        minWidth={168}
      >
        <div className="flex">
          {[
            { ref: hoursRef, items: HOURS, current: hour, label: "Часы", pick: (v: string) => commit(`${v}:${minute || "00"}`), close: false },
            { ref: minutesRef, items: MINUTES, current: minute, label: "Минуты", pick: (v: string) => commit(`${hour || "00"}:${v}`), close: true },
          ].map((col) => (
            <div key={col.label} className="flex-1 border-r border-slate-100 last:border-r-0">
              <div className="px-2 py-1 text-center text-[10px] uppercase tracking-wide text-slate-400">
                {col.label}
              </div>
              <div ref={col.ref} className="max-h-[176px] overflow-y-auto py-0.5">
                {col.items.map((item) => {
                  const active = col.current === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      data-active={active}
                      className={cn(
                        "block w-full px-3 py-1 text-center text-[13px] tabular-nums transition-colors",
                        active ? "font-semibold text-white" : "text-slate-700 hover:bg-[#F1F5F9]"
                      )}
                      style={active ? { backgroundColor: BRAND } : undefined}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        col.pick(item);
                        if (col.close) setOpen(false);
                      }}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-2 py-1.5">
          <button
            type="button"
            className="rounded-md px-2 py-1 text-[12px] font-medium hover:bg-[#F1F5F9]"
            style={{ color: BRAND }}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              commit(nowValue());
              setOpen(false);
            }}
          >
            Сейчас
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
      </AnchoredPopover>
    </>
  );
}
