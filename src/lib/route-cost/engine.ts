import { createHash } from "crypto";
import { geocode, getRoute, type LatLng, type RouteResult } from "@/lib/yandex";
import { estimateCoordsDistanceKm, lookupCityCoords } from "@/lib/distances";
import { AVTODOR_CATALOG_VERSION, estimateAvtodorCost } from "./avtodor";
import { computeFuelCost, FUEL_DEFAULTS_VERSION, inferFuelLegs, parseVehicleCostProfile } from "./fuel";
import { estimatePlatonCost } from "./platon";
import { ensureRouteCostTariffsSeeded } from "./seed-tolls";
import {
  alternativeToSelection,
  roundKm,
  sumPlannedCost,
  type RouteAlternative,
  type RouteAlternativeKind,
  type RouteCostPoint,
  type RouteCostResult,
  type VehicleCostProfile,
} from "./types";

/** Абстракция роутера: позже можно подменить на Valhalla, не меняя расчёт затрат. */
export type RouteProvider = {
  name: string;
  geocode(query: string): Promise<{ lat: number; lng: number; label: string } | null>;
  getRoute(
    from: LatLng,
    to: LatLng,
    opts: { mode?: "truck" | "driving"; avoidTolls?: boolean }
  ): Promise<Pick<RouteResult, "distanceKm" | "durationMin" | "polyline" | "hasTolls" | "source"> | null>;
};

export const yandexRouteProvider: RouteProvider = {
  name: "yandex-router",
  geocode,
  getRoute,
};

function geocodeQuery(point: RouteCostPoint) {
  return [point.city, point.address].filter(Boolean).join(", ") || String(point.label || "").trim();
}

async function geocodePoints(points: RouteCostPoint[], provider: RouteProvider) {
  const out: Array<RouteCostPoint & { lat: number; lng: number }> = [];
  for (const p of points) {
    if (p.lat != null && p.lng != null && Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
      out.push({ ...p, lat: p.lat, lng: p.lng });
      continue;
    }
    const raw = geocodeQuery(p);
    if (raw.length < 2) continue;
    const queries = [raw, /россия/i.test(raw) ? "" : `${raw}, Россия`, raw.split(",")[0]?.trim() || ""].filter(
      (q, idx, arr) => q.length > 1 && arr.indexOf(q) === idx
    );
    let g: { lat: number; lng: number; label: string } | null = null;
    for (const q of queries) {
      g = await provider.geocode(q);
      if (g) break;
    }
    if (!g) {
      const fb = lookupCityCoords(raw);
      if (fb) g = fb;
    }
    if (!g) continue;
    out.push({ ...p, lat: g.lat, lng: g.lng, city: p.city || g.label });
  }
  return out;
}

async function buildPath(
  points: Array<{ lat: number; lng: number }>,
  avoidTolls: boolean,
  provider: RouteProvider
) {
  const polyline: [number, number][] = [];
  const perLegKm: number[] = [];
  let durationMin = 0;
  let fallback = false;
  let hasTolls = false;
  const sources = new Set<string>();
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const route = await provider.getRoute([a.lat, a.lng], [b.lat, b.lng], { mode: "truck", avoidTolls });
    if (route && route.distanceKm > 0) {
      perLegKm.push(route.distanceKm);
      durationMin += route.durationMin;
      polyline.push(...route.polyline);
      if (route.hasTolls) hasTolls = true;
      if (route.source) sources.add(route.source);
    } else {
      const km = estimateCoordsDistanceKm([a.lat, a.lng], [b.lat, b.lng]);
      perLegKm.push(km);
      durationMin += Math.round((km / 70) * 60);
      polyline.push([a.lat, a.lng], [b.lat, b.lng]);
      fallback = true;
    }
  }
  return {
    distanceKm: roundKm(perLegKm.reduce((s, k) => s + k, 0)),
    durationMin: Math.round(durationMin),
    polyline,
    perLegKm,
    fallback,
    hasTolls,
    sources,
  };
}

function emptyAlt(kind: RouteAlternativeKind, avoidTolls: boolean): RouteAlternative {
  const emptyLine = { amountRub: null, quality: "NEEDS_REVIEW" as const, note: "Маршрут не построен" };
  return {
    kind,
    avoidTolls,
    distanceKm: 0,
    durationMin: 0,
    fuel: { ...emptyLine, liters: null, pricePerLiter: null, normLPer100: null, legs: [] },
    platon: { ...emptyLine, federalFreeKm: null, ratePerKm: null },
    avtodor: { ...emptyLine, segments: [] },
    plannedCostRub: null,
    polyline: [],
  };
}

