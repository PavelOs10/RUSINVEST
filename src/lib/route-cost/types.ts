/** Качество цифры: 0 не подставляем, если сумма неизвестна. */
export type CostQuality = "CONFIRMED" | "ESTIMATED" | "NEEDS_REVIEW" | "NOT_APPLICABLE";

export type RouteAlternativeKind = "FAST" | "AVOID_TOLLS";

export type FuelLegType = "empty" | "loaded" | "deadhead";

export type RouteCostPoint = {
  city?: string;
  address?: string;
  label?: string;
  pointType?: string;
  lat?: number;
  lng?: number;
};

/** Профиль ТС для ГСМ / Платона / Автодора (из fuelSettings JSON и карточки). */
export type VehicleCostProfile = {
  id?: string | null;
  permittedMaxMassKg?: number | null;
  heightM?: number | null;
  axleCount?: number | null;
  fuelNormLoaded?: number | null;
  fuelNormEmpty?: number | null;
  fuelNormDeadhead?: number | null;
  fuelPricePerLiter?: number | null;
  payloadTons?: number | null;
  massEstimated?: boolean;
};

export type CostLine = {
  amountRub: number | null;
  quality: CostQuality;
  note?: string;
};

export type FuelLeg = {
  type: FuelLegType;
  km: number;
};

export type FuelCostResult = CostLine & {
  liters: number | null;
  pricePerLiter: number | null;
  normLPer100: number | null;
  legs: Array<FuelLeg & { liters: number; amountRub: number }>;
};

export type PlatonCostResult = CostLine & {
  federalFreeKm: number | null;
  ratePerKm: number | null;
  tariffId?: string | null;
  tariffValidFrom?: string | null;
  tariffValidTo?: string | null;
};

export type AvtodorSegment = {
  roadRef: string;
  roadName?: string;
  entryCode: string;
  exitCode: string;
  priceRub: number | null;
  quality: CostQuality;
  source: "db" | "catalog" | "none";
};

export type AvtodorCostResult = CostLine & {
  roadRef?: string | null;
  roadName?: string | null;
  segments: AvtodorSegment[];
};

export type RouteAlternative = {
  kind: RouteAlternativeKind;
  avoidTolls: boolean;
  distanceKm: number;
  durationMin: number;
  fuel: FuelCostResult;
  platon: PlatonCostResult;
  avtodor: AvtodorCostResult;
  polyline?: [number, number][];
  plannedCostRub: number | null;
};

export type RouteCostDataVersions = {
  router: string;
  routerMode: "truck";
  platonTariffId?: string | null;
  platonRatePerKm?: number | null;
  platonValidFrom?: string | null;
  avtodorCatalog: string;
  fuelDefaults: string;
};

export type RouteCostResult = {
  alternatives: {
    FAST: RouteAlternative;
    AVOID_TOLLS: RouteAlternative;
  };
  selected: RouteAlternativeKind;
  warnings: string[];
  data_versions: RouteCostDataVersions;
};

export type RouteCostSelection = {
  kind: RouteAlternativeKind;
  avoidTolls: boolean;
  distanceKm: number;
  durationMin: number;
  fuelCost: number | null;
  platonCost: number | null;
    avtodorCost: number | null;
  plannedCost: number | null;
  fuelQuality: CostQuality;
  platonQuality: CostQuality;
  avtodorQuality: CostQuality;
  polyline?: [number, number][];
};

export type CalculateRouteCostsInput = {
  points: RouteCostPoint[];
  vehicle?: VehicleCostProfile | null;
  departureAt?: Date | string | null;
  fuelPrice?: number | null;
  avoidSelected?: boolean;
};

export const COST_QUALITY_LABELS: Record<CostQuality, string> = {
  CONFIRMED: "подтверждено",
  ESTIMATED: "оценка",
  NEEDS_REVIEW: "нужна проверка",
  NOT_APPLICABLE: "не применяется",
};

export function roundRub(n: number) {
  return Math.round(n * 100) / 100;
}

export function roundKm(n: number) {
  return Math.round(n * 10) / 10;
}

export function sumPlannedCost(lines: Array<{ amountRub: number | null }>): number | null {
  const known = lines.map((l) => l.amountRub).filter((v): v is number => v != null && Number.isFinite(v));
  if (!known.length) return null;
  return roundRub(known.reduce((a, b) => a + b, 0));
}

export function alternativeToSelection(alt: RouteAlternative): RouteCostSelection {
  return {
    kind: alt.kind,
    avoidTolls: alt.avoidTolls,
    distanceKm: alt.distanceKm,
    durationMin: alt.durationMin,
    fuelCost: alt.fuel.amountRub,
    platonCost: alt.platon.amountRub,
    avtodorCost: alt.avtodor.amountRub,
    plannedCost: alt.plannedCostRub,
    fuelQuality: alt.fuel.quality,
    platonQuality: alt.platon.quality,
    avtodorQuality: alt.avtodor.quality,
    polyline: alt.polyline,
  };
}

export function toDateOnly(value?: Date | string | null): Date {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  }
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

export function numOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}
