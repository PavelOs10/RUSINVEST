import { Prisma, type TripStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { decimalToNumber } from "@/lib/utils";
import {
  dieselNormLPer100,
  dutToleranceLiters,
  formatTankCapacities,
  parseFuelSettings,
  totalTankCapacity,
  type VehicleFuelSettings,
} from "@/lib/fuel-options";
import {
  DRAIN_MIN_LITERS,
  DRAIN_PARKING_MIN,
  FUEL_READ_ROLES,
  FUEL_WRITE_ROLES,
  IDLE_L_PER_HOUR,
  MERGE_WINDOW_MS,
  OVERCONSUMPTION_PCT,
  STALE_TELEMATICS_HOURS,
  amountMismatchInfo,
  fuelAlertKindLabel,
  hasAmountMismatch,
  kpiCostAmount,
  statusToValidation,
} from "@/lib/fuel-control-options";
import { geocode, reverseGeocode } from "@/lib/yandex";
import { createFleetProblem } from "@/lib/fleet-problem-service";
import { inferOdometerSource, writeVehicleOdometer, type OdometerSource } from "@/lib/vehicle-odometer";

export { FUEL_READ_ROLES, FUEL_WRITE_ROLES };

const ACTIVE_TRIP_STATUSES: TripStatus[] = [
  "assigned",
  "accepted",
  "en_route",
  "at_pickup",
  "loaded",
  "at_dropoff",
  "unloaded",
];

const vehicleSelect = {
  id: true,
  truckNumber: true,
  displayName: true,
  make: true,
  model: true,
  makeModel: true,
  odometerKm: true,
  odometerSource: true,
  odometerUpdatedAt: true,
  gpsEnabled: true,
  fuelSettings: true,
  driverId: true,
  driver: { select: { id: true, fullName: true } },
} as const;

export const operationInclude = {
  vehicle: { select: { id: true, truckNumber: true, displayName: true, make: true, model: true, makeModel: true } },
  driver: { select: { id: true, fullName: true } },
  trip: { select: { id: true, startCity: true, endCity: true, status: true, order: { select: { orderNumber: true } } } },
  files: { orderBy: { createdAt: "asc" as const } },
  audits: { orderBy: { createdAt: "desc" as const }, take: 40 },
  problem: { select: { id: true, number: true, title: true, status: true } },
} satisfies Prisma.FuelRefuelInclude;

type FlagMap = {
  impossible_volume?: boolean;
  card_dut_mismatch?: boolean;
  possible_drain?: boolean;
  overconsumption?: boolean;
  odometer_gap?: boolean;
  telematics_stale?: boolean;
  detected_refuel?: boolean;
  amount_mismatch?: boolean;
  markedForDeletion?: boolean;
  note?: string;
};

function markedWhere(marked: boolean): Prisma.FuelRefuelWhereInput {
  // Не фильтровать через flags JSON: `NOT (flags->>'markedForDeletion' = 'true')`
  // даёт NULL на пустом JSON и отсекает все операции.
  return marked ? { markedForDeletion: true } : { markedForDeletion: { not: true } };
}

function isMarkedForDeletion(row: { markedForDeletion?: boolean | null; flags?: unknown }) {
  if (typeof row.markedForDeletion === "boolean") return row.markedForDeletion;
  return flagsOf(row.flags).markedForDeletion === true;
}

function asNum(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function asDate(v: unknown): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function rub(n: number) {
  return n.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
}

function money(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return null;
  return new Prisma.Decimal(round2(n));
}

function settingsOf(raw: unknown): VehicleFuelSettings {
  return parseFuelSettings(raw);
}

function flagsOf(raw: unknown): FlagMap {
  if (!raw || typeof raw !== "object") return {};
  return raw as FlagMap;
}

export type FuelOpInput = {
  vehicleId: string;
  driverId?: string | null;
  tripId?: string | null;
  kind?: string | null;
  source?: string | null;
  status?: string | null;
  fuelType?: string | null;
  stationName?: string | null;
  providerName?: string | null;
  transactionId?: string | null;
  volumeLiters: number | string;
  pricePerLiter?: number | string | null;
  totalAmount?: number | string | null;
  odometerKm?: number | string | null;
  odometerSource?: string | null;
  ignoreOdometer?: boolean;
  fuelLevelBefore?: number | string | null;
  fuelLevelAfter?: number | string | null;
  fuelLevelSource?: string | null;
  dutDeltaLiters?: number | string | null;
  geoLat?: number | string | null;
  geoLng?: number | string | null;
  geoAddress?: string | null;
  ignitionOn?: boolean | null;
  parkingDurationMin?: number | string | null;
  comment?: string | null;
  refueledAt?: string | Date | null;
  financedFromTrip?: boolean;
  tripMoneyPaymentId?: string | null;
  skipMerge?: boolean;
};

type EvalContext = {
  vehicle: {
    id: string;
    odometerKm: number | null;
    odometerSource: string | null;
    odometerUpdatedAt: Date | null;
    gpsEnabled: boolean;
    fuelSettings: unknown;
    driverId: string | null;
  };
  previous: {
    odometerKm: number | null;
    volumeLiters: number;
    refueledAt: Date;
  } | null;
  telematics: {
    lastDutAt: Date | null;
    lastGlonassAt: Date | null;
    lastLevelLiters: number | null;
    lastLevelSource: string | null;
    calculatedLevelLiters: number | null;
  } | null;
};

function evaluateOperation(input: FuelOpInput, ctx: EvalContext) {
  const settings = settingsOf(ctx.vehicle.fuelSettings);
  const volume = asNum(input.volumeLiters) || 0;
  const levelBefore = asNum(input.fuelLevelBefore) ?? ctx.telematics?.lastLevelLiters ?? ctx.telematics?.calculatedLevelLiters;
  const dutDelta = asNum(input.dutDeltaLiters);
  const levelAfter =
    asNum(input.fuelLevelAfter) ??
    (levelBefore != null && dutDelta != null ? levelBefore + dutDelta : levelBefore != null ? levelBefore + volume : null);
  const capacity = totalTankCapacity(settings);
  const flags: FlagMap = {};
  let status = input.status || "confirmed";
  let fuelLevelSource = input.fuelLevelSource || ctx.telematics?.lastLevelSource || (levelBefore != null ? "dut" : "calculated");

  if (capacity != null && volume > 0) {
    const free = levelBefore != null ? Math.max(0, capacity - levelBefore) : capacity;
    if (volume > free + 1) {
      flags.impossible_volume = true;
      flags.note = `Объём ${round1(volume)} л не помещается в свободный объём баков (${round1(free)} л из ${round1(capacity)} л).`;
      if (status === "confirmed") status = "needs_review";
    }
  }

  if (dutDelta != null && volume > 0 && input.kind !== "drain_suspect" && input.kind !== "idle") {
    const gap = round1(volume - dutDelta);
    const tol = dutToleranceLiters(settings, volume);
    if (Math.abs(gap) > tol) {
      flags.card_dut_mismatch = true;
      flags.note = [flags.note, `Расхождение ${Math.abs(gap)} л. Куплено ${round1(volume)} л, уровень вырос на ${round1(dutDelta)} л. Требует проверки.`]
        .filter(Boolean)
        .join(" ");
      if (status === "confirmed") status = "needs_review";
    }
  }

  const odometer = asNum(input.odometerKm);
  let mileageDelta: number | null = null;
  let consumption: number | null = null;
  if (!input.ignoreOdometer && odometer != null && ctx.previous?.odometerKm != null) {
    mileageDelta = round1(Math.max(0, odometer - ctx.previous.odometerKm));
    if (mileageDelta >= 20 && volume > 0) {
      consumption = round1((volume / mileageDelta) * 100);
      const norm = dieselNormLPer100(settings);
      if (norm != null && consumption > norm * (1 + OVERCONSUMPTION_PCT / 100)) {
        flags.overconsumption = true;
        const pct = round1(((consumption - norm) / norm) * 100);
        flags.note = [flags.note, `Норма ${norm}; факт ${consumption}; отклонение +${pct}%.`].filter(Boolean).join(" ");
        if (status === "confirmed") status = "needs_review";
      }
    }
  } else if (!input.ignoreOdometer && odometer != null && ctx.vehicle.odometerKm != null) {
    const delta = odometer - ctx.vehicle.odometerKm;
    if (delta < -50) {
      flags.odometer_gap = true;
      if (status === "confirmed") status = "needs_review";
    } else if (delta >= 0) {
      mileageDelta = round1(delta);
      if (mileageDelta >= 20 && volume > 0) consumption = round1((volume / mileageDelta) * 100);
    }
  }

  const staleHours = STALE_TELEMATICS_HOURS;
  const lastDut = ctx.telematics?.lastDutAt;
  if (ctx.vehicle.gpsEnabled && lastDut && Date.now() - lastDut.getTime() > staleHours * 3600_000) {
    flags.telematics_stale = true;
  }

  if (input.kind === "detected_refuel") {
    flags.detected_refuel = true;
    if (status === "confirmed") status = "needs_review";
  }
  if (input.kind === "drain_suspect") {
    flags.possible_drain = true;
    status = status === "confirmed" ? "needs_review" : status;
  }

  const price = asNum(input.pricePerLiter);
  const amountIn = asNum(input.totalAmount);
  let pricePerLiter = price;
  let totalAmount = amountIn;
  let expectedAmount: number | null = null;
  if (volume > 0 && pricePerLiter != null && totalAmount == null) totalAmount = round2(volume * pricePerLiter);
  else if (volume > 0 && totalAmount != null && pricePerLiter == null) pricePerLiter = round2(totalAmount / volume);
  else if (volume > 0 && pricePerLiter != null && totalAmount != null) {
    const mismatch = amountMismatchInfo(volume, pricePerLiter, totalAmount);
    expectedAmount = mismatch.expected;
    if (mismatch.mismatch) {
      flags.amount_mismatch = true;
      flags.note = [
        flags.note,
        `${rub(round1(volume))} л × ${rub(pricePerLiter)} ₽ = ${rub(expectedAmount ?? 0)} ₽, в операции указано ${rub(totalAmount)} ₽.`,
      ]
        .filter(Boolean)
        .join(" ");
      // Сумма не сходится — нельзя оставлять «Подтверждена».
      if (status === "confirmed" || status === "error") status = "needs_review";
    }
  }

  return {
    expectedAmount,
    volume,
    flags,
    status,
    fuelLevelSource,
    levelBefore,
    levelAfter,
    dutDelta,
    mileageDelta,
    consumption,
    pricePerLiter,
    totalAmount,
    odometer,
    capacity,
    settings,
  };
}

async function loadEvalContext(companyId: string, vehicleId: string, before: Date, excludeId?: string): Promise<EvalContext> {
  const [vehicle, previous, telematics] = await Promise.all([
    prisma.vehicle.findFirst({ where: { id: vehicleId, companyId }, select: vehicleSelect }),
    prisma.fuelRefuel.findFirst({
      where: {
        companyId,
        vehicleId,
        kind: { in: ["refuel", "detected_refuel"] },
        status: { not: "cancelled" },
        refueledAt: { lt: before },
        ignoreOdometer: false,
        odometerKm: { not: null },
        AND: [markedWhere(false)],
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      orderBy: { refueledAt: "desc" },
      select: { odometerKm: true, volumeLiters: true, refueledAt: true },
    }),
    prisma.fuelTelematicsState.findUnique({ where: { vehicleId } }),
  ]);
  if (!vehicle) throw new Error("ТС не найдено");
  return { vehicle, previous, telematics };
}

/** Если у операции есть АЗС, но нет координат — тянем их из Яндекс.Геокодера. */
async function resolveStationGeo(input: {
  stationName?: string | null;
  providerName?: string | null;
  geoLat?: number | string | null;
  geoLng?: number | string | null;
  geoAddress?: string | null;
}) {
  const lat = asNum(input.geoLat);
  const lng = asNum(input.geoLng);
  const address = input.geoAddress?.trim() || null;
  if (lat != null && lng != null) {
    if (address) return { lat, lng, address };
    const rev = await reverseGeocode(lat, lng).catch(() => null);
    return { lat, lng, address: rev?.label || null };
  }
  const query = address || input.stationName?.trim() || input.providerName?.trim() || "";
  if (!query) return { lat: null, lng: null, address };
  const point = await geocode(query).catch(() => null);
  if (!point) return { lat: null, lng: null, address };
  return { lat: point.lat, lng: point.lng, address: address || point.label };
}

async function resolveDriverAndTrip(input: FuelOpInput, companyId: string, at: Date) {
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: input.vehicleId, companyId },
    select: { driverId: true, driver: { select: { id: true } } },
  });
  const driverId = input.driverId || vehicle?.driverId || null;
  if (input.tripId) {
    const trip = await prisma.trip.findFirst({
      where: { id: input.tripId, carrierCompanyId: companyId },
      select: { id: true },
    });
    if (!trip) throw new Error("Рейс не найден");
    return { driverId, tripId: trip.id };
  }
  const trips = await prisma.trip.findMany({
    where: {
      carrierCompanyId: companyId,
      assignedVehicleId: input.vehicleId,
      status: { in: ACTIVE_TRIP_STATUSES },
      OR: [
        { actualDepartureAt: { lte: at }, actualArrivalAt: null },
        { actualDepartureAt: { lte: at }, actualArrivalAt: { gte: at } },
        { actualDepartureAt: null, plannedDepartureAt: { lte: at }, status: { in: ACTIVE_TRIP_STATUSES } },
        { actualDepartureAt: null, plannedDepartureAt: null, status: { in: ACTIVE_TRIP_STATUSES } },
      ],
    },
    select: { id: true },
    take: 3,
  });
  const tripId = trips.length === 1 ? trips[0].id : null;
  return { driverId, tripId };
}