async function buildAlternative(params: {
  kind: RouteAlternativeKind;
  avoidTolls: boolean;
  distanceKm: number;
  durationMin: number;
  perLegKm: number[];
  points: RouteCostPoint[];
  vehicle?: VehicleCostProfile | null;
  fuelPrice?: number | null;
  departureAt: Date;
  fastKm: number;
  avoidKm: number;
  polyline?: [number, number][];
  hasTolls?: boolean;
}): Promise<RouteAlternative> {
  const fuel = computeFuelCost({
    legs: inferFuelLegs(params.points, params.perLegKm),
    vehicle: params.vehicle,
    fuelPrice: params.fuelPrice,
  });
  const [platon, avtodor] = await Promise.all([
    estimatePlatonCost({
      kind: params.kind,
      fastKm: params.fastKm,
      avoidKm: params.avoidKm,
      vehicle: params.vehicle,
      departureAt: params.departureAt,
    }),
    estimateAvtodorCost({
      points: params.points,
      avoidTolls: params.avoidTolls,
      hasTolls: params.hasTolls,
      vehicle: params.vehicle,
      departureAt: params.departureAt,
    }),
  ]);
  return {
    kind: params.kind,
    avoidTolls: params.avoidTolls,
    distanceKm: params.distanceKm,
    durationMin: params.durationMin,
    fuel,
    platon,
    avtodor,
    plannedCostRub: sumPlannedCost([fuel, platon, avtodor]),
    polyline: params.polyline,
  };
}

export function hashRouteRequest(input: {
  points: RouteCostPoint[];
  departureAt: Date | string;
  vehicle?: VehicleCostProfile | null;
  fuelPrice?: number | null;
  vehicleId?: string | null;
}) {
  const day = new Date(input.departureAt);
  return createHash("sha256")
    .update(
      JSON.stringify({
        points: input.points.map((p) => ({
          city: p.city || "",
          address: p.address || "",
          pointType: p.pointType || "",
        })),
        day: Number.isNaN(day.getTime()) ? "" : day.toISOString().slice(0, 10),
        vehicleId: input.vehicleId || input.vehicle?.id || "",
        mass: input.vehicle?.permittedMaxMassKg ?? "",
        fuelPrice: input.fuelPrice ?? "",
      })
    )
    .digest("hex");
}

export { parseVehicleCostProfile, alternativeToSelection };

export async function calculateRouteCosts(
  input: {
    points: RouteCostPoint[];
    vehicle?: VehicleCostProfile | null;
    fuelPrice?: number | null;
    departureAt?: Date | string | null;
    selected?: RouteAlternativeKind;
    avoidSelected?: boolean;
  },
  provider: RouteProvider = yandexRouteProvider
): Promise<RouteCostResult> {
  await ensureRouteCostTariffsSeeded();
  const departureAt = input.departureAt ? new Date(input.departureAt) : new Date();
  const vehicle = input.vehicle || {};
  const selected: RouteAlternativeKind =
    input.selected || (input.avoidSelected ? "AVOID_TOLLS" : "FAST");

  const geo = await geocodePoints(input.points, provider);
  if (geo.length < 2) {
    return {
      alternatives: {
        FAST: emptyAlt("FAST", false),
        AVOID_TOLLS: emptyAlt("AVOID_TOLLS", true),
      },
      selected,
      warnings: ["Для расчёта нужны минимум две точки с подтверждённым адресом"],
      data_versions: {
        router: provider.name,
        routerMode: "truck",
        avtodorCatalog: AVTODOR_CATALOG_VERSION,
        fuelDefaults: FUEL_DEFAULTS_VERSION,
      },
    };
  }

  const [fastPath, avoidPath] = await Promise.all([
    buildPath(geo, false, provider),
    buildPath(geo, true, provider),
  ]);

  const extras: string[] = [];
  if (fastPath.fallback || avoidPath.fallback) {
    extras.push("Часть плеч построена прямой оценкой — роутер не ответил");
  }
  const sources = new Set([...fastPath.sources, ...avoidPath.sources]);
  const routerName =
    fastPath.fallback && avoidPath.fallback
      ? "estimate"
      : sources.has("yandex") && !sources.has("osm")
        ? "yandex-router"
        : sources.has("osm") && !sources.has("yandex")
          ? "osm-valhalla"
          : "yandex-or-osm-valhalla";

  const [fast, avoid] = await Promise.all([
    buildAlternative({
      kind: "FAST",
      avoidTolls: false,
      distanceKm: fastPath.distanceKm,
      durationMin: fastPath.durationMin,
      perLegKm: fastPath.perLegKm,
      points: geo,
      vehicle,
      fuelPrice: input.fuelPrice,
      departureAt,
      fastKm: fastPath.distanceKm,
      avoidKm: avoidPath.distanceKm,
      polyline: fastPath.polyline,
      hasTolls: fastPath.hasTolls,
    }),
    buildAlternative({
      kind: "AVOID_TOLLS",
      avoidTolls: true,
      distanceKm: avoidPath.distanceKm,
      durationMin: avoidPath.durationMin,
      perLegKm: avoidPath.perLegKm,
      points: geo,
      vehicle,
      fuelPrice: input.fuelPrice,
      departureAt,
      fastKm: fastPath.distanceKm,
      avoidKm: avoidPath.distanceKm,
      polyline: avoidPath.polyline,
      hasTolls: avoidPath.hasTolls,
    }),
  ]);

  const warnings = [
    ...extras,
    fast.fuel.note,
    fast.platon.note,
    fast.avtodor.note,
    avoid.platon.note,
    avoid.avtodor.note,
  ].filter((n): n is string => Boolean(n));

  return {
    alternatives: { FAST: fast, AVOID_TOLLS: avoid },
    selected,
    warnings: [...new Set(warnings)],
    data_versions: {
      router: routerName,
      routerMode: "truck",
      platonTariffId: fast.platon.tariffId,
      platonRatePerKm: fast.platon.ratePerKm,
      platonValidFrom: fast.platon.tariffValidFrom,
      avtodorCatalog: AVTODOR_CATALOG_VERSION,
      fuelDefaults: FUEL_DEFAULTS_VERSION,
    },
  };
}

