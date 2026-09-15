"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Map as MapIcon } from "lucide-react";
import { DieselBrandIcon, PlatonBrandIcon, AvtodorBrandIcon } from "@/components/ui/expense-brand-icons";
import { Button } from "@/components/ui";
import { RouteMap, type MapPoint } from "@/components/features/route-map";
import { RouteCostCompare } from "@/components/features/route-cost-compare";
import { ROUTE_POINT_TYPE_OPTIONS, type RoutePointInput } from "@/lib/carrier-own-order-options";
import type { RouteCostSelection } from "@/lib/route-cost/types";

function pointLabel(p: RoutePointInput, index: number) {
  const kind = ROUTE_POINT_TYPE_OPTIONS.find((o) => o.value === p.pointType)?.label || p.pointType;
  const place = [p.city, p.address].filter(Boolean).join(", ");
  return `${index + 1}. ${kind}${place ? ` — ${place}` : ""}`;
}

function formatDuration(min: number) {
  if (!min) return "";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h > 0) return `${h} ч ${m} мин`;
  return `${m} мин`;
}

function money(v?: string | number | null) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return "—";
  return `${n.toLocaleString("ru-RU")} ₽`;
}

function kmLabel(v?: number | null) {
  if (v == null || !Number.isFinite(v) || v <= 0) return "—";
  return `${Math.round(v).toLocaleString("ru-RU")} км`;
}

