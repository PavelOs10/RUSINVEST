"use client";

import { Calendar } from "lucide-react";
import { cn } from "@/lib/utils";

export function DateInput({
  className,
  label,
  error,
  inputClassName,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
  inputClassName?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {label && <label className="text-sm font-medium text-foreground/80">{label}</label>}
      <div className="relative">
        <input
          type="date"
          className={cn(
            "w-full rounded-xl border border-border bg-surface pl-4 pr-10 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 transition-all shadow-sm",
            error && "border-red-500",
            inputClassName
          )}
          {...props}
        />
        <Calendar
          size={16}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
        />
      </div>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}