async function findMergeCandidate(companyId: string, input: FuelOpInput, at: Date) {
  if (input.skipMerge) return null;
  const from = new Date(at.getTime() - MERGE_WINDOW_MS);
  const to = new Date(at.getTime() + MERGE_WINDOW_MS);
  const volume = asNum(input.volumeLiters);
  const source = input.source || "manual";
  const existing = await prisma.fuelRefuel.findMany({
    where: {
      companyId,
      vehicleId: input.vehicleId,
      status: { not: "cancelled" },
      refueledAt: { gte: from, lte: to },
    },
    orderBy: { refueledAt: "desc" },
    take: 8,
  });
  return (
    existing.find((op) => {
      if (input.transactionId && op.transactionId && op.transactionId === input.transactionId) return true;
      if (volume == null || op.volumeLiters <= 0) return false;
      const similarVolume = Math.abs(op.volumeLiters - volume) / Math.max(op.volumeLiters, volume) <= 0.2;
      const complementary =
        (source === "fuel_card" && (op.source === "glonass_dut" || op.kind === "detected_refuel")) ||
        (source === "glonass_dut" && op.source === "fuel_card") ||
        (source === "rusinvest_finance" && op.source === "glonass_dut") ||
        (op.source === "rusinvest_finance" && source === "glonass_dut");
      return similarVolume && complementary;
    }) || null
  );
}

async function writeAudit(
  operationId: string,
  actor: { id?: string | null; name: string },
  field: string,
  oldValue: unknown,
  newValue: unknown
) {
  const oldS = oldValue == null ? null : String(oldValue);
  const newS = newValue == null ? null : String(newValue);
  if (oldS === newS) return;
  await prisma.fuelOperationAudit.create({
    data: {
      operationId,
      actorUserId: actor.id || null,
      actorName: actor.name,
      field,
      oldValue: oldS,
      newValue: newS,
    },
  });
}

async function upsertAlert(data: {
  companyId: string;
  vehicleId: string;
  operationId?: string | null;
  kind: string;
  title: string;
  detail?: string | null;
  volumeLiters?: number | null;
  occurredAt: Date;
  geoLat?: number | null;
  geoLng?: number | null;
  geoAddress?: string | null;
  ignitionOn?: boolean | null;
  parkingDurationMin?: number | null;
  payload?: Prisma.InputJsonValue;
}) {
  const recent = await prisma.fuelAlert.findFirst({
    where: {
      companyId: data.companyId,
      vehicleId: data.vehicleId,
      kind: data.kind,
      status: { in: ["open", "reviewing"] },
      occurredAt: { gte: new Date(data.occurredAt.getTime() - 2 * 3600_000) },
    },
  });
  if (recent) {
    return prisma.fuelAlert.update({
      where: { id: recent.id },
      data: {
        operationId: data.operationId ?? recent.operationId,
        title: data.title,
        detail: data.detail ?? recent.detail,
        volumeLiters: data.volumeLiters ?? recent.volumeLiters,
        payload: data.payload ?? undefined,
      },
    });
  }
  return prisma.fuelAlert.create({
    data: {
      companyId: data.companyId,
      vehicleId: data.vehicleId,
      operationId: data.operationId ?? null,
      kind: data.kind,
      title: data.title,
      detail: data.detail ?? null,
      volumeLiters: data.volumeLiters ?? null,
      occurredAt: data.occurredAt,
      geoLat: data.geoLat ?? null,
      geoLng: data.geoLng ?? null,
      geoAddress: data.geoAddress ?? null,
      ignitionOn: data.ignitionOn ?? null,
      parkingDurationMin: data.parkingDurationMin ?? null,
      payload: data.payload ?? undefined,
    },
  });
}

async function alertsFromFlags(companyId: string, vehicleId: string, operationId: string, at: Date, flags: FlagMap, extra?: {
  geoLat?: number | null;
  geoLng?: number | null;
  geoAddress?: string | null;
  ignitionOn?: boolean | null;
  parkingDurationMin?: number | null;
  volume?: number | null;
}) {
  const jobs: Promise<unknown>[] = [];
  if (flags.impossible_volume) {
    jobs.push(
      upsertAlert({
        companyId,
        vehicleId,
        operationId,
        kind: "impossible_volume",
        title: "Невозможный объём заправки",
        detail: flags.note || "Объём не помещается в свободный объём баков.",
        occurredAt: at,
        volumeLiters: extra?.volume,
        ...extra,
      })
    );
  }
  if (flags.card_dut_mismatch) {
    jobs.push(
      upsertAlert({
        companyId,
        vehicleId,
        operationId,
        kind: "card_dut_mismatch",
        title: "Несовпадение карта / ДУТ",
        detail: flags.note || "Купленный объём не совпадает с ростом уровня.",
        occurredAt: at,
        volumeLiters: extra?.volume,
        ...extra,
      })
    );
  }
  if (flags.overconsumption) {
    jobs.push(
      upsertAlert({
        companyId,
        vehicleId,
        operationId,
        kind: "overconsumption",
        title: "Аномальный расход",
        detail: flags.note || "Фактический расход выше нормы. Это не обвинение — проверьте условия рейса.",
        occurredAt: at,
        ...extra,
      })
    );
  }
  if (flags.possible_drain) {
    jobs.push(
      upsertAlert({
        companyId,
        vehicleId,
        operationId,
        kind: "possible_drain",
        title: "Возможный слив",
        detail: flags.note || "Резкое снижение уровня на стоянке. Сигнал на проверку, не обвинение водителя.",
        occurredAt: at,
        volumeLiters: extra?.volume,
        ...extra,
      })
    );
  }
  if (flags.detected_refuel) {
    jobs.push(
      upsertAlert({
        companyId,
        vehicleId,
        operationId,
        kind: "detected_refuel",
        title: "Обнаружена заправка",
        detail: "ДУТ зафиксировал рост уровня без транзакции карты.",
        occurredAt: at,
        volumeLiters: extra?.volume,
        ...extra,
      })
    );
  }
  if (flags.odometer_gap) {
    jobs.push(
      upsertAlert({
        companyId,
        vehicleId,
        operationId,
        kind: "odometer_mismatch",
        title: "Расхождение пробега",
        detail: "Показание одометра сильно отличается от предыдущего.",
        occurredAt: at,
        ...extra,
      })
    );
  }
  if (flags.amount_mismatch) {
    jobs.push(
      upsertAlert({
        companyId,
        vehicleId,
        operationId,
        kind: "amount_mismatch",
        title: "Расхождение суммы",
        detail: flags.note || "Сумма не равна объёму × цену.",
        occurredAt: at,
        volumeLiters: extra?.volume,
        ...extra,
      })
    );
  }
  await Promise.all(jobs);
}

