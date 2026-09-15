import {
  numOrNull,
  roundRub,
  type FuelCostResult,
  type FuelLeg,
  type FuelLegType,
  type RouteCostPoint,
  type VehicleCostProfile,
} from "./types";

/**
 * Нормы л/100 км, если у ТС нет fuelSettings.
 * Ориентир: седельный тягач + полуприцеп, ДТ, смешанный цикл (оценка, не приказ Минтранса).
 */
export const DEFAULT_FUEL_NORMS = {
  loaded: 32,
  empty: 26,
  deadhead: 28,
} as const;

/** Оценка цены ДТ ₽/л, если не передана и не задана в ТС. quality = ESTIMATED. */
export const DEFAULT_FUEL_PRICE_PER_LITER = 70;

export const FUEL_DEFAULTS_VERSION = "mintrans-like-truck-2026";

const EMPTY_DEPARTURE_TYPES = new Set([
  "empty_pickup",
  "empty_return",
  "unloading",
  "port_drop",
]);

const LOADED_DEPARTURE_TYPES = new Set(["loading", "port_issue"]);

export function fuelLegTypeFromPoint(pointType?: string | null): FuelLegType {
  const t = String(pointType || "").trim();
  if (EMPTY_DEPARTURE_TYPES.has(t)) return "empty";
  if (LOADED_DEPARTURE_TYPES.has(t)) return "loaded";
  if (t === "other" || !t) return "deadhead";
  return "loaded";
}

export function parseVehicleCostProfile(
  fuelSettings: unknown,
  extras?: { id?: string | null; payloadTons?: number | null }
): VehicleCostProfile {
  const obj = fuelSettings && typeof fuelSettings === "object" ? (fuelSettings as Record<string, unknown>) : {};
  const profile: VehicleCostProfile = {
    id: extras?.id ?? null,
    payloadTons: extras?.payloadTons ?? numOrNull(obj.payloadTons),
    permittedMaxMassKg: numOrNull(obj.permittedMaxMassKg),
    heightM: numOrNull(obj.heightM),
    axleCount: numOrNull(obj.axleCount),
    fuelNormLoaded: numOrNull(obj.fuelNormLoaded),
    fuelNormEmpty: numOrNull(obj.fuelNormEmpty),
    fuelNormDeadhead: numOrNull(obj.fuelNormDeadhead),
    fuelPricePerLiter: numOrNull(obj.fuelPricePerLiter),
    massEstimated: false,
  };

  if (Array.isArray(obj.norms) && profile.fuelNormLoaded == null) {
    const diesel = obj.norms.find((n) => {
      if (!n || typeof n !== "object") return false;
      const row = n as Record<string, unknown>;
      return String(row.fuelType || "diesel") === "diesel";
    }) as Record<string, unknown> | undefined;
    const fromNorm = numOrNull(diesel?.litersPer100km);
    if (fromNorm != null && fromNorm > 0) profile.fuelNormLoaded = fromNorm;
  }

  if (profile.permittedMaxMassKg == null && profile.payloadTons != null && profile.payloadTons > 0) {
    profile.permittedMaxMassKg = Math.round(profile.payloadTons * 1000 + 14000);
    profile.massEstimated = true;
  }

  return profile;
}

export function resolveNorm(profile: VehicleCostProfile | null | undefined, type: FuelLegType): number {
  const loaded = profile?.fuelNormLoaded;
  const empty = profile?.fuelNormEmpty;
  const deadhead = profile?.fuelNormDeadhead;
  if (type === "loaded") return loaded != null && loaded > 0 ? loaded : DEFAULT_FUEL_NORMS.loaded;
  if (type === "empty") return empty != null && empty > 0 ? empty : DEFAULT_FUEL_NORMS.empty;
  return deadhead != null && deadhead > 0 ? deadhead : DEFAULT_FUEL_NORMS.deadhead;
}

export function inferFuelLegs(points: RouteCostPoint[], perLegKm: number[]): FuelLeg[] {
  const legs: FuelLeg[] = [];
  const n = Math.min(Math.max(0, points.length - 1), perLegKm.length);
  for (let i = 0; i < n; i++) {
    const km = Math.max(0, perLegKm[i] || 0);
    if (km <= 0) continue;
    legs.push({ type: fuelLegTypeFromPoint(points[i]?.pointType), km });
  }
  if (!legs.length && perLegKm.reduce((s, k) => s + k, 0) > 0) {
    legs.push({ type: "loaded", km: perLegKm.reduce((s, k) => s + k, 0) });
  }
  return legs;
}

export function computeFuelCost(params: {
  legs: FuelLeg[];
  vehicle?: VehicleCostProfile | null;
  fuelPrice?: number | null;
}): FuelCostResult {
  const priceFromVehicle = params.vehicle?.fuelPricePerLiter;
  const price =
    params.fuelPrice != null && params.fuelPrice > 0
      ? params.fuelPrice
      : priceFromVehicle != null && priceFromVehicle > 0
        ? priceFromVehicle
        : DEFAULT_FUEL_PRICE_PER_LITER;
  const priceIsDefault = !(params.fuelPrice != null && params.fuelPrice > 0) && !(priceFromVehicle != null && priceFromVehicle > 0);

  const totalKm = params.legs.reduce((s, l) => s + l.km, 0);
  if (totalKm <= 0) {
    return {
      amountRub: null,
      liters: null,
      pricePerLiter: price,
      normLPer100: null,
      quality: "NEEDS_REVIEW",
      note: "Нет пробега для расчёта ГСМ",
      legs: [],
    };
  }

  const detailed = params.legs.map((leg) => {
    const norm = resolveNorm(params.vehicle, leg.type);
    const liters = (leg.km * norm) / 100;
    return { ...leg, liters, amountRub: liters * price, norm };
  });

  const liters = detailed.reduce((s, l) => s + l.liters, 0);
  const amountRub = roundRub(detailed.reduce((s, l) => s + l.amountRub, 0));
  const weightedNorm = detailed.reduce((s, l) => s + l.norm * l.km, 0) / totalKm;

  const usedDefaultNorm = params.legs.some((leg) => {
    if (leg.type === "loaded") return !(params.vehicle?.fuelNormLoaded != null && params.vehicle.fuelNormLoaded > 0);
    if (leg.type === "empty") return !(params.vehicle?.fuelNormEmpty != null && params.vehicle.fuelNormEmpty > 0);
    return !(params.vehicle?.fuelNormDeadhead != null && params.vehicle.fuelNormDeadhead > 0);
  });

  return {
    amountRub,
    liters: Math.round(liters * 10) / 10,
    pricePerLiter: price,
    normLPer100: Math.round(weightedNorm * 10) / 10,
    quality: "ESTIMATED",
    note: [
      usedDefaultNorm ? "Норма расхода по умолчанию (нет fuelSettings ТС)" : null,
      priceIsDefault ? `Цена ДТ ${DEFAULT_FUEL_PRICE_PER_LITER} ₽/л — оценка` : null,
    ]
      .filter(Boolean)
      .join(". ") || undefined,
    legs: detailed.map(({ type, km, liters: l, amountRub: a }) => ({
      type,
      km,
      liters: Math.round(l * 10) / 10,
      amountRub: roundRub(a),
    })),
  };
}
