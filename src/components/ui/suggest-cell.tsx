"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { AnchoredPopover } from "@/components/ui/anchored-popover";

const BRAND = "#9B1F22";
const MIN_QUERY = 2;

function looksLikeAddress(text: string) {
  const v = text.trim();
  if (v.length < 4) return false;
  return /\d/.test(v) || /улица|ул\.|проспект|пер\.|шоссе|бульвар|набережная/i.test(v);
}

/**
 * Ячейка таблицы: поиск с подсказками. Город — только из списка (с краем).
 * Адрес — выбор из списка или подтверждённая улица с номером дома.
 */
export function SuggestCell({
  value,
  onChange,
  mode,
  city,
  placeholder,
  className,
  inputClassName,
}: {
  value: string;
  onChange: (value: string) => void;
  mode: "city" | "address";
  city?: string;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
}) {
  const [query, setQuery] = useState(value);
  const [syncedValue, setSyncedValue] = useState(value);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ query: string; items: string[] }>({ query: "", items: [] });
  const [activeIndex, setActiveIndex] = useState(-1);
  const anchorRef = useRef<HTMLDivElement>(null);

  if (syncedValue !== value) {
    setSyncedValue(value);
    setQuery(value);
    setActiveIndex(-1);
  }

  const trimmed = query.trim();
  const searchable = trimmed.length >= MIN_QUERY && trimmed !== value.trim();
  const items = searchable && result.query === trimmed ? result.items : [];
  const loading = searchable && result.query !== trimmed;

  useEffect(() => {
    if (!searchable) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      let list: string[] = [];
      try {
        const params = new URLSearchParams({ q: trimmed });
        if (mode === "address" && city) params.set("city", city);
        const url = mode === "city" ? `/api/cities/suggest?${params}` : `/api/orders/address-suggest?${params}`;
        const res = await fetch(url);
        const data = await res.json();
        const raw = Array.isArray(data) ? data : data.data || [];
        list = Array.isArray(raw) ? raw.filter(Boolean) : [];
      } catch {
        list = [];
      }
      if (!cancelled) setResult({ query: trimmed, items: list });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmed, searchable, mode, city]);

  function commit(next: string) {
    const v = next.trim();
    onChange(v);
    setSyncedValue(v);
    setQuery(v);
    setActiveIndex(-1);
    setOpen(false);
  }

  function cancel() {
    if (mode === "address" && looksLikeAddress(query) && query.trim() !== value.trim()) {
      commit(query);
      return;
    }
    setQuery(value);
    setActiveIndex(-1);
    setOpen(false);
  }

  return (
    <>
      <div ref={anchorRef} className={cn("relative", className)}>
        <input
          className={inputClassName}
          value={query}
          placeholder={placeholder}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(-1);
            setOpen(true);
          }}
          onBlur={() => {
            if (mode === "address" && looksLikeAddress(query)) {
              commit(query);
            } else if (query.trim() !== value.trim()) {
              setQuery(value);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              cancel();
              return;
            }
            if (e.key === "Tab") {
              if (mode === "address" && looksLikeAddress(query)) commit(query);
              else if (items[0]) commit(items[0]);
              else setQuery(value);
              return;
            }
            if (e.key === "ArrowDown" && items.length) {
              e.preventDefault();
              setActiveIndex((i) => (i + 1) % items.length);
              return;
            }
            if (e.key === "ArrowUp" && items.length) {
              e.preventDefault();
              setActiveIndex((i) => (i <= 0 ? items.length - 1 : i - 1));
              return;
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (activeIndex >= 0 && items[activeIndex]) commit(items[activeIndex]);
              else if (items.length === 1) commit(items[0]);
              else if (mode === "address" && looksLikeAddress(query)) commit(query);
            }
          }}
        />
      </div>
      <AnchoredPopover anchorRef={anchorRef} open={open && searchable} onClose={cancel} minWidth={260}>
        {items.length > 0 ? (
          <ul className="max-h-56 overflow-y-auto py-1">
            {items.map((item, idx) => (
              <li key={item}>
                <button
                  type="button"
                  className={cn(
                    "block w-full px-2.5 py-1.5 text-left text-[13px] leading-snug transition-colors",
                    idx === activeIndex ? "bg-[#EEF2F6] text-slate-900" : "text-slate-700 hover:bg-[#F1F5F9]"
                  )}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commit(item);
                  }}
                >
                  {item}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="px-2.5 py-2 text-[12px] text-slate-500">
            {loading ? "Поиск…" : mode === "address" ? "Продолжите ввод улицы и дома" : "Выберите город из списка"}
          </div>
        )}
      </AnchoredPopover>
    </>
  );
}