export async function syncTripFuelFinance(tripId: string) {
  const ops = await prisma.fuelRefuel.findMany({
    where: { tripId, status: "confirmed", kind: { in: ["refuel", "detected_refuel"] } },
    select: { volumeLiters: true, pricePerLiter: true, totalAmount: true },
  });
  const fuel = round2(ops.reduce((s, r) => s + moneyOf(r), 0));
  const existing = await prisma.financeRecord.findUnique({ where: { tripId } });
  if (!existing) {
    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
      select: { revenue: true, order: { select: { ratePrice: true } } },
    });
    if (!trip) return;
    const revenue = decimalToNumber(trip.revenue ?? trip.order.ratePrice ?? 0);
    await prisma.financeRecord.create({
      data: {
        tripId,
        revenueAmount: revenue,
        fuelCostEstimate: fuel,
        paymentStatus: "unpaid",
      },
    });
    return;
  }
  await prisma.financeRecord.update({
    where: { tripId },
    data: { fuelCostEstimate: fuel },
  });
}

async function syncVehicleExpense(op: {
  id: string;
  companyId: string;
  vehicleId: string;
  tripId: string | null;
  status: string;
  pricePerLiter?: Prisma.Decimal | number | null;
  totalAmount: Prisma.Decimal | number | null;
  stationName: string | null;
  providerName: string | null;
  volumeLiters: number;
  refueledAt: Date;
  vehicleExpenseId: string | null;
}) {
  const price = op.pricePerLiter != null ? decimalToNumber(op.pricePerLiter) : null;
  const entered = op.totalAmount != null ? decimalToNumber(op.totalAmount) : null;
  const amount = kpiCostAmount({ volumeLiters: op.volumeLiters, pricePerLiter: price, totalAmount: entered });
  const mismatch = hasAmountMismatch(op.volumeLiters, price, entered);
  if (op.status !== "confirmed" || amount <= 0 || mismatch) {
    if (op.vehicleExpenseId) {
      await prisma.vehicleExpense.deleteMany({ where: { id: op.vehicleExpenseId } });
      await prisma.fuelRefuel.update({ where: { id: op.id }, data: { vehicleExpenseId: null, financeSynced: false } });
    }
    return;
  }
  const title = `ГСМ ${round1(op.volumeLiters)} л · ${op.providerName || op.stationName || "заправка"}`;
  if (op.vehicleExpenseId) {
    await prisma.vehicleExpense.updateMany({
      where: { id: op.vehicleExpenseId },
      data: { amount, title, occurredAt: op.refueledAt, tripId: op.tripId },
    });
    await prisma.fuelRefuel.update({ where: { id: op.id }, data: { financeSynced: true } });
    return;
  }
  const expense = await prisma.vehicleExpense.create({
    data: {
      companyId: op.companyId,
      vehicleId: op.vehicleId,
      tripId: op.tripId,
      category: "fuel",
      title,
      amount,
      occurredAt: op.refueledAt,
    },
  });
  await prisma.fuelRefuel.update({
    where: { id: op.id },
    data: { vehicleExpenseId: expense.id, financeSynced: true },
  });
}

async function afterSave(op: {
  id: string;
  companyId: string;
  vehicleId: string;
  tripId: string | null;
  status: string;
  totalAmount: Prisma.Decimal | number | null;
  stationName: string | null;
  providerName: string | null;
  volumeLiters: number;
  refueledAt: Date;
  vehicleExpenseId: string | null;
  odometerKm: number | null;
  odometerSource?: string | null;
  ignoreOdometer: boolean;
  fuelLevelAfter: number | null;
  fuelLevelSource: string | null;
}) {
  await syncVehicleExpense(op);
  if (op.tripId) await syncTripFuelFinance(op.tripId);
  if (op.odometerKm != null && !op.ignoreOdometer && op.status !== "cancelled") {
    const telematics = op.odometerSource === "dut" || op.odometerSource === "can" || op.odometerSource === "glonass";
    const source: OdometerSource = inferOdometerSource(telematics, telematics ? "glonass" : "manual");
    await writeVehicleOdometer({
      vehicleId: op.vehicleId,
      companyId: op.companyId,
      odometerKm: op.odometerKm,
      source,
      at: op.refueledAt,
      onlyIfGreater: true,
    }).catch(() => undefined);
  }
  if (op.fuelLevelAfter != null) {
    const telem = await prisma.fuelTelematicsState.findUnique({ where: { vehicleId: op.vehicleId } });
    await prisma.fuelTelematicsState.upsert({
      where: { vehicleId: op.vehicleId },
      create: {
        vehicleId: op.vehicleId,
        companyId: op.companyId,
        lastLevelLiters: op.fuelLevelSource === "calculated" ? null : op.fuelLevelAfter,
        lastLevelSource: op.fuelLevelSource,
        calculatedLevelLiters: op.fuelLevelAfter,
        lastOdometerKm: op.odometerKm,
      },
      update: {
        lastLevelLiters: op.fuelLevelSource === "calculated" ? telem?.lastLevelLiters ?? null : op.fuelLevelAfter,
        lastLevelSource: op.fuelLevelSource,
        calculatedLevelLiters: op.fuelLevelAfter,
        lastOdometerKm: op.odometerKm ?? telem?.lastOdometerKm,
      },
    });
  }
}

export function serializeOperation(
  r: Prisma.FuelRefuelGetPayload<{ include: typeof operationInclude }> & { pricePerLiter: Prisma.Decimal | null; totalAmount: Prisma.Decimal | null }
) {
  const pricePerLiter = r.pricePerLiter != null ? decimalToNumber(r.pricePerLiter) : null;
  const totalAmount = r.totalAmount != null ? decimalToNumber(r.totalAmount) : null;
  const mismatch = amountMismatchInfo(r.volumeLiters, pricePerLiter, totalAmount);
  const flags: FlagMap = { ...flagsOf(r.flags) };
  if (mismatch.mismatch) flags.amount_mismatch = true;
  let status = r.status;
  if (mismatch.mismatch && (status === "confirmed" || status === "error")) status = "needs_review";
  return {
    id: r.id,
    companyId: r.companyId,
    vehicleId: r.vehicleId,
    driverId: r.driverId,
    tripId: r.tripId,
    kind: r.kind,
    source: r.source,
    status,
    validationStatus: mismatch.mismatch && status !== "confirmed" ? "suspicious" : r.validationStatus,
    fuelType: r.fuelType,
    stationName: r.stationName,
    providerName: r.providerName,
    transactionId: r.transactionId,
    volumeLiters: r.volumeLiters,
    pricePerLiter,
    totalAmount,
    expectedAmount: mismatch.expected,
    odometerKm: r.odometerKm,
    odometerSource: r.odometerSource,
    odometerAt: r.odometerAt,
    ignoreOdometer: r.ignoreOdometer,
    mileageDeltaKm: r.mileageDeltaKm,
    consumptionLPer100km: r.consumptionLPer100km,
    fuelLevelBefore: r.fuelLevelBefore,
    fuelLevelAfter: r.fuelLevelAfter,
    fuelLevelSource: r.fuelLevelSource,
    dutDeltaLiters: r.dutDeltaLiters,
    discrepancyLiters: r.discrepancyLiters,
    geoLat: r.geoLat,
    geoLng: r.geoLng,
    geoAddress: r.geoAddress,
    ignitionOn: r.ignitionOn,
    parkingDurationMin: r.parkingDurationMin,
    idleMinutes: r.idleMinutes,
    idleLitersEstimate: r.idleLitersEstimate,
    comment: r.comment,
    flags,
    markedForDeletion: isMarkedForDeletion(r),
    mergedFromIds: r.mergedFromIds,
    financedFromTrip: r.financedFromTrip,
    tripMoneyPaymentId: r.tripMoneyPaymentId,
    problemId: r.problemId,
    refueledAt: r.refueledAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    vehicle: r.vehicle,
    driver: r.driver,
    trip: r.trip
      ? {
          id: r.trip.id,
          startCity: r.trip.startCity,
          endCity: r.trip.endCity,
          status: r.trip.status,
          orderNumber: r.trip.order?.orderNumber || null,
        }
      : null,
    files: r.files,
    audits: r.audits,
    problem: r.problem,
  };
}

