import { Prisma, type TripStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { decimalToNumber } from "@/lib/utils";
import { dieselNormLPer100, parseFuelSettings } from "@/lib/fuel-options";
import { IDLE_L_PER_HOUR, OVERCONSUMPTION_PCT } from "@/lib/fuel-control-options";
import { ACTIVE_PROBLEM_STATUSES } from "@/lib/fleet-problem-options";
import {
  eachIsoDay,
  isoFromDateInMoscow,
  resolveFleetSummaryPeriod,
  resolvePreviousAnalogous,
  type FleetSummaryPeriodKey,
} from "@/lib/fleet-summary-period";
import {
  DISCIPLINE_EVENT_TYPES,
  DRIVER_DOC_WARN_DAYS,
  DRIVER_DOC_WATCH_TYPES,
  DRIVER_RATING_DEFAULTS,
  EXTERNAL_DELAY_RE,
  accidentFaultLabel,
  normalizeRatingWeights,
  scoreToStars,
  type DriverRatingWeights,
  type DriverSummaryStatus,
} from "@/lib/driver-summary-options";

const ON_LINE_TRIP_STATUSES: TripStatus[] = [
  "en_route",
  "at_pickup",
  "loaded",
  "at_dropoff",
  "unloaded",
  "returned",
];

const COMPLETED_TRIP_STATUSES: TripStatus[] = ["completed", "unloaded", "returned", "awaiting_documents"];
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
  "issue",
];

const SAMPLE_MINUTES = 5;
const MAX_DAILY_GLONASS_KM = 1800;
const GLONASS_FRESH_MS = 30 * 60 * 1000;
const SPEED_GAP_MS = 20 * 60 * 1000;
const LATE_STATUS_MS = 2 * 3600 * 1000;
const EMPTY_ID = "00000000-0000-0000-0000-000000000000";

export type DriverSummaryFilters = {
  period?: string | null;
  from?: string | null;
  to?: string | null;
  driverId?: string | null;
  vehicleId?: string | null;
  group?: string | null;
  status?: string | null;
  tripType?: string | null;
  hasViolations?: string | null;
  hasAccident?: string | null;
  hasFuelDeviation?: string | null;
  q?: string | null;
};

export type Delta = { abs: number; pct: number | null };

export type DriverSummaryAttention = {
  id: string;
  kind:
    | "fuel_over"
    | "possible_drain"
    | "speeding"
    | "missed_inspection"
    | "unpaid_fine"
    | "accident"
    | "expired_docs"
    | "problematic_trips"
    | "open_problems";
  severity: "critical" | "warning" | "info";
  driverId: string;
  driverName: string;
  title: string;
  subtitle: string;
  href: string;
};

export type DriverSummaryRow = {
  id: string;
  name: string;
  vehicleId: string | null;
  vehicleLabel: string;
  plate: string | null;
  group: string | null;
  status: DriverSummaryStatus;
  statusLabel: string;
  tripsCompleted: number;
  tripsActive: number;
  tripsIssue: number;
  km: number;
  loadedKm: number;
  emptyKm: number;
  emptyShare: number | null;
  hoursWorked: number;
  hoursMoving: number;
  hoursIdleOn: number;
  hoursParked: number;
  idle: {
    client: number;
    technical: number;
    driver: number;
    road: number;
    other: number;
  };
  revenue: number;
  expenses: number;
  margin: number;
  marginPct: number | null;
  perKmMargin: number | null;
  fuelL: number;
  fuelPer100: number | null;
  fuelNorm: number | null;
  fuelOver: boolean;
  idleFuelL: number | null;
  drainSuspects: number;
  speedingEvents: number;
  speedingMaxKmh: number | null;
  harshAvailable: boolean;
  violations: number;
  accidents: number;
  accidentsDriverFault: number;
  finesCount: number;
  finesAmount: number;
  finesUnpaid: number;
  finesPaid: number;
  finesAppealed: number;
  inspections: number;
  inspectionFaults: number;
  inspectionSkips: number;
  disciplinePct: number | null;
  checkpointPct: number | null;
  checkpointLate: number;
  avgTripHours: number | null;
  avgTripHoursDelta: number | null;
  rating: number;
  ratingSafety: number;
  ratingEconomy: number;
  ratingDiscipline: number;
  ratingFulfillment: number;
  accrued: number | null;
  openVehicleProblems: number;
  vehicleHref: string | null;
  attentionCount: number;
};

export type DriverSummaryPayload = {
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
    driverId: string;
    vehicleId: string;
    group: string;
    status: string;
    tripType: string;
    hasViolations: boolean;
    hasAccident: boolean;
    hasFuelDeviation: boolean;
    q: string;
    groups: string[];
    drivers: Array<{ id: string; name: string }>;
    vehicles: Array<{ id: string; label: string; plate: string }>;
  };
  weights: DriverRatingWeights & { speedLimitKmh: number };
  staff: {
    total: number;
    active: number;
    onTrip: number;
    noVehicle: number;
    attention: number;
    avgRating: number | null;
    activeDelta: Delta | null;
    onTripDelta: Delta | null;
    noVehicleDelta: Delta | null;
    attentionDelta: Delta | null;
    ratingDelta: Delta | null;
  };
  kpis: {
    trips: number;
    tripsDelta: Delta | null;
    km: number;
    kmDelta: Delta | null;
    loadedKm: number;
    emptyKm: number;
    emptyShare: number | null;
    revenue: number;
    revenueDelta: Delta | null;
    expenses: number;
    margin: number;
    marginDelta: Delta | null;
    fuelPer100: number | null;
    fuelNorm: number | null;
  };
  charts: {
    tripsMileage: Array<{ day: string; trips: number; km: number }>;
    fuel: Array<{ day: string; consumption: number | null; norm: number | null }>;
    work: Array<{ day: string; onTrip: number; free: number; dayOff: number; noVehicle: number }>;
  };
  loadSplit: { loaded: number; empty: number; km: number };
  categoryAvg: { safety: number; economy: number; discipline: number; fulfillment: number };
  documents: Array<{
    driverId: string;
    driverName: string;
    type: string;
    label: string;
    expiry: string;
    daysLeft: number;
    href: string;
  }>;
  problematicTrips: Array<{
    id: string;
    driverId: string;
    driverName: string;
    route: string;
    reason: string;
    at: string;
    href: string;
  }>;
  deviations: Array<{
    driverId: string;
    driverName: string;
    kind: string;
    value: string;
    norm: string;
    href: string;
  }>;
  attention: DriverSummaryAttention[];
  topMargin: Array<{ id: string; name: string; margin: number; marginPct: number | null }>;
  ranking: DriverSummaryRow[];
};

export type DriverSummaryDetail = {
  driver: DriverSummaryRow;
  monthly: Array<{
    month: string;
    trips: number;
    km: number;
    fuelPer100: number | null;
    margin: number;
    violations: number;
  }>;
  vehicles: Array<{
    vehicleId: string;
    label: string;
    from: string;
    to: string;
    trips: number;
    km: number;
    margin: number;
    href: string;
  }>;
  trips: Array<{
    id: string;
    route: string;
    status: string;
    revenue: number;
    km: number;
    loadedKm: number;
    emptyKm: number;
    issue: boolean;
    externalDelay: boolean;
    delayMin: number | null;
    checkpoint: string | null;
    at: string;
    href: string;
  }>;
  fines: Array<{ id: string; article: string; amount: number; status: string; at: string; href: string }>;
  accidents: Array<{
    id: string;
    status: string;
    faultParty: string;
    faultLabel: string;
    at: string;
    href: string;
  }>;
  inspections: Array<{ id: string; title: string; faults: number; skips: number; at: string; href: string }>;
  attention: DriverSummaryAttention[];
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
function clamp100(n: number) {
  return Math.max(0, Math.min(100, n));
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

function overlapMs(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date) {
  const from = Math.max(aStart.getTime(), bStart.getTime());
  const to = Math.min(aEnd.getTime(), bEnd.getTime());
  return from < to ? to - from : 0;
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

function statusLabel(status: DriverSummaryStatus) {
  switch (status) {
    case "on_trip":
      return "В рейсе";
    case "free":
      return "Свободен";
    case "attention":
      return "Требует внимания";
    case "day_off":
      return "Выходной";
    case "no_vehicle":
      return "Без ТС";
    case "inactive":
      return "Неактивен";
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
};

type SpeedPoint = { vehicleId: string; recordedAt: Date; speedKmh: number };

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
      SUM(CASE WHEN (ignition_on IS DISTINCT FROM TRUE) AND (is_moving IS DISTINCT FROM TRUE) THEN 1 ELSE 0 END)::int AS parked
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
  }));
}