/** Оценка по известному пробегу без повторного вызова Яндекса (экономика заявки). */
export async function calculateCostsFromDistance(input: {
  points: RouteCostPoint[];
  fastKm: number;
  avoidKm?: number;
  durationMin?: number | null;
  vehicle?: VehicleCostProfile | null;
  fuelPrice?: number | null;
  departureAt?: Date | string | null;
  avoidSelected?: boolean;
}): Promise<RouteCostResult> {
  await ensureRouteCostTariffsSeeded();
  const departureAt = input.departureAt ? new Date(input.departureAt) : new Date();
  const fastKm = Math.max(0, input.fastKm);
  const avoidKm = Math.max(fastKm, input.avoidKm ?? roundKm(fastKm * 1.08));
  const nLegs = Math.max(1, input.points.length - 1);
  const durationMin = input.durationMin && input.durationMin > 0 ? input.durationMin : Math.round((fastKm / 70) * 60);

  const [fast, avoid] = await Promise.all([
    buildAlternative({
      kind: "FAST",
      avoidTolls: false,
      distanceKm: fastKm,
      durationMin,
      perLegKm: Array.from({ length: nLegs }, () => fastKm / nLegs),
      points: input.points,
      vehicle: input.vehicle,
      fuelPrice: input.fuelPrice,
      departureAt,
      fastKm,
      avoidKm,
    }),
    buildAlternative({
      kind: "AVOID_TOLLS",
      avoidTolls: true,
      distanceKm: avoidKm,
      durationMin: Math.round((avoidKm / 70) * 60),
      perLegKm: Array.from({ length: nLegs }, () => avoidKm / nLegs),
      points: input.points,
      vehicle: input.vehicle,
      fuelPrice: input.fuelPrice,
      departureAt,
      fastKm,
      avoidKm,
    }),
  ]);

  return {
    alternatives: { FAST: fast, AVOID_TOLLS: avoid },
    selected: input.avoidSelected ? "AVOID_TOLLS" : "FAST",
    warnings: [...new Set(["Пробег задан без повторного построения трека", fast.platon.note, fast.avtodor.note].filter((n): n is string => Boolean(n)))],
    data_versions: {
      router: "distance-input",
      routerMode: "truck",
      platonTariffId: fast.platon.tariffId,
      platonRatePerKm: fast.platon.ratePerKm,
      platonValidFrom: fast.platon.tariffValidFrom,
      avtodorCatalog: AVTODOR_CATALOG_VERSION,
      fuelDefaults: FUEL_DEFAULTS_VERSION,
    },
  };
}