export async function createFuelOperation(session: SessionUser, input: FuelOpInput) {
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: input.vehicleId, companyId: session.companyId },
    select: vehicleSelect,
  });
  if (!vehicle) throw new Error("ТС не найдено");
  const volume = asNum(input.volumeLiters);
  if (volume == null || volume <= 0) throw new Error("Укажите объём");
  const at = asDate(input.refueledAt) || new Date();

  if (input.transactionId) {
    const dup = await prisma.fuelRefuel.findFirst({
      where: { companyId: session.companyId, transactionId: input.transactionId },
    });
    if (dup) throw new Error("Операция с таким номером транзакции уже есть");
  }

  const merge = await findMergeCandidate(session.companyId, input, at);
  if (merge) {
    const ctx = await loadEvalContext(session.companyId, input.vehicleId, at, merge.id);
    const evaled = evaluateOperation({ ...input, volumeLiters: volume, status: "confirmed" }, ctx);
    const mergeGeo = await resolveStationGeo({
      stationName: input.stationName || merge.stationName,
      providerName: input.providerName || merge.providerName,
      geoLat: input.geoLat ?? merge.geoLat,
      geoLng: input.geoLng ?? merge.geoLng,
      geoAddress: input.geoAddress ?? merge.geoAddress,
    });
    const mergedSource =
      merge.source === "fuel_card" || input.source === "fuel_card"
        ? merge.source === "glonass_dut" || input.source === "glonass_dut"
          ? "fuel_card"
          : input.source || merge.source
        : input.source || merge.source;
    const mergedStatus = evaled.flags.amount_mismatch
      ? "needs_review"
      : evaled.flags.card_dut_mismatch || evaled.flags.impossible_volume
        ? "needs_review"
        : "confirmed";
    const updated = await prisma.fuelRefuel.update({
      where: { id: merge.id },
      data: {
        source: mergedSource,
        kind: "refuel",
        status: mergedStatus,
        validationStatus: statusToValidation(mergedStatus),
        volumeLiters: volume || merge.volumeLiters,
        pricePerLiter: money(evaled.pricePerLiter) ?? merge.pricePerLiter,
        totalAmount: money(evaled.totalAmount) ?? merge.totalAmount,
        dutDeltaLiters: evaled.dutDelta ?? merge.dutDeltaLiters,
        discrepancyLiters:
          evaled.dutDelta != null ? round1(volume - evaled.dutDelta) : merge.discrepancyLiters,
        fuelLevelBefore: evaled.levelBefore ?? merge.fuelLevelBefore,
        fuelLevelAfter: evaled.levelAfter ?? merge.fuelLevelAfter,
        fuelLevelSource: evaled.fuelLevelSource,
        transactionId: input.transactionId || merge.transactionId,
        stationName: input.stationName?.trim() || merge.stationName,
        providerName: input.providerName?.trim() || merge.providerName,
        geoLat: mergeGeo.lat,
        geoLng: mergeGeo.lng,
        geoAddress: mergeGeo.address,
        mergedFromIds: Array.from(new Set([...merge.mergedFromIds, merge.id])),
        flags: evaled.flags as Prisma.InputJsonValue,
      },
      include: operationInclude,
    });
    await writeAudit(
      merge.id,
      { id: session.id, name: session.fullName || "Система" },
      "merge",
      merge.source,
      `${mergedSource} + ${input.source || "new"}`
    );
    await afterSave(updated);
    await alertsFromFlags(session.companyId, input.vehicleId, updated.id, at, evaled.flags, {
      geoLat: asNum(input.geoLat),
      geoLng: asNum(input.geoLng),
      geoAddress: input.geoAddress,
      ignitionOn: input.ignitionOn,
      parkingDurationMin: asNum(input.parkingDurationMin),
      volume,
    });
    return serializeOperation(updated);
  }

  const ctx = await loadEvalContext(session.companyId, input.vehicleId, at);
  const evaled = evaluateOperation(input, ctx);
  const source = input.source || "manual";
  if (source === "manual" && evaled.flags.amount_mismatch) {
    throw new Error("Сумма не сходится с объёмом × ценой. Исправьте сумму или цену.");
  }
  const linked = await resolveDriverAndTrip(input, session.companyId, at);
  const geo = await resolveStationGeo(input);
  const odometerSource =
    input.odometerSource ||
    (vehicle.gpsEnabled ? "glonass" : vehicle.odometerSource) ||
    "manual";

  const created = await prisma.fuelRefuel.create({
    data: {
      companyId: session.companyId,
      vehicleId: input.vehicleId,
      driverId: linked.driverId,
      tripId: linked.tripId,
      kind: input.kind || "refuel",
      source,
      status: evaled.status,
      validationStatus: statusToValidation(evaled.status),
      fuelType: input.fuelType?.trim() || "ДТ",
      stationName: input.stationName?.trim() || geo.address || null,
      providerName: input.providerName?.trim() || null,
      transactionId: input.transactionId?.trim() || null,
      volumeLiters: evaled.volume,
      pricePerLiter: money(evaled.pricePerLiter),
      totalAmount: money(evaled.totalAmount),
      odometerKm: evaled.odometer,
      odometerSource: evaled.odometer != null ? odometerSource : null,
      odometerAt: evaled.odometer != null ? vehicle.odometerUpdatedAt || at : null,
      ignoreOdometer: !!input.ignoreOdometer,
      mileageDeltaKm: evaled.mileageDelta,
      consumptionLPer100km: evaled.consumption,
      fuelLevelBefore: evaled.levelBefore,
      fuelLevelAfter: evaled.levelAfter,
      fuelLevelSource: evaled.fuelLevelSource,
      dutDeltaLiters: evaled.dutDelta,
      discrepancyLiters: evaled.dutDelta != null ? round1(evaled.volume - evaled.dutDelta) : null,
      geoLat: geo.lat,
      geoLng: geo.lng,
      geoAddress: geo.address,
      ignitionOn: input.ignitionOn ?? null,
      parkingDurationMin: asNum(input.parkingDurationMin),
      comment: input.comment?.trim() || null,
      flags: evaled.flags as Prisma.InputJsonValue,
      financedFromTrip: !!input.financedFromTrip || input.source === "rusinvest_finance",
      tripMoneyPaymentId: input.tripMoneyPaymentId || null,
      refueledAt: at,
    },
    include: operationInclude,
  });
  await writeAudit(created.id, { id: session.id, name: session.fullName || "Система" }, "create", null, created.status);
  await afterSave(created);
  await alertsFromFlags(session.companyId, input.vehicleId, created.id, at, evaled.flags, {
    geoLat: created.geoLat,
    geoLng: created.geoLng,
    geoAddress: created.geoAddress,
    ignitionOn: created.ignitionOn,
    parkingDurationMin: created.parkingDurationMin,
    volume: created.volumeLiters,
  });
  return serializeOperation(created);
}

const AUDITED_FIELDS = [
  "driverId",
  "tripId",
  "status",
  "volumeLiters",
  "pricePerLiter",
  "totalAmount",
  "odometerKm",
  "stationName",
  "comment",
  "source",
] as const;

export async function updateFuelOperation(session: SessionUser, id: string, input: Partial<FuelOpInput> & { status?: string }) {
  const existing = await prisma.fuelRefuel.findFirst({
    where: { id, companyId: session.companyId },
    include: operationInclude,
  });
  if (!existing) throw new Error("Операция не найдена");
  const at = asDate(input.refueledAt) || existing.refueledAt;
  const existingFlags = flagsOf(existing.flags);
  const existingMismatch = amountMismatchInfo(
    existing.volumeLiters,
    existing.pricePerLiter != null ? decimalToNumber(existing.pricePerLiter) : null,
    existing.totalAmount != null ? decimalToNumber(existing.totalAmount) : null
  ).mismatch;
  // После исправления суммы заново оцениваем флаги, не оставляя ложную «Подтверждена».
  const baseStatus =
    input.status ||
    ((existing.status === "error" || existing.status === "needs_review") &&
    (existingFlags.amount_mismatch || existingMismatch)
      ? "confirmed"
      : existing.status);
  const mergedInput: FuelOpInput = {
    vehicleId: existing.vehicleId,
    driverId: input.driverId !== undefined ? input.driverId : existing.driverId,
    tripId: input.tripId !== undefined ? input.tripId : existing.tripId,
    kind: input.kind || existing.kind,
    source: input.source || existing.source,
    status: baseStatus,
    fuelType: input.fuelType ?? existing.fuelType,
    stationName: input.stationName !== undefined ? input.stationName : existing.stationName,
    providerName: input.providerName !== undefined ? input.providerName : existing.providerName,
    transactionId: input.transactionId !== undefined ? input.transactionId : existing.transactionId,
    volumeLiters: input.volumeLiters ?? existing.volumeLiters,
    pricePerLiter: input.pricePerLiter !== undefined ? input.pricePerLiter : decimalToNumber(existing.pricePerLiter),
    totalAmount: input.totalAmount !== undefined ? input.totalAmount : decimalToNumber(existing.totalAmount),
    odometerKm: input.odometerKm !== undefined ? input.odometerKm : existing.odometerKm,
    odometerSource: input.odometerSource ?? existing.odometerSource,
    ignoreOdometer: input.ignoreOdometer ?? existing.ignoreOdometer,
    fuelLevelBefore: input.fuelLevelBefore !== undefined ? input.fuelLevelBefore : existing.fuelLevelBefore,
    fuelLevelAfter: input.fuelLevelAfter !== undefined ? input.fuelLevelAfter : existing.fuelLevelAfter,
    fuelLevelSource: input.fuelLevelSource ?? existing.fuelLevelSource,
    dutDeltaLiters: input.dutDeltaLiters !== undefined ? input.dutDeltaLiters : existing.dutDeltaLiters,
    geoLat: input.geoLat !== undefined ? input.geoLat : existing.geoLat,
    geoLng: input.geoLng !== undefined ? input.geoLng : existing.geoLng,
    geoAddress: input.geoAddress !== undefined ? input.geoAddress : existing.geoAddress,
    ignitionOn: input.ignitionOn !== undefined ? input.ignitionOn : existing.ignitionOn,
    parkingDurationMin: input.parkingDurationMin !== undefined ? input.parkingDurationMin : existing.parkingDurationMin,
    comment: input.comment !== undefined ? input.comment : existing.comment,
    refueledAt: at,
    skipMerge: true,
  };
  const ctx = await loadEvalContext(session.companyId, existing.vehicleId, at, existing.id);
  const evaled = evaluateOperation(mergedInput, ctx);
  let status = input.status || evaled.status;
  if (evaled.flags.amount_mismatch && (status === "confirmed" || status === "error")) status = "needs_review";
  const stationChanged =
    input.stationName !== undefined && (input.stationName?.trim() || null) !== (existing.stationName || null);
  const geo = await resolveStationGeo({
    ...mergedInput,
    geoLat: stationChanged && input.geoLat === undefined ? null : mergedInput.geoLat,
    geoLng: stationChanged && input.geoLng === undefined ? null : mergedInput.geoLng,
    geoAddress: stationChanged && input.geoAddress === undefined ? null : mergedInput.geoAddress,
  });
  if (existingFlags.markedForDeletion) evaled.flags.markedForDeletion = true;
  const updated = await prisma.fuelRefuel.update({
    where: { id },
    data: {
      driverId: mergedInput.driverId || null,
      tripId: mergedInput.tripId || null,
      kind: mergedInput.kind || existing.kind,
      source: mergedInput.source || existing.source,
      status,
      validationStatus: statusToValidation(status),
      fuelType: mergedInput.fuelType || existing.fuelType,
      stationName: mergedInput.stationName?.trim() || null,
      providerName: mergedInput.providerName?.trim() || null,
      transactionId: mergedInput.transactionId?.trim() || null,
      volumeLiters: evaled.volume,
      pricePerLiter: money(evaled.pricePerLiter),
      totalAmount: money(evaled.totalAmount),
      odometerKm: evaled.odometer,
      ignoreOdometer: !!mergedInput.ignoreOdometer,
      mileageDeltaKm: evaled.mileageDelta,
      consumptionLPer100km: evaled.consumption,
      fuelLevelBefore: evaled.levelBefore,
      fuelLevelAfter: evaled.levelAfter,
      fuelLevelSource: evaled.fuelLevelSource,
      dutDeltaLiters: evaled.dutDelta,
      discrepancyLiters: evaled.dutDelta != null ? round1(evaled.volume - evaled.dutDelta) : null,
      geoLat: geo.lat,
      geoLng: geo.lng,
      geoAddress: geo.address,
      ignitionOn: mergedInput.ignitionOn ?? null,
      parkingDurationMin: asNum(mergedInput.parkingDurationMin),
      comment: mergedInput.comment?.trim() || null,
      flags: evaled.flags as Prisma.InputJsonValue,
      refueledAt: at,
    },
    include: operationInclude,
  });
  const actor = { id: session.id, name: session.fullName || "Пользователь" };
  for (const field of AUDITED_FIELDS) {
    const oldV = (existing as Record<string, unknown>)[field];
    const newV = (updated as Record<string, unknown>)[field];
    const oldS = oldV instanceof Prisma.Decimal ? decimalToNumber(oldV) : oldV;
    const newS = newV instanceof Prisma.Decimal ? decimalToNumber(newV) : newV;
    await writeAudit(id, actor, field, oldS, newS);
  }
  if (!isMarkedForDeletion(updated)) await afterSave(updated);
  if (existing.tripId && existing.tripId !== updated.tripId) await syncTripFuelFinance(existing.tripId);
  return serializeOperation(updated);
}

