"use client";

import { cn } from "@/lib/utils";

export function TooltipCell({
  children,
  title,
  className,
}: {
  children: React.ReactNode;
  title?: string;
  className?: string;
}) {
  const tip = title || (typeof children === "string" ? children : undefined);
  return (
    <span className={cn("block truncate", className)} title={tip}>
      {children}
    </span>
  );
}
