"use client";

import { cn } from "@/lib/utils";
import { TableFontSizeControl } from "@/components/ui/table-font-size-control";

export function TableCard({
  tableId,
  title,
  action,
  children,
  noPadding,
  defaultFontSize = 12,
  className,
}: {
  tableId: string;
  title?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  noPadding?: boolean;
  defaultFontSize?: number;
  className?: string;
}) {
  return (
    <div className={cn("card-surface rounded-2xl border border-border bg-surface shadow-sm", className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 border-b border-border px-6 py-4">
          <div className="flex items-center gap-3 min-w-0 flex-wrap">
            {title && <h3 className="font-semibold text-foreground">{title}</h3>}
            <TableFontSizeControl tableId={tableId} defaultSize={defaultFontSize} />
          </div>
          {action}
        </div>
      )}
      <div className={noPadding ? undefined : "p-6"}>{children}</div>
    </div>
  );
}