export async function setOperationMarkedForDeletion(
  session: Pick<SessionUser, "id" | "fullName" | "companyId">,
  id: string,
  marked: boolean
) {
  const existing = await prisma.fuelRefuel.findFirst({
    where: { id, companyId: session.companyId },
    select: { id: true, flags: true, vehicleExpenseId: true, tripId: true },
  });
  if (!existing) throw new Error("Операция не найдена");
  const flags: FlagMap = { ...flagsOf(existing.flags), markedForDeletion: marked };
  if (!marked) delete flags.markedForDeletion;
  const data: Record<string, unknown> = {
    flags: flags as Prisma.InputJsonValue,
    markedForDeletion: marked,
  };
  const updated = await prisma.fuelRefuel.update({
    where: { id },
    data: data as Prisma.FuelRefuelUpdateInput,
    include: operationInclude,
  });
  await writeAudit(
    id,
    { id: session.id, name: session.fullName || "Пользователь" },
    "markedForDeletion",
    !marked,
    marked
  );
  if (marked) {
    if (updated.vehicleExpenseId) {
      await prisma.vehicleExpense.deleteMany({ where: { id: updated.vehicleExpenseId } });
      await prisma.fuelRefuel.update({ where: { id }, data: { vehicleExpenseId: null, financeSynced: false } });
    }
  } else {
    await afterSave(updated);
  }
  if (updated.tripId) await syncTripFuelFinance(updated.tripId);
  return serializeOperation(updated);
}

export async function getFuelOperation(session: SessionUser, id: string) {
  const row = await prisma.fuelRefuel.findFirst({
    where: { id, companyId: session.companyId },
    include: operationInclude,
  });
  if (!row) return null;
  return serializeOperation(row);
}

export type FuelListFilters = {
  from?: string | null;
  to?: string | null;
  vehicleId?: string | null;
  driverId?: string | null;
  station?: string | null;
  fuelType?: string | null;
  tripId?: string | null;
  source?: string | null;
  status?: string | null;
  deviation?: string | null;
  marked?: string | null;
  q?: string | null;
  page?: number;
  pageSize?: number;
  attention?: boolean;
  contextVehicleId?: string | null;
};

function periodWhere(from?: string | null, to?: string | null): { gte?: Date; lte?: Date } | undefined {
  if (!from && !to) return undefined;
  const range: { gte?: Date; lte?: Date } = {};
  if (from) range.gte = from.length === 10 ? new Date(`${from}T00:00:00+03:00`) : new Date(from);
  if (to) range.lte = to.length === 10 ? new Date(`${to}T23:59:59.999+03:00`) : new Date(to);
  return range;
}

function buildWhere(companyId: string, f: FuelListFilters): Prisma.FuelRefuelWhereInput {
  const where: Prisma.FuelRefuelWhereInput = { companyId };
  const range = periodWhere(f.from, f.to);
  if (range) where.refueledAt = range;
  if (f.vehicleId) where.vehicleId = f.vehicleId;
  if (f.driverId) where.driverId = f.driverId;
  if (f.fuelType) where.fuelType = f.fuelType;
  if (f.tripId) where.tripId = f.tripId;
  if (f.source) where.source = f.source;
  if (f.attention) where.status = { in: ["needs_review", "deviation", "error"] };
  else if (f.status) where.status = f.status;

  const and: Prisma.FuelRefuelWhereInput[] = [markedWhere(f.marked === "1")];
  if (f.station) {
    and.push({
      OR: [
        { stationName: { contains: f.station, mode: "insensitive" } },
        { providerName: { contains: f.station, mode: "insensitive" } },
      ],
    });
  }
  if (f.deviation === "1" || f.deviation === "yes") {
    and.push({
      OR: [
        { status: { in: ["needs_review", "deviation", "error"] } },
        { kind: { in: ["drain_suspect", "detected_refuel"] } },
      ],
    });
  }
  if (f.q?.trim()) {
    const q = f.q.trim();
    and.push({
      OR: [
        { transactionId: { contains: q, mode: "insensitive" } },
        { stationName: { contains: q, mode: "insensitive" } },
        { providerName: { contains: q, mode: "insensitive" } },
        { comment: { contains: q, mode: "insensitive" } },
        { vehicle: { truckNumber: { contains: q, mode: "insensitive" } } },
        { vehicle: { displayName: { contains: q, mode: "insensitive" } } },
        { driver: { fullName: { contains: q, mode: "insensitive" } } },
        { trip: { order: { orderNumber: { contains: q, mode: "insensitive" } } } },
      ],
    });
  }
  if (and.length) where.AND = and;
  return where;
}

async function overdueMaintenanceHint(companyId: string, vehicleId: string) {
  const reminders = await prisma.serviceReminder.findMany({
    where: { companyId, vehicleId, enabled: true },
    select: { taskName: true, taskType: true, nextDueOdometer: true, vehicle: { select: { odometerKm: true } } },
  });
  const overdue = reminders
    .map((r) => {
      const odo = r.vehicle.odometerKm;
      if (r.nextDueOdometer == null || odo == null) return null;
      const gap = odo - r.nextDueOdometer;
      if (gap <= 0) return null;
      return { taskName: r.taskName, taskType: r.taskType, overdueKm: Math.round(gap) };
    })
    .filter(Boolean) as Array<{ taskName: string; taskType: string; overdueKm: number }>;
  return overdue;
}