async function loadSpeedPoints(
  companyId: string,
  vehicleIds: string[],
  start: Date,
  end: Date,
  limit: number
): Promise<SpeedPoint[]> {
  if (!vehicleIds.length) return [];
  const rows = await prisma.$queryRaw<SpeedPoint[]>`
    SELECT vehicle_id AS "vehicleId", recorded_at AS "recordedAt", speed_kmh AS "speedKmh"
    FROM fuel_level_samples
    WHERE company_id = ${companyId}
      AND recorded_at >= ${start}
      AND recorded_at < ${end}
      AND vehicle_id IN (${Prisma.join(vehicleIds)})
      AND speed_kmh IS NOT NULL
      AND speed_kmh > ${limit}
    ORDER BY vehicle_id, recorded_at
  `;
  return rows.map((r) => ({
    vehicleId: r.vehicleId,
    recordedAt: new Date(r.recordedAt),
    speedKmh: Number(r.speedKmh) || 0,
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

function collapseSpeedEvents(points: SpeedPoint[], limit: number) {
  const byV = new Map<string, SpeedPoint[]>();
  for (const p of points) {
    const list = byV.get(p.vehicleId) || [];
    list.push(p);
    byV.set(p.vehicleId, list);
  }
  const events: Array<{ vehicleId: string; at: Date; maxKmh: number; durationMin: number }> = [];
  for (const [vehicleId, list] of byV) {
    let start: Date | null = null;
    let last: Date | null = null;
    let max = 0;
    const flush = () => {
      if (!start || !last) return;
      events.push({
        vehicleId,
        at: start,
        maxKmh: round1(max),
        durationMin: round1((last.getTime() - start.getTime()) / 60000),
      });
    };
    for (const p of list) {
      if (!start || !last || p.recordedAt.getTime() - last.getTime() > SPEED_GAP_MS) {
        flush();
        start = p.recordedAt;
        last = p.recordedAt;
        max = p.speedKmh;
      } else {
        last = p.recordedAt;
        if (p.speedKmh > max) max = p.speedKmh;
      }
    }
    flush();
  }
  return events.map((e) => ({ ...e, excess: round1(e.maxKmh - limit) }));
}

async function loadSettings(companyId: string) {
  const row = await prisma.driverAnalyticsSettings.findUnique({ where: { companyId } });
  const weights = normalizeRatingWeights(row);
  return {
    ...weights,
    speedLimitKmh: row?.speedLimitKmh && row.speedLimitKmh > 0 ? row.speedLimitKmh : DRIVER_RATING_DEFAULTS.speedLimitKmh,
  };
}

export async function saveDriverAnalyticsSettings(
  companyId: string,
  input: Partial<DriverRatingWeights> & { speedLimitKmh?: number }
) {
  const weights = normalizeRatingWeights(input);
  const speedLimitKmh =
    input.speedLimitKmh && input.speedLimitKmh > 20 && input.speedLimitKmh < 160
      ? input.speedLimitKmh
      : DRIVER_RATING_DEFAULTS.speedLimitKmh;
  const row = await prisma.driverAnalyticsSettings.upsert({
    where: { companyId },
    create: { companyId, ...weights, speedLimitKmh },
    update: { ...weights, speedLimitKmh },
  });
  return { ...normalizeRatingWeights(row), speedLimitKmh: row.speedLimitKmh };
}

type TripRow = {
  id: string;
  assignedDriverId: string | null;
  assignedDriver2Id: string | null;
  assignedVehicleId: string | null;
  status: TripStatus;
  tripType: string;
  startCity: string;
  endCity: string;
  createdAt: Date;
  actualDepartureAt: Date | null;
  actualArrivalAt: Date | null;
  plannedDepartureAt: Date | null;
  plannedArrivalAt: Date | null;
  emptyMilesBefore: number | null;
  loadedMiles: number | null;
  emptyMilesAfter: number | null;
  revenue: unknown;
  issueFlag: boolean;
  issueComment: string | null;
  financeRecord: {
    revenueAmount: unknown;
    driverPayment: unknown;
    fuelCostEstimate: unknown;
    tollCostEstimate: unknown;
    platonCost: unknown;
    avtodorCost: unknown;
    perDiemCost: unknown;
    repairCost: unknown;
    extraCosts: unknown;
    downtimeCost: unknown;
  } | null;
  order: { ratePrice: unknown } | null;
  events: Array<{ eventType: string; eventTime: Date; source: string; comment: string | null; geoLat: number | null }>;
};

function primaryDriverId(t: TripRow) {
  return t.assignedDriverId;
}

function markCheckpoint(a: Acc, planned: Date | null, actual: Date | null, external: boolean) {
  if (!planned || !actual) return;
  a.checkpointN += 1;
  const late = actual.getTime() - planned.getTime() > LATE_STATUS_MS;
  if (!late || external) a.checkpointOnTime += 1;
  else a.checkpointLate += 1;
}

function checkpointLabel(planned: Date | null, actual: Date | null, external: boolean): string | null {
  if (!planned || !actual) return null;
  const delayMin = Math.round((actual.getTime() - planned.getTime()) / 60000);
  if (delayMin <= 120) return "вовремя";
  if (external) return `внешняя задержка +${Math.round(delayMin / 60)} ч`;
  return `отклонение +${Math.round(delayMin / 60)} ч`;
}

function tripExternalDelay(t: TripRow) {
  if (t.events.some((e) => e.eventType === "delayed" && e.comment && EXTERNAL_DELAY_RE.test(e.comment))) return true;
  if (t.issueComment && EXTERNAL_DELAY_RE.test(t.issueComment)) return true;
  return false;
}

type Acc = {
  tripsCompleted: number;
  tripsActive: number;
  tripsIssue: number;
  loaded: number;
  empty: number;
  revenue: number;
  fuelL: number;
  fuelCost: number;
  fuelKm: number;
  fuelCons: number[];
  platon: number;
  avtodor: number;
  perDiem: number;
  repair: number;
  extra: number;
  idleClient: number;
  idleRoad: number;
  idleDriver: number;
  idleTech: number;
  drain: number;
  idleMinutes: number;
  accrued: number;
  tripHours: number;
  tripHoursN: number;
  timely: number;
  expected: number;
  checkpointN: number;
  checkpointOnTime: number;
  checkpointLate: number;
};

function emptyAcc(): Acc {
  return {
    tripsCompleted: 0,
    tripsActive: 0,
    tripsIssue: 0,
    loaded: 0,
    empty: 0,
    revenue: 0,
    fuelL: 0,
    fuelCost: 0,
    fuelKm: 0,
    fuelCons: [],
    platon: 0,
    avtodor: 0,
    perDiem: 0,
    repair: 0,
    extra: 0,
    idleClient: 0,
    idleRoad: 0,
    idleDriver: 0,
    idleTech: 0,
    drain: 0,
    idleMinutes: 0,
    accrued: 0,
    tripHours: 0,
    tripHoursN: 0,
    timely: 0,
    expected: 0,
    checkpointN: 0,
    checkpointOnTime: 0,
    checkpointLate: 0,
  };
}

export async function buildDriverSummary(companyId: string, filters: DriverSummaryFilters): Promise<DriverSummaryPayload> {
  const period = resolveFleetSummaryPeriod({ ...filters, period: filters.period || "7d" });
  const prev = resolvePreviousAnalogous(period);
  const now = new Date();
  const sixMonthsAgo = new Date(now.getTime() - 184 * 86400000);
  const settings = await loadSettings(companyId);

  const driversRaw = await prisma.driver.findMany({
    where: { companyId, status: { not: "dismissed" } },
    select: {
      id: true,
      fullName: true,
      status: true,
      assignedVehicleId: true,
      identityDocuments: {
        select: { documentType: true, expiryDate: true, series: true, number: true },
      },
      assignedVehicle: {
        select: {
          id: true,
          truckNumber: true,
          displayName: true,
          make: true,
          model: true,
          makeModel: true,
          vehicleGroup: true,
          fuelSettings: true,
          gpsEnabled: true,
          odometerUpdatedAt: true,
        },
      },
    },
    orderBy: { fullName: "asc" },
  });

  const vehiclesRaw = await prisma.vehicle.findMany({
    where: { companyId, vehicleKind: "truck" },
    select: {
      id: true,
      truckNumber: true,
      displayName: true,
      make: true,
      model: true,
      makeModel: true,
      vehicleGroup: true,
      fuelSettings: true,
      driverId: true,
      gpsEnabled: true,
      odometerUpdatedAt: true,
    },
  });
  const vehicleById = new Map(vehiclesRaw.map((v) => [v.id, v]));
  const vehicleIds = vehiclesRaw.map((v) => v.id);
  const idFilter = vehicleIds.length ? vehicleIds : [EMPTY_ID];
  const windowStart = prev.start < sixMonthsAgo ? prev.start : sixMonthsAgo;

  const [trips, fuelOps, problems, fines, accidents, inspections, missedTasks, telematics, alerts, samplesCur, samplesPrev, speedPoints] =
    await Promise.all([
      prisma.trip.findMany({
        where: {
          carrierCompanyId: companyId,
          OR: [
            { assignedDriverId: { not: null } },
            { assignedDriver2Id: { not: null } },
          ],
          AND: [
            {
              OR: [
                { createdAt: { gte: windowStart } },
                { actualDepartureAt: { gte: windowStart } },
                { actualArrivalAt: { gte: windowStart } },
                { status: { in: [...ON_LINE_TRIP_STATUSES, "accepted", "issue"] } },
              ],
            },
          ],
        },
        select: {
          id: true,
          assignedDriverId: true,
          assignedDriver2Id: true,
          assignedVehicleId: true,
          status: true,
          tripType: true,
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
          issueFlag: true,
          issueComment: true,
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
            },
          },
          order: { select: { ratePrice: true } },
          events: { select: { eventType: true, eventTime: true, source: true, comment: true, geoLat: true } },
        },
      }),
      prisma.fuelRefuel.findMany({
        where: {
          companyId,
          status: { not: "cancelled" },
          refueledAt: { gte: windowStart },
        },
        select: {
          id: true,
          driverId: true,
          vehicleId: true,
          kind: true,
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
        where: { companyId, status: { in: [...ACTIVE_PROBLEM_STATUSES] } },
        select: {
          id: true,
          driverId: true,
          vehicleId: true,
          title: true,
          status: true,
          priority: true,
          discoveredAt: true,
          repairStartedAt: true,
          resolvedAt: true,
          closedAt: true,
        },
      }),
      prisma.fine.findMany({
        where: { companyId, driverId: { not: null } },
        select: {
          id: true,
          driverId: true,
          article: true,
          amount: true,
          status: true,
          violationDate: true,
          dueDate: true,
        },
      }),
      prisma.accident.findMany({
        where: { companyId, driverId: { not: null } },
        select: {
          id: true,
          driverId: true,
          status: true,
          faultParty: true,
          occurredAt: true,
          eventType: true,
          description: true,
        },
      }),
      prisma.driverInspection.findMany({
        where: { companyId, driverId: { not: null }, performedAt: { gte: windowStart } },
        select: {
          id: true,
          driverId: true,
          title: true,
          skipsCount: true,
          faultsCount: true,
          problemsCount: true,
          performedAt: true,
          result: true,
          lifecycle: true,
        },
      }),
      prisma.inspectionTask.findMany({
        where: { companyId, status: "missed", missedAt: { gte: windowStart } },
        select: { driverId: true, missedAt: true },
      }),
      prisma.fuelTelematicsState.findMany({
        where: { companyId, vehicleId: { in: idFilter } },
        select: { vehicleId: true, lastGlonassAt: true },
      }),
      prisma.fuelAlert.findMany({
        where: { companyId, status: { in: ["open", "reviewing"] }, kind: { in: ["possible_drain", "overconsumption"] } },
        select: { id: true, vehicleId: true, kind: true, title: true, occurredAt: true },
      }),
      loadSampleAgg(companyId, vehicleIds, period.start, period.end),
      loadSampleAgg(companyId, vehicleIds, prev.start, prev.end),
      loadSpeedPoints(companyId, vehicleIds, period.start, period.end, settings.speedLimitKmh),
    ]);

  const typedTrips = trips as unknown as TripRow[];
  const telematicsByV = new Map(telematics.map((t) => [t.vehicleId, t]));

  type Interval = { driverId: string; vehicleId: string; start: Date; end: Date };
  const intervals: Interval[] = [];
  for (const t of typedTrips) {
    if (!t.assignedDriverId || !t.assignedVehicleId) continue;
    const win = tripWindow(t, now);
    intervals.push({ driverId: t.assignedDriverId, vehicleId: t.assignedVehicleId, start: win.start, end: win.end });
  }

  function driverForVehicleAt(vehicleId: string, at: Date): string | null {
    let best: Interval | null = null;
    let bestMs = 0;
    for (const iv of intervals) {
      if (iv.vehicleId !== vehicleId) continue;
      const ms = overlapMs(iv.start, iv.end, at, new Date(at.getTime() + 1));
      if (ms > bestMs) {
        bestMs = ms;
        best = iv;
      }
    }
    if (best) return best.driverId;
    const v = vehicleById.get(vehicleId);
    return v?.driverId || null;
  }

  function driverForVehicleDay(vehicleId: string, dayIso: string): string | null {
    const start = new Date(`${dayIso}T00:00:00+03:00`);
    const end = new Date(`${dayIso}T23:59:59+03:00`);
    const scores = new Map<string, number>();
    for (const iv of intervals) {
      if (iv.vehicleId !== vehicleId) continue;
      const ms = overlapMs(iv.start, iv.end, start, end);
      if (ms > 0) scores.set(iv.driverId, (scores.get(iv.driverId) || 0) + ms);
    }
    let top: string | null = null;
    let topMs = 0;
    for (const [id, ms] of scores) {
      if (ms > topMs) {
        top = id;
        topMs = ms;
      }
    }
    if (top) return top;
    return vehicleById.get(vehicleId)?.driverId || null;
  }

  const driverIdFilter = filters.driverId?.trim() || "";
  const vehicleIdFilter = filters.vehicleId?.trim() || "";
  const groupFilter = filters.group?.trim() || "";
  const statusFilter = filters.status?.trim() || "";
  const tripTypeFilter = filters.tripType?.trim() || "";
  const q = filters.q?.trim().toLowerCase() || "";
  const hasViolations = filters.hasViolations === "1" || filters.hasViolations === "true";
  const hasAccident = filters.hasAccident === "1" || filters.hasAccident === "true";
  const hasFuelDeviation = filters.hasFuelDeviation === "1" || filters.hasFuelDeviation === "true";

  const curByD = new Map<string, Acc>();
  const prevByD = new Map<string, Acc>();
  function accOf(map: Map<string, Acc>, id: string) {
    let a = map.get(id);
    if (!a) {
      a = emptyAcc();
      map.set(id, a);
    }
    return a;
  }

  const hoursByDriver = new Map<string, { moving: number; idleOn: number; parked: number; km: number }>();
  const hoursPrevByDriver = new Map<string, { km: number }>();
  function hoursOf(id: string) {
    let h = hoursByDriver.get(id);
    if (!h) {
      h = { moving: 0, idleOn: 0, parked: 0, km: 0 };
      hoursByDriver.set(id, h);
    }
    return h;
  }

  const dayTrips = new Map<string, number>();
  const dayKm = new Map<string, number>();
  const dayFuel = new Map<string, { cons: number[]; km: number; liters: number }>();
  const dayOnTrip = new Map<string, Set<string>>();
  const driverTripDays = new Map<string, Set<string>>();

  for (const s of samplesCur) {
    const driverId = driverForVehicleDay(s.vehicleId, s.day);
    if (!driverId) continue;
    const km = clamp0((s.odoMax || 0) - (s.odoMin || 0));
    const dayKmV = km > MAX_DAILY_GLONASS_KM ? 0 : km;
    const h = hoursFromSamples(s.moving, s.idleOn, s.parked, s.samples);
    const acc = hoursOf(driverId);
    acc.moving += h.moving;
    acc.idleOn += h.idleOn;
    acc.parked += h.parked;
    acc.km += dayKmV;
    dayKm.set(s.day, (dayKm.get(s.day) || 0) + dayKmV);
  }
  for (const s of samplesPrev) {
    const driverId = driverForVehicleDay(s.vehicleId, s.day);
    if (!driverId) continue;
    const km = clamp0((s.odoMax || 0) - (s.odoMin || 0));
    const dayKmV = km > MAX_DAILY_GLONASS_KM ? 0 : km;
    const row = hoursPrevByDriver.get(driverId) || { km: 0 };
    row.km += dayKmV;
    hoursPrevByDriver.set(driverId, row);
  }

  const speedEvents = collapseSpeedEvents(speedPoints, settings.speedLimitKmh);
  const speedByDriver = new Map<string, { count: number; max: number }>();
  for (const e of speedEvents) {
    const driverId = driverForVehicleAt(e.vehicleId, e.at);
    if (!driverId) continue;
    const row = speedByDriver.get(driverId) || { count: 0, max: 0 };
    row.count += 1;
    if (e.maxKmh > row.max) row.max = e.maxKmh;
    speedByDriver.set(driverId, row);
  }

  function applyTrip(a: Acc, t: TripRow, rangeStart: Date, rangeEnd: Date) {
    if (tripTypeFilter && t.tripType !== tripTypeFilter) return;
    const counted = PERIOD_TRIP_STATUSES.includes(t.status);
    if (!counted) return;
    if (COMPLETED_TRIP_STATUSES.includes(t.status)) a.tripsCompleted += 1;
    if (ON_LINE_TRIP_STATUSES.includes(t.status)) a.tripsActive += 1;
    const external = tripExternalDelay(t);
    if ((t.issueFlag || t.status === "issue") && !external) a.tripsIssue += 1;
    a.loaded += t.loadedMiles || 0;
    a.empty += (t.emptyMilesBefore || 0) + (t.emptyMilesAfter || 0);
    const revenue = asNum(t.revenue) || asNum(t.financeRecord?.revenueAmount) || asNum(t.order?.ratePrice);
    a.revenue += revenue;
    const fin = t.financeRecord;
    a.platon += asNum(fin?.platonCost);
    a.avtodor += asNum(fin?.avtodorCost);
    a.perDiem += asNum(fin?.perDiemCost);
    a.repair += asNum(fin?.repairCost);
    a.extra += asNum(fin?.extraCosts) + asNum(fin?.tollCostEstimate) + asNum(fin?.downtimeCost);
    a.accrued += asNum(fin?.driverPayment);
    const win = tripWindow(t, now);
    const hours = overlapHours(win.start, win.end, rangeStart, rangeEnd);
    if (hours > 0 && COMPLETED_TRIP_STATUSES.includes(t.status)) {
      a.tripHours += hours;
      a.tripHoursN += 1;
    }
    if (t.status === "at_pickup" || t.status === "at_dropoff") {
      a.idleClient += overlapHours(win.start, win.end, rangeStart, rangeEnd);
    }
    if (external) a.idleRoad += Math.min(hours, 6);

    const needed = DISCIPLINE_EVENT_TYPES;
    a.expected += needed.length;
    for (const type of needed) {
      const ev = t.events.find((e) => e.eventType === type);
      if (!ev) continue;
      const planned = type.includes("pickup") || type === "loaded" ? t.plannedDepartureAt : t.plannedArrivalAt;
      const late = planned ? ev.eventTime.getTime() - planned.getTime() > LATE_STATUS_MS : false;
      if (!late) a.timely += 1;
      else if (external) a.timely += 1;
      else a.idleDriver += 0.5;
    }
    markCheckpoint(a, t.plannedDepartureAt, t.actualDepartureAt, external);
    markCheckpoint(a, t.plannedArrivalAt, t.actualArrivalAt, external);
  }

  for (const t of typedTrips) {
    const did = primaryDriverId(t);
    if (!did) continue;
    const at = tripAt(t);
    const iso = isoFromDateInMoscow(at);
    if (inRange(at, period.start, period.end)) {
      applyTrip(accOf(curByD, did), t, period.start, period.end);
      if (PERIOD_TRIP_STATUSES.includes(t.status) && (!tripTypeFilter || t.tripType === tripTypeFilter)) {
        dayTrips.set(iso, (dayTrips.get(iso) || 0) + 1);
        const win = tripWindow(t, now);
        const spanStart = isoFromDateInMoscow(win.start < period.start ? period.start : win.start);
        const spanEnd = isoFromDateInMoscow(win.end >= period.end ? new Date(period.end.getTime() - 1) : win.end);
        for (const day of eachIsoDay(spanStart < period.fromIso ? period.fromIso : spanStart, spanEnd > period.toIso ? period.toIso : spanEnd)) {
          const set = dayOnTrip.get(day) || new Set();
          set.add(did);
          dayOnTrip.set(day, set);
          const ds = driverTripDays.get(did) || new Set();
          ds.add(day);
          driverTripDays.set(did, ds);
        }
      }
    } else if (inRange(at, prev.start, prev.end)) {
      applyTrip(accOf(prevByD, did), t, prev.start, prev.end);
    }
  }

  for (const op of fuelOps) {
    const driverId = op.driverId || driverForVehicleAt(op.vehicleId, op.refueledAt);
    if (!driverId) continue;
    const isRefuel = op.kind === "refuel" || op.kind === "detected_refuel";
    const apply = (a: Acc) => {
      if (isRefuel) {
        a.fuelL += op.volumeLiters;
        a.fuelCost += asNum(op.totalAmount);
        a.fuelKm += op.mileageDeltaKm || 0;
        if (op.consumptionLPer100km && op.consumptionLPer100km > 0) a.fuelCons.push(op.consumptionLPer100km);
      }
      if (op.kind === "drain_suspect") a.drain += 1;
      const flags = (op.flags || {}) as Record<string, unknown>;
      if (flags.possible_drain) a.drain += 1;
      if (op.kind === "idle") a.idleMinutes += op.idleMinutes || 0;
    };
    if (inRange(op.refueledAt, period.start, period.end)) {
      apply(accOf(curByD, driverId));
      if (isRefuel) {
        const iso = isoFromDateInMoscow(op.refueledAt);
        const df = dayFuel.get(iso) || { cons: [], km: 0, liters: 0 };
        if (op.consumptionLPer100km) df.cons.push(op.consumptionLPer100km);
        df.km += op.mileageDeltaKm || 0;
        df.liters += op.volumeLiters;
        dayFuel.set(iso, df);
      }
    } else if (inRange(op.refueledAt, prev.start, prev.end)) {
      apply(accOf(prevByD, driverId));
    }
  }

  for (const p of problems) {
    const driverId = p.driverId || (p.vehicleId ? vehicleById.get(p.vehicleId)?.driverId : null);
    if (!driverId) continue;
    const start = p.repairStartedAt || p.discoveredAt;
    const end = p.resolvedAt || p.closedAt || now;
    const hours = overlapHours(start, end, period.start, period.end);
    if (hours > 0) accOf(curByD, driverId).idleTech += hours;
  }

  const drainByVehicle = new Map<string, number>();
  for (const al of alerts) {
    if (al.kind === "possible_drain") drainByVehicle.set(al.vehicleId, (drainByVehicle.get(al.vehicleId) || 0) + 1);
  }
  for (const [vid, n] of drainByVehicle) {
    const driverId = vehicleById.get(vid)?.driverId;
    if (driverId) accOf(curByD, driverId).drain += n;
  }

  const finesPeriod = (dId: string, start: Date, end: Date) =>
    fines.filter((f) => f.driverId === dId && f.violationDate && inRange(f.violationDate, start, end));
  const accPeriod = (dId: string, start: Date, end: Date) =>
    accidents.filter((a) => a.driverId === dId && inRange(a.occurredAt, start, end));
  const inspPeriod = (dId: string, start: Date, end: Date) =>
    inspections.filter((i) => i.driverId === dId && inRange(i.performedAt, start, end));

  const attentionAll: DriverSummaryAttention[] = [];
  const documents: DriverSummaryPayload["documents"] = [];
  const problematicTrips: DriverSummaryPayload["problematicTrips"] = [];
  const deviations: DriverSummaryPayload["deviations"] = [];
  const ranking: DriverSummaryRow[] = [];
  const movingLimit = new Date(now.getTime() - GLONASS_FRESH_MS);

  for (const d of driversRaw) {
    const a = accOf(curByD, d.id);
    const hours = hoursByDriver.get(d.id) || { moving: 0, idleOn: 0, parked: 0, km: 0 };
    const tripKm = a.loaded + a.empty;
    const km = Math.max(hours.km, tripKm, a.fuelKm);
    const loadedKm = a.loaded;
    const emptyKm = a.empty;
    const fuelCost = a.fuelCost;
    const expenses = fuelCost + a.platon + a.avtodor + a.perDiem + a.repair + a.extra;
    const revenue = a.revenue;
    const margin = revenue - expenses;
    const fuelPer100 =
      a.fuelCons.length > 0
        ? round1(a.fuelCons.reduce((s, n) => s + n, 0) / a.fuelCons.length)
        : a.fuelKm >= 20
          ? round1((a.fuelL / a.fuelKm) * 100)
          : km >= 20 && a.fuelL > 0
            ? round1((a.fuelL / km) * 100)
            : null;
    const fuelNorm = d.assignedVehicle ? dieselNormLPer100(parseFuelSettings(d.assignedVehicle.fuelSettings)) : null;
    const fuelOver =
      fuelPer100 != null && fuelNorm != null && fuelPer100 > fuelNorm * (1 + OVERCONSUMPTION_PCT / 100);
    const periodFines = finesPeriod(d.id, period.start, period.end);
    const periodAcc = accPeriod(d.id, period.start, period.end);
    const periodInsp = inspPeriod(d.id, period.start, period.end);
    const speed = speedByDriver.get(d.id) || { count: 0, max: 0 };
    const openProblems = problems.filter((p) => p.driverId === d.id || (d.assignedVehicleId && p.vehicleId === d.assignedVehicleId));
    const activeTrip = typedTrips.find(
      (t) => t.assignedDriverId === d.id && ON_LINE_TRIP_STATUSES.includes(t.status)
    );
    const tel = d.assignedVehicleId ? telematicsByV.get(d.assignedVehicleId) : null;
    const lastGlo = tel?.lastGlonassAt || d.assignedVehicle?.odometerUpdatedAt;
    const recentlyMoving = lastGlo != null && lastGlo >= movingLimit && !!d.assignedVehicle?.gpsEnabled;
    const onTrip = !!activeTrip || recentlyMoving;

    const docItems = d.identityDocuments.filter((doc) =>
      DRIVER_DOC_WATCH_TYPES.some((t) => t.value === doc.documentType)
    );
    const expiredDocs = docItems.filter((doc) => {
      if (!doc.expiryDate) return false;
      const left = (doc.expiryDate.getTime() - now.getTime()) / 86400000;
      return left <= DRIVER_DOC_WARN_DAYS;
    });
    for (const doc of expiredDocs) {
      const left = Math.round((doc.expiryDate!.getTime() - now.getTime()) / 86400000);
      documents.push({
        driverId: d.id,
        driverName: d.fullName,
        type: doc.documentType,
        label: DRIVER_DOC_WATCH_TYPES.find((t) => t.value === doc.documentType)?.label || doc.documentType,
        expiry: doc.expiryDate!.toISOString().slice(0, 10),
        daysLeft: left,
        href: `/carrier/fleet?tab=drivers&driverId=${d.id}`,
      });
    }

    const missedInspections = missedTasks.filter(
      (t) => t.driverId === d.id && t.missedAt && inRange(t.missedAt, period.start, period.end)
    ).length;
    const unpaidFines = periodFines.filter((f) => f.status === "unpaid");
    const drainCount = a.drain;

    const hrefFuel = `/carrier/fleet/fuel?driverId=${d.id}&from=${period.fromIso}&to=${period.toIso}`;
    const hrefFines = `/carrier/fleet/fines?driverId=${d.id}&from=${period.fromIso}&to=${period.toIso}`;
    const hrefAcc = `/carrier/fleet/accidents?driverId=${d.id}`;
    const hrefInsp = `/carrier/fleet/driver-inspections?driverId=${d.id}&from=${period.fromIso}&to=${period.toIso}`;
    const hrefSelf = `/carrier/analytics?driverId=${d.id}&period=${period.key}`;

    const localAtt: DriverSummaryAttention[] = [];
    if (fuelOver && fuelPer100 != null && fuelNorm != null) {
      localAtt.push({
        id: `${d.id}-fuel`,
        kind: "fuel_over",
        severity: "warning",
        driverId: d.id,
        driverName: d.fullName,
        title: "Высокий расход топлива",
        subtitle: `${fuelPer100} л/100 км при норме ${fuelNorm}`,
        href: hrefFuel,
      });
      deviations.push({
        driverId: d.id,
        driverName: d.fullName,
        kind: "Высокий расход топлива",
        value: `${fuelPer100} л/100`,
        norm: `${fuelNorm} л/100`,
        href: hrefFuel,
      });
    }
    if (drainCount > 0) {
      localAtt.push({
        id: `${d.id}-drain`,
        kind: "possible_drain",
        severity: "warning",
        driverId: d.id,
        driverName: d.fullName,
        title: "Возможный слив — требует проверки",
        subtitle: `${drainCount} сигнал(ов)`,
        href: hrefFuel + "&deviation=possible_drain",
      });
    }
    if (speed.count > 0) {
      localAtt.push({
        id: `${d.id}-speed`,
        kind: "speeding",
        severity: "warning",
        driverId: d.id,
        driverName: d.fullName,
        title: "Превышение скорости",
        subtitle: `${speed.count} событий, макс. ${Math.round(speed.max)} км/ч`,
        href: hrefSelf,
      });
      deviations.push({
        driverId: d.id,
        driverName: d.fullName,
        kind: "Превышение скорости",
        value: `${Math.round(speed.max)} км/ч`,
        norm: `${settings.speedLimitKmh} км/ч`,
        href: hrefSelf,
      });
    }
    if (missedInspections > 0) {
      localAtt.push({
        id: `${d.id}-insp`,
        kind: "missed_inspection",
        severity: "warning",
        driverId: d.id,
        driverName: d.fullName,
        title: "Пропущенные осмотры",
        subtitle: `${missedInspections}`,
        href: hrefInsp,
      });
    }
    if (unpaidFines.length) {
      const sumFine = unpaidFines.reduce((s, f) => s + asNum(f.amount), 0);
      localAtt.push({
        id: `${d.id}-fine`,
        kind: "unpaid_fine",
        severity: unpaidFines.some((f) => f.dueDate && f.dueDate < now) ? "critical" : "warning",
        driverId: d.id,
        driverName: d.fullName,
        title: "Неоплаченный штраф",
        subtitle: `${unpaidFines.length} · ${Math.round(sumFine).toLocaleString("ru-RU")} ₽`,
        href: hrefFines,
      });
    }
    if (periodAcc.length) {
      localAtt.push({
        id: `${d.id}-acc`,
        kind: "accident",
        severity: periodAcc.some((x) => x.faultParty === "driver") ? "critical" : "info",
        driverId: d.id,
        driverName: d.fullName,
        title: "ДТП за период",
        subtitle: periodAcc
          .map((x) => `${x.status}, ответственность: ${accidentFaultLabel(x.faultParty)}`)
          .join("; "),
        href: hrefAcc,
      });
    }
    if (expiredDocs.length) {
      localAtt.push({
        id: `${d.id}-docs`,
        kind: "expired_docs",
        severity: expiredDocs.some((doc) => doc.expiryDate && doc.expiryDate < now) ? "critical" : "warning",
        driverId: d.id,
        driverName: d.fullName,
        title: "Документы с истекающим сроком",
        subtitle: expiredDocs.map((doc) => DRIVER_DOC_WATCH_TYPES.find((t) => t.value === doc.documentType)?.label || doc.documentType).join(", "),
        href: `/carrier/fleet?tab=drivers&driverId=${d.id}`,
      });
    }
    if (a.tripsIssue > 0) {
      localAtt.push({
        id: `${d.id}-trips`,
        kind: "problematic_trips",
        severity: "warning",
        driverId: d.id,
        driverName: d.fullName,
        title: "Проблемные рейсы",
        subtitle: `${a.tripsIssue}`,
        href: `/carrier/analytics?driverId=${d.id}&period=${period.key}&problems=1`,
      });
    }
    if (openProblems.some((p) => p.priority === "critical")) {
      localAtt.push({
        id: `${d.id}-prob`,
        kind: "open_problems",
        severity: "critical",
        driverId: d.id,
        driverName: d.fullName,
        title: "Открытые проблемы ТС",
        subtitle: `${openProblems.length}`,
        href: d.assignedVehicleId ? `/carrier/fleet/maintenance?vehicleId=${d.assignedVehicleId}` : "/carrier/fleet/maintenance",
      });
    }
    attentionAll.push(...localAtt);

    for (const t of typedTrips) {
      if (t.assignedDriverId !== d.id) continue;
      if (!inRange(tripAt(t), period.start, period.end)) continue;
      const external = tripExternalDelay(t);
      if (!(t.issueFlag || t.status === "issue")) continue;
      problematicTrips.push({
        id: t.id,
        driverId: d.id,
        driverName: d.fullName,
        route: `${t.startCity} → ${t.endCity}`,
        reason: external ? "Внешняя причина" : t.issueComment || "Отклонение рейса",
        at: tripAt(t).toISOString(),
        href: `/carrier/trips/${t.id}`,
      });
    }

    const driverFaultAcc = periodAcc.filter((x) => x.faultParty === "driver").length;
    let safety = 100;
    safety -= driverFaultAcc * 18;
    safety -= Math.min(40, speed.count * 5);
    safety -= Math.min(20, unpaidFines.length * 4);
    safety = clamp100(safety);

    let economy = 100;
    if (fuelOver && fuelPer100 != null && fuelNorm) {
      economy -= Math.min(35, ((fuelPer100 - fuelNorm) / fuelNorm) * 100);
    }
    const idleShare = hours.moving + hours.idleOn > 0 ? hours.idleOn / (hours.moving + hours.idleOn) : 0;
    if (hours.idleOn > 8 && idleShare > 0.25) economy -= Math.min(15, (idleShare - 0.25) * 40);
    economy = clamp100(economy);

    let discipline = 100;
    discipline -= Math.min(30, missedInspections * 8);
    if (a.expected > 0) {
      const pct = a.timely / a.expected;
      discipline -= Math.round((1 - pct) * 25);
    }
    if (expiredDocs.some((doc) => doc.expiryDate && doc.expiryDate < now)) discipline -= 15;
    else if (expiredDocs.length) discipline -= 6;
    const foundFaults = periodInsp.reduce((s, i) => s + i.faultsCount, 0);
    if (foundFaults > 0) discipline = clamp100(discipline + Math.min(10, foundFaults * 2));
    discipline = clamp100(discipline);

    const assignedInPeriod = a.tripsCompleted + a.tripsActive + a.tripsIssue;
    let fulfillment = assignedInPeriod === 0 ? 70 : clamp100((a.tripsCompleted / Math.max(1, assignedInPeriod)) * 100);
    fulfillment -= Math.min(24, a.tripsIssue * 8);
    fulfillment = clamp100(fulfillment);

    const w = settings;
    const overall = safety * w.safetyWeight + economy * w.economyWeight + discipline * w.disciplineWeight + fulfillment * w.fulfillmentWeight;
    const rating = scoreToStars(overall);

    let status: DriverSummaryStatus = "free";
    if (d.status === "vacation" || d.status === "sick_leave") status = "day_off";
    else if (d.status === "inactive" || d.status === "dismissed") status = "inactive";
    else if (onTrip) status = "on_trip";
    else if (localAtt.length) status = "attention";
    else if (!d.assignedVehicleId) status = "no_vehicle";
    else status = "free";

    const hoursWorked = Math.max(hours.moving + hours.idleOn, a.tripHours);
    const idleOther = clamp0(hours.parked + hours.idleOn - a.idleClient - a.idleTech - a.idleRoad - a.idleDriver);

    ranking.push({
      id: d.id,
      name: d.fullName,
      vehicleId: d.assignedVehicleId,
      vehicleLabel: d.assignedVehicle ? vehicleLabel(d.assignedVehicle) : "—",
      plate: d.assignedVehicle?.truckNumber || null,
      group: d.assignedVehicle?.vehicleGroup || null,
      status,
      statusLabel: statusLabel(status),
      tripsCompleted: a.tripsCompleted,
      tripsActive: a.tripsActive,
      tripsIssue: a.tripsIssue,
      km: round1(km),
      loadedKm: round1(loadedKm),
      emptyKm: round1(emptyKm),
      emptyShare: km > 0 ? round1((emptyKm / km) * 100) : null,
      hoursWorked: round1(hoursWorked),
      hoursMoving: round1(hours.moving),
      hoursIdleOn: round1(hours.idleOn),
      hoursParked: round1(hours.parked),
      idle: {
        client: round1(a.idleClient),
        technical: round1(a.idleTech),
        driver: round1(a.idleDriver),
        road: round1(a.idleRoad),
        other: round1(idleOther),
      },
      revenue: money(revenue),
      expenses: money(expenses),
      margin: money(margin),
      marginPct: revenue > 0 ? round1((margin / revenue) * 100) : null,
      perKmMargin: km > 0 ? round1(margin / km) : null,
      fuelL: round1(a.fuelL),
      fuelPer100,
      fuelNorm,
      fuelOver,
      idleFuelL: hours.idleOn > 0 ? round1(hours.idleOn * IDLE_L_PER_HOUR) : a.idleMinutes > 0 ? round1((a.idleMinutes / 60) * IDLE_L_PER_HOUR) : null,
      drainSuspects: drainCount,
      speedingEvents: speed.count,
      speedingMaxKmh: speed.max > 0 ? round1(speed.max) : null,
      harshAvailable: false,
      violations: speed.count + unpaidFines.length,
      accidents: periodAcc.length,
      accidentsDriverFault: driverFaultAcc,
      finesCount: periodFines.length,
      finesAmount: money(periodFines.reduce((s, f) => s + asNum(f.amount), 0)),
      finesUnpaid: unpaidFines.length,
      finesPaid: periodFines.filter((f) => f.status === "paid").length,
      finesAppealed: periodFines.filter((f) => f.status === "appealed").length,
      inspections: periodInsp.length,
      inspectionFaults: periodInsp.reduce((s, i) => s + i.faultsCount, 0),
      inspectionSkips: missedInspections,
      disciplinePct: a.expected > 0 ? round1((a.timely / a.expected) * 100) : null,
      checkpointPct: a.checkpointN > 0 ? round1((a.checkpointOnTime / a.checkpointN) * 100) : null,
      checkpointLate: a.checkpointLate,
      avgTripHours: a.tripHoursN > 0 ? round1(a.tripHours / a.tripHoursN) : null,
      avgTripHoursDelta:
        a.tripHoursN > 0 && (prevByD.get(d.id)?.tripHoursN || 0) > 0
          ? round1(a.tripHours / a.tripHoursN - (prevByD.get(d.id)!.tripHours / prevByD.get(d.id)!.tripHoursN))
          : null,
      rating,
      ratingSafety: scoreToStars(safety),
      ratingEconomy: scoreToStars(economy),
      ratingDiscipline: scoreToStars(discipline),
      ratingFulfillment: scoreToStars(fulfillment),
      accrued: a.accrued > 0 ? money(a.accrued) : null,
      openVehicleProblems: openProblems.length,
      vehicleHref: d.assignedVehicleId ? `/carrier/fleet?tab=fleet&vehicleId=${d.assignedVehicleId}` : null,
      attentionCount: localAtt.length,
    });
  }

  let filtered = ranking;
  if (driverIdFilter) filtered = filtered.filter((r) => r.id === driverIdFilter);
  if (vehicleIdFilter) filtered = filtered.filter((r) => r.vehicleId === vehicleIdFilter);
  if (groupFilter) filtered = filtered.filter((r) => r.group === groupFilter);
  if (statusFilter) filtered = filtered.filter((r) => r.status === statusFilter);
  if (q) filtered = filtered.filter((r) => r.name.toLowerCase().includes(q) || (r.vehicleLabel || "").toLowerCase().includes(q));
  if (hasViolations) filtered = filtered.filter((r) => r.violations > 0 || r.speedingEvents > 0);
  if (hasAccident) filtered = filtered.filter((r) => r.accidents > 0);
  if (hasFuelDeviation) filtered = filtered.filter((r) => r.fuelOver || r.drainSuspects > 0);
  if (tripTypeFilter) {
    const ids = new Set(
      typedTrips.filter((t) => t.tripType === tripTypeFilter && t.assignedDriverId).map((t) => t.assignedDriverId as string)
    );
    filtered = filtered.filter((r) => ids.has(r.id));
  }

  const idSet = new Set(filtered.map((r) => r.id));
  const attention = attentionAll.filter((a) => idSet.has(a.driverId));
  const docsOut = documents.filter((d) => idSet.has(d.driverId)).sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 8);
  const problemsOut = problematicTrips.filter((t) => idSet.has(t.driverId)).slice(0, 12);
  const deviationsOut = deviations.filter((d) => idSet.has(d.driverId)).slice(0, 8);

  const sum = (fn: (r: DriverSummaryRow) => number) => filtered.reduce((s, r) => s + fn(r), 0);
  const tripsN = sum((r) => r.tripsCompleted);
  const km = sum((r) => r.km);
  const loadedKm = sum((r) => r.loadedKm);
  const emptyKm = sum((r) => r.emptyKm);
  const revenue = sum((r) => r.revenue);
  const expenses = sum((r) => r.expenses);
  const margin = sum((r) => r.margin);

  const prevTrips = [...prevByD.entries()].filter(([id]) => idSet.has(id)).reduce((s, [, a]) => s + a.tripsCompleted, 0);
  const prevKm = [...hoursPrevByDriver.entries()].filter(([id]) => idSet.has(id)).reduce((s, [, a]) => s + a.km, 0);
  const prevRevenue = [...prevByD.entries()].filter(([id]) => idSet.has(id)).reduce((s, [, a]) => s + a.revenue, 0);
  const prevMargin = [...prevByD.entries()]
    .filter(([id]) => idSet.has(id))
    .reduce((s, [, a]) => s + (a.revenue - (a.fuelCost + a.platon + a.avtodor + a.perDiem + a.repair + a.extra)), 0);

  const fuelCons = filtered.map((r) => r.fuelPer100).filter((n): n is number => n != null);
  const avgFuel = fuelCons.length ? round1(fuelCons.reduce((s, n) => s + n, 0) / fuelCons.length) : null;
  const norms = filtered.map((r) => r.fuelNorm).filter((n): n is number => n != null);
  const avgNorm = norms.length ? round1(norms.reduce((s, n) => s + n, 0) / norms.length) : null;

  const active = filtered.filter((r) => r.status !== "inactive" && r.status !== "day_off").length;
  const onTrip = filtered.filter((r) => r.status === "on_trip").length;
  const noVehicle = filtered.filter((r) => r.status === "no_vehicle" || !r.vehicleId).length;
  const attentionN = filtered.filter((r) => r.attentionCount > 0).length;
  const ratings = filtered.map((r) => r.rating);
  const avgRating = ratings.length ? round2(ratings.reduce((s, n) => s + n, 0) / ratings.length) : null;

  const days = eachIsoDay(period.fromIso, period.toIso);
  const dayOffIds = new Set(filtered.filter((r) => r.status === "day_off").map((r) => r.id));
  const noVehIds = new Set(filtered.filter((r) => !r.vehicleId && r.status !== "day_off").map((r) => r.id));
  const workChart = days.map((day) => {
    const on = new Set([...(dayOnTrip.get(day) || [])].filter((id) => idSet.has(id)));
    const off = [...dayOffIds].filter((id) => !on.has(id)).length;
    const noV = [...noVehIds].filter((id) => !on.has(id)).length;
    const free = Math.max(0, filtered.length - on.size - off - noV);
    return { day, onTrip: on.size, free, dayOff: off, noVehicle: noV };
  });

  const tripsMileage = days.map((day) => ({
    day,
    trips: dayTrips.get(day) || 0,
    km: round1(dayKm.get(day) || 0),
  }));

  const fuelChart = days.map((day) => {
    const df = dayFuel.get(day);
    const cons =
      df && df.cons.length
        ? round1(df.cons.reduce((s, n) => s + n, 0) / df.cons.length)
        : df && df.km >= 10
          ? round1((df.liters / df.km) * 100)
          : null;
    return { day, consumption: cons, norm: avgNorm };
  });

  const cat = {
    safety: ratings.length ? round2(filtered.reduce((s, r) => s + r.ratingSafety, 0) / filtered.length) : 0,
    economy: ratings.length ? round2(filtered.reduce((s, r) => s + r.ratingEconomy, 0) / filtered.length) : 0,
    discipline: ratings.length ? round2(filtered.reduce((s, r) => s + r.ratingDiscipline, 0) / filtered.length) : 0,
    fulfillment: ratings.length ? round2(filtered.reduce((s, r) => s + r.ratingFulfillment, 0) / filtered.length) : 0,
  };

  const groups = [...new Set(driversRaw.map((d) => d.assignedVehicle?.vehicleGroup).filter((x): x is string => !!x))].sort((a, b) =>
    a.localeCompare(b, "ru")
  );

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
      driverId: driverIdFilter,
      vehicleId: vehicleIdFilter,
      group: groupFilter,
      status: statusFilter,
      tripType: tripTypeFilter,
      hasViolations,
      hasAccident,
      hasFuelDeviation,
      q,
      groups,
      drivers: driversRaw.map((d) => ({ id: d.id, name: d.fullName })),
      vehicles: vehiclesRaw.map((v) => ({ id: v.id, label: vehicleLabel(v), plate: v.truckNumber })),
    },
    weights: settings,
    staff: {
      total: filtered.length,
      active,
      onTrip,
      noVehicle,
      attention: attentionN,
      avgRating,
      activeDelta: null,
      onTripDelta: null,
      noVehicleDelta: null,
      attentionDelta: null,
      ratingDelta: null,
    },
    kpis: {
      trips: tripsN,
      tripsDelta: delta(tripsN, prevTrips),
      km: round1(km),
      kmDelta: delta(km, prevKm),
      loadedKm: round1(loadedKm),
      emptyKm: round1(emptyKm),
      emptyShare: km > 0 ? round1((emptyKm / km) * 100) : null,
      revenue: money(revenue),
      revenueDelta: delta(revenue, prevRevenue),
      expenses: money(expenses),
      margin: money(margin),
      marginDelta: delta(margin, prevMargin),
      fuelPer100: avgFuel,
      fuelNorm: avgNorm,
    },
    charts: { tripsMileage, fuel: fuelChart, work: workChart },
    loadSplit: { loaded: round1(loadedKm), empty: round1(emptyKm), km: round1(km) },
    categoryAvg: cat,
    documents: docsOut,
    problematicTrips: problemsOut,
    deviations: deviationsOut,
    attention,
    topMargin: [...filtered].sort((a, b) => b.margin - a.margin).slice(0, 5).map((r) => ({ id: r.id, name: r.name, margin: r.margin, marginPct: r.marginPct })),
    ranking: filtered,
  };
}

