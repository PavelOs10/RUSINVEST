"use client";

import { cn } from "@/lib/utils";

export function HoverTooltip({
  text,
  children,
  className,
}: {
  text: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("group/tip relative inline-flex items-center", className)} title={text}>
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute left-full top-1/2 z-[100] ml-2 hidden w-max max-w-[280px] -translate-y-1/2 rounded-lg border border-border bg-popover px-2.5 py-1.5 text-left text-xs leading-snug text-popover-foreground shadow-lg group-hover/tip:block"
      >
        {text}
      </span>
    </span>
  );
}
