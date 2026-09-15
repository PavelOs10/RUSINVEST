"use client";

import { Card } from "@/components/ui";
import { cn, formatCurrency } from "@/lib/utils";

function compactMoney(n: number) {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} млн ₽`;
  if (abs >= 10_000) return `${Math.round(n / 1000).toLocaleString("ru-RU")} тыс. ₽`;
  return formatCurrency(n);
}

export function FleetMarginRanking({
  top,
  bottom,
  economyAvailable,
  onOpen,
}: {
  top: Array<{ id: string; label: string; margin: number; hasData?: boolean }>;
  bottom: Array<{ id: string; label: string; margin: number; hasData?: boolean }>;
  economyAvailable: boolean;
  onOpen: (id: string) => void;
}) {
  if (!economyAvailable) {
    return (
      <Card compact>
        <p className="text-sm font-semibold">Рейтинг ТС по марже</p>
        <p className="mt-2 text-sm text-muted-foreground">Экономика по прицепам пока не рассчитывается.</p>
      </Card>
    );
  }

  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Card compact>
        <p className="mb-2 text-xs font-semibold text-muted-foreground">Лидеры по марже</p>
        {top.length === 0 ? (
          <p className="text-sm text-muted-foreground">Нет данных за период</p>
        ) : (
          <ul className="space-y-1">
            {top.map((r, i) => (
              <li key={r.id}>
                <button type="button" onClick={() => onOpen(r.id)} className="flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1 text-sm hover:bg-surface-hover">
                  <span className="flex min-w-0 items-center gap-2 truncate">
                    <span className={cn("inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold", i === 0 ? "bg-amber-100 text-amber-800" : "bg-surface-hover text-muted-foreground")}>
                      {i + 1}
                    </span>
                    <span className="truncate">{r.label}</span>
                  </span>
                  <span className={cn("shrink-0 font-semibold tabular-nums", r.margin > 0 ? "text-emerald-700" : r.margin < 0 ? "text-red-600" : "text-muted-foreground")}>
                    {r.hasData === false ? "—" : `${r.margin > 0 ? "+" : ""}${compactMoney(r.margin)}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card compact>
        <p className="mb-2 text-xs font-semibold text-muted-foreground">Низкая маржа</p>
        {bottom.length === 0 ? (
          <p className="text-sm text-muted-foreground">Нет ТС с низкой маржой</p>
        ) : (
          <ul className="space-y-1.5">
            {bottom.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onOpen(r.id)} className="flex w-full items-center justify-between gap-2 text-sm hover:text-brand">
                  <span className="truncate">{r.label}</span>
                  <span className={cn("shrink-0 font-semibold tabular-nums", r.margin < 0 ? "text-red-600" : r.margin > 0 ? "text-emerald-700" : "text-muted-foreground")}>
                    {r.hasData === false ? "—" : compactMoney(r.margin)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