export function CollapsibleRouteMap({
  points,
  fallbackKm,
  plannedKm,
  actualKm,
  fuelCost,
  platonCost,
  avtodorCost,
  tripId,
  orderId,
  vehicleId,
  departureAt,
  onSelectCosts,
}: {
  points: RoutePointInput[];
  fallbackKm?: number | null;
  plannedKm?: number | null;
  actualKm?: number | null;
  fuelCost?: string | number | null;
  platonCost?: string | number | null;
  avtodorCost?: string | number | null;
  tripId?: string;
  orderId?: string;
  vehicleId?: string;
  departureAt?: string | Date | null;
  onSelectCosts?: (selection: RouteCostSelection) => void;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [mapPoints, setMapPoints] = useState<MapPoint[]>([]);
  const [polyline, setPolyline] = useState<[number, number][] | undefined>();
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [durationMin, setDurationMin] = useState<number | null>(null);
  const [jsApiKey, setJsApiKey] = useState("");
  const [loaded, setLoaded] = useState(false);

  const filledCount = points.filter((p) => p.city || p.address).length;
  const planKm = plannedKm ?? distanceKm ?? fallbackKm ?? null;

  const summary = useMemo(() => {
    const cities = points.map((p) => p.city).filter(Boolean);
    const route = cities.length ? cities.join(" → ") : "Маршрут не заполнен";
    const km = distanceKm || plannedKm || fallbackKm;
    const dur = durationMin ? formatDuration(durationMin) : "";
    return { route, km, dur, count: points.length, planned: plannedKm || fallbackKm, actual: actualKm };
  }, [points, distanceKm, fallbackKm, durationMin, plannedKm, actualKm]);

  const yandexUrl = useMemo(() => {
    const texts = points
      .map((p) => [p.city, p.address].filter(Boolean).join(", "))
      .filter(Boolean);
    if (texts.length < 2) return "https://yandex.ru/maps";
    return `https://yandex.ru/maps/?rtext=${encodeURIComponent(texts.join("~"))}&rtt=auto`;
  }, [points]);

  async function loadRoute() {
    const filled = points.filter((p) => p.city || p.address);
    if (filled.length < 2) {
      setError("Для построения маршрута укажите минимум две точки с адресами");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/route-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          points: points.map((p, i) => ({
            city: p.city,
            address: p.address,
            pointType: p.pointType,
            label: pointLabel(p, i),
          })),
        }),
      });
      const data = await res.json();
      const payload = data.data || data;
      if (!res.ok) {
        setError(payload.error || data.error || "Не удалось построить маршрут");
        return;
      }
      if (payload.error && !payload.ok) {
        setError(payload.error);
      }
      const mapped: MapPoint[] = (payload.points || []).map(
        (p: { coords: string; label: string; pointType?: string }, idx: number) => ({
          coords: p.coords,
          label: p.label,
          kind: idx === 0 ? "pickup" : idx === (payload.points?.length || 1) - 1 ? "dropoff" : "point",
        })
      );
      setMapPoints(mapped);
      setPolyline(payload.polyline);
      setDistanceKm(payload.distanceKm || null);
      setDurationMin(payload.durationMin || null);
      setJsApiKey(payload.jsApiKey || "");
      setLoaded(true);
    } catch {
      setError("Не удалось построить маршрут");
    } finally {
      setLoading(false);
    }
  }

  const pointsKey = points.map((p) => `${p.pointType}|${p.city}|${p.address}`).join(";");

  useEffect(() => {
    if (!open) return;
    void loadRoute();
    // loadRoute замыкается на актуальные точки
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointsKey, open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !loaded) await loadRoute();
  }

  return (
    <div className="rounded-xl border border-border bg-surface">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1">
        <button type="button" onClick={toggle} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <MapIcon size={14} className="shrink-0 text-brand" />
          <span className="truncate text-xs">
            <span className="font-medium">Маршрут:</span> {summary.route}
            <span className="text-muted-foreground">
              {" "}
              · {summary.count} точ.
              {summary.planned ? ` · план ${Number(summary.planned).toLocaleString("ru-RU")} км` : ""}
              {summary.actual ? ` · факт ${Number(summary.actual).toLocaleString("ru-RU")} км` : ""}
              {!summary.planned && summary.km ? ` · ${summary.km} км` : ""} {summary.dur ? `· ${summary.dur}` : ""}
            </span>
          </span>
        </button>
        <div className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <DieselBrandIcon className="h-3.5 w-3.5" /> ДТ <strong className="text-foreground">{money(fuelCost)}</strong>
          </span>
          <span className="inline-flex items-center gap-1">
            <AvtodorBrandIcon className="h-3.5 w-3.5" /> Автодор <strong className="text-foreground">{money(avtodorCost)}</strong>
          </span>
          <span className="inline-flex items-center gap-1">
            <PlatonBrandIcon className="h-3.5 w-3.5" /> Платон <strong className="text-foreground">{money(platonCost)}</strong>
          </span>
          <span>
            Пробег план <strong className="text-foreground">{kmLabel(planKm)}</strong>
          </span>
          <span>
            Пробег факт <strong className="text-foreground">{kmLabel(actualKm)}</strong>
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <a href={yandexUrl} target="_blank" rel="noreferrer" className="text-[11px] text-brand hover:underline">
            Карта
          </a>
          <Button type="button" size="sm" variant="secondary" className="!px-2 !py-1 text-[11px]" onClick={toggle}>
            {open ? "Скрыть" : "Карта"}
            <ChevronDown size={12} className={`ml-0.5 transition ${open ? "rotate-180" : ""}`} />
          </Button>
        </div>
      </div>
      {open && (
        <div className="border-t border-border p-2">
          {loading && <p className="py-4 text-center text-sm text-muted-foreground">Строим маршрут…</p>}
          {error && <p className="mb-2 text-sm text-amber-700">{error}</p>}
          {!loading && mapPoints.length > 0 && (
            <RouteMap apiKey={jsApiKey} points={mapPoints} polyline={polyline} height={200} />
          )}
          {!loading && loaded && mapPoints.length === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Недостаточно данных для карты. Выберите город и адрес из подсказок.
            </p>
          )}
          {filledCount >= 2 && (
            <RouteCostCompare
              points={points}
              tripId={tripId}
              orderId={orderId}
              vehicleId={vehicleId}
              departureAt={departureAt}
              onSelect={(sel) => {
                onSelectCosts?.(sel);
                if (sel.distanceKm) setDistanceKm(sel.distanceKm);
                if (sel.durationMin) setDurationMin(sel.durationMin);
                if (sel.polyline && sel.polyline.length > 1) setPolyline(sel.polyline);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