export async function vehicleFuelContext(companyId: string, vehicleId: string, from?: Date, to?: Date) {
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: vehicleId, companyId },
    select: { ...vehicleSelect, avgDailyKm: true },
  });
  if (!vehicle) return null;
  const settings = settingsOf(vehicle.fuelSettings);
  const range: Prisma.FuelRefuelWhereInput = {
    companyId,
    vehicleId,
    status: { not: "cancelled" },
    kind: { in: ["refuel", "detected_refuel"] },
    AND: [markedWhere(false)],
  };
  if (from || to) {
    range.refueledAt = {};
    if (from) range.refueledAt.gte = from;
    if (to) range.refueledAt.lte = to;
  }
  const ops = await prisma.fuelRefuel.findMany({
    where: range,
    orderBy: { refueledAt: "asc" },
    select: {
      volumeLiters: true,
      totalAmount: true,
      pricePerLiter: true,
      mileageDeltaKm: true,
      consumptionLPer100km: true,
      status: true,
      kind: true,
    },
  });
  const liters = ops.reduce((s, r) => s + r.volumeLiters, 0);
  const cost = ops.reduce((s, r) => {
    const price = r.pricePerLiter != null ? decimalToNumber(r.pricePerLiter) : null;
    const amount = r.totalAmount != null ? decimalToNumber(r.totalAmount) : null;
    return s + kpiCostAmount({ volumeLiters: r.volumeLiters, pricePerLiter: price, totalAmount: amount });
  }, 0);
  const km = ops.reduce((s, r) => s + (r.mileageDeltaKm || 0), 0);
  const mileagePoints = ops.filter((r) => r.mileageDeltaKm != null).length;
  const consumptions = ops.map((r) => r.consumptionLPer100km).filter((n): n is number => n != null && n > 0);
  const avgConsumption = consumptions.length ? round1(consumptions.reduce((s, n) => s + n, 0) / consumptions.length) : km >= 20 && liters > 0 ? round1((liters / km) * 100) : null;
  const norm = dieselNormLPer100(settings);
  const deviation = avgConsumption != null && norm != null ? round1(avgConsumption - norm) : null;
  const costPerKm = km > 0 ? round2(cost / km) : null;
  const alerts = await prisma.fuelAlert.count({
    where: { companyId, vehicleId, status: { in: ["open", "reviewing"] } },
  });
  const telematics = await prisma.fuelTelematicsState.findUnique({ where: { vehicleId } });
  const chartFrom = from || new Date(Date.now() - 7 * 86400_000);
  const chartTo = to || new Date();
  const samples = await prisma.fuelLevelSample.findMany({
    where: { companyId, vehicleId, recordedAt: { gte: chartFrom, lte: chartTo } },
    orderBy: { recordedAt: "asc" },
    take: 400,
  });
  // График уровня строится только по телематике: ручные операции его не формируют.
  const events = await prisma.fuelRefuel.findMany({
    where: {
      companyId,
      vehicleId,
      refueledAt: { gte: chartFrom, lte: chartTo },
      status: { not: "cancelled" },
      source: { not: "manual" },
      AND: [markedWhere(false)],
    },
    select: { id: true, kind: true, refueledAt: true, volumeLiters: true, fuelLevelAfter: true, status: true, source: true },
  });
  const idleSamples = samples.filter((s) => s.ignitionOn && s.isMoving === false);
  let idleMinutes = 0;
  for (let i = 1; i < idleSamples.length; i++) {
    const dt = (idleSamples[i].recordedAt.getTime() - idleSamples[i - 1].recordedAt.getTime()) / 60000;
    if (dt > 0 && dt < 40) idleMinutes += dt;
  }
  const staleDut =
    telematics?.lastDutAt && Date.now() - telematics.lastDutAt.getTime() > STALE_TELEMATICS_HOURS * 3600_000
      ? Math.round((Date.now() - telematics.lastDutAt.getTime()) / 3600_000)
      : null;
  const lastCard = await prisma.fuelRefuel.findFirst({
    where: { companyId, vehicleId, source: "fuel_card", status: { not: "cancelled" }, AND: [markedWhere(false)] },
    orderBy: { refueledAt: "desc" },
    select: { refueledAt: true },
  });
  const overdue = await overdueMaintenanceHint(companyId, vehicleId);
  return {
    vehicle: {
      id: vehicle.id,
      truckNumber: vehicle.truckNumber,
      displayName: vehicle.displayName,
      make: vehicle.make,
      model: vehicle.model,
      odometerKm: vehicle.odometerKm,
      odometerSource: vehicle.odometerSource,
      odometerUpdatedAt: vehicle.odometerUpdatedAt,
      gpsEnabled: vehicle.gpsEnabled,
    },
    periodKm: mileagePoints > 0 ? round1(km) : null,
    periodKmHint:
      mileagePoints > 0
        ? null
        : "Пробег за период считается по разнице одометров между заправками. Сейчас нет двух точек — показан только последний одометр.",
    liters: round1(liters),
    cost: round2(cost),
    avgConsumption,
    norm,
    deviation,
    costPerKm,
    refuelCount: ops.length,
    suspiciousCount: alerts,
    tanksLabel: formatTankCapacities(settings),
    tankCapacity: totalTankCapacity(settings),
    levelLiters: telematics?.lastLevelLiters ?? null,
    levelSource: telematics?.lastLevelSource ?? null,
    calculatedLevel: telematics?.calculatedLevelLiters ?? null,
    lastDutAt: telematics?.lastDutAt ?? null,
    lastGlonassAt: telematics?.lastGlonassAt ?? null,
    lastCanAt: telematics?.lastCanAt ?? null,
    lastCardAt: lastCard?.refueledAt ?? null,
    lastOdometerKm: telematics?.lastOdometerKm ?? vehicle.odometerKm,
    staleDutHours: staleDut,
    idleMinutes: round1(idleMinutes),
    idleLiters: round1((idleMinutes / 60) * IDLE_L_PER_HOUR),
    overdueMaintenance: overdue,
    chart: samples.map((s) => ({
      t: s.recordedAt.toISOString(),
      level: s.levelLiters,
      source: s.source,
      moving: s.isMoving,
      ignition: s.ignitionOn,
    })),
    chartEvents: events
      .filter((e) => e.source !== "manual")
      .map((e) => ({
        id: e.id,
        t: e.refueledAt.toISOString(),
        kind: e.kind,
        volume: e.volumeLiters,
        level: e.fuelLevelAfter,
        status: e.status,
        source: e.source,
      })),
  };
}

function previousPeriodRange(from?: Date, to?: Date) {
  const end = to || new Date();
  const start = from || new Date(end.getTime() - 14 * 86400_000);
  const dur = Math.max(3600_000, end.getTime() - start.getTime());
  return { from: new Date(start.getTime() - dur), to: new Date(start.getTime() - 1) };
}

function moneyOf(r: { volumeLiters: number; pricePerLiter: Prisma.Decimal | number | null; totalAmount: Prisma.Decimal | number | null }) {
  const price = r.pricePerLiter != null ? decimalToNumber(r.pricePerLiter) : null;
  const amount = r.totalAmount != null ? decimalToNumber(r.totalAmount) : null;
  return kpiCostAmount({ volumeLiters: r.volumeLiters, pricePerLiter: price, totalAmount: amount });
}

function sparkBuckets(rows: Array<{ refueledAt: Date; value: number }>, from?: Date, to?: Date, maxDays = 14) {
  const end = to || new Date();
  const start =
    from ||
    (rows[0]
      ? rows.reduce((min, r) => (r.refueledAt < min ? r.refueledAt : min), rows[0].refueledAt)
      : new Date(end.getTime() - 14 * 86400_000));
  const days = Math.min(maxDays, Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400_000)));
  const buckets = Array.from({ length: days }, () => 0);
  const span = Math.max(1, end.getTime() - start.getTime());
  for (const r of rows) {
    const i = Math.min(days - 1, Math.max(0, Math.floor(((r.refueledAt.getTime() - start.getTime()) / span) * days)));
    buckets[i] += r.value;
  }
  return buckets.map((n) => round1(n));
}

function rowNeedsReview(r: {
  status: string;
  volumeLiters: number;
  pricePerLiter: Prisma.Decimal | number | null;
  totalAmount: Prisma.Decimal | number | null;
  flags: unknown;
}) {
  const price = r.pricePerLiter != null ? decimalToNumber(r.pricePerLiter) : null;
  const amount = r.totalAmount != null ? decimalToNumber(r.totalAmount) : null;
  if (amountMismatchInfo(r.volumeLiters, price, amount).mismatch) return true;
  if (flagsOf(r.flags).amount_mismatch) return true;
  return r.status === "needs_review" || r.status === "deviation" || r.status === "error";
}

