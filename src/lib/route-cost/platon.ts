import prisma from "@/lib/prisma";
import { decimalToNumber } from "@/lib/utils";
import {
  roundKm,
  roundRub,
  toDateOnly,
  type PlatonCostResult,
  type VehicleCostProfile,
} from "./types";

/** Платон взимается только с ТС разрешённой максимальной массой свыше 12 т. */
export const PLATON_MASS_THRESHOLD_KG = 12_000;

/** Доля федеральных бесплатных км на маршруте «без платных» (нет трека OSM). */
const AVOID_FEDERAL_SHARE = 0.75;

export async function loadPublishedPlatonTariff(departureAt?: Date | string | null) {
  const day = toDateOnly(departureAt);
  const row = await prisma.platonTariff.findFirst({
    where: {
      status: "PUBLISHED",
      validFrom: { lte: day },
      OR: [{ validTo: null }, { validTo: { gte: day } }],
    },
    orderBy: { validFrom: "desc" },
  });
  if (!row) return null;
  return {
    id: row.id,
    ratePerKm: decimalToNumber(row.ratePerKm),
    validFrom: row.validFrom.toISOString().slice(0, 10),
    validTo: row.validTo ? row.validTo.toISOString().slice(0, 10) : null,
    sourceUrl: row.sourceUrl,
  };
}

/**
 * Оценка км федеральных бесплатных дорог (Платон).
 * AVOID_TOLLS: avoidKm * 0.75.
 * FAST: доля без платных ≈ max(0, fastKm − (avoidKm − fastKm)).
 */
export function estimateFederalFreeKm(kind: "FAST" | "AVOID_TOLLS", fastKm: number, avoidKm: number): number {
  const fast = Math.max(0, fastKm);
  const avoid = Math.max(0, avoidKm);
  if (kind === "AVOID_TOLLS") return roundKm(avoid * AVOID_FEDERAL_SHARE);
  const extraWhenAvoiding = Math.max(0, avoid - fast);
  const nonTollShare = Math.max(0, fast - extraWhenAvoiding);
  return roundKm(nonTollShare * AVOID_FEDERAL_SHARE);
}

export function resolvePermittedMaxMassKg(vehicle?: VehicleCostProfile | null): {
  kg: number | null;
  estimated: boolean;
} {
  if (vehicle?.permittedMaxMassKg != null && vehicle.permittedMaxMassKg > 0) {
    return { kg: vehicle.permittedMaxMassKg, estimated: Boolean(vehicle.massEstimated) };
  }
  return { kg: null, estimated: false };
}

export async function estimatePlatonCost(params: {
  kind: "FAST" | "AVOID_TOLLS";
  fastKm: number;
  avoidKm: number;
  vehicle?: VehicleCostProfile | null;
  departureAt?: Date | string | null;
}): Promise<PlatonCostResult> {
  const mass = resolvePermittedMaxMassKg(params.vehicle);

  if (mass.kg != null && mass.kg <= PLATON_MASS_THRESHOLD_KG) {
    return {
      amountRub: null,
      quality: "NOT_APPLICABLE",
      federalFreeKm: 0,
      ratePerKm: null,
      note: `Платон не взимается: РММ ${Math.round(mass.kg)} кг ≤ 12 000 кг`,
    };
  }

  const tariff = await loadPublishedPlatonTariff(params.departureAt);
  const federalFreeKm = estimateFederalFreeKm(params.kind, params.fastKm, params.avoidKm);

  if (!tariff) {
    return {
      amountRub: null,
      quality: "NEEDS_REVIEW",
      federalFreeKm,
      ratePerKm: null,
      note: "Нет опубликованного тарифа Платона на дату выезда — сумму не подставляем",
    };
  }

  const assumedMass = mass.kg == null;
  if (assumedMass) {
    return {
      amountRub: roundRub(federalFreeKm * tariff.ratePerKm),
      quality: "ESTIMATED",
      federalFreeKm,
      ratePerKm: tariff.ratePerKm,
      tariffId: tariff.id,
      tariffValidFrom: tariff.validFrom,
      tariffValidTo: tariff.validTo,
      note: "РММ ТС не указана — Платон посчитан как для фуры > 12 т. Проверьте карточку ТС.",
    };
  }

  return {
    amountRub: roundRub(federalFreeKm * tariff.ratePerKm),
    quality: mass.estimated ? "ESTIMATED" : "ESTIMATED",
    federalFreeKm,
    ratePerKm: tariff.ratePerKm,
    tariffId: tariff.id,
    tariffValidFrom: tariff.validFrom,
    tariffValidTo: tariff.validTo,
    note: mass.estimated
      ? "РММ оценена по грузоподъёмности. Федеральные км — эвристика без трека OSM."
      : "Федеральные бесплатные км оценены эвристикой (без трека OSM).",
  };
}
