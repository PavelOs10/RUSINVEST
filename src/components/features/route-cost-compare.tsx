"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { DieselBrandIcon, PlatonBrandIcon, AvtodorBrandIcon } from "@/components/ui/expense-brand-icons";
import { Badge, Button, Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  alternativeToSelection,
  COST_QUALITY_LABELS,
  type CostQuality,
  type RouteAlternative,
  type RouteAlternativeKind,
  type RouteCostPoint,
  type RouteCostResult,
  type RouteCostSelection,
} from "@/lib/route-cost/types";

function formatDuration(min: number) {
  if (!min) return "—";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h > 0) return `${h} ч ${m} мин`;
  return `${m} мин`;
}

function formatMoney(amount: number | null | undefined, quality?: CostQuality) {
  if (quality === "NOT_APPLICABLE") return "не применяется";
  if (amount == null) return "—";
  return `${Math.round(amount).toLocaleString("ru-RU")} ₽`;
}

function qualityStatus(q: CostQuality) {
  if (q === "CONFIRMED") return "approved";
  if (q === "ESTIMATED") return "in_progress";
  if (q === "NEEDS_REVIEW") return "needs_data";
  return "closed";
}

function Pill({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/20 bg-brand/5 px-2.5 py-1 text-[11px] text-foreground">
      {icon ? <span className="text-brand">{icon}</span> : null}
      <span className="text-muted-foreground">{label}</span>
      <strong className="font-semibold">{value}</strong>
    </span>
  );
}

function deltaText(self: RouteAlternative, other: RouteAlternative) {
  const km = Math.round(self.distanceKm - other.distanceKm);
  const bits: string[] = [];
  if (km !== 0) bits.push(km < 0 ? `на ${Math.abs(km)} км короче` : `на ${km} км длиннее`);
  if (self.plannedCostRub != null && other.plannedCostRub != null) {
    const d = Math.round(self.plannedCostRub - other.plannedCostRub);
    if (d !== 0) {
      bits.push(d < 0 ? `${Math.abs(d).toLocaleString("ru-RU")} ₽ дешевле` : `+${d.toLocaleString("ru-RU")} ₽ к плану`);
    }
  }
  return bits.join(" · ") || "сопоставимо";
}

function MetricRow({
  icon,
  label,
  amount,
  quality,
  extra,
}: {
  icon: React.ReactNode;
  label: string;
  amount: number | null;
  quality: CostQuality;
  extra?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-2 text-sm">
      <span className="flex items-center gap-2 text-muted-foreground">
        <span className="text-brand">{icon}</span>
        {label}
      </span>
      <span className="flex flex-col items-end gap-0.5 text-right">
        <span className="font-medium text-foreground">{formatMoney(amount, quality)}</span>
        <Badge status={qualityStatus(quality)} label={COST_QUALITY_LABELS[quality]} />
        {extra ? <span className="text-[10px] text-muted-foreground">{extra}</span> : null}
      </span>
    </div>
  );
}

