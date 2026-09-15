import { Prisma, type TripStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { decimalToNumber } from "@/lib/utils";
import { ACTIVE_PROBLEM_STATUSES } from "@/lib/fleet-problem-options";
import { computeMaintenanceStatus } from "@/lib/planned-maintenance";
import { dieselNormLPer100, parseFuelSettings } from "@/lib/fuel-options";
import { OVERCONSUMPTION_PCT, STALE_TELEMATICS_HOURS } from "@/lib/fuel-control-options";
import { evaluateTire, currentTireMileage } from "@/lib/tire-service";
import {
  eachIsoDay,
  isoFromDateInMoscow,
  moscowDayStart,
  moscowDayEndExclusive,
  moscowTodayIso,
  resolveFleetSummaryPeriod,
  resolvePreviousAnalogous,
  type FleetSummaryPeriodKey,
  type ResolvedPeriod,
} from "@/lib/fleet-summary-period";
import { type FleetIdleReason } from "@/lib/fleet-idle-reasons";

export { FLEET_IDLE_REASONS, type FleetIdleReason } from "@/lib/fleet-idle-reasons";

const ON_LINE_TRIP_STATUSES: TripStatus[] = [
  "en_route",
  "at_pickup",
  "loaded",
  "at_dropoff",
  "unloaded",
  "returned",
];

const PERIOD_TRIP_STATUSES: TripStatus[] = [
  "accepted",
  "en_route",
  "at_pickup",
  "loaded",
  "at_dropoff",
  "unloaded",
  "returned",
  "awaiting_documents",
  "completed",
];

const SAMPLE_MINUTES = 5;
const COMMERCIAL_IDLE_WARN_HOURS = 24;
const REPAIR_SPIKE_RATIO = 1.8;
const GLONASS_FRESH_MS = 30 * 60 * 1000;
/** Суточный скачок одометра выше этого считаем сбоем/сбросом, а не пробегом. */
const MAX_DAILY_GLONASS_KM = 1800;

export type FleetSummaryFilters = {
  period?: string | null;
  from?: string | null;
  to?: string | null;
  kind?: string | null;
  make?: string | null;
  vehicleId?: string | null;
  q?: string | null;
  group?: string | null;
};

export type Delta = {
  abs: number;
  pct: number | null;
};

export type FleetSummaryAttention = {
  id: string;
  kind:
    | "critical_fault"
    | "overdue_to"
    | "fuel_over"
    | "possible_drain"
    | "tires"
    | "long_idle"
    | "expense_spike"
    | "glonass_stale"
    | "missed_inspection"
    | "accident";
  group: "critical" | "idle" | "telematics" | "maintenance" | "other";
  severity: "critical" | "warning" | "info";
  vehicleId: string;
  vehicleLabel: string;
  title: string;
  subtitle: string;
  href: string;
  since: string | null;
};

export type FleetIdleEvent = {
  id: string;
  vehicleId: string;
  vehicleLabel: string;
  plate: string;
  reason: FleetIdleReason;
  location: string | null;
  startAt: string;
  endAt: string;
  hours: number;
  comment: string | null;
};

export type FleetSummaryVehicleRow = {
  id: string;
  label: string;
  plate: string;
  make: string | null;
  model: string | null;
  kind: string;
  driverName: string | null;
  status: "on_line" | "free" | "repair" | "maintenance" | "critical" | "banned";
  statusLabel: string;
  km: number;
  loadedKm: number;
  emptyKm: number;
  otherKm: number;
  emptyShare: number | null;
  trips: number;
  revenue: number;
  expenses: number;
  margin: number;
  marginPct: number | null;
  perKmRevenue: number | null;
  perKmExpenses: number | null;
  perKmMargin: number | null;
  fuelL: number;
  fuelCost: number;
  fuelPer100: number | null;
  fuelNorm: number | null;
  fuelOver: boolean;
  hoursOnLine: number;
  hoursMoving: number;
  hoursIdleOn: number;
  hoursParked: number;
  idle: {
    loading: number;
    repair: number;
    waitingTrip: number;
    technical: number;
    other: number;
    commercial: number;
  };
  expense: {
    fuel: number;
    platon: number;
    avtodor: number;
    repair: number;
    tires: number;
    other: number;
  };
  ready: boolean;
  banned: boolean;
  critical: boolean;
  withoutDriver: boolean;
  glonassStale: boolean;
  lastGlonassAt: string | null;
  lastDutAt: string | null;
  lastCanAt: string | null;
  lastInspectionAt: string | null;
  lastInspectionResult: string | null;
  missedInspections: number;
  accidents: number;
  accidentDamage: number;
  accidentPayout: number;
  accidentCompanyCost: number;
  accidentDowntimeDays: number;
};

export type FleetSummaryPayload = {
  period: {
    key: FleetSummaryPeriodKey;
    from: string;
    to: string;
    prevFrom: string;
    prevTo: string;
    days: number;
    label: string;
  };
  generatedAt: string;
  filters: {
    kind: string;
    make: string;
    vehicleId: string;
    q: string;
    makes: string[];
    groups: string[];
    vehicles: Array<{ id: string; label: string; plate: string; make: string | null; kind: string }>;
  };
  fleet: {
    total: number;
    onLine: number;
    onTrip: number;
    atTerminal: number;
    free: number;
    repair: number;
    maintenance: number;
    critical: number;
    withoutDriver: number;
    underContainer: number;
    emptyTrailers: number;
    techReady: number;
    readyForTrip: number;
    readinessPct: number;
    readyForTripPct: number;
  };
  kpis: {
    km: number;
    kmDelta: Delta | null;
    loadedKm: number;
    emptyKm: number;
    otherKm: number;
    emptyShare: number | null;
    emptyShareDelta: Delta | null;
    trips: number;
    tripsDelta: Delta | null;
    tripsPerActive: number | null;
    utilizationPct: number | null;
    hoursOnLine: number;
    revenue: number;
    revenueDelta: Delta | null;
    expenses: number;
    expensesDelta: Delta | null;
    margin: number;
    marginDelta: Delta | null;
    marginPct: number | null;
    revenuePerVehicle: number | null;
    marginPerVehicle: number | null;
    perKm: number | null;
    repairToCost: number;
    repairToCostDelta: Delta | null;
    commercialIdleHours: number;
  };
  charts: {
    mileage: Array<{ day: string; loaded: number; empty: number; other: number }>;
    load: Array<{ day: string; onLine: number; free: number; repair: number }>;
    economy: Array<{ day: string; revenue: number; expenses: number; margin: number }>;
    fuel: Array<{ day: string; consumption: number | null; norm: number | null }>;
  };
  idle: {
    loading: number;
    repair: number;
    waitingTrip: number;
    technical: number;
    other: number;
    commercial: number;
    total: number;
    vehiclesWithIdle: number;
    avgPerVehicle: number;
    totalDelta: Delta | null;
    events: FleetIdleEvent[];
    byDay: Array<{
      day: string;
      loading: number;
      waitingTrip: number;
      repair: number;
      technical: number;
      other: number;
      commercial: number;
    }>;
  };
  fuel: {
    liters: number;
    cost: number;
    avgPer100: number | null;
    costPerKm: number | null;
    overCount: number;
    overVehicles: Array<{ id: string; label: string; consumption: number; norm: number; pct: number }>;
    norm: number | null;
  };
  maintenance: {
    upcoming30: number;
    overdue: number;
    upcomingCost: number;
    nearestDays: number | null;
  };
  problems: {
    open: number;
    critical: number;
    overdue: number;
    banned: number;
  };
  tires: {
    soonReplace: number;
    budget: number;
  };
  telematics: {
    staleCount: number;
    lastSyncAt: string | null;
    vehicles: Array<{
      id: string;
      label: string;
      lastGlonassAt: string | null;
      lastDutAt: string | null;
      lastCanAt: string | null;
      hours: number | null;
    }>;
  };
  attention: FleetSummaryAttention[];
  attentionGroups: Array<{ key: string; label: string; count: number; severity: "critical" | "warning" | "info" }>;
  topMargin: Array<{ id: string; label: string; margin: number; hasData: boolean }>;
  bottomMargin: Array<{ id: string; label: string; margin: number; hasData: boolean }>;
  topAttention: Array<{ id: string; label: string; reason: string; href: string }>;
  ranking: FleetSummaryVehicleRow[];
  economyAvailable: boolean;
};

export type FleetVehicleDetail = {
  vehicle: FleetSummaryVehicleRow;
  monthly: Array<{ month: string; revenue: number; expenses: number; margin: number }>;
  trips: Array<{
    id: string;
    route: string;
    status: string;
    revenue: number;
    km: number;
    loadedKm: number;
    emptyKm: number;
    at: string;
  }>;
};

function round1(n: number) {
  return Math.round(n * 10) / 10;
}
function round2(n: number) {
  return Math.round(n * 100) / 100;
}
function money(n: number) {
  return round2(n);
}
function asNum(v: unknown): number {
  return decimalToNumber(v as never);
}
function clamp0(n: number) {
  return n > 0 ? n : 0;
}

function vehicleLabel(v: {
  displayName?: string | null;
  make?: string | null;
  model?: string | null;
  makeModel?: string | null;
  truckNumber: string;
}) {
  if (v.displayName) return v.displayName;
  const make = v.make || (v.makeModel ? v.makeModel.split(" ")[0] : "");
  return [make, v.truckNumber].filter(Boolean).join(" ");
}

function delta(cur: number, prev: number): Delta | null {
  if (!Number.isFinite(cur) || !Number.isFinite(prev)) return null;
  const abs = round1(cur - prev);
  if (prev === 0) return { abs, pct: cur === 0 ? 0 : null };
  return { abs, pct: round1(((cur - prev) / Math.abs(prev)) * 100) };
}

function inRange(at: Date | null | undefined, start: Date, end: Date) {
  if (!at) return false;
  return at >= start && at < end;
}

function tripAt(t: { actualArrivalAt: Date | null; actualDepartureAt: Date | null; createdAt: Date }) {
  return t.actualArrivalAt || t.actualDepartureAt || t.createdAt;
}

function overlapHours(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date) {
  const from = Math.max(aStart.getTime(), bStart.getTime());
  const to = Math.min(aEnd.getTime(), bEnd.getTime());
  return from < to ? (to - from) / 3600000 : 0;
}

function periodLabel(key: FleetSummaryPeriodKey, fromIso: string, toIso: string) {
  const [y, m] = fromIso.split("-").map(Number);
  const months = [
    "Январь",
    "Февраль",
    "Март",
    "Апрель",
    "Май",
    "Июнь",
    "Июль",
    "Август",
    "Сентябрь",
    "Октябрь",
    "Ноябрь",
    "Декабрь",
  ];
  if (key === "month") return `${months[m - 1] || "Месяц"} ${y}`;
  if (key === "quarter") {
    const q = Math.floor((m - 1) / 3) + 1;
    const roman = ["I", "II", "III", "IV"][q - 1] || String(q);
    return `${roman} кв. ${y}`;
  }
  if (key === "year") return String(y);
  if (key === "today") return "Сегодня";
  if (key === "7d") return "7 дней";
  if (key === "30d") return "30 дней";
  if (key === "90d") return "90 дней";
  return `${fromIso} — ${toIso}`;
}

function rangeWithKey(fromIso: string, toIso: string, key: FleetSummaryPeriodKey): ResolvedPeriod {
  const base = resolveFleetSummaryPeriod({ period: "custom", from: fromIso, to: toIso });
  const labeled = { ...base, key, label: periodLabel(key, fromIso, toIso) };
  if (key === "year") {
    const y = Number(fromIso.slice(0, 4));
    const prevFrom = `${y - 1}${fromIso.slice(4)}`;
    const prevTo = `${y - 1}${toIso.slice(4)}`;
    return {
      ...labeled,
      prevFromIso: prevFrom,
      prevToIso: prevTo,
      prevStart: moscowDayStart(prevFrom),
      prevEnd: moscowDayEndExclusive(prevTo),
    };
  }
  const prev = resolvePreviousAnalogous(labeled);
  return {
    ...labeled,
    prevFromIso: prev.fromIso,
    prevToIso: prev.toIso,
    prevStart: prev.start,
    prevEnd: prev.end,
  };
}

export function resolveAnalyticsPeriod(filters: FleetSummaryFilters, now = new Date()): ResolvedPeriod {
  const today = moscowTodayIso(now);
  const from = filters.from?.trim() || "";
  const to = filters.to?.trim() || "";
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const raw = (filters.period || "month").toLowerCase();
  const key = (
    ["today", "7d", "30d", "90d", "month", "quarter", "year", "custom"].includes(raw) ? raw : "month"
  ) as FleetSummaryPeriodKey;

  if (iso.test(from) && iso.test(to)) {
    const [a, b] = from <= to ? [from, to] : [to, from];
    return rangeWithKey(a, b, key === "today" || key === "7d" || key === "30d" || key === "90d" ? key : key);
  }

  if (key === "year") {
    const y = Number(today.slice(0, 4));
    return rangeWithKey(`${y}-01-01`, today, "year");
  }
  return resolveFleetSummaryPeriod({ period: key, from: filters.from, to: filters.to, now });
}

function attentionGroup(
  kind: FleetSummaryAttention["kind"]
): FleetSummaryAttention["group"] {
  if (kind === "critical_fault") return "critical";
  if (kind === "long_idle") return "idle";
  if (kind === "glonass_stale") return "telematics";
  if (kind === "overdue_to" || kind === "missed_inspection") return "maintenance";
  return "other";
}

function clipIsoDays(start: Date, end: Date, fromIso: string, toIso: string): string[] {
  let a = isoFromDateInMoscow(start);
  let b = isoFromDateInMoscow(end);
  if (a > b) {
    const t = a;
    a = b;
    b = t;
  }
  if (a < fromIso) a = fromIso;
  if (b > toIso) b = toIso;
  if (a > b) return [];
  return eachIsoDay(a, b);
}

function tripWindow(
  t: {
    actualDepartureAt: Date | null;
    actualArrivalAt: Date | null;
    plannedDepartureAt: Date | null;
    plannedArrivalAt: Date | null;
    createdAt: Date;
    status: TripStatus;
  },
  now: Date
) {
  const start = t.actualDepartureAt || t.plannedDepartureAt || t.createdAt;
  const live = ON_LINE_TRIP_STATUSES.includes(t.status);
  const end = t.actualArrivalAt || t.plannedArrivalAt || (live ? now : t.actualDepartureAt || start);
  return { start, end: end < start ? start : end };
}

const REPAIR_PROBLEM_STATUSES = ["in_repair", "waiting_parts", "waiting_service"];

function statusLabel(status: FleetSummaryVehicleRow["status"]) {
  switch (status) {
    case "on_line":
      return "На линии";
    case "free":
      return "Свободно";
    case "repair":
      return "Ремонт";
    case "maintenance":
      return "На ТО";
    case "critical":
      return "Неисправность";
    case "banned":
      return "Запрет";
    default:
      return status;
  }
}

type SampleAgg = {
  vehicleId: string;
  day: string;
  odoMin: number | null;
  odoMax: number | null;
  samples: number;
  moving: number;
  idleOn: number;
  parked: number;
  levelFirst: number | null;
  levelLast: number | null;
};

async function loadSampleAgg(companyId: string, vehicleIds: string[], start: Date, end: Date): Promise<SampleAgg[]> {
  if (!vehicleIds.length) return [];
  const rows = await prisma.$queryRaw<SampleAgg[]>`
    SELECT
      vehicle_id AS "vehicleId",
      to_char((recorded_at AT TIME ZONE 'Europe/Moscow'), 'YYYY-MM-DD') AS day,
      MIN(odometer_km) AS "odoMin",
      MAX(odometer_km) AS "odoMax",
      COUNT(*)::int AS samples,
      SUM(CASE WHEN is_moving THEN 1 ELSE 0 END)::int AS moving,
      SUM(CASE WHEN ignition_on IS TRUE AND (is_moving IS DISTINCT FROM TRUE) THEN 1 ELSE 0 END)::int AS "idleOn",
      SUM(CASE WHEN (ignition_on IS DISTINCT FROM TRUE) AND (is_moving IS DISTINCT FROM TRUE) THEN 1 ELSE 0 END)::int AS parked,
      (ARRAY_AGG(level_liters ORDER BY recorded_at ASC))[1] AS "levelFirst",
      (ARRAY_AGG(level_liters ORDER BY recorded_at DESC))[1] AS "levelLast"
    FROM fuel_level_samples
    WHERE company_id = ${companyId}
      AND recorded_at >= ${start}
      AND recorded_at < ${end}
      AND vehicle_id IN (${Prisma.join(vehicleIds)})
    GROUP BY 1, 2
  `;
  return rows.map((r) => ({
    vehicleId: r.vehicleId,
    day: r.day,
    odoMin: r.odoMin == null ? null : Number(r.odoMin),
    odoMax: r.odoMax == null ? null : Number(r.odoMax),
    samples: Number(r.samples) || 0,
    moving: Number(r.moving) || 0,
    idleOn: Number(r.idleOn) || 0,
    parked: Number(r.parked) || 0,
    levelFirst: r.levelFirst == null ? null : Number(r.levelFirst),
    levelLast: r.levelLast == null ? null : Number(r.levelLast),
  }));
}

function hoursFromSamples(moving: number, idleOn: number, parked: number, samples: number) {
  const minutes = samples > 0 ? Math.min(180, 1440 / samples) : SAMPLE_MINUTES;
  return {
    moving: round1((moving * minutes) / 60),
    idleOn: round1((idleOn * minutes) / 60),
    parked: round1((parked * minutes) / 60),
  };
}

export async function buildFleetSummary(companyId: string, filters: FleetSummaryFilters): Promise<FleetSummaryPayload> {
  const period = resolveAnalyticsPeriod(filters);
  const prev = {
    start: period.prevStart,
    end: period.prevEnd,
    fromIso: period.prevFromIso,
    toIso: period.prevToIso,
  };
  const now = new Date();
  const sixMonthsAgo = new Date(now.getTime() - 184 * 86400000);

  const vehiclesRaw = await prisma.vehicle.findMany({
    where: { companyId },
    select: {
      id: true,
      truckNumber: true,
      displayName: true,
      make: true,
      model: true,
      makeModel: true,
      vehicleKind: true,
      vehicleGroup: true,
      fleetStatus: true,
      availabilityStatus: true,
      odometerKm: true,
      engineHours: true,
      gpsEnabled: true,
      odometerSource: true,
      odometerUpdatedAt: true,
      engineHoursUpdatedAt: true,
      avgDailyKm: true,
      counterType: true,
      fuelSettings: true,
      assignedTrailerId: true,
      vehicleType: true,
      driverId: true,
      driver: { select: { id: true, fullName: true } },
    },
    orderBy: { truckNumber: "asc" },
  });

  const kind = filters.kind === "trailer" ? "trailer" : filters.kind === "truck" ? "truck" : "all";
  const makeFilter = filters.make?.trim() || "";
  const q = filters.q?.trim().toLowerCase() || "";
  const groupFilter = filters.group?.trim() || "";
  const vehicleIdFilter = filters.vehicleId?.trim() || "";
  const vehicleMake = (v: (typeof vehiclesRaw)[number]) => v.make || v.makeModel?.split(" ")[0] || "";

  let byKind = vehiclesRaw;
  if (kind === "truck") byKind = byKind.filter((v) => v.vehicleKind !== "trailer");
  if (kind === "trailer") byKind = byKind.filter((v) => v.vehicleKind === "trailer");

  const makes = [...new Set(byKind.map(vehicleMake).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
  const groups = [...new Set(byKind.map((v) => v.vehicleGroup).filter((x): x is string => !!x))].sort((a, b) =>
    a.localeCompare(b, "ru")
  );
  const makeAllowed = Boolean(
    makeFilter && makes.some((m) => m.toLowerCase() === makeFilter.toLowerCase() || m.toLowerCase().includes(makeFilter.toLowerCase()))
  );
  const effectiveMake = makeAllowed ? makeFilter : "";

  let vehicles = byKind;
  if (effectiveMake) {
    vehicles = vehicles.filter((v) => vehicleMake(v).toLowerCase().includes(effectiveMake.toLowerCase()));
  }
  if (groupFilter) vehicles = vehicles.filter((v) => v.vehicleGroup === groupFilter);
  if (vehicleIdFilter) vehicles = vehicles.filter((v) => v.id === vehicleIdFilter);
  if (q) {
    vehicles = vehicles.filter((v) => {
      const hay = `${v.truckNumber} ${v.displayName || ""} ${v.make || ""} ${v.model || ""} ${v.makeModel || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }

  const trailerToTruck = new Map<string, string>();
  for (const v of vehiclesRaw) {
    if (v.vehicleKind !== "trailer" && v.assignedTrailerId) trailerToTruck.set(v.assignedTrailerId, v.id);
  }

  const ids = vehicles.map((v) => v.id);
  const idSet = new Set(ids);
  const coupledTruckIds = kind === "trailer"
    ? [...new Set(ids.map((id) => trailerToTruck.get(id)).filter((x): x is string => !!x))]
    : [];
  const tripIdSet = new Set([...ids, ...coupledTruckIds]);
  const idFilter = ids.length ? ids : ["00000000-0000-0000-0000-000000000000"];
  const tripIdFilter = tripIdSet.size ? [...tripIdSet] : idFilter;

  const windowStart = prev.start < sixMonthsAgo ? prev.start : sixMonthsAgo;

  const [trips, fuelOps, problems, reminders, completions, expenses, telematics, alerts, tires, workOrders, samplesCur, samplesPrev] =
    await Promise.all([
      prisma.trip.findMany({
        where: {
          carrierCompanyId: companyId,
          assignedVehicleId: { in: tripIdFilter },
          OR: [
            { createdAt: { gte: windowStart } },
            { actualDepartureAt: { gte: windowStart } },
            { actualArrivalAt: { gte: windowStart } },
            { status: { in: [...ON_LINE_TRIP_STATUSES, "accepted"] } },
          ],
        },
        select: {
          id: true,
          assignedVehicleId: true,
          status: true,
          startCity: true,
          endCity: true,
          createdAt: true,
          actualDepartureAt: true,
          actualArrivalAt: true,
          plannedDepartureAt: true,
          plannedArrivalAt: true,
          emptyMilesBefore: true,
          loadedMiles: true,
          emptyMilesAfter: true,
          revenue: true,
          costEstimate: true,
          marginEstimate: true,
          financeRecord: {
            select: {
              revenueAmount: true,
              driverPayment: true,
              fuelCostEstimate: true,
              tollCostEstimate: true,
              platonCost: true,
              avtodorCost: true,
              perDiemCost: true,
              repairCost: true,
              extraCosts: true,
              downtimeCost: true,
              marginFact: true,
            },
          },
          order: { select: { ratePrice: true, orderNumber: true } },
        },
      }),
      prisma.fuelRefuel.findMany({
        where: {
          companyId,
          vehicleId: { in: idFilter },
          status: { not: "cancelled" },
          refueledAt: { gte: windowStart },
        },
        select: {
          id: true,
          vehicleId: true,
          kind: true,
          status: true,
          flags: true,
          volumeLiters: true,
          totalAmount: true,
          mileageDeltaKm: true,
          consumptionLPer100km: true,
          refueledAt: true,
          idleMinutes: true,
        },
      }),
      prisma.fleetProblem.findMany({
        where: { companyId, OR: [{ vehicleId: { in: idFilter } }, { trailerId: { in: idFilter } }] },
        select: {
          id: true,
          number: true,
          title: true,
          vehicleId: true,
          trailerId: true,
          status: true,
          priority: true,
          operationBan: true,
          operationPermission: true,
          dueDate: true,
          discoveredAt: true,
          resolvedAt: true,
          closedAt: true,
          repairStartedAt: true,
          totalCost: true,
          laborCost: true,
          partsCost: true,
        },
      }),
      prisma.serviceReminder.findMany({
        where: { companyId, vehicleId: { in: idFilter } },
      }),
      prisma.serviceReminderCompletion.findMany({
        where: { companyId, vehicleId: { in: idFilter }, performedAt: { gte: windowStart } },
        select: { vehicleId: true, performedAt: true, laborCost: true, partsCost: true },
      }),
      prisma.vehicleExpense.findMany({
        where: { companyId, vehicleId: { in: idFilter }, occurredAt: { gte: windowStart } },
        select: { vehicleId: true, category: true, amount: true, occurredAt: true },
      }),
      prisma.fuelTelematicsState.findMany({
        where: { companyId, vehicleId: { in: idFilter } },
      }),
      prisma.fuelAlert.findMany({
        where: {
          companyId,
          vehicleId: { in: idFilter },
          status: { in: ["open", "reviewing"] },
        },
        select: { id: true, vehicleId: true, kind: true, title: true, occurredAt: true },
      }),
      prisma.tire.findMany({
        where: { companyId, status: { not: "written_off" } },
        include: {
          vehicle: { select: { id: true, avgDailyKm: true, odometerKm: true } },
        },
      }),
      prisma.workOrder.findMany({
        where: {
          companyId,
          vehicleId: { in: idFilter },
          OR: [
            { status: { in: ["start", "in_progress"] } },
            { workStartedAt: { gte: windowStart } },
            { createdAt: { gte: windowStart } },
          ],
        },
        select: {
          vehicleId: true,
          status: true,
          workStartedAt: true,
          workEndedAt: true,
          createdAt: true,
        },
      }),
      loadSampleAgg(companyId, ids, period.start, period.end),
      loadSampleAgg(companyId, ids, prev.start, prev.end),
    ]);

  const [inspRows, missedInspTasks, accidents] = await Promise.all([
    prisma.driverInspection.findMany({
      where: {
        companyId,
        OR: [{ vehicleId: { in: idFilter } }, { trailerId: { in: idFilter } }],
      },
      select: {
        id: true,
        vehicleId: true,
        trailerId: true,
        result: true,
        performedAt: true,
        remarksCount: true,
        criticalCount: true,
        lifecycle: true,
      },
      orderBy: { performedAt: "desc" },
    }),
    prisma.inspectionTask.findMany({
      where: {
        companyId,
        status: "missed",
        missedAt: { gte: period.start, lt: period.end },
        OR: [{ vehicleId: { in: idFilter } }, { trailerId: { in: idFilter } }],
      },
      select: { vehicleId: true, trailerId: true },
    }),
    prisma.accident.findMany({
      where: {
        companyId,
        vehicleId: { in: idFilter },
        status: { not: "cancelled" },
        occurredAt: { gte: period.start, lt: period.end },
      },
      select: {
        id: true,
        caseNumber: true,
        vehicleId: true,
        status: true,
        canContinue: true,
        vehicleState: true,
        estimatedDamage: true,
        claimedAmount: true,
        paidAmount: true,
        unavailableFrom: true,
        unavailableUntil: true,
        returnedToLineAt: true,
        occurredAt: true,
      },
    }),
  ]);

  const accidentsByV = new Map<string, typeof accidents>();
  for (const a of accidents) {
    if (!a.vehicleId || !idSet.has(a.vehicleId)) continue;
    const list = accidentsByV.get(a.vehicleId) || [];
    list.push(a);
    accidentsByV.set(a.vehicleId, list);
  }

  const telematicsByV = new Map(telematics.map((t) => [t.vehicleId, t]));
  const workByV = new Set(workOrders.filter((w) => w.status === "start" || w.status === "in_progress").map((w) => w.vehicleId));
  const tripTarget = new Map<string, string>();
  for (const id of ids) tripTarget.set(id, id);
  if (kind === "trailer") {
    for (const [trailerId, truckId] of trailerToTruck) {
      if (idSet.has(trailerId)) tripTarget.set(truckId, trailerId);
    }
  }
  const reminderByV = new Map<string, typeof reminders>();
  for (const r of reminders) {
    const list = reminderByV.get(r.vehicleId) || [];
    list.push(r);
    reminderByV.set(r.vehicleId, list);
  }

  const problemsByV = new Map<string, typeof problems>();
  for (const p of problems) {
    const vid = p.vehicleId || p.trailerId;
    if (!vid || !idSet.has(vid)) continue;
    const list = problemsByV.get(vid) || [];
    list.push(p);
    problemsByV.set(vid, list);
  }

  const samplesByV = new Map<string, SampleAgg[]>();
  for (const s of samplesCur) {
    const list = samplesByV.get(s.vehicleId) || [];
    list.push(s);
    samplesByV.set(s.vehicleId, list);
  }
  const samplesPrevByV = new Map<string, SampleAgg[]>();
  for (const s of samplesPrev) {
    const list = samplesPrevByV.get(s.vehicleId) || [];
    list.push(s);
    samplesPrevByV.set(s.vehicleId, list);
  }

  function glonassKm(list: SampleAgg[] | undefined) {
    if (!list?.length) return 0;
    return list.reduce((s, r) => {
      const dayKm = clamp0((r.odoMax || 0) - (r.odoMin || 0));
      return s + (dayKm > MAX_DAILY_GLONASS_KM ? 0 : dayKm);
    }, 0);
  }

  function sampleHours(list: SampleAgg[] | undefined) {
    let moving = 0;
    let idleOn = 0;
    let parked = 0;
    for (const r of list || []) {
      const h = hoursFromSamples(r.moving, r.idleOn, r.parked, r.samples);
      moving += h.moving;
      idleOn += h.idleOn;
      parked += h.parked;
    }
    return { moving: round1(moving), idleOn: round1(idleOn), parked: round1(parked) };
  }

  type Acc = {
    kmGlo: number;
    loaded: number;
    empty: number;
    trips: number;
    revenue: number;
    fuelL: number;
    fuelCost: number;
    fuelKm: number;
    fuelCons: number[];
    platon: number;
    avtodor: number;
    repairExp: number;
    tiresExp: number;
    maintExp: number;
    otherExp: number;
    financeFuel: number;
    financeRepair: number;
    financeOther: number;
    idleLoad: number;
    idleRepair: number;
  };

  function emptyAcc(): Acc {
    return {
      kmGlo: 0,
      loaded: 0,
      empty: 0,
      trips: 0,
      revenue: 0,
      fuelL: 0,
      fuelCost: 0,
      fuelKm: 0,
      fuelCons: [],
      platon: 0,
      avtodor: 0,
      repairExp: 0,
      tiresExp: 0,
      maintExp: 0,
      otherExp: 0,
      financeFuel: 0,
      financeRepair: 0,
      financeOther: 0,
      idleLoad: 0,
      idleRepair: 0,
    };
  }

  const curByV = new Map<string, Acc>();
  const prevByV = new Map<string, Acc>();
  const monthByV = new Map<string, Map<string, { revenue: number; expenses: number }>>();
  const dayMileage = new Map<string, { loaded: number; empty: number; other: number }>();
  const dayEconomy = new Map<string, { revenue: number; expenses: number }>();
  const dayFuel = new Map<string, { cons: number[]; km: number; liters: number }>();
  const dayDut = new Map<string, { km: number; liters: number }>();
  const movingByDay = new Map<string, Set<string>>();
  const tripByDayVehicle = new Map<string, Set<string>>();
  const repairByDay = new Map<string, Set<string>>();

  function accOf(map: Map<string, Acc>, id: string) {
    let a = map.get(id);
    if (!a) {
      a = emptyAcc();
      map.set(id, a);
    }
    return a;
  }
  function dayM(iso: string) {
    let d = dayMileage.get(iso);
    if (!d) {
      d = { loaded: 0, empty: 0, other: 0 };
      dayMileage.set(iso, d);
    }
    return d;
  }
  function dayE(iso: string) {
    let d = dayEconomy.get(iso);
    if (!d) {
      d = { revenue: 0, expenses: 0 };
      dayEconomy.set(iso, d);
    }
    return d;
  }
  function monthKey(d: Date) {
    return isoFromDateInMoscow(d).slice(0, 7);
  }

  for (const v of vehicles) {
    const cur = accOf(curByV, v.id);
    const prv = accOf(prevByV, v.id);
    cur.kmGlo = glonassKm(samplesByV.get(v.id));
    prv.kmGlo = glonassKm(samplesPrevByV.get(v.id));
    for (const s of samplesByV.get(v.id) || []) {
      const km = clamp0((s.odoMax || 0) - (s.odoMin || 0));
      const dayKm = km > MAX_DAILY_GLONASS_KM ? 0 : km;
      dayM(s.day).other += dayKm;
      if (s.moving > 0) {
        const set = movingByDay.get(s.day) || new Set();
        set.add(v.id);
        movingByDay.set(s.day, set);
      }
      const drop = s.levelFirst != null && s.levelLast != null ? s.levelFirst - s.levelLast : 0;
      if (drop > 1 && dayKm >= 10) {
        const dut = dayDut.get(s.day) || { km: 0, liters: 0 };
        dut.km += dayKm;
        dut.liters += drop;
        dayDut.set(s.day, dut);
      }
    }
  }

  for (const t of trips) {
    if (!t.assignedVehicleId) continue;
    const targetId = tripTarget.get(t.assignedVehicleId);
    if (!targetId) continue;
    const at = tripAt(t);
    const iso = isoFromDateInMoscow(at);
    const loaded = t.loadedMiles || 0;
    const empty = (t.emptyMilesBefore || 0) + (t.emptyMilesAfter || 0);
    const revenue = asNum(t.revenue) || asNum(t.financeRecord?.revenueAmount) || asNum(t.order.ratePrice);
    const fin = t.financeRecord;
    const platon = asNum(fin?.platonCost);
    const avtodor = asNum(fin?.avtodorCost);
    const repair = asNum(fin?.repairCost);
    const fuelEst = asNum(fin?.fuelCostEstimate);
    const other =
      asNum(fin?.driverPayment) +
      asNum(fin?.tollCostEstimate) +
      asNum(fin?.perDiemCost) +
      asNum(fin?.extraCosts) +
      asNum(fin?.downtimeCost);
    const countedTrip = PERIOD_TRIP_STATUSES.includes(t.status);

    const apply = (a: Acc) => {
      if (!countedTrip) return;
      a.loaded += loaded;
      a.empty += empty;
      a.trips += 1;
      if (kind !== "trailer") {
        a.revenue += revenue;
        a.platon += platon;
        a.avtodor += avtodor;
        a.financeRepair += repair;
        a.financeFuel += fuelEst;
        a.financeOther += other;
      }
      if (t.status === "at_pickup" || t.status === "at_dropoff") {
        const start = t.actualDepartureAt || t.plannedDepartureAt || t.createdAt;
        const end = t.actualArrivalAt || now;
        a.idleLoad += overlapHours(start, end, period.start, period.end);
      }
    };

    if (inRange(at, period.start, period.end)) {
      apply(accOf(curByV, targetId));
      if (kind !== "trailer") {
        const de = dayE(iso);
        de.revenue += revenue;
        de.expenses += platon + avtodor + repair + other;
      }
      if (countedTrip) {
        const win = tripWindow(t, now);
        let span = clipIsoDays(win.start, win.end, period.fromIso, period.toIso);
        if (!span.length && iso >= period.fromIso && iso <= period.toIso) span = [iso];
        const n = Math.max(1, span.length);
        for (const day of span) {
          const dm = dayM(day);
          dm.loaded += loaded / n;
          dm.empty += empty / n;
          const set = tripByDayVehicle.get(day) || new Set();
          set.add(targetId);
          tripByDayVehicle.set(day, set);
        }
      }
    } else if (inRange(at, prev.start, prev.end)) {
      apply(accOf(prevByV, targetId));
    }

    if (kind !== "trailer" && at >= sixMonthsAgo) {
      let mm = monthByV.get(targetId);
      if (!mm) {
        mm = new Map();
        monthByV.set(targetId, mm);
      }
      const mk = monthKey(at);
      const row = mm.get(mk) || { revenue: 0, expenses: 0 };
      row.revenue += revenue;
      row.expenses += platon + avtodor + repair + other;
      mm.set(mk, row);
    }
  }

  for (const op of fuelOps) {
    if (!idSet.has(op.vehicleId)) continue;
    const isRefuel = op.kind === "refuel" || op.kind === "detected_refuel";
    const apply = (a: Acc) => {
      if (isRefuel) {
        a.fuelL += op.volumeLiters;
        a.fuelCost += asNum(op.totalAmount);
        a.fuelKm += op.mileageDeltaKm || 0;
        if (op.consumptionLPer100km && op.consumptionLPer100km > 0) a.fuelCons.push(op.consumptionLPer100km);
      }
    };
    const iso = isoFromDateInMoscow(op.refueledAt);
    if (inRange(op.refueledAt, period.start, period.end)) {
      apply(accOf(curByV, op.vehicleId));
      if (isRefuel) {
        const df = dayFuel.get(iso) || { cons: [], km: 0, liters: 0 };
        if (op.consumptionLPer100km) df.cons.push(op.consumptionLPer100km);
        df.km += op.mileageDeltaKm || 0;
        df.liters += op.volumeLiters;
        dayFuel.set(iso, df);
        dayE(iso).expenses += asNum(op.totalAmount);
      }
    } else if (inRange(op.refueledAt, prev.start, prev.end)) {
      apply(accOf(prevByV, op.vehicleId));
    }
  }

  for (const e of expenses) {
    if (!idSet.has(e.vehicleId)) continue;
    const amt = asNum(e.amount);
    const apply = (a: Acc) => {
      if (e.category === "tires") a.tiresExp += amt;
      else if (e.category === "maintenance") a.maintExp += amt;
      else if (e.category === "repair" || e.category === "parts") a.repairExp += amt;
      else a.otherExp += amt;
    };
    if (inRange(e.occurredAt, period.start, period.end)) {
      apply(accOf(curByV, e.vehicleId));
      dayE(isoFromDateInMoscow(e.occurredAt)).expenses += amt;
    } else if (inRange(e.occurredAt, prev.start, prev.end)) {
      apply(accOf(prevByV, e.vehicleId));
    }
    if (e.occurredAt >= sixMonthsAgo) {
      let mm = monthByV.get(e.vehicleId);
      if (!mm) {
        mm = new Map();
        monthByV.set(e.vehicleId, mm);
      }
      const mk = monthKey(e.occurredAt);
      const row = mm.get(mk) || { revenue: 0, expenses: 0 };
      row.expenses += amt;
      mm.set(mk, row);
    }
  }

  for (const c of completions) {
    const amt = asNum(c.laborCost) + asNum(c.partsCost);
    if (inRange(c.performedAt, period.start, period.end)) {
      accOf(curByV, c.vehicleId).maintExp += amt;
      dayE(isoFromDateInMoscow(c.performedAt)).expenses += amt;
    } else if (inRange(c.performedAt, prev.start, prev.end)) {
      accOf(prevByV, c.vehicleId).maintExp += amt;
    }
  }

  const tireSoon: Array<{ vehicleId: string | null; price: number }> = [];
  for (const t of tires) {
    const mileage = currentTireMileage(t);
    const evald = evaluateTire(t, mileage);
    const daily = t.vehicle?.avgDailyKm || 400;
    const soon = evald.needsReplace || (evald.remainingKm != null && evald.remainingKm / daily <= 30);
    if (soon) tireSoon.push({ vehicleId: t.vehicleId, price: asNum(t.price) || 55000 });
  }

  const staleLimit = new Date(now.getTime() - STALE_TELEMATICS_HOURS * 3600_000);
  const movingLimit = new Date(now.getTime() - GLONASS_FRESH_MS);

  const ranking: FleetSummaryVehicleRow[] = [];
  const idleEvents: FleetIdleEvent[] = [];
  const idleDayMap = new Map<
    string,
    { loading: number; waitingTrip: number; repair: number; technical: number; other: number; commercial: number }
  >();
  function addIdleDay(day: string, reason: FleetIdleReason, hours: number) {
    if (hours <= 0) return;
    let row = idleDayMap.get(day);
    if (!row) {
      row = { loading: 0, waitingTrip: 0, repair: 0, technical: 0, other: 0, commercial: 0 };
      idleDayMap.set(day, row);
    }
    row[reason] += hours;
  }
  let fleetOnLine = 0;
  let fleetOnTrip = 0;
  let fleetAtTerminal = 0;
  let fleetFree = 0;
  let fleetRepair = 0;
  let fleetMaint = 0;
  let fleetCritical = 0;
  let fleetNoDriver = 0;
  let fleetUnderContainer = 0;
  let fleetEmptyTrailers = 0;
  let techReadyCount = 0;
  let readyForTripCount = 0;
  let readyDenom = 0;
  let utilHours = 0;
  let utilDenom = 0;
  const periodHours = period.days * 24;
  let prevIdleTotal = 0;

  for (const v of vehicles) {
    const open = (problemsByV.get(v.id) || []).filter((p) =>
      ACTIVE_PROBLEM_STATUSES.includes(p.status as (typeof ACTIVE_PROBLEM_STATUSES)[number])
    );
    const banned = open.some((p) => p.operationBan || p.operationPermission === "banned");
    const critical = open.some((p) => p.priority === "critical");
    const inRepairProblem = open.some((p) => p.status === "in_repair");
    const inRepair = v.fleetStatus === "repair" || inRepairProblem;
    const onTO = v.availabilityStatus === "maintenance" || workByV.has(v.id);
    const vTrips = trips.filter((t) => t.assignedVehicleId && tripTarget.get(t.assignedVehicleId) === v.id);
    const activeTrip = vTrips.find((t) => ON_LINE_TRIP_STATUSES.includes(t.status));
    const atTerminal = Boolean(activeTrip && (activeTrip.status === "at_pickup" || activeTrip.status === "at_dropoff"));
    const onTripNow = Boolean(activeTrip && !atTerminal);
    const tel = telematicsByV.get(v.id);
    const lastGlo = tel?.lastGlonassAt || v.odometerUpdatedAt;
    const lastInsp = inspRows.find((i) => i.vehicleId === v.id || i.trailerId === v.id);
    const recentlyMoving = lastGlo != null && lastGlo >= movingLimit && v.gpsEnabled;
    const onLine = !banned && !inRepair && !onTO && (!!activeTrip || recentlyMoving);
    const techReady = !banned && !critical && !inRepair && !onTO;
    const withoutDriver = v.vehicleKind !== "trailer" && !v.driverId;
    const readyForTrip = techReady && !withoutDriver && !activeTrip;
    const underContainer = Boolean(
      v.vehicleKind === "trailer" && activeTrip && (activeTrip.status === "loaded" || activeTrip.status === "at_dropoff")
    );

    let status: FleetSummaryVehicleRow["status"] = "free";
    if (banned) status = "banned";
    else if (inRepair) status = "repair";
    else if (onTO) status = "maintenance";
    else if (critical) status = "critical";
    else if (onLine) status = "on_line";
    else status = "free";

    if (status === "on_line") fleetOnLine += 1;
    else if (status === "repair") fleetRepair += 1;
    else if (status === "maintenance") fleetMaint += 1;
    else if (status === "critical" || status === "banned") fleetCritical += 1;
    else fleetFree += 1;
    if (onTripNow) fleetOnTrip += 1;
    if (atTerminal) fleetAtTerminal += 1;
    if (withoutDriver) fleetNoDriver += 1;
    if (v.vehicleKind === "trailer") {
      if (underContainer) fleetUnderContainer += 1;
      else if (techReady) fleetEmptyTrailers += 1;
    }
    readyDenom += 1;
    if (techReady) techReadyCount += 1;
    if (readyForTrip) readyForTripCount += 1;

    const a = accOf(curByV, v.id);
    const hours = sampleHours(samplesByV.get(v.id));
    const tripHours = vTrips
      .filter((t) => ON_LINE_TRIP_STATUSES.includes(t.status) || PERIOD_TRIP_STATUSES.includes(t.status))
      .reduce((s, t) => {
        const start = t.actualDepartureAt || t.plannedDepartureAt || t.createdAt;
        const end = t.actualArrivalAt || now;
        return s + overlapHours(start, end, period.start, period.end);
      }, 0);
    const hoursOnLine = Math.max(hours.moving + hours.idleOn, tripHours);
    if (techReady) {
      utilHours += hoursOnLine;
      utilDenom += periodHours;
    }

    let repairHours = 0;
    for (const p of problemsByV.get(v.id) || []) {
      const isRepair = REPAIR_PROBLEM_STATUSES.includes(p.status) || Boolean(p.repairStartedAt);
      if (!isRepair) continue;
      const start = p.repairStartedAt || p.discoveredAt;
      const end = p.resolvedAt || p.closedAt || now;
      const h = overlapHours(start, end, period.start, period.end);
      if (h <= 0.02) continue;
      repairHours += h;
      idleEvents.push({
        id: `repair-${p.id}`,
        vehicleId: v.id,
        vehicleLabel: vehicleLabel(v),
        plate: v.truckNumber,
        reason: "repair",
        location: null,
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        hours: round1(h),
        comment: p.title,
      });
      const days = clipIsoDays(start, end, period.fromIso, period.toIso);
      const share = days.length ? h / days.length : h;
      for (const day of days) addIdleDay(day, "repair", share);
    }

    let loadingHours = 0;
    for (const t of vTrips) {
      if (t.status !== "at_pickup" && t.status !== "at_dropoff") continue;
      const start = t.actualDepartureAt || t.plannedDepartureAt || t.createdAt;
      const end = t.actualArrivalAt || now;
      const h = overlapHours(start, end, period.start, period.end);
      if (h <= 0.02) continue;
      loadingHours += h;
      idleEvents.push({
        id: `load-${t.id}`,
        vehicleId: v.id,
        vehicleLabel: vehicleLabel(v),
        plate: v.truckNumber,
        reason: "loading",
        location: t.status === "at_pickup" ? t.startCity : t.endCity,
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        hours: round1(h),
        comment: t.status === "at_pickup" ? "Погрузка" : "Выгрузка",
      });
      const days = clipIsoDays(start, end, period.fromIso, period.toIso);
      const share = days.length ? h / days.length : h;
      for (const day of days) addIdleDay(day, "loading", share);
    }

    let waitingHours = 0;
    for (const t of vTrips) {
      if (t.status !== "accepted" && t.status !== "assigned") continue;
      const start = t.plannedDepartureAt || t.createdAt;
      const end = t.actualDepartureAt || now;
      const h = overlapHours(start, end, period.start, period.end);
      if (h <= 0.02) continue;
      waitingHours += h;
      idleEvents.push({
        id: `wait-${t.id}`,
        vehicleId: v.id,
        vehicleLabel: vehicleLabel(v),
        plate: v.truckNumber,
        reason: "waitingTrip",
        location: t.startCity,
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        hours: round1(h),
        comment: "Ожидание назначенного рейса",
      });
      const days = clipIsoDays(start, end, period.fromIso, period.toIso);
      const share = days.length ? h / days.length : h;
      for (const day of days) addIdleDay(day, "waitingTrip", share);
    }

    let technicalHours = 0;
    for (const w of workOrders.filter((w) => w.vehicleId === v.id)) {
      const start = w.workStartedAt || w.createdAt;
      const end = w.workEndedAt || now;
      const h = overlapHours(start, end, period.start, period.end);
      if (h <= 0.02) continue;
      technicalHours += h;
      idleEvents.push({
        id: `to-${v.id}-${w.createdAt.toISOString()}`,
        vehicleId: v.id,
        vehicleLabel: vehicleLabel(v),
        plate: v.truckNumber,
        reason: "technical",
        location: null,
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        hours: round1(h),
        comment: "Плановое ТО / заказ-наряд",
      });
      const days = clipIsoDays(start, end, period.fromIso, period.toIso);
      const share = days.length ? h / days.length : h;
      for (const day of days) addIdleDay(day, "technical", share);
    }

    const attributed = repairHours + loadingHours + waitingHours + technicalHours;
    const telematicsIdle = hours.idleOn + hours.parked;
    const leftover = clamp0(telematicsIdle - attributed);
    const commercialEligible = techReady && !activeTrip;
    let commercial = 0;
    let otherIdle = 0;
    if (leftover > 0.02) {
      if (commercialEligible) commercial = leftover;
      else otherIdle = leftover;
      const reason: FleetIdleReason = commercialEligible ? "commercial" : "other";
      idleEvents.push({
        id: `${reason}-${v.id}`,
        vehicleId: v.id,
        vehicleLabel: vehicleLabel(v),
        plate: v.truckNumber,
        reason,
        location: null,
        startAt: period.start.toISOString(),
        endAt: new Date(period.start.getTime() + leftover * 3600000).toISOString(),
        hours: round1(leftover),
        comment: commercialEligible ? "Исправен, без заказа" : "Неклассифицированный простой",
      });
      const days = eachIsoDay(period.fromIso, period.toIso);
      const share = days.length ? leftover / days.length : leftover;
      for (const day of days) addIdleDay(day, reason, share);
    }

    const prv = accOf(prevByV, v.id);
    const prevHours = sampleHours(samplesPrevByV.get(v.id));
    prevIdleTotal += prevHours.idleOn + prevHours.parked + (prv.idleRepair || 0) + (prv.idleLoad || 0);

    const tripKm = a.loaded + a.empty;
    const gloKm = a.kmGlo;
    const fuelKm = a.fuelKm;
    const km = Math.max(gloKm, tripKm, fuelKm);
    const loadedKm = a.loaded;
    const emptyKm = a.empty;
    const otherKm = clamp0(km - loadedKm - emptyKm);

    const fuelCost = a.fuelCost;
    const repairCost = a.repairExp || a.financeRepair;
    const tiresCost = a.tiresExp;
    const maintCost = a.maintExp;
    const isTrailerUnit = v.vehicleKind === "trailer";
    const expenseTotal = isTrailerUnit
      ? repairCost + tiresCost + maintCost + a.otherExp
      : fuelCost + a.platon + a.avtodor + repairCost + tiresCost + maintCost + a.otherExp + a.financeOther;
    const revenue = isTrailerUnit ? 0 : a.revenue;
    const margin = isTrailerUnit ? 0 : revenue - expenseTotal;
    const fuelPer100 =
      a.fuelCons.length > 0
        ? round1(a.fuelCons.reduce((s, n) => s + n, 0) / a.fuelCons.length)
        : a.fuelKm >= 20
          ? round1((a.fuelL / a.fuelKm) * 100)
          : km >= 20 && a.fuelL > 0
            ? round1((a.fuelL / km) * 100)
            : null;
    const fuelNorm = dieselNormLPer100(parseFuelSettings(v.fuelSettings));
    const fuelOver =
      fuelPer100 != null && fuelNorm != null && fuelPer100 > fuelNorm * (1 + OVERCONSUMPTION_PCT / 100);

    const lastDut = tel?.lastDutAt || null;
    const lastCan = tel?.lastCanAt || null;
    const glonassStale = v.vehicleKind !== "trailer" && Boolean(v.gpsEnabled) && (!lastGlo || lastGlo < staleLimit);

    ranking.push({
      id: v.id,
      label: vehicleLabel(v),
      plate: v.truckNumber,
      make: v.make || (v.makeModel ? v.makeModel.split(" ")[0] : null),
      model: v.model || null,
      kind: v.vehicleKind,
      driverName: v.driver?.fullName || null,
      status,
      statusLabel: atTerminal ? "На терминале" : onTripNow ? "В рейсе" : statusLabel(status),
      km: round1(km),
      loadedKm: round1(loadedKm),
      emptyKm: round1(emptyKm),
      otherKm: round1(otherKm),
      emptyShare: km > 0 ? round1((emptyKm / km) * 100) : null,
      trips: a.trips,
      revenue: money(revenue),
      expenses: money(expenseTotal),
      margin: money(margin),
      marginPct: isTrailerUnit || revenue <= 0 ? null : round1((margin / revenue) * 100),
      perKmRevenue: isTrailerUnit || km <= 0 ? null : round1(revenue / km),
      perKmExpenses: isTrailerUnit || km <= 0 ? null : round1(expenseTotal / km),
      perKmMargin: isTrailerUnit || km <= 0 ? null : round1(margin / km),
      fuelL: round1(a.fuelL),
      fuelCost: money(fuelCost),
      fuelPer100,
      fuelNorm,
      fuelOver,
      hoursOnLine: round1(hoursOnLine),
      hoursMoving: hours.moving,
      hoursIdleOn: hours.idleOn,
      hoursParked: hours.parked,
      idle: {
        loading: round1(loadingHours),
        repair: round1(repairHours),
        waitingTrip: round1(waitingHours),
        technical: round1(technicalHours),
        other: round1(otherIdle),
        commercial: round1(commercial),
      },
      expense: {
        fuel: money(fuelCost),
        platon: money(a.platon),
        avtodor: money(a.avtodor),
        repair: money(repairCost + maintCost),
        tires: money(tiresCost),
        other: money(a.otherExp + a.financeOther),
      },
      ready: techReady,
      banned,
      critical,
      withoutDriver,
      glonassStale,
      lastGlonassAt: lastGlo ? lastGlo.toISOString() : null,
      lastDutAt: lastDut ? lastDut.toISOString() : null,
      lastCanAt: lastCan ? lastCan.toISOString() : null,
      lastInspectionAt: lastInsp?.performedAt.toISOString() || null,
      lastInspectionResult: lastInsp?.result || null,
      missedInspections: missedInspTasks.filter((t) => t.vehicleId === v.id || t.trailerId === v.id).length,
      accidents: (accidentsByV.get(v.id) || []).length,
      accidentDamage: money(
        (accidentsByV.get(v.id) || []).reduce((s, a) => s + asNum(a.estimatedDamage) + asNum(a.claimedAmount), 0)
      ),
      accidentPayout: money((accidentsByV.get(v.id) || []).reduce((s, a) => s + asNum(a.paidAmount), 0)),
      accidentCompanyCost: money(
        expenses
          .filter((e) => e.vehicleId === v.id && (e.category === "accident" || e.category === "repair") && inRange(e.occurredAt, period.start, period.end))
          .reduce((s, e) => s + asNum(e.amount), 0)
      ),
      accidentDowntimeDays: round1(
        (accidentsByV.get(v.id) || []).reduce((s, a) => {
          const start = a.unavailableFrom || a.occurredAt;
          const end = a.unavailableUntil || a.returnedToLineAt || now;
          return s + overlapHours(start, end, period.start, period.end);
        }, 0) / 24
      ),
    });
  }

  const sum = (fn: (r: FleetSummaryVehicleRow) => number) => ranking.reduce((s, r) => s + fn(r), 0);
  const km = sum((r) => r.km);
  const loadedKm = sum((r) => r.loadedKm);
  const emptyKm = sum((r) => r.emptyKm);
  const otherKm = sum((r) => r.otherKm);
  const tripsN = sum((r) => r.trips);
  const revenue = sum((r) => r.revenue);
  const expensesN = sum((r) => r.expenses);
  const margin = sum((r) => r.margin);
  const hoursOnLine = sum((r) => r.hoursOnLine);
  const fuelL = sum((r) => r.fuelL);
  const fuelCost = sum((r) => r.fuelCost);
  const repairTo = sum((r) => r.expense.repair);

  const prevKm = [...prevByV.values()].reduce((s, a) => s + Math.max(a.kmGlo, a.loaded + a.empty, a.fuelKm), 0);
  const prevLoaded = [...prevByV.values()].reduce((s, a) => s + a.loaded, 0);
  const prevEmpty = [...prevByV.values()].reduce((s, a) => s + a.empty, 0);
  const prevTrips = [...prevByV.values()].reduce((s, a) => s + a.trips, 0);
  const prevRevenue = [...prevByV.values()].reduce((s, a) => s + a.revenue, 0);
  const prevExpenses = [...prevByV.values()].reduce((s, a) => {
    const exp =
      a.fuelCost + a.platon + a.avtodor + (a.repairExp || a.financeRepair) + a.tiresExp + a.maintExp + a.otherExp + a.financeOther;
    return s + exp;
  }, 0);
  const prevMargin = prevRevenue - prevExpenses;
  const prevRepair = [...prevByV.values()].reduce((s, a) => s + (a.repairExp || a.financeRepair) + a.maintExp, 0);
  const prevKmTot = prevKm || prevLoaded + prevEmpty;
  const prevEmptyShare = prevKmTot > 0 ? (prevEmpty / prevKmTot) * 100 : 0;
  const emptyShare = km > 0 ? (emptyKm / km) * 100 : null;

  const activeWithTrips = ranking.filter((r) => r.trips > 0).length;
  const fuelCons = ranking.map((r) => r.fuelPer100).filter((n): n is number => n != null);
  const avgPer100 = fuelCons.length ? round1(fuelCons.reduce((s, n) => s + n, 0) / fuelCons.length) : null;
  const norms = ranking.map((r) => r.fuelNorm).filter((n): n is number => n != null);
  const fleetNorm = norms.length ? round1(norms.reduce((s, n) => s + n, 0) / norms.length) : null;
  const overVehicles = ranking
    .filter((r) => r.fuelOver && r.fuelPer100 != null && r.fuelNorm != null)
    .map((r) => ({
      id: r.id,
      label: r.label,
      consumption: r.fuelPer100!,
      norm: r.fuelNorm!,
      pct: round1(((r.fuelPer100! - r.fuelNorm!) / r.fuelNorm!) * 100),
    }))
    .sort((a, b) => b.pct - a.pct);

  const days = eachIsoDay(period.fromIso, period.toIso);
  for (const p of problems) {
    const vid = p.vehicleId || p.trailerId;
    if (!vid || !idSet.has(vid)) continue;
    const openRepair = REPAIR_PROBLEM_STATUSES.includes(p.status);
    const closedRepair = Boolean(p.repairStartedAt);
    if (!openRepair && !closedRepair) continue;
    const start = p.repairStartedAt || p.discoveredAt;
    const end = p.resolvedAt || p.closedAt || now;
    for (const day of clipIsoDays(start, end, period.fromIso, period.toIso)) {
      const set = repairByDay.get(day) || new Set();
      set.add(vid);
      repairByDay.set(day, set);
    }
  }
  for (const r of ranking) {
    if (r.status === "repair" || r.status === "maintenance") {
      const set = repairByDay.get(period.toIso) || new Set();
      set.add(r.id);
      repairByDay.set(period.toIso, set);
    }
  }

  const mileageChart = days.map((day) => {
    const d = dayMileage.get(day) || { loaded: 0, empty: 0, other: 0 };
    const attributed = d.loaded + d.empty;
    return {
      day,
      loaded: round1(d.loaded),
      empty: round1(d.empty),
      other: round1(clamp0(d.other - attributed)),
    };
  });

  const loadChart = days.map((day) => {
    const repair = new Set(repairByDay.get(day) || []);
    const onLine = new Set<string>();
    for (const id of movingByDay.get(day) || []) {
      if (!repair.has(id)) onLine.add(id);
    }
    for (const id of tripByDayVehicle.get(day) || []) {
      if (!repair.has(id)) onLine.add(id);
    }
    const used = onLine.size + repair.size;
    const free = Math.max(0, ranking.length - used);
    return { day, onLine: onLine.size, free, repair: repair.size };
  });

  const economyChart = days.map((day) => {
    const d = dayEconomy.get(day) || { revenue: 0, expenses: 0 };
    return {
      day,
      revenue: money(d.revenue),
      expenses: money(d.expenses),
      margin: money(d.revenue - d.expenses),
    };
  });

  const fuelChart = days.map((day) => {
    const d = dayFuel.get(day);
    const dut = dayDut.get(day);
    const fromRefuel = d
      ? d.cons.length
        ? round1(d.cons.reduce((s, n) => s + n, 0) / d.cons.length)
        : d.km >= 20
          ? round1((d.liters / d.km) * 100)
          : null
      : null;
    const fromDut = dut && dut.km >= 20 ? round1((dut.liters / dut.km) * 100) : null;
    const consumption = fromRefuel ?? fromDut;
    return { day, consumption, norm: fleetNorm };
  });

  const availVehicleDays = loadChart.reduce((s, d) => s + d.onLine + d.free, 0);
  const workVehicleDays = loadChart.reduce((s, d) => s + d.onLine, 0);
  const utilizationPct = availVehicleDays > 0 ? Math.round((workVehicleDays / availVehicleDays) * 100) : null;

  const upcoming30 = new Date(now.getTime() + 30 * 86400000);
  let maintUpcoming = 0;
  let maintOverdue = 0;
  let maintCost = 0;
  let nearestDays: number | null = null;
  const overdueToVehicles = new Set<string>();
  for (const v of vehicles) {
    for (const r of reminderByV.get(v.id) || []) {
      if (!r.enabled) continue;
      const st = computeMaintenanceStatus(r, v, now);
      const cost = asNum(r.estimatedLaborCost) + asNum(r.estimatedPartsCost);
      if (st.status === "overdue") {
        maintOverdue += 1;
        overdueToVehicles.add(v.id);
        maintCost += cost;
      } else if (st.status === "soon" || st.status === "due") {
        maintUpcoming += 1;
        maintCost += cost;
        if (st.forecastDays != null && (nearestDays == null || st.forecastDays < nearestDays)) nearestDays = st.forecastDays;
      } else if (st.forecastDate && st.forecastDate <= upcoming30) {
        maintUpcoming += 1;
        maintCost += cost;
        if (st.forecastDays != null && (nearestDays == null || st.forecastDays < nearestDays)) nearestDays = st.forecastDays;
      }
    }
  }

  const openProblems = problems.filter((p) =>
    ACTIVE_PROBLEM_STATUSES.includes(p.status as (typeof ACTIVE_PROBLEM_STATUSES)[number])
  );
  const problemOverdue = openProblems.filter((p) => p.dueDate && p.dueDate < now).length;
  const problemCritical = openProblems.filter((p) => p.priority === "critical").length;
  const bannedVehicles = new Set(
    openProblems.filter((p) => p.operationBan || p.operationPermission === "banned").map((p) => p.vehicleId || p.trailerId)
  );

  const telematicsStale = ranking
    .filter((r) => r.kind !== "trailer" && r.glonassStale)
    .map((r) => {
      const last = r.lastGlonassAt || r.lastDutAt || r.lastCanAt;
      const hours = last ? round1((now.getTime() - new Date(last).getTime()) / 3600000) : null;
      return {
        id: r.id,
        label: r.label,
        lastGlonassAt: r.lastGlonassAt,
        lastDutAt: r.lastDutAt,
        lastCanAt: r.lastCanAt,
        hours,
      };
    })
    .sort((a, b) => (b.hours || 999) - (a.hours || 999));

  const repairMedian = (() => {
    const vals = ranking.map((r) => r.expense.repair).sort((a, b) => a - b);
    if (!vals.length) return 0;
    return vals[Math.floor(vals.length / 2)];
  })();

  const attention: FleetSummaryAttention[] = [];
  const pushAtt = (a: Omit<FleetSummaryAttention, "group" | "since"> & { since?: string | null }) => {
    const item: FleetSummaryAttention = {
      ...a,
      group: attentionGroup(a.kind),
      since: a.since ?? null,
    };
    if (attention.some((x) => x.vehicleId === item.vehicleId && x.kind === item.kind)) return;
    attention.push(item);
  };

  for (const r of ranking) {
    const openCrit = (problemsByV.get(r.id) || []).find(
      (p) =>
        ACTIVE_PROBLEM_STATUSES.includes(p.status as (typeof ACTIVE_PROBLEM_STATUSES)[number]) && p.priority === "critical"
    );
    if (openCrit) {
      pushAtt({
        id: `crit-${openCrit.id}`,
        kind: "critical_fault",
        severity: "critical",
        vehicleId: r.id,
        vehicleLabel: r.label,
        title: "Критическая неисправность",
        subtitle: openCrit.title,
        href: `/carrier/fleet/maintenance?id=${openCrit.id}`,
        since: openCrit.discoveredAt.toISOString(),
      });
    }
    if (overdueToVehicles.has(r.id)) {
      pushAtt({
        id: `to-${r.id}`,
        kind: "overdue_to",
        severity: "warning",
        vehicleId: r.id,
        vehicleLabel: r.label,
        title: "Просроченное ТО",
        subtitle: "Плановое обслуживание просрочено",
        href: `/carrier/fleet/service-reminders?status=overdue&vehicleId=${r.id}`,
      });
    }
    if (r.fuelOver && r.fuelPer100 != null && r.fuelNorm != null) {
      const pct = round1(((r.fuelPer100 - r.fuelNorm) / r.fuelNorm) * 100);
      pushAtt({
        id: `fuel-${r.id}`,
        kind: "fuel_over",
        severity: "warning",
        vehicleId: r.id,
        vehicleLabel: r.label,
        title: `Перерасход топлива +${pct}%`,
        subtitle: `${r.fuelPer100} л/100 км при норме ${r.fuelNorm}`,
        href: `/carrier/fleet/fuel?vehicleId=${r.id}&deviation=1`,
      });
    }
    const drain = alerts.find((a) => a.vehicleId === r.id && a.kind === "possible_drain");
    if (drain) {
      pushAtt({
        id: `drain-${drain.id}`,
        kind: "possible_drain",
        severity: "critical",
        vehicleId: r.id,
        vehicleLabel: r.label,
        title: "Возможный слив топлива",
        subtitle: drain.title,
        href: `/carrier/fleet/fuel?vehicleId=${r.id}&deviation=1`,
      });
    }
    const tireForV = tireSoon.filter((t) => t.vehicleId === r.id).length;
    if (tireForV > 0) {
      pushAtt({
        id: `tire-${r.id}`,
        kind: "tires",
        severity: "warning",
        vehicleId: r.id,
        vehicleLabel: r.label,
        title: "Шины требуют замены",
        subtitle: `${tireForV} шт. в ближайшее время`,
        href: `/carrier/fleet/tires?tab=replace&vehicleId=${r.id}`,
      });
    }
    const idleWarnHours = Math.max(COMMERCIAL_IDLE_WARN_HOURS, Math.round(periodHours * 0.35));
    if (r.idle.commercial >= idleWarnHours && r.ready) {
      pushAtt({
        id: `idle-${r.id}`,
        kind: "long_idle",
        severity: "info",
        vehicleId: r.id,
        vehicleLabel: r.label,
        title: "Долгий коммерческий простой",
        subtitle: `${Math.round(r.idle.commercial)} ч исправный и без рейса`,
        href: `/carrier/fleet/analytics?idle=1&vehicleId=${r.id}`,
      });
    }
    if (repairMedian > 0 && r.expense.repair >= repairMedian * REPAIR_SPIKE_RATIO && r.expense.repair > 20000) {
      pushAtt({
        id: `exp-${r.id}`,
        kind: "expense_spike",
        severity: "warning",
        vehicleId: r.id,
        vehicleLabel: r.label,
        title: "Высокие расходы на ремонт",
        subtitle: `${money(r.expense.repair).toLocaleString("ru-RU")} ₽ за период`,
        href: `/carrier/fleet/maintenance?vehicleId=${r.id}`,
      });
    }
    if (r.accidents > 0) {
      pushAtt({
        id: `acc-${r.id}`,
        kind: "accident",
        severity: r.accidentDowntimeDays > 0 ? "warning" : "info",
        vehicleId: r.id,
        vehicleLabel: r.label,
        title: "Происшествия за период",
        subtitle: `${r.accidents} сл. · ущерб ${money(r.accidentDamage).toLocaleString("ru-RU")} ₽ · выплачено ${money(r.accidentPayout).toLocaleString("ru-RU")} ₽ · простой ${r.accidentDowntimeDays} дн.`,
        href: `/carrier/fleet/accidents?vehicleId=${r.id}`,
      });
    }
    if (r.glonassStale && r.kind !== "trailer") {
      pushAtt({
        id: `glo-${r.id}`,
        kind: "glonass_stale",
        severity: "warning",
        vehicleId: r.id,
        vehicleLabel: r.label,
        title: "Нет актуальных данных ГЛОНАСС",
        subtitle: r.lastGlonassAt
          ? `Последнее сообщение ${new Date(r.lastGlonassAt).toLocaleString("ru-RU")}`
          : "Телематика не передаёт данные",
        href: `/carrier/settings/integrations`,
      });
    }
    if (r.missedInspections > 0) {
      pushAtt({
        id: `insp-miss-${r.id}`,
        kind: "missed_inspection",
        severity: "warning",
        vehicleId: r.id,
        vehicleLabel: r.label,
        title: "Пропущен обязательный осмотр",
        subtitle: r.lastInspectionAt
          ? `Последний осмотр ${new Date(r.lastInspectionAt).toLocaleString("ru-RU")}`
          : "Нет обязательного осмотра",
        href: `/carrier/fleet/driver-inspections?vehicleId=${r.id}&result=missed`,
      });
    }
  }

  const severityRank = { critical: 0, warning: 1, info: 2 };
  attention.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  const economyRows = ranking.filter(
    (r) => r.kind !== "trailer" && (r.km > 0 || r.trips > 0 || r.revenue !== 0 || r.expenses !== 0)
  );
  const sortedDesc = [...economyRows].sort((a, b) => b.margin - a.margin);
  const topMargin = sortedDesc.slice(0, 5).map((r) => ({ id: r.id, label: r.label, margin: r.margin, hasData: true }));
  const negatives = economyRows.filter((r) => r.margin < 0).sort((a, b) => a.margin - b.margin);
  const bottomSource = negatives.length
    ? negatives.slice(0, 5)
    : [...sortedDesc].reverse().filter((r) => !topMargin.some((t) => t.id === r.id)).slice(0, 5);
  const bottomMargin = bottomSource.map((r) => ({ id: r.id, label: r.label, margin: r.margin, hasData: true }));

  const topAttention = attention.slice(0, 4).map((a) => ({
    id: a.vehicleId,
    label: a.vehicleLabel,
    reason: a.title,
    href: a.href,
  }));

  const idleHours = {
    loading: round1(sum((r) => r.idle.loading)),
    repair: round1(sum((r) => r.idle.repair)),
    waitingTrip: round1(sum((r) => r.idle.waitingTrip)),
    technical: round1(sum((r) => r.idle.technical)),
    other: round1(sum((r) => r.idle.other)),
    commercial: round1(sum((r) => r.idle.commercial)),
  };
  const idleTotal = round1(
    idleHours.loading + idleHours.repair + idleHours.waitingTrip + idleHours.technical + idleHours.other + idleHours.commercial
  );
  const vehiclesWithIdle = ranking.filter(
    (r) => r.idle.loading + r.idle.repair + r.idle.waitingTrip + r.idle.technical + r.idle.other + r.idle.commercial > 0.05
  ).length;
  const idle = {
    ...idleHours,
    total: idleTotal,
    vehiclesWithIdle,
    avgPerVehicle: vehiclesWithIdle ? round1(idleTotal / vehiclesWithIdle) : 0,
    totalDelta: delta(idleTotal, prevIdleTotal),
    events: idleEvents.sort((a, b) => (a.startAt < b.startAt ? 1 : -1)).slice(0, 400),
    byDay: days.map((day) => {
      const d = idleDayMap.get(day) || {
        loading: 0,
        waitingTrip: 0,
        repair: 0,
        technical: 0,
        other: 0,
        commercial: 0,
      };
      return {
        day,
        loading: round1(d.loading),
        waitingTrip: round1(d.waitingTrip),
        repair: round1(d.repair),
        technical: round1(d.technical),
        other: round1(d.other),
        commercial: round1(d.commercial),
      };
    }),
  };

  const attentionGroups = [
    { key: "critical", label: "Критические", count: attention.filter((a) => a.group === "critical").length, severity: "critical" as const },
    { key: "idle", label: "Простои", count: attention.filter((a) => a.group === "idle").length, severity: "info" as const },
    { key: "telematics", label: "Проблемы с данными", count: attention.filter((a) => a.group === "telematics").length, severity: "warning" as const },
    { key: "maintenance", label: "ТО", count: attention.filter((a) => a.group === "maintenance").length, severity: "warning" as const },
  ].filter((g) => g.count > 0);

  const trucks = ranking.filter((r) => r.kind !== "trailer");
  const revenuePerVehicle = trucks.length ? money(revenue / trucks.length) : null;
  const marginPerVehicle = trucks.length ? money(margin / trucks.length) : null;
  const lastSyncAt = ranking.reduce<string | null>((best, r) => {
    const at = r.lastGlonassAt || r.lastDutAt || r.lastCanAt;
    if (!at) return best;
    if (!best || at > best) return at;
    return best;
  }, null);

  return {
    period: {
      key: period.key,
      from: period.fromIso,
      to: period.toIso,
      prevFrom: prev.fromIso,
      prevTo: prev.toIso,
      days: period.days,
      label: period.label,
    },
    generatedAt: new Date().toISOString(),
    filters: {
      kind,
      make: effectiveMake,
      vehicleId: vehicleIdFilter,
      q: filters.q || "",
      makes,
      groups,
      vehicles: byKind.map((v) => ({
        id: v.id,
        label: vehicleLabel(v),
        plate: v.truckNumber,
        make: v.make || vehicleMake(v) || null,
        kind: v.vehicleKind,
      })),
    },
    fleet: {
      total: ranking.length,
      onLine: fleetOnLine,
      onTrip: fleetOnTrip,
      atTerminal: fleetAtTerminal,
      free: fleetFree,
      repair: fleetRepair,
      maintenance: fleetMaint,
      critical: fleetCritical,
      withoutDriver: fleetNoDriver,
      underContainer: fleetUnderContainer,
      emptyTrailers: fleetEmptyTrailers,
      techReady: techReadyCount,
      readyForTrip: readyForTripCount,
      readinessPct: readyDenom ? Math.round((techReadyCount / readyDenom) * 100) : 0,
      readyForTripPct: readyDenom ? Math.round((readyForTripCount / readyDenom) * 100) : 0,
    },
    kpis: {
      km: round1(km),
      kmDelta: delta(km, prevKmTot),
      loadedKm: round1(loadedKm),
      emptyKm: round1(emptyKm),
      otherKm: round1(otherKm),
      emptyShare: emptyShare != null ? round1(emptyShare) : null,
      emptyShareDelta: emptyShare != null ? delta(emptyShare, prevEmptyShare) : null,
      trips: tripsN,
      tripsDelta: delta(tripsN, prevTrips),
      tripsPerActive: activeWithTrips ? round1(tripsN / activeWithTrips) : null,
      utilizationPct,
      hoursOnLine: round1(hoursOnLine),
      revenue: money(revenue),
      revenueDelta: delta(revenue, prevRevenue),
      expenses: money(expensesN),
      expensesDelta: delta(expensesN, prevExpenses),
      margin: money(margin),
      marginDelta: delta(margin, prevMargin),
      marginPct: revenue > 0 ? round1((margin / revenue) * 100) : null,
      revenuePerVehicle,
      marginPerVehicle,
      perKm: km > 0 ? round1(margin / km) : null,
      repairToCost: money(repairTo),
      repairToCostDelta: delta(repairTo, prevRepair),
      commercialIdleHours: idle.commercial,
    },
    charts: {
      mileage: mileageChart,
      load: loadChart,
      economy: economyChart,
      fuel: fuelChart,
    },
    idle,
    fuel: {
      liters: round1(fuelL),
      cost: money(fuelCost),
      avgPer100,
      costPerKm: km > 0 ? round2(fuelCost / km) : null,
      overCount: overVehicles.length,
      overVehicles,
      norm: fleetNorm,
    },
    maintenance: {
      upcoming30: maintUpcoming,
      overdue: maintOverdue,
      upcomingCost: money(maintCost),
      nearestDays,
    },
    problems: {
      open: openProblems.length,
      critical: problemCritical,
      overdue: problemOverdue,
      banned: [...bannedVehicles].filter(Boolean).length,
    },
    tires: {
      soonReplace: tireSoon.filter((t) => !t.vehicleId || idSet.has(t.vehicleId)).length,
      budget: Math.round(tireSoon.filter((t) => !t.vehicleId || idSet.has(t.vehicleId)).reduce((s, t) => s + t.price, 0)),
    },
    telematics: {
      staleCount: telematicsStale.length,
      lastSyncAt,
      vehicles: telematicsStale,
    },
    attention,
    attentionGroups,
    topMargin,
    bottomMargin,
    topAttention,
    ranking: [...ranking].sort((a, b) => b.margin - a.margin),
    economyAvailable: kind !== "trailer",
  };
}

export async function buildFleetVehicleDetail(
  companyId: string,
  vehicleId: string,
  filters: FleetSummaryFilters
): Promise<FleetVehicleDetail | null> {
  const summary = await buildFleetSummary(companyId, { ...filters, vehicleId });
  const vehicle = summary.ranking[0];
  if (!vehicle) return null;

  const now = new Date();
  const todayIso = moscowTodayIso(now);
  const [ty, tm] = todayIso.split("-").map(Number);
  const months: Array<{ key: string; month: string; revenue: number; expenses: number; margin: number }> = [];
  for (let i = 5; i >= 0; i--) {
    const dt = new Date(Date.UTC(ty, tm - 1 - i, 1));
    const year = dt.getUTCFullYear();
    const month = dt.getUTCMonth() + 1;
    months.push({
      key: `${year}-${pad2(month)}`,
      month: dt.toLocaleDateString("ru-RU", { month: "short", timeZone: "UTC" }),
      revenue: 0,
      expenses: 0,
      margin: 0,
    });
  }
  const start = moscowDayStart(`${months[0].key}-01`);
  const trips = await prisma.trip.findMany({
    where: { carrierCompanyId: companyId, assignedVehicleId: vehicleId },
    select: {
      id: true,
      status: true,
      startCity: true,
      endCity: true,
      createdAt: true,
      actualArrivalAt: true,
      actualDepartureAt: true,
      revenue: true,
      emptyMilesBefore: true,
      loadedMiles: true,
      emptyMilesAfter: true,
      financeRecord: { select: { revenueAmount: true, platonCost: true, avtodorCost: true, repairCost: true, extraCosts: true } },
      order: { select: { ratePrice: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 40,
  });
  const expenses = await prisma.vehicleExpense.findMany({
    where: { companyId, vehicleId, occurredAt: { gte: start } },
    select: { amount: true, occurredAt: true },
  });
  const fuel = await prisma.fuelRefuel.findMany({
    where: {
      companyId,
      vehicleId,
      status: { not: "cancelled" },
      kind: { in: ["refuel", "detected_refuel"] },
      refueledAt: { gte: start },
    },
    select: { totalAmount: true, refueledAt: true },
  });

  for (const t of trips) {
    const at = t.actualArrivalAt || t.actualDepartureAt || t.createdAt;
    const row = months.find((m) => m.key === isoFromDateInMoscow(at).slice(0, 7));
    if (!row) continue;
    row.revenue += asNum(t.revenue) || asNum(t.financeRecord?.revenueAmount) || asNum(t.order.ratePrice);
    row.expenses +=
      asNum(t.financeRecord?.platonCost) + asNum(t.financeRecord?.avtodorCost) + asNum(t.financeRecord?.repairCost) + asNum(t.financeRecord?.extraCosts);
  }
  for (const e of expenses) {
    const row = months.find((m) => m.key === isoFromDateInMoscow(e.occurredAt).slice(0, 7));
    if (row) row.expenses += asNum(e.amount);
  }
  for (const f of fuel) {
    const row = months.find((m) => m.key === isoFromDateInMoscow(f.refueledAt).slice(0, 7));
    if (row) row.expenses += asNum(f.totalAmount);
  }
  for (const m of months) m.margin = money(m.revenue - m.expenses);

  return {
    vehicle,
    monthly: months.map((m) => ({ month: m.month, revenue: money(m.revenue), expenses: money(m.expenses), margin: m.margin })),
    trips: trips.slice(0, 12).map((t) => {
      const km = (t.loadedMiles || 0) + (t.emptyMilesBefore || 0) + (t.emptyMilesAfter || 0);
      return {
        id: t.id,
        route: `${t.startCity} → ${t.endCity}`,
        status: t.status,
        revenue: money(asNum(t.revenue) || asNum(t.financeRecord?.revenueAmount) || asNum(t.order.ratePrice)),
        km: round1(km),
        loadedKm: round1(t.loadedMiles || 0),
        emptyKm: round1((t.emptyMilesBefore || 0) + (t.emptyMilesAfter || 0)),
        at: (t.actualArrivalAt || t.actualDepartureAt || t.createdAt).toISOString(),
      };
    }),
  };
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}
