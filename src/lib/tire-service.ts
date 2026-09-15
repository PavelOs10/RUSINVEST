import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { decimalToNumber } from "@/lib/utils";
import { applyStockMovement, ensureCompanyWarehouses } from "@/lib/warehouse-service";
import { createFleetProblem } from "@/lib/fleet-problem-service";
import { createReminders } from "@/lib/planned-maintenance-service";
import { TireOpError, type TireOccupant } from "@/lib/tire-errors";
import {
  AGE_WARN_YEARS,
  ALL_TIRE_POSITIONS,
  DEFAULT_INITIAL_TREAD_MM,
  DEFAULT_MAX_PRESSURE_BAR,
  DEFAULT_MILEAGE_NORM_KM,
  DEFAULT_MIN_PRESSURE_BAR,
  DEFAULT_MIN_TREAD_MM,
  DEFAULT_PRESSURE_BAR,
  DUAL_TREAD_DELTA_MM,
  SOON_REPLACE_KM,
  SOON_REPLACE_RATIO,
  TIRE_ATTENTION_KINDS,
  TIRE_CONDITIONS,
  TIRE_LOCATION_KINDS,
  TIRE_PURPOSES,
  TIRE_READ_ROLES,
  TIRE_REMOVE_DESTINATIONS,
  TIRE_REMOVE_REASONS,
  TIRE_SEASONS,
  TIRE_STATUSES,
  TIRE_WRITEOFF_REASONS,
  TIRE_WRITE_ROLES,
  UNEVEN_WEAR_DELTA_MM,
  WRITEOFF_PHOTO_PRICE,
  canInstallTire,
  destinationFromStatus,
  isMoveRemoveDestination,
  normalizeRemoveReason,
  parseDot,
  positionByCode,
  positionLabel,
  statusFromRemoveDestination,
  tireAgeYears,
  tireConditionLabel,
  tireEventLabel,
  tireLocationLabel,
  tirePurposeLabel,
  tireRemoveDestinationLabel,
  tireRemoveReasonLabel,
  tireSeasonLabel,
  tireStatusLabel,
  tireWriteoffReasonLabel,
} from "@/lib/tire-options";
import { positionsForVehicle, resolveWheelPosition } from "@/lib/axle-layout";

export { TIRE_READ_ROLES, TIRE_WRITE_ROLES };

type Db = Prisma.TransactionClient | typeof prisma;

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function money(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return null;
  return new Prisma.Decimal(Math.round(n * 100) / 100);
}

function moneyNum(v: Prisma.Decimal | number | null | undefined) {
  if (v == null) return null;
  return decimalToNumber(v);
}

const vehicleTiny = {
  id: true,
  truckNumber: true,
  displayName: true,
  make: true,
  model: true,
  vehicleKind: true,
  odometerKm: true,
  gpsEnabled: true,
  odometerSource: true,
  avgDailyKm: true,
  assignedTrailerId: true,
  axleLayout: true,
} as const;

const tireListInclude = {
  vehicle: { select: vehicleTiny },
  warehouseLoc: { select: { id: true, name: true } },
  set: { select: { id: true, name: true, seasonality: true, rotationIntervalKm: true } },
  sparePart: { select: { id: true, name: true, article: true } },
} satisfies Prisma.TireInclude;

const tireDetailInclude = {
  ...tireListInclude,
  events: { orderBy: { occurredAt: "desc" as const }, take: 80, include: { vehicle: { select: { truckNumber: true, displayName: true } } } },
  measurements: { orderBy: { measuredAt: "desc" as const }, take: 40 },
  files: { orderBy: { createdAt: "asc" as const } },
  audits: { orderBy: { createdAt: "desc" as const }, take: 40 },
  problems: {
    where: { status: { notIn: ["closed", "cancelled"] } },
    select: { id: true, number: true, title: true, status: true, priority: true },
    take: 8,
  },
} satisfies Prisma.TireInclude;

export type AttentionFlag = { kind: string; label: string; critical: boolean };

export type TireListFilters = {
  q?: string | null;
  status?: string | null;
  vehicleId?: string | null;
  trailerId?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  size?: string | null;
  seasonality?: string | null;
  warehouseId?: string | null;
  condition?: string | null;
  tab?: string | null;
  attention?: string | null;
  page?: number;
  pageSize?: number;
};

async function nextTireNumber(tx: Db, companyId: string) {
  const company = await tx.company.update({
    where: { id: companyId },
    data: { tireSeq: { increment: 1 } },
    select: { tireSeq: true },
  });
  return `TIRE-${String(company.tireSeq).padStart(6, "0")}`;
}

export function currentTireMileage(t: {
  mileageFromStartKm?: number | null;
  mileageAccumulatedKm?: number | null;
  mileageAtInstallKm?: number | null;
  status?: string | null;
  vehicle?: { odometerKm?: number | null } | null;
}) {
  const base = (t.mileageFromStartKm || 0) + (t.mileageAccumulatedKm || 0);
  if (t.status === "installed" && t.mileageAtInstallKm != null && t.vehicle?.odometerKm != null) {
    return base + Math.max(0, t.vehicle.odometerKm - t.mileageAtInstallKm);
  }
  return base;
}

function remainingKm(mileage: number, norm?: number | null) {
  if (norm == null || !Number.isFinite(norm)) return null;
  return Math.round(norm - mileage);
}

export function evaluateTire(
  t: {
    status: string;
    condition?: string | null;
    currentTreadMm?: number | null;
    minTreadDepthMm?: number | null;
    mileageNormKm?: number | null;
    pressureBar?: number | null;
    minPressureBar?: number | null;
    maxPressureBar?: number | null;
    recommendedPressure?: number | null;
    productionYear?: number | null;
    producedAt?: Date | string | null;
    dotCode?: string | null;
    size?: string | null;
    positionCode?: string | null;
  },
  mileage: number,
  pair?: { currentTreadMm?: number | null; size?: string | null } | null
) {
  const flags: AttentionFlag[] = [];
  const minTread = t.minTreadDepthMm ?? DEFAULT_MIN_TREAD_MM;
  const norm = t.mileageNormKm ?? DEFAULT_MILEAGE_NORM_KM;
  const remaining = remainingKm(mileage, norm);
  const add = (kind: string, critical = false) => {
    if (flags.some((f) => f.kind === kind)) return;
    const label = TIRE_ATTENTION_KINDS.find((k) => k.value === kind)?.label || kind;
    flags.push({ kind, label, critical });
  };

  if (t.status !== "written_off") {
    if (remaining != null && remaining <= 0) {
      add("mileage", true);
      add("needs_replace", true);
    } else if (remaining != null && (remaining <= SOON_REPLACE_KM || remaining <= norm * SOON_REPLACE_RATIO)) {
      add("soon_replace");
    }
    if (t.currentTreadMm != null) {
      if (t.currentTreadMm <= minTread) {
        add("low_tread", true);
        add("needs_replace", true);
      } else if (t.currentTreadMm <= minTread + 1.5) {
        add("low_tread");
        add("soon_replace");
      }
    }
    const age = tireAgeYears(t);
    if (age != null && age >= AGE_WARN_YEARS) add("age", age >= AGE_WARN_YEARS + 2);
    if (t.condition === "uneven") add("uneven");
    if (["damage", "hernia", "cut"].includes(t.condition || "")) add("damage", true);
    const minP = t.minPressureBar ?? DEFAULT_MIN_PRESSURE_BAR;
    const maxP = t.maxPressureBar ?? DEFAULT_MAX_PRESSURE_BAR;
    if (t.pressureBar != null && (t.pressureBar < minP || t.pressureBar > maxP)) add("pressure", true);
    if (pair) {
      const a = t.currentTreadMm;
      const b = pair.currentTreadMm;
      if (a != null && b != null && Math.abs(a - b) >= DUAL_TREAD_DELTA_MM) add("dual_mismatch");
      if (t.size && pair.size && t.size !== pair.size) add("dual_mismatch");
    }
  }

  const needsReplace = flags.some((f) => f.kind === "needs_replace" || (f.critical && ["low_tread", "mileage", "damage"].includes(f.kind)));
  const needsAttention = t.status !== "written_off" && flags.length > 0;
  return { flags, needsReplace, needsAttention, remainingKm: remaining, mileage };
}

function vehicleLabel(v?: { displayName?: string | null; make?: string | null; model?: string | null; truckNumber?: string } | null) {
  if (!v) return null;
  const name = v.displayName || [v.make, v.model].filter(Boolean).join(" ");
  return name ? `${name} · ${v.truckNumber}` : v.truckNumber || null;
}

