"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { suggestCities } from "@/lib/api";
import type { CitySuggestion } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  label: string;
  value: string;
  onChange: (value: string, suggestion?: CitySuggestion) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  invalid?: boolean;
  describedBy?: string;
};

export function CityInput({
  label,
  value,
  onChange,
  placeholder,
  className,
  id: idProp,
  invalid,
  describedBy,
}: Props) {
  const autoId = useId();
  const id = idProp || autoId;
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<CitySuggestion[]>([]);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = value.trim();
    if (q.length < 2) {
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const suggestions = await suggestCities(q);
        setItems(suggestions);
        setOpen(true);
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [value]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <div ref={wrapRef} className={cn("relative", className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink-soft">
        {label}
      </label>
      <div className="relative">
        <MapPin
          className="pointer-events-none absolute left-3 top-1/2 h-[1.05rem] w-[1.05rem] -translate-y-1/2 text-muted"
          aria-hidden
        />
        <input
          id={id}
          className={cn(
            "input-field input-field--icon",
            loading && "input-field--icon-right",
            invalid && "border-brand"
          )}
          value={value}
          placeholder={placeholder || "Начните вводить город"}
          autoComplete="off"
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => items.length > 0 && setOpen(true)}
        />
        {loading && (
          <span
            className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-brand/30 border-t-brand"
            aria-hidden
          />
        )}
      </div>

      {open && value.trim().length >= 2 && items.length > 0 && (
        <ul className="absolute z-20 mt-1.5 max-h-56 w-full overflow-auto rounded-xl border border-line bg-white py-1 shadow-[var(--shadow-soft)]">
          {items.map((item) => (
            <li key={item.value}>
              <button
                type="button"
                className="flex w-full flex-col px-3.5 py-2.5 text-left hover:bg-surface-2"
                onClick={() => {
                  onChange(item.value, item);
                  setOpen(false);
                }}
              >
                <span className="text-sm font-medium text-ink">{item.value}</span>
                {item.data?.region ? (
                  <span className="text-xs text-muted">{item.data.region}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
