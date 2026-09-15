"use client";

import type { ReactNode } from "react";
import { KpiDelta, VisualKpiCard } from "@/components/ui/visual-kpi";
import type { Delta } from "@/lib/fleet-summary-service";

export const FleetKpiDelta = KpiDelta;

export type PeriodKpi = {
  label: string;
  value: string;
  delta?: Delta | null;
  invertDelta?: boolean;
  hint?: string;
  emphasis?: boolean;
  icon?: ReactNode;
  spark?: number[] | null;
  sparkColor?: string;
  tone?: "neutral" | "green" | "sky" | "orange" | "red" | "brand" | "violet";
};

export function FleetPeriodKpiCards({
  exploitation,
  economy,
}: {
  exploitation: PeriodKpi[];
  economy: PeriodKpi[];
}) {
  return (
    <div className="space-y-3">
      <section>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Эксплуатация</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {exploitation.map((m) => (
            <VisualKpiCard
              key={m.label}
              label={m.label}
              value={m.value}
              hint={m.hint}
              icon={m.icon}
              delta={m.delta}
              invertDelta={m.invertDelta}
              spark={m.spark}
              sparkColor={m.sparkColor}
              tone={m.tone || (m.emphasis ? "brand" : "neutral")}
            />
          ))}
        </div>
      </section>
      {economy.length > 0 && (
        <section>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Экономика</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {economy.map((m) => (
              <VisualKpiCard
                key={m.label}
                label={m.label}
                value={m.value}
                hint={m.hint}
                icon={m.icon}
                delta={m.delta}
                invertDelta={m.invertDelta}
                spark={m.spark}
                sparkColor={m.sparkColor || (m.emphasis && (m.label.includes("Маржа") || m.label.includes("Расход")) ? (String(m.value).startsWith("-") ? "#dc2626" : "#16a34a") : undefined)}
                tone={m.tone || (m.emphasis ? "brand" : "neutral")}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
