import { DieselBrandIcon, PlatonBrandIcon, AvtodorBrandIcon, DriverPayBrandIcon, OtherExpenseBrandIcon } from "@/components/ui/expense-brand-icons";
import { Card } from "@/components/ui";
import { formatCurrency } from "@/lib/utils";
import { cn } from "@/lib/utils";

export type TripFinanceCardData = {
  revenue: number;
  fuel: number;
  driver: number;
  toll: number;
  /** Платон (если разбит отдельно от Автодора). */
  platon?: number | null;
  /** Автодор. */
  avtodor?: number | null;
  extra: number;
  downtime: number;
  costs: number;
  margin: number;
  /** true — цифры из фактической финкарточки рейса, false — оценка по пробегу и ставке. */
  isFact: boolean;
};

/**
 * Экономика рейса для перевозчика: топливо, платные дороги, оплата
 * водителю, простой/прочее, итог расходов и прибыль.
 */
export function TripFinanceCard({
  data,
  title = "Экономика рейса",
  compact = false,
  showRoadSplit = true,
  className,
}: {
  data: TripFinanceCardData;
  title?: string;
  compact?: boolean;
  /** Показать Топливо / Платон / Автодор отдельно. */
  showRoadSplit?: boolean;
  className?: string;
}) {
  const marginPositive = data.margin >= 0;
  const formatLine = (value: number | null | undefined) =>
    value == null ? "—" : formatCurrency(Math.round(value));

  const rows: Array<{ label: string; value: number | null; icon: typeof DieselBrandIcon }> = showRoadSplit
    ? [
        { label: "ДТ", value: data.fuel, icon: DieselBrandIcon },
        { label: "Платон", value: data.platon ?? null, icon: PlatonBrandIcon },
        { label: "Автодор", value: data.avtodor ?? null, icon: AvtodorBrandIcon },
        { label: "Водителю", value: data.driver, icon: DriverPayBrandIcon },
        { label: "Прочее", value: data.extra + data.downtime, icon: OtherExpenseBrandIcon },
      ]
    : [
        { label: "ДТ", value: data.fuel, icon: DieselBrandIcon },
        { label: "Платон / дороги", value: data.toll, icon: PlatonBrandIcon },
        { label: "Водителю", value: data.driver, icon: DriverPayBrandIcon },
        { label: "Прочее", value: data.extra + data.downtime, icon: OtherExpenseBrandIcon },
      ];

  const body = (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-surface-hover/60 px-2 py-2.5">
          <p className="text-[10px] text-muted-foreground">Выручка</p>
          <p className="mt-0.5 text-sm font-bold text-foreground">{formatCurrency(data.revenue)}</p>
        </div>
        <div className="rounded-lg bg-surface-hover/60 px-2 py-2.5">
          <p className="text-[10px] text-muted-foreground">Расходы</p>
          <p className="mt-0.5 text-sm font-bold text-amber-600 dark:text-amber-400">
            {formatCurrency(Math.round(data.costs))}
          </p>
        </div>
        <div className="rounded-lg bg-surface-hover/60 px-2 py-2.5">
          <p className="text-[10px] text-muted-foreground">Маржа</p>
          <p
            className={
              marginPositive
                ? "mt-0.5 text-sm font-bold text-emerald-600 dark:text-emerald-400"
                : "mt-0.5 text-sm font-bold text-red-500"
            }
          >
            {formatCurrency(Math.round(data.margin))}
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-muted-foreground">
        {rows.map((r) => {
          const Icon = r.icon;
          return (
            <div key={r.label} className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-6 w-6 items-center justify-center overflow-hidden rounded-md">
                  <Icon className="h-5 w-5" />
                </span>
                {r.label}
              </span>
              <span className="font-medium text-foreground">{formatLine(r.value)}</span>
            </div>
          );
        })}
      </dl>

      <p className="text-[10px] leading-snug text-muted-foreground">
        {data.isFact
          ? "Фактические данные из финансовой карточки рейса."
          : "Ориентировочная оценка: ДТ, Платон и Автодор считаются движком маршрута. Неизвестные дороги не показываются как 0."}
      </p>
    </div>
  );

  if (compact) {
    return (
      <div className={cn("rounded-xl border border-border/70 bg-surface p-3.5", className)}>
        {title ? (
          <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {title}
          </p>
        ) : null}
        {body}
      </div>
    );
  }

  return (
    <Card title={title} className={className}>
      {body}
    </Card>
  );
}
