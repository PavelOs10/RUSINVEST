"use client";

import Link from "next/link";
import { cn, formatCurrency, formatDateTime } from "@/lib/utils";
import type { FleetSummaryPayload } from "@/lib/fleet-summary-service";

function money(n: number) {
  return formatCurrency(n);
}

export function FleetQuickSummary({
  data,
  query,
  onTelematics,
}: {
  data: FleetSummaryPayload;
  query: string;
  onTelematics: () => void;
}) {
  const fuelHref = `/carrier/fleet/fuel?${query}`;
  const toHref = `/carrier/fleet/service-reminders`;
  const problemsHref = `/carrier/fleet/maintenance`;
  const tiresHref = `/carrier/fleet/tires?tab=replace`;
  const muted = (ok: boolean) => (ok ? "opacity-70" : "");

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">Быстрая сводка</p>
      <SummaryCard
        title="Топливо"
        href={fuelHref}
        action="Подробнее →"
        muted={data.fuel.liters === 0 && data.fuel.cost === 0}
        rows={[
          { label: "Объём топлива", value: data.fuel.liters ? `${data.fuel.liters.toLocaleString("ru-RU")} л` : "0 л" },
          { label: "Стоимость", value: money(data.fuel.cost) },
          {
            label: "Средний расход",
            value: data.fuel.avgPer100 == null ? "—" : `${data.fuel.avgPer100} л/100 км`,
            hint: data.fuel.avgPer100 == null ? "Нет данных о пробеге за выбранный период" : undefined,
          },
        ]}
      />
      <SummaryCard
        title="ТО"
        href={data.maintenance.overdue > 0 ? `${toHref}?status=overdue` : toHref}
        action="План ТО →"
        accent={data.maintenance.overdue > 0 ? "red" : data.maintenance.upcoming30 > 0 ? "orange" : undefined}
        muted={data.maintenance.overdue === 0 && data.maintenance.upcoming30 === 0}
        rows={[
          {
            label: "Ближайшее ТО",
            value: data.maintenance.nearestDays == null ? "—" : `Через ${data.maintenance.nearestDays} дн.`,
          },
          { label: "Просрочено", value: String(data.maintenance.overdue), tone: data.maintenance.overdue > 0 ? "red" : undefined },
          { label: "Предстоит 30 дней", value: `${data.maintenance.upcoming30} ТС` },
        ]}
      />
      <SummaryCard
        title="Техническое состояние"
        href={problemsHref}
        action="Неисправности →"
        accent={data.problems.critical > 0 || data.problems.banned > 0 ? "red" : data.problems.open > 0 ? "orange" : undefined}
        muted={data.problems.open === 0}
        rows={[
          { label: "Открытые неисправности", value: String(data.problems.open) },
          { label: "Критические", value: String(data.problems.critical), tone: data.problems.critical > 0 ? "red" : undefined },
          { label: "Запрет эксплуатации", value: String(data.problems.banned), tone: data.problems.banned > 0 ? "red" : undefined },
        ]}
      />
      <SummaryCard
        title="Шины"
        href={tiresHref}
        action="Шины →"
        accent={data.tires.soonReplace > 0 ? "orange" : undefined}
        muted={data.tires.soonReplace === 0}
        rows={[
          { label: "Требуют замены", value: String(data.tires.soonReplace), tone: data.tires.soonReplace > 0 ? "orange" : undefined },
          { label: "Прогноз бюджета", value: money(data.tires.budget) },
        ]}
      />
      <button
        type="button"
        onClick={onTelematics}
        className={cn(
          "w-full rounded-2xl border border-border bg-surface p-4 text-left shadow-sm transition hover:border-brand/40 hover:shadow-md",
          muted(data.telematics.staleCount === 0)
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold">Телематика</p>
          <span className="text-xs font-medium text-brand">Проверить →</span>
        </div>
        <p className={cn("mt-2 text-2xl font-bold tabular-nums", data.telematics.staleCount > 0 ? "text-red-600" : "text-emerald-700")}>
          {data.telematics.staleCount}
        </p>
        <p className="text-xs text-muted-foreground">ТС без актуальных данных</p>
        {data.telematics.lastSyncAt && (
          <p className="mt-1 text-[11px] text-muted-foreground">Последняя синхронизация {formatDateTime(data.telematics.lastSyncAt)}</p>
        )}
      </button>
    </div>
  );
}

function SummaryCard({
  title,
  href,
  action,
  rows,
  accent,
  muted,
}: {
  title: string;
  href: string;
  action: string;
  rows: Array<{ label: string; value: string; hint?: string; tone?: "red" | "orange" }>;
  accent?: "red" | "orange";
  muted?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "block rounded-2xl border bg-surface p-4 shadow-sm transition hover:border-brand/40 hover:shadow-md",
        accent === "red" ? "border-red-200" : accent === "orange" ? "border-amber-200" : "border-border",
        muted && "opacity-75"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold">{title}</p>
        <span className="text-xs font-medium text-brand">{action}</span>
      </div>
      <dl className="mt-2 space-y-1 text-sm">
        {rows.map((row) => (
          <div key={row.label} className="flex justify-between gap-2" title={row.hint}>
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className={cn("font-medium tabular-nums", row.tone === "red" && "text-red-600", row.tone === "orange" && "text-amber-700")}>{row.value}</dd>
          </div>
        ))}
      </dl>
    </Link>
  );
}