export async function buildDriverSummaryDetail(
  companyId: string,
  driverId: string,
  filters: DriverSummaryFilters
): Promise<DriverSummaryDetail | null> {
  const summary = await buildDriverSummary(companyId, { ...filters, driverId });
  const row = summary.ranking.find((r) => r.id === driverId);
  if (!row) {
    const exists = await prisma.driver.findFirst({ where: { id: driverId, companyId }, select: { id: true } });
    if (!exists) return null;
  }
  const period = resolveFleetSummaryPeriod({ ...filters, period: filters.period || "7d" });
  const now = new Date();
  const sixMonthsAgo = new Date(now.getTime() - 184 * 86400000);

  const [trips, fines, accidents, inspections] = await Promise.all([
    prisma.trip.findMany({
      where: {
        carrierCompanyId: companyId,
        assignedDriverId: driverId,
        OR: [{ createdAt: { gte: sixMonthsAgo } }, { actualDepartureAt: { gte: sixMonthsAgo } }, { actualArrivalAt: { gte: sixMonthsAgo } }],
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
        issueFlag: true,
        issueComment: true,
        financeRecord: { select: { revenueAmount: true, platonCost: true, avtodorCost: true, fuelCostEstimate: true, repairCost: true, extraCosts: true, perDiemCost: true } },
        order: { select: { ratePrice: true } },
        events: { select: { eventType: true, eventTime: true, comment: true } },
        assignedVehicle: { select: { id: true, truckNumber: true, displayName: true, make: true, model: true, makeModel: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.fine.findMany({
      where: { companyId, driverId, violationDate: { gte: period.start, lt: period.end } },
      select: { id: true, article: true, amount: true, status: true, violationDate: true },
    }),
    prisma.accident.findMany({
      where: { companyId, driverId, occurredAt: { gte: period.start, lt: period.end } },
      select: { id: true, status: true, faultParty: true, occurredAt: true },
    }),
    prisma.driverInspection.findMany({
      where: { companyId, driverId, performedAt: { gte: period.start, lt: period.end } },
      select: { id: true, title: true, faultsCount: true, skipsCount: true, performedAt: true },
    }),
  ]);

  const monthMap = new Map<string, { trips: number; km: number; margin: number; violations: number; fuelL: number; fuelKm: number }>();
  const vehicleMap = new Map<string, { vehicleId: string; label: string; from: Date; to: Date; trips: number; km: number; margin: number }>();

  const tripList: DriverSummaryDetail["trips"] = [];
  for (const t of trips) {
    const at = t.actualArrivalAt || t.actualDepartureAt || t.createdAt;
    const loaded = t.loadedMiles || 0;
    const empty = (t.emptyMilesBefore || 0) + (t.emptyMilesAfter || 0);
    const km = loaded + empty;
    const revenue = asNum(t.revenue) || asNum(t.financeRecord?.revenueAmount) || asNum(t.order?.ratePrice);
    const exp =
      asNum(t.financeRecord?.fuelCostEstimate) +
      asNum(t.financeRecord?.platonCost) +
      asNum(t.financeRecord?.avtodorCost) +
      asNum(t.financeRecord?.repairCost) +
      asNum(t.financeRecord?.extraCosts) +
      asNum(t.financeRecord?.perDiemCost);
    const mk = isoFromDateInMoscow(at).slice(0, 7);
    const mm = monthMap.get(mk) || { trips: 0, km: 0, margin: 0, violations: 0, fuelL: 0, fuelKm: 0 };
    if (PERIOD_TRIP_STATUSES.includes(t.status)) {
      mm.trips += 1;
      mm.km += km;
      mm.margin += revenue - exp;
    }
    monthMap.set(mk, mm);
    if (t.assignedVehicle) {
      const v = vehicleMap.get(t.assignedVehicle.id) || {
        vehicleId: t.assignedVehicle.id,
        label: vehicleLabel(t.assignedVehicle),
        from: at,
        to: at,
        trips: 0,
        km: 0,
        margin: 0,
      };
      v.trips += 1;
      v.km += km;
      v.margin += revenue - exp;
      if (at < v.from) v.from = at;
      if (at > v.to) v.to = at;
      vehicleMap.set(t.assignedVehicle.id, v);
    }
    const external =
      t.events.some((e) => e.eventType === "delayed" && e.comment && EXTERNAL_DELAY_RE.test(e.comment)) ||
      (!!t.issueComment && EXTERNAL_DELAY_RE.test(t.issueComment));
    const planned = t.plannedArrivalAt || t.plannedDepartureAt;
    const actual = t.actualArrivalAt || t.actualDepartureAt;
    const delayMin = planned && actual ? Math.round((actual.getTime() - planned.getTime()) / 60000) : null;
    if (inRange(at, period.start, period.end)) {
      tripList.push({
        id: t.id,
        route: `${t.startCity} → ${t.endCity}`,
        status: t.status,
        revenue: money(revenue),
        km: round1(km),
        loadedKm: round1(loaded),
        emptyKm: round1(empty),
        issue: t.issueFlag || t.status === "issue",
        externalDelay: external,
        delayMin,
        checkpoint: checkpointLabel(t.plannedArrivalAt || t.plannedDepartureAt, t.actualArrivalAt || t.actualDepartureAt, external),
        at: at.toISOString(),
        href: `/carrier/trips/${t.id}`,
      });
    }
  }

  const months = [...monthMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-6)
    .map(([month, v]) => ({
      month: month.slice(5) + "." + month.slice(2, 4),
      trips: v.trips,
      km: round1(v.km),
      fuelPer100: v.fuelKm >= 20 ? round1((v.fuelL / v.fuelKm) * 100) : null,
      margin: money(v.margin),
      violations: v.violations,
    }));

  const driver = row || summary.ranking[0];
  if (!driver) return null;

  return {
    driver,
    monthly: months,
    vehicles: [...vehicleMap.values()].map((v) => ({
      vehicleId: v.vehicleId,
      label: v.label,
      from: v.from.toISOString().slice(0, 10),
      to: v.to.toISOString().slice(0, 10),
      trips: v.trips,
      km: round1(v.km),
      margin: money(v.margin),
      href: `/carrier/fleet?tab=fleet&vehicleId=${v.vehicleId}`,
    })),
    trips: tripList.slice(0, 20),
    fines: fines.map((f) => ({
      id: f.id,
      article: f.article || "Штраф",
      amount: money(asNum(f.amount)),
      status: f.status,
      at: (f.violationDate || now).toISOString(),
      href: `/carrier/fleet/fines?driverId=${driverId}`,
    })),
    accidents: accidents.map((a) => ({
      id: a.id,
      status: a.status,
      faultParty: a.faultParty || "not_established",
      faultLabel: accidentFaultLabel(a.faultParty),
      at: a.occurredAt.toISOString(),
      href: `/carrier/fleet/accidents?driverId=${driverId}`,
    })),
    inspections: inspections.map((i) => ({
      id: i.id,
      title: i.title,
      faults: i.faultsCount,
      skips: i.skipsCount,
      at: i.performedAt.toISOString(),
      href: `/carrier/fleet/driver-inspections?driverId=${driverId}`,
    })),
    attention: summary.attention.filter((a) => a.driverId === driverId),
  };
}
