"use client";

import { useState, type ComponentType } from "react";
import {
  AvtodorBrandIcon,
  DieselBrandIcon,
  DriverPayBrandIcon,
  OtherExpenseBrandIcon,
  PerDiemBrandIcon,
  PlatonBrandIcon,
  RepairBrandIcon,
} from "@/components/ui/expense-brand-icons";
import { cn } from "@/lib/utils";

export type TripExpenseFieldKey =
  | "fuelCostEstimate"
  | "platonCost"
  | "avtodorCost"
  | "perDiemCost"
  | "driverPayment"
  | "repairCost"
  | "extraCosts";

type ExpenseCardDef = {
  key: TripExpenseFieldKey;
  slug: string;
  title: string;
  subtitle: string;
  Icon: ComponentType<{ className?: string; title?: string }>;
};

export const TRIP_EXPENSE_CARDS: ExpenseCardDef[] = [
  { key: "fuelCostEstimate", slug: "dt", title: "ДТ", subtitle: "Топливо", Icon: DieselBrandIcon },
  { key: "platonCost", slug: "platon", title: "Платон", subtitle: "Платные дороги", Icon: PlatonBrandIcon },
  { key: "avtodorCost", slug: "avtodor", title: "Автодор", subtitle: "Платные дороги", Icon: AvtodorBrandIcon },
  { key: "perDiemCost", slug: "per_diem", title: "Суточные", subtitle: "Командировочные расходы", Icon: PerDiemBrandIcon },
  { key: "driverPayment", slug: "driver_pay", title: "Зарплата водителя", subtitle: "Оплата труда", Icon: DriverPayBrandIcon },
  { key: "repairCost", slug: "repair", title: "Ремонт", subtitle: "ТО и запчасти", Icon: RepairBrandIcon },
  { key: "extraCosts", slug: "other", title: "Прочие", subtitle: "Другие расходы", Icon: OtherExpenseBrandIcon },
];

function ExpensePhotoCard({
  def,
  value,
  onChange,
}: {
  def: ExpenseCardDef;
  value: string;
  onChange: (value: string) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const Icon = def.Icon;

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-surface">
      <div className="relative flex h-[92px] items-center justify-center bg-white sm:h-[100px]">
        {!imgFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/expense-cards/${def.slug}-visual.png`}
            alt=""
            className="h-full w-full object-contain object-top"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <Icon className="h-8 w-8" title={def.title} />
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-2.5 pb-2.5 pt-1">
        <div>
          <div className="text-[12px] font-semibold leading-tight text-foreground">{def.title}</div>
          <div className="text-[10px] leading-tight text-muted-foreground">{def.subtitle}</div>
        </div>
        <label className="relative mt-auto block">
          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-foreground">
            ₽
          </span>
          <input
            type="number"
            inputMode="decimal"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Сумма, ₽"
            aria-label={`${def.title}: сумма, ₽`}
            className={cn(
              "w-full rounded-lg border border-border bg-surface py-1.5 pl-6 pr-2 text-xs text-foreground shadow-sm",
              "placeholder:text-muted-foreground/70 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
            )}
          />
        </label>
      </div>
    </article>
  );
}

export function TripExpensePhotoCards({
  values,
  onChange,
  className,
}: {
  values: Record<TripExpenseFieldKey, string>;
  onChange: (key: TripExpenseFieldKey, value: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7", className)}>
      {TRIP_EXPENSE_CARDS.map((def) => (
        <ExpensePhotoCard key={def.key} def={def} value={values[def.key]} onChange={(v) => onChange(def.key, v)} />
      ))}
    </div>
  );
}
