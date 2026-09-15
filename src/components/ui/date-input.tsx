"use client";

import { BrandDatePicker } from "@/components/ui/brand-date-picker";
import { cn } from "@/lib/utils";

function toPickerValue(value: unknown, withTime: boolean) {
  if (typeof value !== "string" || !value) return "";
  if (withTime) {
    const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec(value);
    if (m) return `${m[1]}T${m[2]}:${m[3]}`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T00:00`;
    return value.slice(0, 16);
  }
  return value.slice(0, 10);
}

/**
 * Единый календарь платформы: маска ДД.ММ.ГГГГ и фирменное окно выбора.
 * Нативный `<input type="date">` больше не используется.
 */
export function DateInput({
  className,
  label,
  error,
  inputClassName,
  value,
  onChange,
  required,
  disabled,
  type,
  title,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
  inputClassName?: string;
}) {
  const withTime = type === "datetime-local";
  const isoValue = toPickerValue(value, withTime);

  function emitChange(next: string) {
    if (!onChange) return;
    const target = { value: next } as EventTarget & HTMLInputElement;
    onChange({ target } as React.ChangeEvent<HTMLInputElement>);
  }

  return (
    <div className={cn("space-y-1.5", className)}>
      {label && (
        <label className="text-sm font-medium text-foreground/80">
          {label}
          {required && <span className="text-red-500"> *</span>}
        </label>
      )}
      <BrandDatePicker
        value={isoValue}
        onChange={emitChange}
        disabled={disabled}
        title={title}
        withTime={withTime}
        inputClassName={cn(
          "w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 transition-all shadow-sm disabled:opacity-60",
          error && "border-red-500",
          inputClassName
        )}
      />
      {error && <p className="text-xs text-red-500">{error}</p>}
      {rest.name ? <input type="hidden" name={rest.name} value={isoValue} readOnly /> : null}
    </div>
  );
}