function serializeCore(
  t: Prisma.TireGetPayload<{ include: typeof tireListInclude }> & {
    events?: Array<{ type: string; cost: Prisma.Decimal | null }>;
  },
  pair?: { currentTreadMm?: number | null; size?: string | null } | null
) {
  const mileage = currentTireMileage(t);
  const evald = evaluateTire(t, mileage, pair);
  const price = moneyNum(t.price);
  const repairCost = (t.events || [])
    .filter((e) => e.type === "repaired" || e.type === "restored")
    .reduce((s, e) => s + (e.cost ? decimalToNumber(e.cost) : 0), 0);
  const totalCost = (price || 0) + repairCost;
  const costPerKm = mileage > 0 && totalCost > 0 ? Math.round((totalCost / mileage) * 100) / 100 : null;
  const age = tireAgeYears(t);
  return {
    id: t.id,
    number: t.number,
    model: t.model,
    manufacturer: t.manufacturer,
    size: t.size,
    tireType: t.tireType,
    tireTypeLabel: tirePurposeLabel(t.tireType),
    seasonality: t.seasonality,
    seasonalityLabel: tireSeasonLabel(t.seasonality),
    status: t.status,
    statusLabel: tireStatusLabel(t.status),
    condition: t.condition,
    conditionLabel: tireConditionLabel(t.condition),
    warehouse: t.warehouseLoc?.name || t.warehouse,
    warehouseId: t.warehouseId,
    warehouseZone: t.warehouseZone,
    locationKind: t.locationKind,
    locationLabel: tireLocationLabel(t.locationKind),
    sparePartId: t.sparePartId,
    sparePart: t.sparePart,
    setId: t.setId,
    setName: t.set?.name || t.setName,
    set: t.set,
    positionCode: t.positionCode,
    positionLabel: positionLabel(t.positionCode),
    axleIndex: t.axleIndex,
    innerOuter: t.innerOuter,
    serialNumber: t.serialNumber,
    constructionType: t.constructionType,
    dotCode: t.dotCode,
    productionWeek: t.productionWeek,
    productionYear: t.productionYear,
    producedAt: t.producedAt,
    ageYears: age,
    currentTreadMm: t.currentTreadMm,
    initialTreadMm: t.initialTreadMm,
    pressureBar: t.pressureBar,
    temperatureC: t.temperatureC,
    minPressureBar: t.minPressureBar,
    maxPressureBar: t.maxPressureBar,
    price,
    purchaseVat: moneyNum(t.purchaseVat),
    purchaseSupplier: t.purchaseSupplier,
    purchaseDocument: t.purchaseDocument,
    receivedAt: t.receivedAt,
    mileageFromStartKm: t.mileageFromStartKm,
    mileageNormKm: t.mileageNormKm ?? DEFAULT_MILEAGE_NORM_KM,
    mileageAccumulatedKm: t.mileageAccumulatedKm,
    mileageAtInstallKm: t.mileageAtInstallKm,
    installedAt: t.installedAt,
    mileageAfterRestoreKm: t.mileageAfterRestoreKm,
    restoreCount: t.restoreCount,
    minTreadDepthMm: t.minTreadDepthMm ?? DEFAULT_MIN_TREAD_MM,
    recommendedPressure: t.recommendedPressure ?? DEFAULT_PRESSURE_BAR,
    isSpare: t.isSpare,
    comment: t.comment,
    qrCode: t.qrCode || t.number,
    rfid: t.rfid,
    glonassMileageKm: t.status === "installed" ? mileage : t.glonassMileageKm,
    lastMileageSyncAt: t.lastMileageSyncAt,
    writtenOffAt: t.writtenOffAt,
    writeOffReason: t.writeOffReason,
    writeOffReasonLabel: tireWriteoffReasonLabel(t.writeOffReason),
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    vehicleId: t.vehicleId,
    vehicle: t.vehicle
      ? {
          ...t.vehicle,
          label: vehicleLabel(t.vehicle),
        }
      : null,
    mileage,
    remainingKm: evald.remainingKm,
    flags: evald.flags,
    needsAttention: evald.needsAttention,
    needsReplace: evald.needsReplace,
    repairCost,
    totalCost,
    costPerKm,
    photoRequiredOnWriteOff: (price || 0) >= WRITEOFF_PHOTO_PRICE,
  };
}

export function serializeTire(
  t: Prisma.TireGetPayload<{ include: typeof tireListInclude }>,
  pair?: { currentTreadMm?: number | null; size?: string | null } | null
) {
  return serializeCore(t, pair);
}

export function serializeTireDetail(
  t: Prisma.TireGetPayload<{ include: typeof tireDetailInclude }>,
  pair?: { currentTreadMm?: number | null; size?: string | null } | null
) {
  const core = serializeCore(t, pair);
  return {
    ...core,
    events: t.events.map((e) => {
      const payload =
        e.payloadJson && typeof e.payloadJson === "object" && !Array.isArray(e.payloadJson)
          ? (e.payloadJson as Record<string, unknown>)
          : null;
      const payloadStr = (key: string) => {
        const v = payload?.[key];
        return typeof v === "string" && v.trim() ? v : null;
      };
      const payloadNum = (key: string) => {
        const v = payload?.[key];
        if (typeof v === "number" && Number.isFinite(v)) return v;
        if (typeof v === "string" && v.trim()) {
          const n = Number(v);
          return Number.isFinite(n) ? n : null;
        }
        return null;
      };
      return {
        id: e.id,
        type: e.type,
        typeLabel: tireEventLabel(e.type),
        occurredAt: e.occurredAt,
        vehicleId: e.vehicleId,
        vehicleLabel: e.vehicle ? `${e.vehicle.displayName || ""} · ${e.vehicle.truckNumber}`.replace(/^ · /, "") : payloadStr("vehicleLabel"),
        positionCode: e.positionCode,
        positionLabel: positionLabel(e.positionCode) !== "—" ? positionLabel(e.positionCode) : payloadStr("positionLabel") || "—",
        odometerKm: e.odometerKm,
        tireMileageKm: e.tireMileageKm,
        treadMm: e.treadMm,
        pressureBar: e.pressureBar,
        temperatureC: e.temperatureC,
        cost: moneyNum(e.cost),
        reason: e.reason,
        reasonLabel: e.type === "written_off" ? tireWriteoffReasonLabel(e.reason) : tireRemoveReasonLabel(e.reason),
        comment: e.comment,
        locationKind: e.locationKind,
        actorName: e.actorName,
        problemId: e.problemId,
        inspectionId: e.inspectionId,
        destination: payloadStr("destination"),
        destinationLabel: payloadStr("destinationLabel") || (e.locationKind ? tireLocationLabel(e.locationKind) : null),
        thisInstallKm: payloadNum("thisInstallKm"),
        mileageAtInstallKm: payloadNum("mileageAtInstallKm"),
        totalMileageKm: payloadNum("totalMileageKm"),
        warehouseName: payloadStr("warehouseName"),
        plate: payloadStr("plate"),
        writeOffReasonLabel: payloadStr("writeOffReasonLabel"),
      };
    }),
    measurements: t.measurements,
    files: t.files,
    audits: t.audits,
    problems: t.problems,
  };
}

async function writeEvent(
  tx: Db,
  data: {
    companyId: string;
    tireId: string;
    type: string;
    occurredAt?: Date;
    vehicleId?: string | null;
    positionCode?: string | null;
    odometerKm?: number | null;
    tireMileageKm?: number | null;
    treadMm?: number | null;
    pressureBar?: number | null;
    temperatureC?: number | null;
    cost?: number | null;
    reason?: string | null;
    comment?: string | null;
    locationKind?: string | null;
    warehouseId?: string | null;
    problemId?: string | null;
    inspectionId?: string | null;
    actorUserId?: string | null;
    actorName?: string | null;
    payloadJson?: Prisma.InputJsonValue;
  }
) {
  return tx.tireEvent.create({
    data: {
      companyId: data.companyId,
      tireId: data.tireId,
      type: data.type,
      occurredAt: data.occurredAt || new Date(),
      vehicleId: data.vehicleId || null,
      positionCode: data.positionCode || null,
      odometerKm: data.odometerKm ?? null,
      tireMileageKm: data.tireMileageKm ?? null,
      treadMm: data.treadMm ?? null,
      pressureBar: data.pressureBar ?? null,
      temperatureC: data.temperatureC ?? null,
      cost: money(data.cost ?? null),
      reason: data.reason || null,
      comment: data.comment || null,
      locationKind: data.locationKind || null,
      warehouseId: data.warehouseId || null,
      problemId: data.problemId || null,
      inspectionId: data.inspectionId || null,
      actorUserId: data.actorUserId || null,
      actorName: data.actorName || null,
      payloadJson: data.payloadJson,
    },
  });
}

async function writeAudit(
  tx: Db,
  tireId: string,
  session: SessionUser,
  action: string,
  field?: string,
  oldValue?: string | null,
  newValue?: string | null
) {
  return tx.tireAudit.create({
    data: {
      tireId,
      actorUserId: session.id,
      actorName: session.fullName,
      action,
      field: field || null,
      oldValue: oldValue ?? null,
      newValue: newValue ?? null,
    },
  });
}

async function recordVehicleExpense(opts: {
  companyId: string;
  vehicleId?: string | null;
  tireId: string;
  title: string;
  amount: number | null | undefined;
  category?: string;
  occurredAt?: Date;
}) {
  if (!opts.vehicleId || opts.amount == null || opts.amount <= 0) return;
  await prisma.vehicleExpense.create({
    data: {
      companyId: opts.companyId,
      vehicleId: opts.vehicleId,
      tireId: opts.tireId,
      category: opts.category || "tires",
      title: opts.title,
      amount: money(opts.amount)!,
      occurredAt: opts.occurredAt || new Date(),
    },
  });
}

async function loadPairMap(companyId: string) {
  const installed = await prisma.tire.findMany({
    where: { companyId, status: "installed", positionCode: { not: null } },
    select: { id: true, vehicleId: true, positionCode: true, currentTreadMm: true, size: true },
  });
  const byKey = new Map<string, { currentTreadMm?: number | null; size?: string | null }>();
  for (const row of installed) {
    const pos = positionByCode(row.positionCode);
    if (!pos?.pairCode || !row.vehicleId) continue;
    const key = `${row.vehicleId}:${pos.pairCode}`;
    byKey.set(key, { currentTreadMm: row.currentTreadMm, size: row.size });
  }
  return {
    pairFor(t: { id: string; vehicleId?: string | null; positionCode?: string | null }) {
      if (!t.vehicleId || !t.positionCode) return null;
      return byKey.get(`${t.vehicleId}:${t.positionCode}`) || null;
    },
  };
}

