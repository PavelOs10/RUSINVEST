"use client";

import { useMemo } from "react";
import { Info } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import {
  LEASING_CALC,
  LEASING_PRELIMINARY_NOTE,
  calculateLeasingPayment,
  formatPaymentFrom,
} from "@/lib/leasing";

export function LeasingCalculator({
  price,
  annualRatePercent,
  residualValuePct,
  minAdvancePct,
  maxTermMonths,
  minTermMonths,
  advancePct,
  termMonths,
  onAdvanceChange,
  onTermChange,
  className,
  compact,
}: {
  price: number | null;
  annualRatePercent?: number | null;
  residualValuePct?: number | null;
  minAdvancePct?: number | null;
  maxTermMonths?: number | null;
  minTermMonths?: number | null;
  advancePct: number;
  termMonths: number;
  onAdvanceChange: (v: number) => void;
  onTermChange: (v: number) => void;
  className?: string;
  compact?: boolean;
}) {
  const minAdv = minAdvancePct ?? LEASING_CALC.minAdvancePct;
  const maxAdv = LEASING_CALC.maxAdvancePct;
  const minTerm = minTermMonths ?? LEASING_CALC.minTermMonths;
  const maxTerm = maxTermMonths ?? LEASING_CALC.maxTermMonths;

  const quote = useMemo(
    () =>
      price
        ? calculateLeasingPayment({
            price,
            advancePct,
            termMonths,
            annualRatePercent,
            residualValuePct,
          })
        : null,
    [price, advancePct, termMonths, annualRatePercent, residualValuePct]
  );

  const advPct = ((advancePct - minAdv) / Math.max(1, maxAdv - minAdv)) * 100;
  const termPct = ((termMonths - minTerm) / Math.max(1, maxTerm - minTerm)) * 100;
  const advanceOptions: number[] = [];
  for (let p = minAdv; p <= maxAdv; p += LEASING_CALC.advanceStepPct) advanceOptions.push(p);
  if (!advanceOptions.includes(advancePct)) advanceOptions.push(advancePct);
  advanceOptions.sort((a, b) => a - b);
  const termOptions = LEASING_CALC.termMonths.filter((m) => m >= minTerm && m <= maxTerm);

  return (
    <div className={cn("rounded-2xl border border-border bg-surface-elevated p-4", className)}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Посчитать платёж</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Параметры меняются — расчёт обновляется сразу</p>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <label className="text-xs font-medium text-muted-foreground">Стоимость ТС</label>
          <div className="mt-1 rounded-xl border border-border bg-surface px-3 py-2 text-sm font-semibold">
            {price != null ? formatCurrency(price) : "—"}
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-muted-foreground">Аванс</span>
            <span className="font-semibold">
              {advancePct}% · {quote ? formatCurrency(quote.advanceAmount) : "—"}
            </span>
          </div>
          <select
            value={advancePct}
            onChange={(e) => onAdvanceChange(Number(e.target.value))}
            className="mb-2 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
            aria-label="Аванс"
          >
            {advanceOptions.map((p) => (
              <option key={p} value={p}>
                {p}%
              </option>
            ))}
          </select>
          <input
            type="range"
            min={minAdv}
            max={maxAdv}
            step={LEASING_CALC.advanceStepPct}
            value={advancePct}
            onChange={(e) => onAdvanceChange(Number(e.target.value))}
            onInput={(e) => onAdvanceChange(Number((e.target as HTMLInputElement).value))}
            className="bf-range w-full"
            style={{ ["--pct" as string]: `${advPct}%` }}
            aria-label="Аванс, ползунок"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium text-muted-foreground">Срок</span>
            <span className="font-semibold">{termMonths} мес.</span>
          </div>
          <select
            value={termMonths}
            onChange={(e) => onTermChange(Number(e.target.value))}
            className="mb-2 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
            aria-label="Срок лизинга"
          >
            {termOptions.map((m) => (
              <option key={m} value={m}>
                {m} мес.
              </option>
            ))}
          </select>
          <input
            type="range"
            min={minTerm}
            max={maxTerm}
            step={12}
            value={termMonths}
            onChange={(e) => onTermChange(Number(e.target.value))}
            onInput={(e) => onTermChange(Number((e.target as HTMLInputElement).value))}
            className="bf-range w-full"
            style={{ ["--pct" as string]: `${termPct}%` }}
            aria-label="Срок, ползунок"
          />
          {!compact && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {LEASING_CALC.termMonths
                .filter((m) => m >= minTerm && m <= maxTerm)
                .map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onTermChange(m)}
                    className={cn(
                      "rounded-lg border px-2 py-1 text-xs",
                      termMonths === m
                        ? "border-brand bg-brand/10 font-semibold text-brand"
                        : "border-border text-muted-foreground hover:bg-surface-hover"
                    )}
                  >
                    {m} мес.
                  </button>
                ))}
            </div>
          )}
        </div>

        <div className="rounded-xl bg-brand/5 px-3 py-3">
          <p className="text-xs text-muted-foreground">Ориентировочный платёж</p>
          <p className="text-xl font-bold text-brand">
            {quote ? formatPaymentFrom(quote.monthlyPayment) : "—"}
          </p>
          <p className="mt-1 flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground">
            <Info size={12} className="mt-0.5 shrink-0" />
            {LEASING_PRELIMINARY_NOTE}
          </p>
        </div>
      </div>
    </div>
  );
}