export function RouteCostCompare({
  points,
  tripId,
  orderId,
  vehicleId,
  fuelPrice,
  departureAt,
  actualTotal,
  onSelect,
  onApply,
}: {
  points: RouteCostPoint[];
  tripId?: string;
  orderId?: string;
  vehicleId?: string;
  fuelPrice?: number | null;
  departureAt?: string | Date | null;
  actualTotal?: number | null;
  onSelect?: (selection: RouteCostSelection) => void;
  /** @deprecated используйте onSelect */
  onApply?: (selection: RouteCostSelection) => void;
}) {
  const apply = onSelect || onApply;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<RouteCostResult | null>(null);
  const [avoidTolls, setAvoidTolls] = useState(false);

  const pointsKey = useMemo(
    () => points.map((p) => `${p.pointType || ""}|${p.city || ""}|${p.address || ""}`).join(";"),
    [points]
  );

  const load = useCallback(async () => {
    const filled = points.filter((p) => (p.city && p.city.length > 1) || (p.address && p.address.length > 1));
    if (filled.length < 2) {
      setResult(null);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/route-calculations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          points: filled,
          tripId,
          orderId,
          vehicleId,
          avoidTolls,
          fuelPrice: fuelPrice != null && fuelPrice > 0 ? fuelPrice : undefined,
          departureAt: departureAt ? new Date(departureAt).toISOString() : undefined,
          selectedRoute: avoidTolls ? "AVOID_TOLLS" : "FAST",
        }),
      });
      const data = await res.json();
      const payload = (data.data || data) as RouteCostResult & { error?: string };
      if (!res.ok) {
        setError(payload.error || data.error || "Не удалось рассчитать маршрут");
        return;
      }
      if (!payload.alternatives?.FAST || !payload.alternatives?.AVOID_TOLLS) {
        setError("Некорректный ответ расчёта");
        return;
      }
      setResult(payload);
      const first = payload.alternatives.FAST;
      if (first && apply) apply(alternativeToSelection(first));
    } catch {
      setError("Не удалось рассчитать маршрут");
    } finally {
      setLoading(false);
    }
  }, [points, tripId, orderId, vehicleId, fuelPrice, departureAt, avoidTolls, apply]);

  useEffect(() => {
    void load();
    // тоггл «избегать платных» только выбирает уже посчитанный вариант
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointsKey, vehicleId, tripId, orderId]);

  const selectedKind: RouteAlternativeKind = avoidTolls ? "AVOID_TOLLS" : "FAST";
  const fast = result?.alternatives.FAST;
  const avoid = result?.alternatives.AVOID_TOLLS;
  const selected = selectedKind === "AVOID_TOLLS" ? avoid : fast;

  function applyKind(kind: RouteAlternativeKind) {
    setAvoidTolls(kind === "AVOID_TOLLS");
    const alt = kind === "AVOID_TOLLS" ? avoid : fast;
    if (alt && apply) apply(alternativeToSelection(alt));
  }

  const plan = selected?.plannedCostRub ?? null;
  const fact = actualTotal != null && actualTotal > 0 ? actualTotal : null;
  const delta = plan != null && fact != null ? fact - plan : null;

  return (
    <div className="mt-2 space-y-2">
      {selected && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Pill icon={<DieselBrandIcon className="h-3.5 w-3.5" />} label="ДТ" value={formatMoney(selected.fuel.amountRub, selected.fuel.quality)} />
          <Pill
            icon={<AvtodorBrandIcon className="h-3.5 w-3.5" />}
            label="Автодор"
            value={formatMoney(selected.avtodor.amountRub, selected.avtodor.quality)}
          />
          <Pill
            icon={<PlatonBrandIcon className="h-3.5 w-3.5" />}
            label="Платон"
            value={formatMoney(selected.platon.amountRub, selected.platon.quality)}
          />
          <Pill icon={null} label="Итого план" value={formatMoney(plan, plan == null ? "NEEDS_REVIEW" : "ESTIMATED")} />
          <Pill icon={null} label="Итого факт" value={fact != null ? `${Math.round(fact).toLocaleString("ru-RU")} ₽` : "—"} />
          <Pill
            icon={null}
            label="Отклонение"
            value={delta == null ? "—" : `${delta > 0 ? "+" : ""}${Math.round(delta).toLocaleString("ru-RU")} ₽`}
          />
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {fast && (
          <Card
            compact
            className={cn(
              "cursor-pointer !shadow-none transition",
              selectedKind === "FAST" ? "ring-2 ring-brand" : "hover:border-brand/40"
            )}
            title="Быстрый (платные дороги)"
          >
            <button type="button" className="w-full space-y-2 text-left" onClick={() => applyKind("FAST")}>
              <AltBody self={fast} other={avoid} />
            </button>
          </Card>
        )}
        {avoid && (
          <Card
            compact
            className={cn(
              "cursor-pointer !shadow-none transition",
              selectedKind === "AVOID_TOLLS" ? "ring-2 ring-brand" : "hover:border-brand/40"
            )}
            title="Без платных дорог"
          >
            <button type="button" className="w-full space-y-2 text-left" onClick={() => applyKind("AVOID_TOLLS")}>
              <AltBody self={avoid} other={fast} />
            </button>
          </Card>
        )}
      </div>

      <label className="flex cursor-pointer items-center gap-2 px-1 text-sm">
        <input
          type="checkbox"
          className="h-4 w-4 accent-[#9B1F22]"
          checked={avoidTolls}
          onChange={(e) => applyKind(e.target.checked ? "AVOID_TOLLS" : "FAST")}
        />
        Избегать платных дорог
      </label>

      {loading && <p className="text-xs text-muted-foreground">Считаем два варианта маршрута…</p>}
      {error && <p className="text-xs text-amber-700">{error}</p>}
      {result?.warnings?.length ? (
        <ul className="list-inside list-disc text-[11px] text-muted-foreground">
          {result.warnings.slice(0, 4).map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}

      <div className="flex justify-end">
        <Button type="button" size="sm" variant="secondary" onClick={() => void load()} disabled={loading}>
          Пересчитать
        </Button>
      </div>
    </div>
  );
}

function AltBody({ self, other }: { self: RouteAlternative; other?: RouteAlternative }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-lg font-semibold">{Math.round(self.distanceKm).toLocaleString("ru-RU")} км</span>
        <span className="text-xs text-muted-foreground">{formatDuration(self.durationMin)}</span>
      </div>
      <div className="space-y-1.5">
        <MetricRow
          icon={<DieselBrandIcon className="h-4 w-4" />}
          label="ДТ"
          amount={self.fuel.amountRub}
          quality={self.fuel.quality}
          extra={self.fuel.liters != null ? `${self.fuel.liters} л` : undefined}
        />
        <MetricRow
          icon={<PlatonBrandIcon className="h-4 w-4" />}
          label="Платон"
          amount={self.platon.amountRub}
          quality={self.platon.quality}
          extra={self.platon.federalFreeKm != null ? `${self.platon.federalFreeKm} км фед.` : undefined}
        />
        <MetricRow
          icon={<AvtodorBrandIcon className="h-4 w-4" />}
          label="Автодор"
          amount={self.avtodor.amountRub}
          quality={self.avtodor.quality}
          extra={self.avtodor.roadName || undefined}
        />
      </div>
      <div className="flex items-baseline justify-between border-t border-border pt-2 text-sm">
        <span className="text-muted-foreground">Итого план</span>
        <span className="font-semibold text-brand">
          {formatMoney(self.plannedCostRub, self.plannedCostRub == null ? "NEEDS_REVIEW" : "ESTIMATED")}
        </span>
      </div>
      {other ? <p className="text-[11px] text-muted-foreground">{deltaText(self, other)}</p> : null}
    </>
  );
}