export async function syncInstalledMileage(companyId: string) {
  const installed = await prisma.tire.findMany({
    where: { companyId, status: "installed" },
    include: { vehicle: { select: { odometerKm: true, gpsEnabled: true } } },
  });
  const now = new Date();
  for (const t of installed) {
    const mileage = currentTireMileage(t);
    if (t.glonassMileageKm !== mileage) {
      await prisma.tire.update({
        where: { id: t.id },
        data: { glonassMileageKm: mileage, lastMileageSyncAt: now },
      });
    }
  }
}

function buildWhere(companyId: string, f: TireListFilters): Prisma.TireWhereInput {
  const where: Prisma.TireWhereInput = { companyId };
  if (f.status) where.status = f.status;
  if (f.vehicleId) where.vehicleId = f.vehicleId;
  if (f.trailerId) where.vehicleId = f.trailerId;
  if (f.manufacturer) where.manufacturer = f.manufacturer;
  if (f.model) where.model = f.model;
  if (f.size) where.size = f.size;
  if (f.seasonality) where.seasonality = f.seasonality;
  if (f.warehouseId) where.warehouseId = f.warehouseId;
  if (f.condition) where.condition = f.condition;
  if (f.tab === "installed") where.status = "installed";
  if (f.tab === "warehouse") where.status = { in: ["warehouse", "new", "reserve"] };
  if (f.tab === "repair") where.status = "repair";
  if (f.tab === "written_off") where.status = "written_off";
  if (f.q?.trim()) {
    const q = f.q.trim();
    where.OR = [
      { number: { contains: q, mode: "insensitive" } },
      { model: { contains: q, mode: "insensitive" } },
      { manufacturer: { contains: q, mode: "insensitive" } },
      { size: { contains: q, mode: "insensitive" } },
      { serialNumber: { contains: q, mode: "insensitive" } },
      { dotCode: { contains: q, mode: "insensitive" } },
      { setName: { contains: q, mode: "insensitive" } },
      { vehicle: { truckNumber: { contains: q, mode: "insensitive" } } },
      { vehicle: { displayName: { contains: q, mode: "insensitive" } } },
    ];
  }
  return where;
}