export async function listFuelDashboard(session: SessionUser, filters: FuelListFilters) {
  const pageSize = Math.min(100, Math.max(10, filters.pageSize || 10));
  const scanWhere: Prisma.FuelRefuelWhereInput = {
    ...buildWhere(session.companyId, {
      ...filters,
      status: undefined,
      attention: false,
      deviation: undefined,
      marked: null,
      q: filters.q,
    }),
    status: { not: "cancelled" },
  };
  const kpiWhere: Prisma.FuelRefuelWhereInput = {
    ...scanWhere,
    kind: { in: ["refuel", "detected_refuel"] },
  };
  const period = periodWhere(filters.from, filters.to);
  const from = period?.gte;
  const to = period?.lte;
  const prev = previousPeriodRange(from, to);
  const prevWhere: Prisma.FuelRefuelWhereInput = {
    ...buildWhere(session.companyId, {
      ...filters,
      from: prev.from.toISOString(),
      to: prev.to.toISOString(),
      status: undefined,
      attention: false,
      deviation: undefined,
      marked: null,
      q: filters.q,
    }),
    status: { not: "cancelled" },
    kind: { in: ["refuel", "detected_refuel"] },
  };
  const scanSelect = {
    id: true,
    vehicleId: true,
    driverId: true,
    kind: true,
    status: true,
    flags: true,
    volumeLiters: true,
    pricePerLiter: true,
    totalAmount: true,
    mileageDeltaKm: true,
    consumptionLPer100km: true,
    discrepancyLiters: true,
    refueledAt: true,
    source: true,
    vehicleExpenseId: true,
    tripId: true,
  } as const;

  const [scanRows, prevRows, alerts, vehicles, drivers, trips, telematicsProblems, telematicsAll, markedCount, sourceGroups, companyIntegrations, lastCardOp] =
    await Promise.all([
      prisma.fuelRefuel.findMany({ where: scanWhere, select: scanSelect }),
      prisma.fuelRefuel.findMany({
        where: prevWhere,
        select: { volumeLiters: true, pricePerLiter: true, totalAmount: true, mileageDeltaKm: true, consumptionLPer100km: true },
      }),
      prisma.fuelAlert.findMany({
        where: { companyId: session.companyId, status: { in: ["open", "reviewing"] } },
        include: { vehicle: { select: { id: true, truckNumber: true, displayName: true } }, operation: { select: { id: true, status: true } } },
        orderBy: { occurredAt: "desc" },
        take: 8,
      }),
      prisma.vehicle.findMany({
        where: { companyId: session.companyId, vehicleKind: { not: "trailer" } },
        select: { id: true, truckNumber: true, displayName: true, odometerKm: true, odometerSource: true, odometerUpdatedAt: true, gpsEnabled: true, fuelSettings: true, driverId: true },
        orderBy: { truckNumber: "asc" },
      }),
      prisma.driver.findMany({
        where: { companyId: session.companyId },
        select: { id: true, fullName: true },
        orderBy: { fullName: "asc" },
      }),
      prisma.trip.findMany({
        where: { carrierCompanyId: session.companyId, status: { in: [...ACTIVE_TRIP_STATUSES, "completed" as const, "awaiting_documents" as const] } },
        select: { id: true, startCity: true, endCity: true, assignedVehicleId: true, assignedDriverId: true, order: { select: { orderNumber: true } } },
        orderBy: { createdAt: "desc" },
        take: 80,
      }),
      prisma.fuelTelematicsState.findMany({
        where: {
          companyId: session.companyId,
          lastDutAt: { lt: new Date(Date.now() - STALE_TELEMATICS_HOURS * 3600_000) },
        },
        include: { vehicle: { select: { id: true, truckNumber: true, displayName: true } } },
      }),
      prisma.fuelTelematicsState.findMany({
        where: { companyId: session.companyId },
        select: { vehicleId: true, lastGlonassAt: true, lastDutAt: true, lastCanAt: true },
      }),
      prisma.fuelRefuel.count({
        where: buildWhere(session.companyId, { ...filters, marked: "1", status: undefined, attention: false }),
      }),
      prisma.fuelRefuel.groupBy({ by: ["source"], where: kpiWhere, _count: { _all: true } }),
      prisma.companyIntegration.findMany({
        where: { companyId: session.companyId },
        select: { provider: true, status: true, lastSyncAt: true },
      }),
      prisma.fuelRefuel.findFirst({
        where: { companyId: session.companyId, source: "fuel_card", status: { not: "cancelled" } },
        orderBy: { refueledAt: "desc" },
        select: { refueledAt: true },
      }),
    ]);

  const kpiRows = scanRows.filter((r) => r.kind === "refuel" || r.kind === "detected_refuel");
  const mismatchIds = scanRows
    .filter((r) => {
      const price = r.pricePerLiter != null ? decimalToNumber(r.pricePerLiter) : null;
      const amount = r.totalAmount != null ? decimalToNumber(r.totalAmount) : null;
      return amountMismatchInfo(r.volumeLiters, price, amount).mismatch;
    })
    .map((r) => r.id);
  const reviewCount = scanRows.filter(rowNeedsReview).length;

  let listWhere = buildWhere(session.companyId, { ...filters, attention: false });
  if (filters.attention) {
    const and: Prisma.FuelRefuelWhereInput[] = Array.isArray(listWhere.AND)
      ? [...listWhere.AND]
      : listWhere.AND
        ? [listWhere.AND]
        : [];
    const or: Prisma.FuelRefuelWhereInput[] = [{ status: { in: ["needs_review", "deviation", "error"] } }];
    if (mismatchIds.length) or.push({ id: { in: mismatchIds } });
    and.push({ OR: or });
    listWhere = { ...listWhere, AND: and };
    delete listWhere.status;
  }

  const total = await prisma.fuelRefuel.count({ where: listWhere });
  const totalPages = Math.max(1, Math.ceil(total / pageSize) || 1);
  const page = Math.min(Math.max(1, filters.page || 1), totalPages);

  const [rows, stationRows] = await Promise.all([
    prisma.fuelRefuel.findMany({
      where: listWhere,
      include: operationInclude,
      orderBy: { refueledAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.fuelRefuel.findMany({
      where: { companyId: session.companyId, stationName: { not: null } },
      select: { stationName: true, providerName: true },
      distinct: ["stationName"],
      take: 80,
    }),
  ]);

  const liters = kpiRows.reduce((s, r) => s + r.volumeLiters, 0);
  const cost = kpiRows.reduce((s, r) => s + moneyOf(r), 0);
  const km = kpiRows.reduce((s, r) => s + (r.mileageDeltaKm || 0), 0);
  const cons = kpiRows.map((r) => r.consumptionLPer100km).filter((n): n is number => n != null && n > 0);
  const prevLiters = prevRows.reduce((s, r) => s + r.volumeLiters, 0);
  const prevCost = prevRows.reduce((s, r) => s + moneyOf(r), 0);
  const prevKm = prevRows.reduce((s, r) => s + (r.mileageDeltaKm || 0), 0);
  const prevCons = prevRows.map((r) => r.consumptionLPer100km).filter((n): n is number => n != null && n > 0);
  const prevAvgConsumption = prevCons.length
    ? round1(prevCons.reduce((s, n) => s + n, 0) / prevCons.length)
    : prevKm >= 20 && prevLiters > 0
      ? round1((prevLiters / prevKm) * 100)
      : null;

  const byVehicle = new Map<string, { liters: number; cost: number; km: number; cons: number[] }>();
  const byDriverVeh = new Map<string, { driverId: string; vehicleId: string; liters: number; km: number; cons: number[] }>();
  for (const op of kpiRows) {
    const v = byVehicle.get(op.vehicleId) || { liters: 0, cost: 0, km: 0, cons: [] as number[] };
    v.liters += op.volumeLiters;
    v.cost += moneyOf(op);
    v.km += op.mileageDeltaKm || 0;
    if (op.consumptionLPer100km) v.cons.push(op.consumptionLPer100km);
    byVehicle.set(op.vehicleId, v);
    if (op.driverId) {
      const key = `${op.driverId}:${op.vehicleId}`;
      const d = byDriverVeh.get(key) || { driverId: op.driverId, vehicleId: op.vehicleId, liters: 0, km: 0, cons: [] as number[] };
      d.liters += op.volumeLiters;
      d.km += op.mileageDeltaKm || 0;
      if (op.consumptionLPer100km) d.cons.push(op.consumptionLPer100km);
      byDriverVeh.set(key, d);
    }
  }

  const compareVehicles = vehicles
    .map((v) => {
      const s = byVehicle.get(v.id);
      if (!s) return null;
      const settings = settingsOf(v.fuelSettings);
      const avg = s.cons.length ? round1(s.cons.reduce((a, b) => a + b, 0) / s.cons.length) : s.km >= 20 ? round1((s.liters / s.km) * 100) : null;
      const norm = dieselNormLPer100(settings);
      return {
        id: v.id,
        truckNumber: v.truckNumber,
        displayName: v.displayName,
        consumption: avg,
        norm,
        deviation: avg != null && norm != null ? round1(avg - norm) : null,
        costPerKm: s.km > 0 ? round2(s.cost / s.km) : null,
        cost: round2(s.cost),
        liters: round1(s.liters),
      };
    })
    .filter((v): v is NonNullable<typeof v> => v != null);

  const driverName = (id: string) => drivers.find((d) => d.id === id)?.fullName || "—";
  const compareDrivers = Array.from(byDriverVeh.values()).map((d) => ({
    driverId: d.driverId,
    driverName: driverName(d.driverId),
    vehicleId: d.vehicleId,
    plate: vehicles.find((v) => v.id === d.vehicleId)?.truckNumber || "",
    consumption: d.cons.length ? round1(d.cons.reduce((a, b) => a + b, 0) / d.cons.length) : d.km >= 20 ? round1((d.liters / d.km) * 100) : null,
    liters: round1(d.liters),
  }));

  const stations = Array.from(
    new Set(stationRows.flatMap((s) => [s.stationName, s.providerName]).filter((x): x is string => !!x))
  ).sort();

  const selectedVehicleId =
    filters.vehicleId || filters.contextVehicleId || rows[0]?.vehicleId || vehicles[0]?.id || null;
  const vehicleContext = selectedVehicleId ? await vehicleFuelContext(session.companyId, selectedVehicleId, from, to) : null;

  const now = Date.now();
  const channel = (dates: Array<Date | null>) => {
    const list = dates.filter((d): d is Date => !!d);
    if (!list.length) return { connected: 0, online: 0, lastAt: null as Date | null, staleHours: null as number | null };
    const lastAt = new Date(Math.max(...list.map((d) => d.getTime())));
    const online = list.filter((d) => now - d.getTime() <= STALE_TELEMATICS_HOURS * 3600_000).length;
    return {
      connected: list.length,
      online,
      lastAt,
      staleHours: online ? null : Math.round((now - lastAt.getTime()) / 3600_000),
    };
  };
  const connectedProviders = new Set(
    companyIntegrations.filter((r) => r.status === "connected").map((r) => r.provider)
  );
  const lastSyncOf = (providers: string[]) => {
    const times = companyIntegrations
      .filter((r) => r.status === "connected" && providers.includes(r.provider) && r.lastSyncAt)
      .map((r) => r.lastSyncAt!.getTime());
    return times.length ? new Date(Math.max(...times)) : null;
  };
  const cardChannel = lastCardOp?.refueledAt
    ? channel([lastCardOp.refueledAt])
    : {
        connected: connectedProviders.has("fuel_card") ? 1 : 0,
        online: 0,
        lastAt: lastSyncOf(["fuel_card"]),
        staleHours: null as number | null,
      };

  const fleetConsumption = cons.length
    ? round1(cons.reduce((s, n) => s + n, 0) / cons.length)
    : km >= 20 && liters > 0
      ? round1((liters / km) * 100)
      : null;
  const selectedCompare = selectedVehicleId ? compareVehicles.find((v) => v && v.id === selectedVehicleId) : null;
  const consumption = selectedCompare?.consumption ?? fleetConsumption;
  const consumptionLabel = selectedCompare
    ? selectedCompare.displayName || selectedCompare.truckNumber
    : "Парк";
  const peerConsumption = selectedCompare?.norm ?? prevAvgConsumption;
  const peerLabel = selectedCompare?.norm != null ? "Норма" : prevAvgConsumption != null ? "Прошлый период" : "—";
  const deviationLiters = round1(
    scanRows.reduce((s, r) => {
      const f = flagsOf(r.flags);
      if (r.kind === "drain_suspect" || f.possible_drain) return s + Math.abs(r.volumeLiters);
      if (r.discrepancyLiters != null && Math.abs(r.discrepancyLiters) > 0 && (f.card_dut_mismatch || r.status === "deviation")) {
        return s + Math.abs(r.discrepancyLiters);
      }
      return s;
    }, 0)
  );
  const costDelta = round2(cost - prevCost);
  const litersDelta = round1(liters - prevLiters);
  const periodCompare = {
    consumption,
    consumptionLabel,
    peerConsumption,
    peerLabel,
    cost: round2(cost),
    prevCost: round2(prevCost),
    costDelta,
    costDeltaPct: prevCost > 0 ? round1((costDelta / prevCost) * 100) : null,
    liters: round1(liters),
    prevLiters: round1(prevLiters),
    litersDelta,
    litersDeltaPct: prevLiters > 0 ? round1((litersDelta / prevLiters) * 100) : null,
    deviationLiters,
    sparkCost: sparkBuckets(
      kpiRows.map((r) => ({ refueledAt: r.refueledAt, value: moneyOf(r) })),
      from,
      to
    ),
    sparkLiters: sparkBuckets(
      kpiRows.map((r) => ({ refueledAt: r.refueledAt, value: r.volumeLiters })),
      from,
      to
    ),
  };

  const integrations = {
    glonass: channel(telematicsAll.map((t) => t.lastGlonassAt)),
    dut: channel(telematicsAll.map((t) => t.lastDutAt)),
    can: channel(telematicsAll.map((t) => t.lastCanAt)),
    card: cardChannel,
    lastSync: {
      glonass: lastSyncOf(["glonass", "wialon"]),
      fuel_card: lastSyncOf(["fuel_card"]),
    },
    sources: Object.fromEntries(sourceGroups.map((g) => [g.source, g._count._all])) as Record<string, number>,
    gpsVehicles: vehicles.filter((v) => v.gpsEnabled).length,
    catalog: {
      glonass: connectedProviders.has("glonass") || connectedProviders.has("wialon"),
      fuel_card: connectedProviders.has("fuel_card"),
      platon: connectedProviders.has("platon"),
      avtodor: connectedProviders.has("avtodor"),
    },
  };

  return {
    kpi: {
      liters: round1(liters),
      cost: round2(cost),
      avgPrice: liters > 0 ? round2(cost / liters) : null,
      avgConsumption: fleetConsumption,
      costPerKm: km > 0 ? round2(cost / km) : null,
      reviewCount,
    },
    markedCount,
    integrations,
    periodCompare,
    operations: rows.map((r) => serializeOperation(r)),
    total,
    page,
    pageSize,
    totalPages,
    alerts: alerts.map((a) => ({
      id: a.id,
      kind: a.kind,
      kindLabel: fuelAlertKindLabel(a.kind),
      status: a.status,
      title: a.title,
      detail: a.detail,
      volumeLiters: a.volumeLiters,
      occurredAt: a.occurredAt,
      vehicle: a.vehicle,
      operationId: a.operationId,
      geoAddress: a.geoAddress,
      ignitionOn: a.ignitionOn,
      parkingDurationMin: a.parkingDurationMin,
    })),
    vehicleContext,
    compareVehicles,
    compareDrivers,
    telematicsProblems: telematicsProblems.map((t) => ({
      vehicleId: t.vehicleId,
      vehicle: t.vehicle,
      lastDutAt: t.lastDutAt,
      hours: t.lastDutAt ? Math.round((Date.now() - t.lastDutAt.getTime()) / 3600_000) : null,
    })),
    dictionaries: {
      vehicles: vehicles.map((v) => ({
        id: v.id,
        truckNumber: v.truckNumber,
        displayName: v.displayName,
        odometerKm: v.odometerKm,
        odometerSource: v.odometerSource,
        odometerUpdatedAt: v.odometerUpdatedAt,
        gpsEnabled: v.gpsEnabled,
        driverId: v.driverId,
      })),
      drivers,
      trips: trips.map((t) => ({
        id: t.id,
        label: `${t.order?.orderNumber || t.id.slice(0, 8)} · ${t.startCity} → ${t.endCity}`,
        assignedVehicleId: t.assignedVehicleId,
        assignedDriverId: t.assignedDriverId,
      })),
      stations,
    },
  };
}

export async function ingestFuelFromTripMoney(params: {
  companyId: string;
  actor: { id: string; name: string };
  paymentId: string;
  request: {
    category: string;
    amount: Prisma.Decimal | number;
    supplierName: string;
    paymentPurpose: string;
    vehicleId: string | null;
    tripId: string;
  };
}) {
  if (params.request.category !== "gsm") return null;
  if (!params.request.vehicleId) return null;
  const existing = await prisma.fuelRefuel.findUnique({ where: { tripMoneyPaymentId: params.paymentId } });
  if (existing) return existing.id;
  const amount = decimalToNumber(params.request.amount);
  const session = {
    id: params.actor.id,
    companyId: params.companyId,
    fullName: params.actor.name,
    role: "carrier_owner",
  } as SessionUser;
  const litersGuess = amount > 0 ? round1(amount / 68.5) : 0;
  if (litersGuess <= 0) return null;
  const created = await createFuelOperation(session, {
    vehicleId: params.request.vehicleId,
    tripId: params.request.tripId,
    source: "rusinvest_finance",
    kind: "refuel",
    status: "confirmed",
    volumeLiters: litersGuess,
    totalAmount: amount,
    providerName: params.request.supplierName,
    stationName: params.request.supplierName,
    comment: params.request.paymentPurpose,
    financedFromTrip: true,
    tripMoneyPaymentId: params.paymentId,
    skipMerge: false,
  });
  return created.id;
}

export async function createProblemFromFuel(session: SessionUser, operationId: string) {
  const op = await prisma.fuelRefuel.findFirst({
    where: { id: operationId, companyId: session.companyId },
    include: { vehicle: { select: { truckNumber: true, displayName: true, odometerKm: true } } },
  });
  if (!op) throw new Error("Операция не найдена");
  const overdue = await overdueMaintenanceHint(session.companyId, op.vehicleId);
  const over = flagsOf(op.flags);
  const extra =
    overdue[0] && over.overconsumption
      ? ` Расход повышен; ${overdue[0].taskName} просрочена на ${overdue[0].overdueKm.toLocaleString("ru-RU")} км.`
      : overdue[0]
        ? ` Связь с ТО: ${overdue[0].taskName} просрочена на ${overdue[0].overdueKm.toLocaleString("ru-RU")} км.`
        : "";
  const { problem } = await createFleetProblem(session, {
    vehicleId: op.vehicleId,
    driverId: op.driverId,
    tripId: op.tripId,
    category: "engine",
    priority: "medium",
    source: "telematics",
    title: over.overconsumption ? "Повышенный расход топлива" : "Проверка топлива",
    description: `${over.note || "Событие контроля топлива."}${extra}`,
    odometerKm: op.odometerKm ?? op.vehicle.odometerKm,
    comment: `Создано из контроля топлива · операция ${op.id.slice(0, 8)}`,
  });
  await prisma.fuelRefuel.update({ where: { id: op.id }, data: { problemId: problem.id } });
  return problem;
}

export async function detectDrainsForVehicle(companyId: string, vehicleId: string, from: Date, to: Date) {
  const samples = await prisma.fuelLevelSample.findMany({
    where: { companyId, vehicleId, recordedAt: { gte: from, lte: to }, source: { in: ["dut", "can"] } },
    orderBy: { recordedAt: "asc" },
  });
  const created: string[] = [];
  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1];
    const cur = samples[i];
    const drop = prev.levelLiters - cur.levelLiters;
    const dtMin = (cur.recordedAt.getTime() - prev.recordedAt.getTime()) / 60000;
    const parked = prev.isMoving === false && cur.isMoving === false;
    if (drop >= DRAIN_MIN_LITERS && parked && dtMin >= DRAIN_PARKING_MIN && dtMin < 180) {
      const session = { id: "", companyId, fullName: "Система", role: "carrier_owner" } as SessionUser;
      const op = await createFuelOperation(session, {
        vehicleId,
        kind: "drain_suspect",
        source: "glonass_dut",
        status: "needs_review",
        volumeLiters: round1(drop),
        fuelLevelBefore: prev.levelLiters,
        fuelLevelAfter: cur.levelLiters,
        fuelLevelSource: cur.source,
        dutDeltaLiters: -drop,
        geoLat: cur.geoLat,
        geoLng: cur.geoLng,
        ignitionOn: cur.ignitionOn,
        parkingDurationMin: dtMin,
        refueledAt: cur.recordedAt,
        comment: "Автоматически: резкое снижение уровня на стоянке.",
        skipMerge: true,
      });
      created.push(op.id);
    }
    if (drop < -DRAIN_MIN_LITERS && dtMin < 40) {
      const rise = -drop;
      const hasCard = await prisma.fuelRefuel.findFirst({
        where: {
          companyId,
          vehicleId,
          source: { in: ["fuel_card", "rusinvest_finance", "partner_azs", "manual"] },
          refueledAt: { gte: new Date(cur.recordedAt.getTime() - MERGE_WINDOW_MS), lte: new Date(cur.recordedAt.getTime() + MERGE_WINDOW_MS) },
        },
      });
      if (!hasCard) {
        const session = { id: "", companyId, fullName: "Система", role: "carrier_owner" } as SessionUser;
        await createFuelOperation(session, {
          vehicleId,
          kind: "detected_refuel",
          source: "glonass_dut",
          status: "needs_review",
          volumeLiters: round1(rise),
          fuelLevelBefore: prev.levelLiters,
          fuelLevelAfter: cur.levelLiters,
          fuelLevelSource: cur.source,
          dutDeltaLiters: rise,
          geoLat: cur.geoLat,
          geoLng: cur.geoLng,
          ignitionOn: cur.ignitionOn,
          refueledAt: cur.recordedAt,
          comment: "Автоматически: рост уровня по ДУТ без транзакции карты.",
          skipMerge: false,
        });
      }
    }
  }
  return created;
}

export async function upsertTelematicsState(
  companyId: string,
  vehicleId: string,
  patch: {
    lastGlonassAt?: Date | null;
    lastDutAt?: Date | null;
    lastCanAt?: Date | null;
    lastLevelLiters?: number | null;
    lastLevelSource?: string | null;
    lastOdometerKm?: number | null;
    calculatedLevelLiters?: number | null;
  }
) {
  await prisma.fuelTelematicsState.upsert({
    where: { vehicleId },
    create: { vehicleId, companyId, ...patch },
    update: patch,
  });
}

export function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ";" || ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c)) rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c)) rows.push(row);
  return rows;
}
