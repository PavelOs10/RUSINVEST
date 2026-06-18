"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export function AddressAutocomplete({
  label,
  value,
  onChange,
  city,
  required,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  city?: string;
  required?: boolean;
  className?: string;
}) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = value.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const params = new URLSearchParams({ q });
    if (city) params.set("city", city);
    const t = setTimeout(() => {
      fetch(`/api/orders/address-suggest?${params}`)
        .then((r) => r.json())
        .then((data) => setSuggestions(Array.isArray(data) ? data : []))
        .catch(() => setSuggestions([]));
    }, 280);
    return () => clearTimeout(t);
  }, [value, city]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <div ref={wrapRef} className={cn("space-y-1.5 relative", className)}>
      <label className="text-sm font-medium text-foreground/80">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </label>
      <input
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        className="w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 shadow-sm"
        required={required}
        autoComplete="off"
      />
      {open && suggestions.length > 0 && (
        <ul className="absolute z-40 left-0 right-0 top-full mt-1 rounded-xl border border-border bg-surface shadow-lg max-h-48 overflow-y-auto">
          {suggestions.map((s) => (
            <li key={s}>
              <button
                type="button"
                className="w-full text-left px-4 py-2 text-sm hover:bg-surface-hover"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(s);
                  setOpen(false);
                }}
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