export async function listTires(session: SessionUser, filters: TireListFilters) {
  await syncInstalledMileage(session.companyId);
  const where = buildWhere(session.companyId, filters);
  const [rows, allForKpi, warehouses, sets, spareParts] = await Promise.all([
    prisma.tire.findMany({
      where,
      include: { ...tireListInclude, events: { select: { type: true, cost: true } } },
      orderBy: [{ number: "asc" }],
    }),
    prisma.tire.findMany({
      where: { companyId: session.companyId },
      include: { vehicle: { select: { odometerKm: true } }, events: { select: { type: true, cost: true } } },
    }),
    prisma.warehouseLocation.findMany({
      where: { companyId: session.companyId, isActive: true },
      select: { id: true, name: true },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.tireSet.findMany({
      where: { companyId: session.companyId },
      include: { _count: { select: { tires: true } }, vehicle: { select: { truckNumber: true, displayName: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.sparePart.findMany({
      where: { companyId: session.companyId, category: "tires", isActive: true },
      select: { id: true, name: true, article: true, quantity: true },
      take: 80,
    }),
  ]);

  const pairs = await loadPairMap(session.companyId);
  const serializedAll = allForKpi.map((t) => serializeCore(t as never, pairs.pairFor(t)));
  const serialized = rows.map((t) => serializeCore(t as never, pairs.pairFor(t)));

  let filtered = serialized;
  if (filters.tab === "attention" || filters.attention === "1") {
    filtered = filtered.filter((t) => t.needsAttention);
  }
  if (filters.tab === "replace") {
    filtered = filtered.filter((t) => t.needsReplace);
  }

  const pageSize = Math.min(100, Math.max(10, filters.pageSize || 20));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize) || 1);
  const page = Math.min(Math.max(1, filters.page || 1), totalPages);
  const tires = filtered.slice((page - 1) * pageSize, page * pageSize);

  const kpi = {
    total: serializedAll.length,
    installed: serializedAll.filter((t) => t.status === "installed").length,
    warehouse: serializedAll.filter((t) => ["warehouse", "new", "reserve"].includes(t.status)).length,
    needsReplace: serializedAll.filter((t) => t.needsReplace).length,
    repair: serializedAll.filter((t) => t.status === "repair").length,
    attention: serializedAll.filter((t) => t.needsAttention).length,
    balanceValue: Math.round(
      serializedAll.filter((t) => t.status !== "written_off").reduce((s, t) => s + (t.price || 0), 0)
    ),
  };

  const vehicles = await prisma.vehicle.findMany({
    where: { companyId: session.companyId },
    select: { ...vehicleTiny, assignedTrailer: { select: { id: true, truckNumber: true, displayName: true, vehicleKind: true } } },
    orderBy: { truckNumber: "asc" },
  });
  const trucks = vehicles.filter((v) => v.vehicleKind !== "trailer");
  const trailers = vehicles.filter((v) => v.vehicleKind === "trailer");

  const uniq = (arr: Array<string | null | undefined>) =>
    [...new Set(arr.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "ru"));

  const analyticsMap = new Map<string, { manufacturer: string; model: string; count: number; mileage: number; cost: number }>();
  for (const t of serializedAll) {
    const key = `${t.manufacturer || "—"}|${t.model || "—"}`;
    const cur = analyticsMap.get(key) || {
      manufacturer: t.manufacturer || "—",
      model: t.model || "—",
      count: 0,
      mileage: 0,
      cost: 0,
    };
    cur.count += 1;
    cur.mileage += t.mileage;
    cur.cost += t.totalCost;
    analyticsMap.set(key, cur);
  }
  const analytics = [...analyticsMap.values()]
    .map((r) => ({
      ...r,
      avgMileage: r.count ? Math.round(r.mileage / r.count) : 0,
      avgCostPerKm: r.mileage > 0 ? Math.round((r.cost / r.mileage) * 100) / 100 : null,
    }))
    .sort((a, b) => b.count - a.count);

  const forecastDays = 30;
  const forecastTires = serializedAll.filter((t) => {
    if (t.status === "written_off") return false;
    if (t.needsReplace) return true;
    const daily = t.vehicle?.avgDailyKm || 400;
    if (t.remainingKm == null) return false;
    return t.remainingKm / daily <= forecastDays;
  });
  const forecast = {
    days: forecastDays,
    count: forecastTires.length,
    budget: Math.round(forecastTires.reduce((s, t) => s + (t.price || 55000), 0)),
    note: "Ориентир по остатку ресурса и среднему суточному пробегу. Формула закупки не утверждена отдельным ТЗ.",
  };

  return {
    kpi,
    tires,
    total,
    page,
    pageSize,
    totalPages,
    forecast,
    analytics,
    dictionaries: {
      trucks: trucks.map((v) => ({
        id: v.id,
        truckNumber: v.truckNumber,
        displayName: v.displayName,
        label: vehicleLabel(v),
        odometerKm: v.odometerKm,
        gpsEnabled: v.gpsEnabled,
        vehicleKind: v.vehicleKind,
        assignedTrailerId: v.assignedTrailerId,
        assignedTrailer: v.assignedTrailer,
      })),
      trailers: trailers.map((v) => ({
        id: v.id,
        truckNumber: v.truckNumber,
        displayName: v.displayName,
        label: vehicleLabel(v),
        odometerKm: v.odometerKm,
        vehicleKind: v.vehicleKind,
      })),
      manufacturers: uniq(serializedAll.map((t) => t.manufacturer)),
      models: uniq(serializedAll.map((t) => t.model)),
      sizes: uniq(serializedAll.map((t) => t.size)),
      warehouses,
      sets: sets.map((s) => ({
        id: s.id,
        name: s.name,
        seasonality: s.seasonality,
        count: s._count.tires,
        vehicleLabel: s.vehicle ? vehicleLabel(s.vehicle) : null,
      })),
      spareParts,
      statuses: TIRE_STATUSES,
      seasons: TIRE_SEASONS,
      purposes: TIRE_PURPOSES,
      conditions: TIRE_CONDITIONS,
      locations: TIRE_LOCATION_KINDS,
      removeReasons: TIRE_REMOVE_REASONS,
      removeDestinations: TIRE_REMOVE_DESTINATIONS,
      writeoffReasons: TIRE_WRITEOFF_REASONS,
      positions: ALL_TIRE_POSITIONS,
    },
  };
}

export async function getTire(session: SessionUser, id: string) {
  await syncInstalledMileage(session.companyId);
  const t = await prisma.tire.findFirst({
    where: { id, companyId: session.companyId },
    include: tireDetailInclude,
  });
  if (!t) throw new Error("Шина не найдена");
  const pairs = await loadPairMap(session.companyId);
  return serializeTireDetail(t, pairs.pairFor(t));
}

export type TireInput = Record<string, unknown>;

function parseDotFields(body: TireInput) {
  const dot = String(body.dotCode || "").trim() || null;
  const parsed = parseDot(dot);
  const productionWeek = num(body.productionWeek) ?? parsed?.week ?? null;
  const productionYear = num(body.productionYear) ?? parsed?.year ?? null;
  return { dotCode: dot, productionWeek, productionYear };
}

export async function createTire(session: SessionUser, body: TireInput) {
  const model = String(body.model || "").trim();
  if (!model) throw new Error("Укажите модель шины");
  const seasonality = String(body.seasonality || "").trim();
  if (!seasonality) throw new Error("Укажите сезонность");
  const fromSparePartId = String(body.fromSparePartId || body.sparePartId || "").trim() || null;

  let vehicleId = String(body.vehicleId || "").trim() || null;
  if (vehicleId) {
    const v = await prisma.vehicle.findFirst({ where: { id: vehicleId, companyId: session.companyId } });
    if (!v) throw new Error("ТС не найдено");
  }

  let warehouseId = String(body.warehouseId || "").trim() || null;
  if (warehouseId) {
    const w = await prisma.warehouseLocation.findFirst({ where: { id: warehouseId, companyId: session.companyId } });
    if (!w) throw new Error("Склад не найден");
  } else {
    const list = await ensureCompanyWarehouses(session.companyId);
    warehouseId = list[0]?.id || null;
  }

  const status = TIRE_STATUSES.some((s) => s.value === body.status) ? String(body.status) : "warehouse";
  if (status === "written_off") throw new TireOpError("Новую шину нельзя сразу списывать", "WRITTEN_OFF", { status: 400 });
  if (status === "installed") {
    throw new TireOpError("Сначала создайте карточку, затем установите шину на ось", "CREATE_INSTALLED", { status: 400 });
  }
  const { dotCode, productionWeek, productionYear } = parseDotFields(body);
  const initialTread = num(body.initialTreadMm) ?? DEFAULT_INITIAL_TREAD_MM;
  const price = num(body.price);
  const initialMileage = num(body.mileageFromStartKm) || 0;

  const created = await prisma.$transaction(async (tx) => {
    const number = String(body.number || "").trim() || (await nextTireNumber(tx, session.companyId));
    const exists = await tx.tire.findFirst({ where: { companyId: session.companyId, number } });
    if (exists) throw new Error(`Шина с номером ${number} уже есть`);
    const tire = await tx.tire.create({
      data: {
        companyId: session.companyId,
        vehicleId: status === "installed" ? vehicleId : null,
        number,
        model,
        manufacturer: String(body.manufacturer || "").trim() || null,
        size: String(body.size || "").trim() || null,
        tireType: String(body.tireType || "").trim() || null,
        seasonality,
        status,
        condition: String(body.condition || "").trim() || (status === "new" ? "new" : "good"),
        warehouse: null,
        warehouseId: status === "installed" ? null : warehouseId,
        warehouseZone: String(body.warehouseZone || "").trim() || null,
        locationKind: status === "installed" ? null : String(body.locationKind || "warehouse"),
        sparePartId: fromSparePartId,
        setId: String(body.setId || "").trim() || null,
        positionCode: status === "installed" ? String(body.positionCode || "").trim() || null : null,
        serialNumber: String(body.serialNumber || "").trim() || null,
        constructionType: String(body.constructionType || "радиальная").trim() || null,
        ...{ dotCode, productionWeek, productionYear },
        currentTreadMm: num(body.currentTreadMm) ?? initialTread,
        initialTreadMm: initialTread,
        pressureBar: num(body.pressureBar),
        minPressureBar: num(body.minPressureBar) ?? DEFAULT_MIN_PRESSURE_BAR,
        maxPressureBar: num(body.maxPressureBar) ?? DEFAULT_MAX_PRESSURE_BAR,
        price: money(price),
        purchaseVat: money(num(body.purchaseVat)),
        purchaseSupplier: String(body.purchaseSupplier || "").trim() || null,
        purchaseDocument: String(body.purchaseDocument || "").trim() || null,
        receivedAt: body.receivedAt ? new Date(String(body.receivedAt)) : new Date(),
        mileageFromStartKm: initialMileage,
        mileageNormKm: num(body.mileageNormKm) ?? DEFAULT_MILEAGE_NORM_KM,
        mileageAccumulatedKm: 0,
        minTreadDepthMm: num(body.minTreadDepthMm) ?? DEFAULT_MIN_TREAD_MM,
        recommendedPressure: num(body.recommendedPressure) ?? DEFAULT_PRESSURE_BAR,
        isSpare: !!body.isSpare,
        setName: String(body.setName || "").trim() || null,
        comment: String(body.comment || "").trim() || null,
        qrCode: number,
        rfid: String(body.rfid || "").trim() || null,
        glonassMileageKm: initialMileage,
      },
    });
    await writeEvent(tx, {
      companyId: session.companyId,
      tireId: tire.id,
      type: "created",
      actorUserId: session.id,
      actorName: session.fullName,
      comment: "Карточка шины создана",
      tireMileageKm: initialMileage,
      treadMm: initialTread,
      cost: price,
    });
    await writeEvent(tx, {
      companyId: session.companyId,
      tireId: tire.id,
      type: "received",
      actorUserId: session.id,
      actorName: session.fullName,
      locationKind: "warehouse",
      warehouseId,
      comment: "Поступление на склад",
    });
    await writeAudit(tx, tire.id, session, "created");
    return tire;
  });

  if (fromSparePartId) {
    try {
      await applyStockMovement(session, {
        type: "write_off",
        sparePartId: fromSparePartId,
        quantity: 1,
        fromWarehouseId: warehouseId,
        basis: `Сериализация шины ${created.number}`,
        comment: "Перевод со складского количества в учёт отдельного актива",
        vehicleId: vehicleId,
      });
    } catch {
      /* склад может быть пуст — актив всё равно создаём */
    }
  }

  return getTire(session, created.id);
}

export async function updateTire(session: SessionUser, id: string, body: TireInput) {
  const existing = await prisma.tire.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Шина не найдена");
  const data: Prisma.TireUpdateInput = {};
  const audits: Array<[string, string | null, string | null]> = [];
  const set = (field: string, next: unknown, prev: unknown) => {
    if (next === prev) return;
    audits.push([field, prev == null ? null : String(prev), next == null ? null : String(next)]);
  };

  if (body.model !== undefined) {
    data.model = String(body.model).trim() || null;
    set("model", data.model, existing.model);
  }
  if (body.manufacturer !== undefined) {
    data.manufacturer = String(body.manufacturer).trim() || null;
    set("manufacturer", data.manufacturer, existing.manufacturer);
  }
  if (body.size !== undefined) {
    data.size = String(body.size).trim() || null;
    set("size", data.size, existing.size);
  }
  if (body.tireType !== undefined) data.tireType = String(body.tireType).trim() || null;
  if (body.seasonality !== undefined) data.seasonality = String(body.seasonality).trim() || null;
  if (body.condition !== undefined) data.condition = String(body.condition).trim() || null;
  if (body.serialNumber !== undefined) data.serialNumber = String(body.serialNumber).trim() || null;
  if (body.constructionType !== undefined) data.constructionType = String(body.constructionType).trim() || null;
  if (body.dotCode !== undefined) {
    const parsed = parseDotFields(body);
    data.dotCode = parsed.dotCode;
    data.productionWeek = parsed.productionWeek;
    data.productionYear = parsed.productionYear;
  }
  if (body.mileageNormKm !== undefined) data.mileageNormKm = num(body.mileageNormKm);
  if (body.minTreadDepthMm !== undefined) data.minTreadDepthMm = num(body.minTreadDepthMm);
  if (body.recommendedPressure !== undefined) data.recommendedPressure = num(body.recommendedPressure);
  if (body.minPressureBar !== undefined) data.minPressureBar = num(body.minPressureBar);
  if (body.maxPressureBar !== undefined) data.maxPressureBar = num(body.maxPressureBar);
  if (body.price !== undefined) data.price = money(num(body.price));
  if (body.purchaseSupplier !== undefined) data.purchaseSupplier = String(body.purchaseSupplier).trim() || null;
  if (body.purchaseDocument !== undefined) data.purchaseDocument = String(body.purchaseDocument).trim() || null;
  if (body.comment !== undefined) data.comment = String(body.comment).trim() || null;
  if (body.rfid !== undefined) data.rfid = String(body.rfid).trim() || null;
  if (body.setId !== undefined) {
    data.set = body.setId ? { connect: { id: String(body.setId) } } : { disconnect: true };
  }
  if (body.warehouseZone !== undefined) data.warehouseZone = String(body.warehouseZone).trim() || null;
  if (body.isSpare !== undefined) data.isSpare = !!body.isSpare;
  if (body.number !== undefined) {
    const number = String(body.number).trim();
    if (!number) throw new Error("Укажите номер шины");
    const clash = await prisma.tire.findFirst({
      where: { companyId: session.companyId, number, id: { not: id } },
    });
    if (clash) throw new Error("Такой номер уже занят");
    data.number = number;
    data.qrCode = number;
  }

  await prisma.$transaction(async (tx) => {
    await tx.tire.update({ where: { id }, data });
    for (const [field, oldValue, newValue] of audits) {
      await writeAudit(tx, id, session, "updated", field, oldValue, newValue);
    }
    if (audits.length) {
      await writeEvent(tx, {
        companyId: session.companyId,
        tireId: id,
        type: "updated",
        actorUserId: session.id,
        actorName: session.fullName,
        comment: `Изменены поля: ${audits.map((a) => a[0]).join(", ")}`,
      });
    }
  });
  return getTire(session, id);
}

async function occupantInfo(
  companyId: string,
  vehicleId: string,
  positionCode: string,
  exceptId?: string
): Promise<TireOccupant | null> {
  const clash = await prisma.tire.findFirst({
    where: {
      companyId,
      vehicleId,
      positionCode,
      status: "installed",
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true, number: true, manufacturer: true, model: true, size: true, positionCode: true },
  });
  if (!clash) return null;
  return {
    id: clash.id,
    number: clash.number,
    manufacturer: clash.manufacturer,
    model: clash.model,
    size: clash.size,
    positionCode: clash.positionCode || positionCode,
    positionLabel: positionLabel(clash.positionCode || positionCode),
  };
}

export async function installTire(
  session: SessionUser,
  id: string,
  body: {
    vehicleId: string;
    positionCode: string;
    odometerKm?: number | null;
    comment?: string | null;
    isSpare?: boolean;
    replaceOccupied?: boolean;
    occupantRemoveReason?: string | null;
  }
) {
  const tire = await prisma.tire.findFirst({
    where: { id, companyId: session.companyId },
    include: { vehicle: { select: { odometerKm: true, truckNumber: true, displayName: true } } },
  });
  if (!tire) throw new Error("Шина не найдена");
  if (tire.status === "written_off") throw new TireOpError("Списанную шину нельзя установить", "WRITTEN_OFF", { status: 400 });
  if (tire.status === "repair") {
    throw new TireOpError("Шину в ремонте нельзя установить, пока её статус не изменят", "IN_REPAIR", { status: 400 });
  }
  if (!canInstallTire(tire.status)) {
    throw new TireOpError("Эту шину нельзя установить", "NOT_INSTALLABLE", { status: 400 });
  }

  const vehicle = await prisma.vehicle.findFirst({
    where: { id: body.vehicleId, companyId: session.companyId },
    select: { id: true, odometerKm: true, vehicleKind: true, truckNumber: true, displayName: true, axleLayout: true },
  });
  if (!vehicle) throw new Error("ТС не найдено");
  const pos = resolveWheelPosition(body.positionCode, vehicle.vehicleKind, vehicle.axleLayout);
  if (!pos) throw new TireOpError("Укажите позицию на ТС", "NO_POSITION", { status: 400 });
  const allowed = positionsForVehicle(vehicle.vehicleKind, vehicle.axleLayout);
  if (!allowed.some((p) => p.code === pos.code) && pos.code !== "SPARE") {
    throw new TireOpError("Эта позиция не подходит для выбранного ТС", "WRONG_VEHICLE_KIND", { status: 400 });
  }

  if (tire.status === "installed" && tire.vehicleId === vehicle.id && tire.positionCode === pos.code) {
    throw new TireOpError("Эта шина уже стоит на выбранной позиции", "ALREADY_HERE", { status: 400 });
  }

  const odo = num(body.odometerKm) ?? vehicle.odometerKm;
  if (odo == null) throw new TireOpError("Укажите текущий пробег ТС — это старт расчёта пробега шины", "NO_ODOMETER", { status: 400 });

  const occupant = await occupantInfo(session.companyId, vehicle.id, pos.code, id);
  if (occupant) {
    if (!body.replaceOccupied) {
      throw new TireOpError(`Позиция ${pos.label} уже занята шиной ${occupant.number}`, "POSITION_OCCUPIED", { occupant });
    }
    if (occupant.id === id) {
      throw new TireOpError("Эта шина уже стоит на выбранной позиции", "ALREADY_HERE", { status: 400 });
    }
    await removeTire(session, occupant.id, {
      reason: body.occupantRemoveReason || "replacement",
      destination: "warehouse",
      comment: `Снята при замене на ${tire.number}`,
      odometerKm: odo,
    });
  }
  const moving = tire.status === "installed" && !!tire.vehicleId;
  const posData = {
    axleIndex: pos.axleIndex,
    innerOuter: pos.dual === "single" ? "single" : pos.dual,
  };
  const rolled = moving ? currentTireMileage(tire) - (tire.mileageFromStartKm || 0) : tire.mileageAccumulatedKm;

  await prisma.$transaction(async (tx) => {
    if (moving) {
      await writeEvent(tx, {
        companyId: session.companyId,
        tireId: id,
        type: "removed",
        vehicleId: tire.vehicleId,
        positionCode: tire.positionCode,
        odometerKm: tire.vehicle?.odometerKm ?? odo,
        tireMileageKm: currentTireMileage(tire),
        reason: "rotation",
        comment: `Снята с ${positionLabel(tire.positionCode)} для установки на ${pos.label}`,
        actorUserId: session.id,
        actorName: session.fullName,
      });
    }
    await tx.tire.update({
      where: { id },
      data: {
        status: "installed",
        vehicleId: vehicle.id,
        positionCode: pos.code,
        ...posData,
        isSpare: !!body.isSpare || pos.code === "SPARE",
        mileageAccumulatedKm: Math.max(0, rolled || 0),
        mileageAtInstallKm: odo,
        installedAt: new Date(),
        warehouseId: null,
        locationKind: null,
      },
    });
    const fresh = await tx.tire.findUnique({ where: { id }, include: { vehicle: { select: { odometerKm: true } } } });
    const mileage = currentTireMileage(fresh!);
    await writeEvent(tx, {
      companyId: session.companyId,
      tireId: id,
      type: "installed",
      vehicleId: vehicle.id,
      positionCode: pos.code,
      odometerKm: odo,
      tireMileageKm: mileage,
      actorUserId: session.id,
      actorName: session.fullName,
      comment: body.comment || `${moving ? "Перестановка" : "Установка"} на ${vehicleLabel(vehicle)} · ${pos.label}`,
    });
    await writeAudit(tx, id, session, moving ? "rotated" : "installed", "positionCode", tire.positionCode, pos.code);
  });

  if (tire.price && !tire.installedAt) {
    await recordVehicleExpense({
      companyId: session.companyId,
      vehicleId: vehicle.id,
      tireId: id,
      title: `Покупка шины ${tire.number}`,
      amount: decimalToNumber(tire.price),
    });
  }
  await maybeProposeMaintenance(session, id);
  return getTire(session, id);
}

export async function removeTire(
  session: SessionUser,
  id: string,
  body: {
    reason: string;
    destination?: string | null;
    warehouseId?: string | null;
    locationKind?: string | null;
    warehouseZone?: string | null;
    comment?: string | null;
    destinationComment?: string | null;
    odometerKm?: number | null;
    toStatus?: string | null;
    writeOffReason?: string | null;
  }
) {
  const tire = await prisma.tire.findFirst({
    where: { id, companyId: session.companyId },
    include: {
      vehicle: { select: { odometerKm: true, truckNumber: true, displayName: true } },
    },
  });
  if (!tire) throw new Error("Шина не найдена");
  if (tire.status !== "installed") {
    throw new TireOpError("Снять можно только установленную шину", "NOT_INSTALLED", { status: 400 });
  }

  const reason = normalizeRemoveReason(body.reason);
  if (!reason || !TIRE_REMOVE_REASONS.some((r) => r.value === reason)) {
    throw new TireOpError("Укажите причину снятия", "NO_REASON", { status: 400 });
  }

  const comment = [body.comment, body.destinationComment]
    .map((s) => String(s || "").trim())
    .filter(Boolean)
    .join(". ");
  if (reason === "other" && !comment) {
    throw new TireOpError("Укажите комментарий к причине", "NO_REASON_COMMENT", { status: 400 });
  }

  let destination = String(body.destination || "").trim();
  if (!destination && body.toStatus) destination = destinationFromStatus(body.toStatus);
  if (!destination) {
    throw new TireOpError("Укажите, что сделать с шиной", "NO_DESTINATION", { status: 400 });
  }
  if (isMoveRemoveDestination(destination)) {
    throw new TireOpError("Для перестановки используйте операцию «Переставить»", "USE_MOVE", { status: 400 });
  }
  if (!TIRE_REMOVE_DESTINATIONS.some((d) => d.value === destination)) {
    throw new TireOpError("Укажите, что сделать с шиной", "NO_DESTINATION", { status: 400 });
  }
  if (destination === "other" && !comment) {
    throw new TireOpError("Укажите комментарий", "NO_DESTINATION_COMMENT", { status: 400 });
  }

  const odo = num(body.odometerKm) ?? tire.vehicle?.odometerKm ?? tire.mileageAtInstallKm ?? null;
  if (odo == null) {
    throw new TireOpError("Укажите пробег ТС при снятии", "NO_ODOMETER", { status: 400 });
  }
  if (odo < 0) {
    throw new TireOpError("Пробег не может быть отрицательным", "ODOMETER_NEGATIVE", { status: 400 });
  }
  if (tire.mileageAtInstallKm != null && odo < tire.mileageAtInstallKm) {
    throw new TireOpError(
      "Пробег при снятии не может быть меньше пробега, зафиксированного при установке шины.",
      "ODOMETER_LT_INSTALL",
      { status: 400 }
    );
  }

  const thisInstallKm = tire.mileageAtInstallKm != null ? odo - tire.mileageAtInstallKm : 0;
  const accumulated = (tire.mileageAccumulatedKm || 0) + thisInstallKm;
  const totalMileage = (tire.mileageFromStartKm || 0) + accumulated;

  const nextStatus = statusFromRemoveDestination(destination);

  let warehouseId: string | null = String(body.warehouseId || "").trim() || null;
  let warehouseName: string | null = null;
  if (nextStatus === "warehouse") {
    if (!warehouseId) warehouseId = tire.warehouseId;
    if (!warehouseId) {
      const list = await ensureCompanyWarehouses(session.companyId);
      warehouseId = list[0]?.id || null;
    }
    if (!warehouseId) {
      throw new TireOpError("Укажите склад", "NO_WAREHOUSE", { status: 400 });
    }
    const wh = await prisma.warehouseLocation.findFirst({
      where: { id: warehouseId, companyId: session.companyId },
      select: { id: true, name: true },
    });
    if (!wh) throw new TireOpError("Склад не найден", "NO_WAREHOUSE", { status: 400 });
    warehouseName = wh.name;
  } else {
    warehouseId = null;
  }

  const writeOffReason =
    nextStatus === "written_off" && body.writeOffReason && TIRE_WRITEOFF_REASONS.some((r) => r.value === body.writeOffReason)
      ? String(body.writeOffReason)
      : null;
  const locationKind =
    nextStatus === "repair" ? "repair" : nextStatus === "warehouse" ? "warehouse" : null;

  await prisma.$transaction(async (tx) => {
    await tx.tire.update({
      where: { id },
      data: {
        status: nextStatus,
        vehicleId: null,
        positionCode: null,
        axleIndex: null,
        innerOuter: null,
        isSpare: false,
        mileageAccumulatedKm: accumulated,
        mileageAtInstallKm: null,
        installedAt: null,
        glonassMileageKm: totalMileage,
        warehouseId,
        locationKind,
        warehouseZone: nextStatus === "warehouse" ? body.warehouseZone || tire.warehouseZone : tire.warehouseZone,
        ...(nextStatus === "written_off"
          ? { writtenOffAt: tire.writtenOffAt || new Date(), writeOffReason: writeOffReason || tire.writeOffReason }
          : {}),
      },
    });
    await writeEvent(tx, {
      companyId: session.companyId,
      tireId: id,
      type: "removed",
      vehicleId: tire.vehicleId,
      positionCode: tire.positionCode,
      odometerKm: odo,
      tireMileageKm: totalMileage,
      reason,
      comment: comment || null,
      locationKind,
      warehouseId,
      actorUserId: session.id,
      actorName: session.fullName,
      payloadJson: {
        destination,
        destinationLabel: tireRemoveDestinationLabel(destination),
        reason,
        reasonLabel: tireRemoveReasonLabel(reason),
        mileageAtInstallKm: tire.mileageAtInstallKm,
        installedAt: tire.installedAt?.toISOString() || null,
        odometerAtRemoveKm: odo,
        thisInstallKm,
        totalMileageKm: totalMileage,
        mileageFromStartKm: tire.mileageFromStartKm || 0,
        mileageAccumulatedKm: accumulated,
        warehouseId,
        warehouseName,
        plate: tire.vehicle?.truckNumber || null,
        vehicleLabel: vehicleLabel(tire.vehicle),
        writeOffReason,
        writeOffReasonLabel: writeOffReason ? tireWriteoffReasonLabel(writeOffReason) : null,
        positionCode: tire.positionCode,
        positionLabel: positionLabel(tire.positionCode),
      },
    });
    await writeAudit(tx, id, session, "removed", "status", tire.status, nextStatus);
  });
  return getTire(session, id);
}

export async function rotateTires(
  session: SessionUser,
  body: { swaps: Array<{ tireId: string; vehicleId: string; positionCode: string }>; comment?: string | null }
) {
  if (!body.swaps?.length || body.swaps.length < 2) {
    throw new TireOpError("Выберите две разные шины для перестановки", "ROTATE_PAIR", { status: 400 });
  }
  const ids = body.swaps.map((s) => s.tireId);
  if (new Set(ids).size !== ids.length) {
    throw new TireOpError("Нельзя переставить шину саму с собой — выберите две разные", "ROTATE_SAME", { status: 400 });
  }
  for (const s of body.swaps) {
    if (!s.vehicleId || !s.positionCode) {
      throw new TireOpError("У каждой шины должны быть ТС и позиция", "ROTATE_TARGET", { status: 400 });
    }
  }
  const tires = await prisma.tire.findMany({
    where: { id: { in: ids }, companyId: session.companyId },
    include: { vehicle: { select: { odometerKm: true } } },
  });
  if (tires.length !== ids.length) throw new Error("Одна или несколько шин не найдены");
  const notInstalled = tires.filter((t) => t.status !== "installed");
  if (notInstalled.length) {
    throw new TireOpError("Переставлять можно только установленные шины", "NOT_INSTALLED", { status: 400 });
  }

  for (const swap of body.swaps) {
    const pos = positionByCode(swap.positionCode);
    if (!pos) throw new TireOpError("Неизвестная позиция", "NO_POSITION", { status: 400 });
    const outsider = await prisma.tire.findFirst({
      where: {
        companyId: session.companyId,
        vehicleId: swap.vehicleId,
        positionCode: pos.code,
        status: "installed",
        id: { notIn: ids },
      },
      select: { id: true, number: true, manufacturer: true, model: true, size: true, positionCode: true },
    });
    if (outsider) {
      throw new TireOpError(
        `Позиция ${pos.label} занята шиной ${outsider.number} — сначала снимите её или включите в перестановку`,
        "POSITION_OCCUPIED",
        {
          status: 409,
          occupant: {
            id: outsider.id,
            number: outsider.number,
            manufacturer: outsider.manufacturer,
            model: outsider.model,
            size: outsider.size,
            positionCode: outsider.positionCode || pos.code,
            positionLabel: pos.label,
          },
        }
      );
    }
  }

  await prisma.$transaction(async (tx) => {
    for (const t of tires) {
      const mileage = currentTireMileage(t);
      await tx.tire.update({
        where: { id: t.id },
        data: {
          mileageAccumulatedKm: mileage - (t.mileageFromStartKm || 0),
          vehicleId: null,
          positionCode: null,
          status: "installed",
        },
      });
    }
    for (const swap of body.swaps) {
      const t = tires.find((x) => x.id === swap.tireId)!;
      const vehicle = await tx.vehicle.findFirst({
        where: { id: swap.vehicleId, companyId: session.companyId },
        select: { id: true, odometerKm: true, truckNumber: true, displayName: true },
      });
      if (!vehicle) throw new Error("ТС не найдено");
      const pos = positionByCode(swap.positionCode);
      if (!pos) throw new Error("Неизвестная позиция");
      const outsider = await tx.tire.findFirst({
        where: {
          companyId: session.companyId,
          vehicleId: vehicle.id,
          positionCode: pos.code,
          status: "installed",
          id: { notIn: ids },
        },
        select: { number: true },
      });
      if (outsider) {
        throw new TireOpError(`Позиция ${pos.label} занята шиной ${outsider.number}`, "POSITION_OCCUPIED", {
          occupant: {
            id: "",
            number: outsider.number,
            manufacturer: null,
            model: null,
            size: null,
            positionCode: pos.code,
            positionLabel: pos.label,
          },
        });
      }
      const odo = vehicle.odometerKm ?? t.mileageAtInstallKm ?? 0;
      const rolled = currentTireMileage(t);
      await tx.tire.update({
        where: { id: t.id },
        data: {
          status: "installed",
          vehicleId: vehicle.id,
          positionCode: pos.code,
          axleIndex: pos.axleIndex,
          innerOuter: pos.dual === "single" ? "single" : pos.dual,
          mileageAtInstallKm: odo,
          installedAt: new Date(),
          warehouseId: null,
          locationKind: null,
        },
      });
      await writeEvent(tx, {
        companyId: session.companyId,
        tireId: t.id,
        type: "rotated",
        vehicleId: vehicle.id,
        positionCode: pos.code,
        odometerKm: odo,
        tireMileageKm: rolled,
        reason: "rotation",
        comment: body.comment || `Перестановка → ${pos.label}`,
        actorUserId: session.id,
        actorName: session.fullName,
      });
    }
  });

  const setIds = [...new Set(tires.map((t) => t.setId).filter(Boolean))] as string[];
  for (const setId of setIds) {
    await prisma.tireSet.update({
      where: { id: setId },
      data: { lastRotationAt: new Date() },
    });
  }
  return { ok: true, count: body.swaps.length };
}

export async function measureTread(
  session: SessionUser,
  id: string,
  body: { innerMm?: number | null; centerMm?: number | null; outerMm?: number | null; averageMm?: number | null; pressureBar?: number | null; temperatureC?: number | null; comment?: string | null }
) {
  const tire = await prisma.tire.findFirst({
    where: { id, companyId: session.companyId },
    include: { vehicle: { select: { odometerKm: true } } },
  });
  if (!tire) throw new Error("Шина не найдена");
  const points = [num(body.innerMm), num(body.centerMm), num(body.outerMm)].filter((n): n is number => n != null);
  const average = num(body.averageMm) ?? (points.length ? points.reduce((a, b) => a + b, 0) / points.length : null);
  if (average == null) throw new Error("Укажите замер протектора");
  const minMm = points.length ? Math.min(...points, average) : average;
  const uneven = points.length >= 2 && Math.max(...points) - Math.min(...points) >= UNEVEN_WEAR_DELTA_MM;
  const mileage = currentTireMileage(tire);

  await prisma.$transaction(async (tx) => {
    await tx.tireMeasurement.create({
      data: {
        tireId: id,
        innerMm: num(body.innerMm),
        centerMm: num(body.centerMm),
        outerMm: num(body.outerMm),
        averageMm: Math.round(average * 10) / 10,
        minMm: Math.round(minMm * 10) / 10,
        unevenWear: uneven,
        pressureBar: num(body.pressureBar),
        temperatureC: num(body.temperatureC),
        actorUserId: session.id,
        actorName: session.fullName,
        comment: body.comment || null,
      },
    });
    await tx.tire.update({
      where: { id },
      data: {
        currentTreadMm: Math.round(average * 10) / 10,
        condition: uneven ? "uneven" : tire.condition,
        pressureBar: num(body.pressureBar) ?? tire.pressureBar,
        temperatureC: num(body.temperatureC) ?? tire.temperatureC,
      },
    });
    await writeEvent(tx, {
      companyId: session.companyId,
      tireId: id,
      type: "measured",
      vehicleId: tire.vehicleId,
      positionCode: tire.positionCode,
      odometerKm: tire.vehicle?.odometerKm,
      tireMileageKm: mileage,
      treadMm: average,
      pressureBar: num(body.pressureBar),
      temperatureC: num(body.temperatureC),
      comment: uneven ? "Зафиксирован неравномерный износ" : body.comment || null,
      actorUserId: session.id,
      actorName: session.fullName,
    });
    await writeAudit(tx, id, session, "measured", "currentTreadMm", String(tire.currentTreadMm ?? ""), String(average));
  });

  if (uneven && tire.vehicleId) {
    const prevUneven = await prisma.tireMeasurement.count({
      where: { tireId: id, unevenWear: true },
    });
    if (prevUneven >= 2) {
      /* предлагаем проблему геометрии — создаётся по кнопке, здесь только флаг в истории */
    }
  }
  await maybeProposeMaintenance(session, id);
  return getTire(session, id);
}

export async function recordPressure(
  session: SessionUser,
  id: string,
  body: { pressureBar: number; temperatureC?: number | null; source?: string | null; comment?: string | null }
) {
  const tire = await prisma.tire.findFirst({
    where: { id, companyId: session.companyId },
    include: { vehicle: { select: { odometerKm: true } } },
  });
  if (!tire) throw new Error("Шина не найдена");
  const pressure = num(body.pressureBar);
  if (pressure == null) throw new Error("Укажите давление");
  const minP = tire.minPressureBar ?? DEFAULT_MIN_PRESSURE_BAR;
  const maxP = tire.maxPressureBar ?? DEFAULT_MAX_PRESSURE_BAR;
  const out = pressure < minP || pressure > maxP;

  await prisma.$transaction(async (tx) => {
    await tx.tire.update({
      where: { id },
      data: { pressureBar: pressure, temperatureC: num(body.temperatureC) },
    });
    await writeEvent(tx, {
      companyId: session.companyId,
      tireId: id,
      type: "pressure",
      vehicleId: tire.vehicleId,
      positionCode: tire.positionCode,
      pressureBar: pressure,
      temperatureC: num(body.temperatureC),
      odometerKm: tire.vehicle?.odometerKm,
      comment: out
        ? `Давление ${pressure} бар вне диапазона ${minP}–${maxP}. Источник: ${body.source || "осмотр"}.`
        : body.comment || `Давление ${pressure} бар`,
      actorUserId: session.id,
      actorName: session.fullName,
    });
  });
  return getTire(session, id);
}

export async function sendToRepair(
  session: SessionUser,
  id: string,
  body: { cost?: number | null; comment?: string | null; locationKind?: string | null; odometerKm?: number | null }
) {
  const tire = await prisma.tire.findFirst({
    where: { id, companyId: session.companyId },
    include: { vehicle: { select: { odometerKm: true } } },
  });
  if (!tire) throw new Error("Шина не найдена");
  if (tire.status === "written_off") {
    throw new TireOpError("Списанную шину нельзя отправить в ремонт", "WRITTEN_OFF", { status: 400 });
  }
  if (tire.status === "installed") {
    await removeTire(session, id, {
      reason: "need_repair",
      destination: "repair",
      comment: body.comment,
      odometerKm: body.odometerKm,
    });
  } else {
    await prisma.tire.update({
      where: { id },
      data: { status: "repair", locationKind: body.locationKind || "repair" },
    });
  }
  const fresh = await prisma.tire.findFirst({ where: { id }, include: { vehicle: { select: { odometerKm: true } } } });
  await writeEvent(prisma, {
    companyId: session.companyId,
    tireId: id,
    type: "repaired",
    cost: num(body.cost),
    comment: body.comment || "Отправлена в ремонт",
    tireMileageKm: currentTireMileage(fresh!),
    actorUserId: session.id,
    actorName: session.fullName,
  });
  await recordVehicleExpense({
    companyId: session.companyId,
    vehicleId: tire.vehicleId,
    tireId: id,
    title: `Ремонт шины ${tire.number}`,
    amount: num(body.cost),
  });
  return getTire(session, id);
}

export async function restoreTire(
  session: SessionUser,
  id: string,
  body: { cost?: number | null; newTreadMm?: number | null; comment?: string | null }
) {
  const tire = await prisma.tire.findFirst({
    where: { id, companyId: session.companyId },
    include: { vehicle: { select: { odometerKm: true } } },
  });
  if (!tire) throw new Error("Шина не найдена");
  if (tire.status === "written_off") throw new TireOpError("Списанную шину нельзя восстановить повторно как актив", "WRITTEN_OFF", { status: 400 });
  if (tire.status === "installed") {
    await removeTire(session, id, {
      reason: "other",
      destination: "warehouse",
      comment: "Снята для восстановления / наварки",
    });
  }
  const mileage = currentTireMileage(await prisma.tire.findFirst({ where: { id }, include: { vehicle: { select: { odometerKm: true } } } }) || tire);
  const tread = num(body.newTreadMm) ?? DEFAULT_INITIAL_TREAD_MM;
  await prisma.$transaction(async (tx) => {
    await tx.tire.update({
      where: { id },
      data: {
        status: "restored",
        restoreCount: { increment: 1 },
        mileageAfterRestoreKm: 0,
        currentTreadMm: tread,
        condition: "good",
        vehicleId: null,
        positionCode: null,
        locationKind: "warehouse",
      },
    });
    await writeEvent(tx, {
      companyId: session.companyId,
      tireId: id,
      type: "restored",
      cost: num(body.cost),
      treadMm: tread,
      tireMileageKm: mileage,
      comment: body.comment || "Восстановление / наварка. Учёт продолжается под тем же ID.",
      actorUserId: session.id,
      actorName: session.fullName,
    });
  });
  await recordVehicleExpense({
    companyId: session.companyId,
    vehicleId: tire.vehicleId,
    tireId: id,
    title: `Восстановление шины ${tire.number}`,
    amount: num(body.cost),
  });
  return getTire(session, id);
}

export async function writeOffTire(
  session: SessionUser,
  id: string,
  body: { reason: string; comment?: string | null; odometerKm?: number | null; hasPhoto?: boolean }
) {
  const tire = await prisma.tire.findFirst({
    where: { id, companyId: session.companyId },
    include: { vehicle: { select: { odometerKm: true } }, files: true },
  });
  if (!tire) throw new Error("Шина не найдена");
  if (tire.status === "written_off") {
    throw new TireOpError("Шина уже списана", "WRITTEN_OFF", { status: 400 });
  }
  if (!body.reason || !TIRE_WRITEOFF_REASONS.some((r) => r.value === body.reason)) {
    throw new TireOpError("Для списания укажите причину", "NO_REASON", { status: 400 });
  }
  const price = moneyNum(tire.price) || 0;
  const hasPhoto = body.hasPhoto || tire.files.some((f) => f.kind === "photo" || f.kind === "writeoff");
  if (price >= WRITEOFF_PHOTO_PRICE && !hasPhoto) {
    throw new Error("Для дорогостоящей шины приложите фотографию перед списанием");
  }
  if (tire.status === "installed") {
    await removeTire(session, id, {
      reason: "other",
      destination: "write_off",
      comment: body.comment || "Списание",
      odometerKm: body.odometerKm,
      writeOffReason: body.reason,
    });
  }
  const mileage = currentTireMileage(tire);
  await prisma.$transaction(async (tx) => {
    await tx.tire.update({
      where: { id },
      data: {
        status: "written_off",
        writtenOffAt: new Date(),
        writeOffReason: body.reason,
        vehicleId: null,
        positionCode: null,
        glonassMileageKm: mileage,
      },
    });
    await writeEvent(tx, {
      companyId: session.companyId,
      tireId: id,
      type: "written_off",
      reason: body.reason,
      comment: body.comment || null,
      tireMileageKm: mileage,
      treadMm: tire.currentTreadMm,
      odometerKm: num(body.odometerKm) ?? tire.vehicle?.odometerKm,
      actorUserId: session.id,
      actorName: session.fullName,
    });
    await writeAudit(tx, id, session, "written_off", "status", tire.status, "written_off");
  });
  return getTire(session, id);
}

/** Отмена ошибочного списания: шина возвращается на склад и снова доступна для установки. */
export async function cancelWriteOffTire(
  session: SessionUser,
  id: string,
  body?: { comment?: string | null }
) {
  const tire = await prisma.tire.findFirst({
    where: { id, companyId: session.companyId },
  });
  if (!tire) throw new Error("Шина не найдена");
  if (tire.status !== "written_off") {
    throw new TireOpError("Отменить можно только списание", "NOT_WRITTEN_OFF", { status: 400 });
  }
  await prisma.$transaction(async (tx) => {
    await tx.tire.update({
      where: { id },
      data: {
        status: "warehouse",
        writtenOffAt: null,
        writeOffReason: null,
        vehicleId: null,
        positionCode: null,
        locationKind: "warehouse",
      },
    });
    await writeEvent(tx, {
      companyId: session.companyId,
      tireId: id,
      type: "write_off_cancelled",
      comment: body?.comment || "Отмена ошибочного списания. Шина возвращена на склад и снова доступна для установки.",
      actorUserId: session.id,
      actorName: session.fullName,
    });
    await writeAudit(tx, id, session, "write_off_cancelled", "status", "written_off", "warehouse");
  });
  return getTire(session, id);
}

export async function correctMileage(
  session: SessionUser,
  id: string,
  body: { mileageKm: number; comment?: string | null }
) {
  const tire = await prisma.tire.findFirst({
    where: { id, companyId: session.companyId },
    include: { vehicle: { select: { odometerKm: true } } },
  });
  if (!tire) throw new Error("Шина не найдена");
  const next = num(body.mileageKm);
  if (next == null || next < 0) throw new Error("Укажите корректный пробег");
  const prev = currentTireMileage(tire);
  const initial = tire.mileageFromStartKm || 0;
  await prisma.$transaction(async (tx) => {
    if (tire.status === "installed" && tire.mileageAtInstallKm != null && tire.vehicle?.odometerKm != null) {
      await tx.tire.update({
        where: { id },
        data: {
          mileageAccumulatedKm: Math.max(0, next - initial - Math.max(0, tire.vehicle.odometerKm - tire.mileageAtInstallKm)),
          glonassMileageKm: next,
          lastMileageSyncAt: new Date(),
        },
      });
    } else {
      await tx.tire.update({
        where: { id },
        data: { mileageAccumulatedKm: Math.max(0, next - initial), glonassMileageKm: next, lastMileageSyncAt: new Date() },
      });
    }
    await writeEvent(tx, {
      companyId: session.companyId,
      tireId: id,
      type: "mileage_correction",
      tireMileageKm: next,
      comment: body.comment || `Корректировка пробега ${prev} → ${next} км (ГЛОНАСС был недоступен или расхождение)`,
      actorUserId: session.id,
      actorName: session.fullName,
    });
    await writeAudit(tx, id, session, "mileage_correction", "mileage", String(prev), String(next));
  });
  return getTire(session, id);
}

export async function createProblemFromTire(
  session: SessionUser,
  id: string,
  body?: { title?: string; description?: string; geometry?: boolean }
) {
  const tire = await prisma.tire.findFirst({
    where: { id, companyId: session.companyId },
    include: { vehicle: { select: { id: true, truckNumber: true, displayName: true, odometerKm: true, vehicleKind: true } } },
  });
  if (!tire) throw new Error("Шина не найдена");
  const title = body?.geometry
    ? `Проверка геометрии / подвески · ${tire.number}`
    : body?.title || `Неисправность шины ${tire.number}`;
  const { problem } = await createFleetProblem(session, {
    vehicleId: tire.vehicle?.vehicleKind === "trailer" ? undefined : tire.vehicleId,
    trailerId: tire.vehicle?.vehicleKind === "trailer" ? tire.vehicleId : undefined,
    category: "tires",
    priority: tire.condition === "damage" || tire.condition === "hernia" ? "high" : "medium",
    title,
    description:
      body?.description ||
      `${tire.manufacturer || ""} ${tire.model || ""} · ${positionLabel(tire.positionCode)} · протектор ${tire.currentTreadMm ?? "—"} мм`,
    odometerKm: tire.vehicle?.odometerKm,
    source: "manual",
    tireId: tire.id,
  });
  await writeEvent(prisma, {
    companyId: session.companyId,
    tireId: id,
    type: "inspection_remark",
    vehicleId: tire.vehicleId,
    positionCode: tire.positionCode,
    problemId: problem.id,
    comment: `Создана проблема ${problem.number}`,
    actorUserId: session.id,
    actorName: session.fullName,
  });
  return problem;
}

async function maybeProposeMaintenance(session: SessionUser, tireId: string) {
  const tire = await prisma.tire.findFirst({
    where: { id: tireId, companyId: session.companyId },
    include: { vehicle: { select: { id: true, odometerKm: true } } },
  });
  if (!tire?.vehicleId || !tire.vehicle) return;
  const evald = evaluateTire(tire, currentTireMileage(tire));
  if (!evald.needsAttention) return;
  const taskName = `Проверка/замена шин · ${tire.number}`;
  const exists = await prisma.serviceReminder.findFirst({
    where: { companyId: session.companyId, vehicleId: tire.vehicleId, taskName },
  });
  if (exists) return;
  const remaining = Math.max(500, evald.remainingKm ?? 5000);
  try {
    await createReminders(session, {
      vehicleId: tire.vehicleId,
      taskName,
      taskType: "tires",
      intervalKm: remaining,
      lastDoneOdometer: tire.vehicle.odometerKm,
      remindBeforeKm: Math.min(5000, remaining),
    });
  } catch {
    /* задача обслуживания — рекомендация, не блокирует операции */
  }
}

export async function createMaintenanceFromTire(session: SessionUser, id: string) {
  await maybeProposeMaintenance(session, id);
  const tire = await prisma.tire.findFirst({
    where: { id, companyId: session.companyId },
    select: { number: true, vehicleId: true },
  });
  if (!tire?.vehicleId) throw new Error("Шина не установлена на ТС — задачу привязать некуда");
  const reminder = await prisma.serviceReminder.findFirst({
    where: { companyId: session.companyId, vehicleId: tire.vehicleId, taskName: { contains: tire.number } },
    orderBy: { createdAt: "desc" },
  });
  return reminder;
}

export async function listVehicleScheme(session: SessionUser, vehicleId: string) {
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: vehicleId, companyId: session.companyId },
    select: {
      ...vehicleTiny,
      assignedTrailer: { select: vehicleTiny },
    },
  });
  if (!vehicle) throw new Error("ТС не найдено");
  const ids = [vehicle.id, vehicle.assignedTrailer?.id].filter(Boolean) as string[];
  const tires = await prisma.tire.findMany({
    where: { companyId: session.companyId, vehicleId: { in: ids }, status: "installed" },
    include: tireListInclude,
  });
  const pairs = await loadPairMap(session.companyId);
  const serialized = tires.map((t) => serializeCore(t as never, pairs.pairFor(t)));
  const pack = (kind: string, id: string, layout: unknown) => {
    const positions = positionsForVehicle(kind, layout);
    return positions.map((p) => ({
      ...p,
      tire: serialized.find((t) => t.vehicleId === id && t.positionCode === p.code) || null,
    }));
  };
  return {
    vehicle: { ...vehicle, label: vehicleLabel(vehicle) },
    trailer: vehicle.assignedTrailer ? { ...vehicle.assignedTrailer, label: vehicleLabel(vehicle.assignedTrailer) } : null,
    truckWheels: pack(vehicle.vehicleKind, vehicle.id, vehicle.axleLayout),
    trailerWheels: vehicle.assignedTrailer
      ? pack("trailer", vehicle.assignedTrailer.id, vehicle.assignedTrailer.axleLayout)
      : [],
  };
}

export async function createTireSet(
  session: SessionUser,
  body: { name: string; seasonality?: string; purpose?: string; tireIds?: string[]; rotationIntervalKm?: number | null; comment?: string | null }
) {
  const name = String(body.name || "").trim();
  if (!name) throw new Error("Укажите название комплекта");
  const set = await prisma.tireSet.create({
    data: {
      companyId: session.companyId,
      name,
      seasonality: body.seasonality || null,
      purpose: body.purpose || null,
      rotationIntervalKm: num(body.rotationIntervalKm),
      comment: body.comment || null,
    },
  });
  if (body.tireIds?.length) {
    await prisma.tire.updateMany({
      where: { id: { in: body.tireIds }, companyId: session.companyId },
      data: { setId: set.id, setName: name },
    });
  }
  return set;
}

export async function applyTireSet(
  session: SessionUser,
  setId: string,
  body: { vehicleId: string; action: "install" | "remove"; positions?: Record<string, string> }
) {
  const set = await prisma.tireSet.findFirst({
    where: { id: setId, companyId: session.companyId },
    include: { tires: { include: { vehicle: { select: { odometerKm: true } } } } },
  });
  if (!set) throw new Error("Комплект не найден");
  if (body.action === "remove") {
    for (const t of set.tires.filter((x) => x.status === "installed")) {
      await removeTire(session, t.id, {
        reason: "seasonal",
        destination: "warehouse",
        comment: `Сезонное снятие комплекта «${set.name}»`,
      });
    }
    return { ok: true };
  }
  const map = body.positions || {};
  const assigned = Object.entries(map).filter(([, pos]) => String(pos || "").trim());
  const seen = new Set<string>();
  for (const [, pos] of assigned) {
    const code = String(pos);
    if (seen.has(code)) {
      throw new TireOpError(
        `Позиция ${positionLabel(code)} назначена двум шинам комплекта`,
        "SET_DUP_POS",
        { status: 400 }
      );
    }
    seen.add(code);
  }
  for (const t of set.tires) {
    const pos = map[t.id];
    if (!pos) continue;
    await installTire(session, t.id, {
      vehicleId: body.vehicleId,
      positionCode: pos,
      comment: `Установка комплекта «${set.name}»`,
      replaceOccupied: true,
      occupantRemoveReason: "seasonal",
    });
  }
  await prisma.tireSet.update({ where: { id: setId }, data: { vehicleId: body.vehicleId } });
  return { ok: true };
}

export async function listExportRows(session: SessionUser, filters: TireListFilters) {
  const data = await listTires(session, { ...filters, page: 1, pageSize: 5000 });
  return data.tires;
}
