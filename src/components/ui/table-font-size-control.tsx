"use client";

import { Minus, Plus, RotateCcw } from "lucide-react";
import { useTableFontSize } from "@/hooks/use-table-font-size";

export function TableFontSizeControl({
  tableId,
  defaultSize = 12,
}: {
  tableId: string;
  defaultSize?: number;
}) {
  const { fontSizePx, increase, decrease, reset, min, max } = useTableFontSize(tableId, defaultSize);

  return (
    <div
      className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-surface-hover/50 px-1 py-0.5"
      onClick={(e) => e.stopPropagation()}
    >
      <span className="text-[10px] text-muted-foreground px-1.5 hidden sm:inline">Шрифт</span>
      <button
        type="button"
        title="Уменьшить шрифт"
        disabled={fontSizePx <= min}
        onClick={decrease}
        className="p-1 rounded hover:bg-surface disabled:opacity-40 text-muted-foreground hover:text-foreground"
      >
        <Minus size={14} />
      </button>
      <span className="text-xs font-medium tabular-nums min-w-[2ch] text-center">{fontSizePx}</span>
      <button
        type="button"
        title="Увеличить шрифт"
        disabled={fontSizePx >= max}
        onClick={increase}
        className="p-1 rounded hover:bg-surface disabled:opacity-40 text-muted-foreground hover:text-foreground"
      >
        <Plus size={14} />
      </button>
      <button
        type="button"
        title="Сбросить размер шрифта"
        onClick={reset}
        className="p-1 rounded hover:bg-surface text-muted-foreground hover:text-foreground ml-0.5"
      >
        <RotateCcw size={12} />
      </button>
    </div>
  );
}
