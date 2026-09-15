"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export function CityAutocomplete({
  label,
  value,
  onChange,
  onAddressSuggest,
  placeholder,
  required,
  optional,
  className,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  onAddressSuggest?: (address: string) => void;
  placeholder?: string;
  required?: boolean;
  optional?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const res = await fetch(`/api/cities/suggest?q=${encodeURIComponent(value)}`);
      const data = await res.json();
      setSuggestions(Array.isArray(data) ? data : []);
    }, 200);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [value]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  return (
    <div ref={wrapRef} className={cn("relative space-y-1.5", className)}>
      {label && (
        <label className="text-sm font-medium text-foreground/80">
          {label}
          {optional ? <span className="ml-1.5 font-normal text-muted-foreground">необязательно</span> : null}
        </label>
      )}
      <input
        type="text"
        value={value}
        required={required}
        placeholder={placeholder || "Начните вводить город"}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        className="w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 transition-all shadow-sm"
        autoComplete="off"
      />
      {open && suggestions.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-xl border border-border bg-surface shadow-lg py-1">
          {suggestions.map((city) => (
            <li key={city}>
              <button
                type="button"
                className="w-full px-4 py-2 text-left text-sm hover:bg-surface-hover"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(city);
                  if (onAddressSuggest) onAddressSuggest(city);
                  setOpen(false);
                }}
              >
                {city}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
