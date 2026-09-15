import { createHash, randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { Prisma, type TripStatus, type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { decimalToNumber } from "@/lib/utils";
import { reverseGeocode } from "@/lib/yandex";
import { resolveSessionDriver } from "@/lib/inspection-service";
import { applyStockMovement, pickWarehouseForPart } from "@/lib/warehouse-service";
import { createFleetProblem } from "@/lib/fleet-problem-service";
import {
  ACCIDENT_EVENT_TYPES,
  ACCIDENT_EXPENSE_CATEGORIES,
  ACCIDENT_STATUSES,
  CLOSED_ACCIDENT_STATUSES,
  MAX_FILE_SIZE,
  MAX_TOTAL_SIZE,
  OPEN_ACCIDENT_STATUSES,
  closeAccidentBlockers,
  coveragePercent,
  defaultNextAction,
  getAccidentStatusLabel,
  normalizeAccidentStatus,
  requiredDocsForMethod,
  suggestedProblemsForEvent,
  type AccidentDocCheck,
} from "@/lib/accident-options";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export const ACCIDENT_READ_ROLES: UserRole[] = ["carrier_owner", "admin", "dispatcher", "driver_light"];
export const ACCIDENT_WRITE_ROLES: UserRole[] = ["carrier_owner", "admin", "driver_light"];
export const ACCIDENT_MANAGER_ROLES: UserRole[] = ["carrier_owner", "admin"];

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
  vin: true,
  stsSeries: true,
  stsNumber: true,
  odometerKm: true,
  assignedTrailerId: true,
  driverId: true,
  availabilityStatus: true,
  driver: { select: { id: true, fullName: true } },
  assignedTrailer: { select: { id: true, truckNumber: true, trailerNumber: true, displayName: true } },
} as const;

export const accidentInclude = {
  vehicle: {
    select: {
      id: true,
      truckNumber: true,
      displayName: true,
      makeModel: true,
      make: true,
      model: true,
      vin: true,
      stsSeries: true,
      stsNumber: true,
      availabilityStatus: true,
    },
  },
  trailer: { select: { id: true, truckNumber: true, trailerNumber: true, displayName: true } },
  driver: { select: { id: true, fullName: true, phone: true } },
  trip: {
    select: {
      id: true,
      status: true,
      startCity: true,
      endCity: true,
      assignedVehicleId: true,
      assignedDriverId: true,
      order: {
        select: {
          orderNumber: true,
          carrierInternalNumber: true,
          cargoName: true,
          containerNumbers: true,
          pickupCity: true,
          dropoffCity: true,
          externalCustomerName: true,
          shipperCompany: { select: { companyName: true } },
          carrierCustomer: { select: { name: true } },
        },
      },
    },
  },
  workOrder: { select: { id: true, orderNumber: true, status: true, cost: true } },
  participants: { orderBy: { sortOrder: "asc" as const } },
  files: { orderBy: { createdAt: "asc" as const } },
  comments: { orderBy: { createdAt: "asc" as const } },
  audits: { orderBy: { createdAt: "desc" as const }, take: 80 },
  expenses: { orderBy: { createdAt: "asc" as const } },
  statusLog: { orderBy: { createdAt: "asc" as const } },
  parts: {
    include: {
      sparePart: {
        select: {
          id: true,
          name: true,
          article: true,
          unit: true,
          quantity: true,
          reservedQuantity: true,
          price: true,
          averageCost: true,
        },
      },
      warehouse: { select: { id: true, name: true } },
    },
  },
  fleetProblems: {
    select: { id: true, number: true, title: true, status: true, category: true, priority: true },
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.AccidentInclude;

type AccidentRecord = Prisma.AccidentGetPayload<{ include: typeof accidentInclude }>;

export function hasFinanceAccess(role: UserRole) {
  return role === "carrier_owner" || role === "admin";
}

export function isManager(role: UserRole) {
  return ACCIDENT_MANAGER_ROLES.includes(role);
}

function asDate(v?: string | Date | null) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function asNumber(v?: number | string | null) {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function asDecimal(v?: number | string | null) {
  const n = asNumber(v);
  return n == null ? null : new Prisma.Decimal(Math.round(n * 100) / 100);
}

function money(v: Prisma.Decimal | number | null | undefined) {
  if (v == null) return null;
  return typeof v === "number" ? v : decimalToNumber(v);
}

function downtimeHours(from?: Date | null, until?: Date | null) {
  if (!from) return null;
  const end = until || new Date();
  return Math.max(0, (end.getTime() - from.getTime()) / 3600000);
}

function plateOf(v?: { truckNumber?: string | null; trailerNumber?: string | null } | null) {
  return v?.truckNumber || v?.trailerNumber || "";
}

export function buildDocChecklist(
  item: Pick<AccidentRecord, "files" | "registrationMethod" | "vehicle" | "driver">,
  platform: { sts: boolean; policy: boolean; license: boolean }
): AccidentDocCheck[] {
  const files = item.files || [];
  const required = requiredDocsForMethod(item.registrationMethod);
  return required.map((doc) => {
    const uploaded = files.some((f) => f.category === doc.key);
    if (uploaded) return { key: doc.key, label: doc.label, ready: true, source: "file" as const, detail: "Загружен в карточку" };
    if (doc.key === "sts" && platform.sts) {
      return { key: doc.key, label: doc.label, ready: true, source: "platform" as const, detail: "Взят из карточки ТС" };
    }
    if (doc.key === "policy" && platform.policy) {
      return { key: doc.key, label: doc.label, ready: true, source: "platform" as const, detail: "Действующий полис в платформе" };
    }
    if (doc.key === "license" && platform.license) {
      return { key: doc.key, label: doc.label, ready: true, source: "platform" as const, detail: "ВУ в профиле водителя" };
    }
    return { key: doc.key, label: doc.label, ready: false, source: "missing" as const, detail: "Не хватает" };
  });
}

export function buildAttention(item: AccidentRecord, docs: AccidentDocCheck[]) {
  const items: Array<{ id: string; title: string; tone: "red" | "orange" }> = [];
  const stNow = normalizeAccidentStatus(item.status);
  const isClosed = (CLOSED_ACCIDENT_STATUSES as readonly string[]).includes(stNow);
  const missing = docs.filter((d) => !d.ready);
  if (missing.length && !isClosed) {
    items.push({
      id: "docs",
      title: `Не хватает документов: ${missing.map((d) => d.label).join(", ")}`,
      tone: "red",
    });
  }
  if (item.nextActionDueAt && item.nextActionDueAt.getTime() < Date.now() && !isClosed) {
    items.push({ id: "overdue", title: `Просрочено действие: ${item.nextAction || "следующий шаг"}`, tone: "red" });
  }
  const st = normalizeAccidentStatus(item.status);
  if (st === "sent_to_insurer" && item.insurerCaseRegisteredAt) {
    const days = (Date.now() - item.insurerCaseRegisteredAt.getTime()) / 86400000;
    if (days >= 5 && !item.insuranceCaseNumber) {
      items.push({ id: "insurer-silent", title: "Страховая долго не отвечает — нет номера дела", tone: "orange" });
    }
  }
  if (st === "sent_to_insurer" && !item.insuranceCaseNumber) {
    const days = (Date.now() - item.updatedAt.getTime()) / 86400000;
    if (days >= 5) items.push({ id: "insurer-wait", title: "Страховая долго не отвечает", tone: "orange" });
  }
  if (item.vehicleState === "in_repair" && item.vehicleHandedAt) {
    const days = (Date.now() - item.vehicleHandedAt.getTime()) / 86400000;
    if (days >= 10) items.push({ id: "long-repair", title: `ТС слишком долго в ремонте (${Math.round(days)} дн.)`, tone: "red" });
  }
  if ((st === "in_repair" || item.vehicleState === "in_repair") && !item.stoName) {
    items.push({ id: "no-sto", title: "Не назначена СТО", tone: "orange" });
  }
  if (item.canContinue === "no" && item.vehicleState === "on_line") {
    items.push({ id: "state", title: "ТС не может двигаться, но ещё не снято с линии", tone: "red" });
  }
  return items;
}

function stripFinance<T extends Record<string, unknown>>(obj: T, hide: boolean): T {
  if (!hide) return obj;
  const keys = [
    "estimatedDamage",
    "expertAssessment",
    "agreedAmount",
    "actualRepairCost",
    "claimedAmount",
    "approvedAmount",
    "paidAmount",
    "franchiseAmount",
    "uncoveredDamage",
    "repairCost",
    "evacuationCost",
    "lostRevenueEstimate",
    "driverDebtAmount",
    "expensesTotal",
    "finance",
    "expenses",
    "remainingToReceive",
    "actualExpenses",
    "coveragePercent",
    "coverageLabel",
  ];
  const copy = { ...obj };
  for (const k of keys) delete copy[k];
  return copy;
}

export function serializeAccident(
  item: AccidentRecord,
  extras: { docs?: AccidentDocCheck[]; hideFinance?: boolean; platformDocs?: { sts: boolean; policy: boolean; license: boolean } } = {}
) {
  const status = normalizeAccidentStatus(item.status);
  const docs = extras.docs || [];
  const attention = buildAttention(item, docs);
  const overdue = Boolean(
    item.nextActionDueAt &&
      item.nextActionDueAt.getTime() < Date.now() &&
      !CLOSED_ACCIDENT_STATUSES.includes(status as never)
  );
  const hours = downtimeHours(item.unavailableFrom, item.unavailableUntil || item.returnedToLineAt);
  const expensesTotal = item.expenses.reduce((s, e) => s + decimalToNumber(e.amount), 0);
  const claimed = money(item.claimedAmount);
  const approved = money(item.approvedAmount);
  const paid = money(item.paidAmount);
  const franchise = money(item.franchiseAmount);
  const estimated = money(item.estimatedDamage);
  const expert = money(item.expertAssessment);
  const actualRepair = money(item.actualRepairCost);
  const paidSafe = paid || 0;
  const franchiseSafe = franchise || 0;
  const uncovered =
    money(item.uncoveredDamage) ??
    (estimated != null ? Math.max(0, estimated - paidSafe + franchiseSafe) : null);
  const remainingToReceive =
    approved != null ? Math.max(0, approved - paidSafe) : claimed != null ? Math.max(0, claimed - paidSafe) : null;
  const actualExpenses =
    expensesTotal ||
    (actualRepair || 0) + (money(item.repairCost) || 0) + (money(item.evacuationCost) || 0) + franchiseSafe;
  const coverageBase = actualExpenses > 0 ? actualExpenses : estimated;
  const coverage = coveragePercent(paid, coverageBase);
  const closeBlockers = closeAccidentBlockers({
    status,
    docs,
    paidAmount: paid,
    estimatedDamage: estimated,
    expensesTotal,
    repairActualEndAt: item.repairActualEndAt,
    stoName: item.stoName,
    vehicleState: item.vehicleState,
    returnedToLineAt: item.returnedToLineAt,
    canContinue: item.canContinue,
    nextAction: item.nextAction,
    overdue,
  });
  const payload = {
    ...item,
    status,
    estimatedDamage: estimated,
    expertAssessment: expert,
    agreedAmount: money(item.agreedAmount),
    actualRepairCost: actualRepair,
    claimedAmount: claimed,
    approvedAmount: approved,
    paidAmount: paid,
    franchiseAmount: franchise,
    uncoveredDamage: uncovered,
    remainingToReceive,
    actualExpenses,
    coveragePercent: coverage.value,
    coverageLabel: coverage.label,
    coveragePreliminary: coverage.preliminary || actualExpenses <= 0,
    closeBlockers,
    repairCost: money(item.repairCost),
    evacuationCost: money(item.evacuationCost),
    lostRevenueEstimate: money(item.lostRevenueEstimate),
    driverDebtAmount: money(item.driverDebtAmount),
    workOrder: item.workOrder
      ? { ...item.workOrder, cost: item.workOrder.cost != null ? decimalToNumber(item.workOrder.cost) : null }
      : null,
    expenses: item.expenses.map((e) => ({ ...e, amount: decimalToNumber(e.amount) })),
    expensesTotal,
    downtimeHours: hours,
    downtimeDays: hours != null ? Math.round((hours / 24) * 10) / 10 : null,
    docsReady: docs.filter((d) => d.ready).length,
    docsTotal: docs.length,
    docs,
    attention,
    overdue,
    needsAction:
      !CLOSED_ACCIDENT_STATUSES.includes(status as never) &&
      (overdue || attention.length > 0 || status === "needs_docs" || status === "new"),
    finance: {
      claimed,
      approved,
      paid,
      remaining: remainingToReceive,
      franchise: franchiseSafe,
      uncovered,
    },
    parts: item.parts.map((p) => ({
      ...p,
      sparePart: {
        ...p.sparePart,
        price: p.sparePart.price != null ? decimalToNumber(p.sparePart.price) : null,
        averageCost: p.sparePart.averageCost != null ? decimalToNumber(p.sparePart.averageCost) : null,
        available: Math.max(0, (p.sparePart.quantity || 0) - (p.sparePart.reservedQuantity || 0)),
      },
    })),
  };
  return stripFinance(payload, Boolean(extras.hideFinance));
}

async function nextCaseNumber(tx: Prisma.TransactionClient, companyId: string) {
  const company = await tx.company.update({
    where: { id: companyId },
    data: { accidentSeq: { increment: 1 } },
    select: { accidentSeq: true },
  });
  const year = new Date().getFullYear();
  return `INC-${year}-${String(company.accidentSeq).padStart(6, "0")}`;
}

async function logAudit(
  tx: Prisma.TransactionClient,
  accidentId: string,
  session: SessionUser,
  action: string,
  field?: string | null,
  oldValue?: string | null,
  newValue?: string | null,
  reason?: string | null
) {
  await tx.accidentAudit.create({
    data: {
      accidentId,
      actorUserId: session.id,
      actorName: session.fullName,
      action,
      field: field || null,
      oldValue: oldValue ?? null,
      newValue: newValue ?? null,
      reason: reason || null,
    },
  });
}

async function logStatus(
  tx: Prisma.TransactionClient,
  accidentId: string,
  status: string,
  event: string,
  createdBy: string
) {
  await tx.accidentStatusLog.create({ data: { accidentId, status, event, createdBy } });
}

export async function notifyAccident(params: {
  companyId: string;
  userIds?: Array<string | null | undefined>;
  type: string;
  title: string;
  body: string;
  link: string;
  critical?: boolean;
}) {
  const ids = [...new Set((params.userIds || []).filter((id): id is string => Boolean(id)))];
  const data: Prisma.NotificationCreateManyInput[] = ids.map((userId) => ({
    userId,
    companyId: params.companyId,
    type: params.type,
    title: params.title,
    body: params.body,
    link: params.link,
  }));
  data.push({
    companyId: params.companyId,
    role: "carrier_owner",
    type: params.type,
    title: params.title,
    body: params.body,
    link: params.link,
  });
  await prisma.notification.createMany({ data });
}

export async function loadPlatformDocs(companyId: string, vehicleId?: string | null, driverId?: string | null) {
  const now = new Date();
  const [sts, policy, license] = await Promise.all([
    vehicleId
      ? prisma.document.findFirst({
          where: { entityType: "vehicle", entityId: vehicleId, documentType: "vehicle_sts", markedForDeletion: false },
          select: { id: true, fileName: true, filePath: true, mimeType: true, fileSize: true, expiryDate: true },
          orderBy: { uploadedAt: "desc" },
        })
      : null,
    vehicleId
      ? prisma.document.findFirst({
          where: {
            entityType: "vehicle",
            entityId: vehicleId,
            documentType: "osago",
            markedForDeletion: false,
            OR: [{ expiryDate: null }, { expiryDate: { gte: now } }],
          },
          select: { id: true, fileName: true, filePath: true, mimeType: true, fileSize: true, documentNumber: true, expiryDate: true },
          orderBy: { uploadedAt: "desc" },
        })
      : null,
    driverId
      ? prisma.driverIdentityDocument.findFirst({
          where: { driverId, documentType: { in: ["driver_license", "license", "vu"] } },
          select: { id: true, number: true, series: true, expiryDate: true },
        })
      : null,
  ]);
  return {
    sts: Boolean(sts && (!sts.expiryDate || sts.expiryDate >= now)),
    policy: Boolean(policy),
    license: Boolean(license && (!license.expiryDate || license.expiryDate >= now)),
    stsDoc: sts,
    policyDoc: policy,
    licenseDoc: license,
  };
}

async function attachPlatformDocs(tx: Prisma.TransactionClient, accidentId: string, session: SessionUser, vehicleId?: string | null, driverId?: string | null) {
  const docs = await loadPlatformDocs(session.companyId, vehicleId, driverId);
  const existing = await tx.accidentFile.findMany({ where: { accidentId }, select: { category: true } });
  const have = new Set(existing.map((f) => f.category));
  async function copy(category: string, fileName: string, filePath: string, mimeType?: string | null, size?: number | null) {
    if (have.has(category)) return;
    await tx.accidentFile.create({
      data: {
        accidentId,
        kind: "document",
        category,
        fileName,
        filePath,
        mimeType: mimeType || null,
        sizeBytes: size || null,
        source: "platform",
        authorUserId: session.id,
        authorName: session.fullName,
      },
    });
  }
  if (docs.stsDoc) await copy("sts", docs.stsDoc.fileName, docs.stsDoc.filePath, docs.stsDoc.mimeType, docs.stsDoc.fileSize);
  if (docs.policyDoc) await copy("policy", docs.policyDoc.fileName, docs.policyDoc.filePath, docs.policyDoc.mimeType, docs.policyDoc.fileSize);
  return docs;
}

export async function getAccident(companyId: string, id: string, session: SessionUser) {
  const driver = session.role === "driver_light" ? await resolveSessionDriver(session) : null;
  const item = await prisma.accident.findFirst({
    where: { id, companyId, ...(driver ? { driverId: driver.id } : {}) },
    include: accidentInclude,
  });
  if (!item) return null;
  const platform = await loadPlatformDocs(companyId, item.vehicleId, item.driverId);
  const docs = buildDocChecklist(item, platform);
  return serializeAccident(item, { docs, hideFinance: !hasFinanceAccess(session.role), platformDocs: platform });
}

export type AccidentListFilters = {
  q?: string | null;
  status?: string | null;
  kpi?: string | null;
  tab?: string | null;
  eventType?: string | null;
  vehicleId?: string | null;
  driverId?: string | null;
  insurer?: string | null;
  vehicleState?: string | null;
  from?: string | null;
  to?: string | null;
  missingDocs?: string | null;
  overdue?: string | null;
};

export async function listAccidents(session: SessionUser, filters: AccidentListFilters) {
  const driver = session.role === "driver_light" ? await resolveSessionDriver(session) : null;
  const where: Prisma.AccidentWhereInput = { companyId: session.companyId };
  if (driver) where.driverId = driver.id;
  if (filters.driverId && session.role !== "driver_light") where.driverId = filters.driverId;
  if (filters.vehicleId) where.vehicleId = filters.vehicleId;
  if (filters.eventType) where.eventType = filters.eventType;
  if (filters.vehicleState) where.vehicleState = filters.vehicleState;
  if (filters.insurer) where.insurerName = { contains: filters.insurer, mode: "insensitive" };
  if (filters.status) where.status = normalizeAccidentStatus(filters.status);
  const from = asDate(filters.from);
  const to = asDate(filters.to);
  if (from || to) {
    where.occurredAt = {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: new Date(to.getTime() + 86400000 - 1) } : {}),
    };
  }
  const q = filters.q?.trim();
  if (q) {
    where.OR = [
      { caseNumber: { contains: q, mode: "insensitive" } },
      { address: { contains: q, mode: "insensitive" } },
      { insuranceCaseNumber: { contains: q, mode: "insensitive" } },
      { tripNumber: { contains: q, mode: "insensitive" } },
      { vehiclePlate: { contains: q, mode: "insensitive" } },
      { vehicle: { truckNumber: { contains: q, mode: "insensitive" } } },
      { driver: { fullName: { contains: q, mode: "insensitive" } } },
    ];
  }

  const items = await prisma.accident.findMany({
    where,
    include: accidentInclude,
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
    take: 400,
  });

  const hideFinance = !hasFinanceAccess(session.role);
  const serialized = items.map((item) => {
    const docs = buildDocChecklist(item, {
      sts: item.files.some((f) => f.category === "sts"),
      policy: item.files.some((f) => f.category === "policy"),
      license: item.files.some((f) => f.category === "license"),
    });
    return serializeAccident(item, { docs, hideFinance });
  });

  let list = serialized;
  if (filters.kpi) {
    list = list.filter((a) => {
      const st = normalizeAccidentStatus(a.status);
      if (filters.kpi === "new") return st === "new";
      if (filters.kpi === "reviewing") return st === "reviewing" || st === "needs_docs";
      if (filters.kpi === "sent_to_insurer") return st === "sent_to_insurer";
      if (filters.kpi === "repair") return ["assessment", "agreement", "in_repair", "payout", "ready_to_close"].includes(st);
      if (filters.kpi === "closed") return st === "closed" || st === "cancelled";
      if (filters.kpi === "denied") return st === "denied";
      return true;
    });
  }
  if (filters.tab === "open") list = list.filter((a) => OPEN_ACCIDENT_STATUSES.includes(a.status as never));
  if (filters.tab === "closed") list = list.filter((a) => CLOSED_ACCIDENT_STATUSES.includes(a.status as never));
  if (filters.tab === "in_repair") list = list.filter((a) => a.status === "in_repair" || a.vehicleState === "in_repair");
  if (filters.tab === "action") list = list.filter((a) => a.needsAction);
  if (filters.overdue === "1") list = list.filter((a) => a.overdue);
  if (filters.missingDocs === "1") list = list.filter((a) => (a.docsTotal || 0) > (a.docsReady || 0));

  const allForKpi = serialized;
  const kpi = {
    new: allForKpi.filter((a) => a.status === "new").length,
    reviewing: allForKpi.filter((a) => a.status === "reviewing" || a.status === "needs_docs").length,
    sent_to_insurer: allForKpi.filter((a) => a.status === "sent_to_insurer").length,
    repair: allForKpi.filter((a) => ["assessment", "agreement", "in_repair", "payout", "ready_to_close"].includes(a.status)).length,
    closed: allForKpi.filter((a) => a.status === "closed" || a.status === "cancelled").length,
    denied: allForKpi.filter((a) => a.status === "denied").length,
  };
  const tabs = {
    all: allForKpi.length,
    open: allForKpi.filter((a) => OPEN_ACCIDENT_STATUSES.includes(a.status as never)).length,
    action: allForKpi.filter((a) => a.needsAction).length,
    in_repair: allForKpi.filter((a) => a.status === "in_repair" || a.vehicleState === "in_repair").length,
    closed: allForKpi.filter((a) => CLOSED_ACCIDENT_STATUSES.includes(a.status as never)).length,
  };
  const financeSource = list;
  const damageValues = financeSource.map((a) => {
    const v = a.estimatedDamage ?? a.claimedAmount;
    return v == null ? null : Number(v);
  });
  const paidValues = financeSource.map((a) => (a.paidAmount == null ? null : Number(a.paidAmount)));
  const damageKnown = damageValues.some((v) => v != null);
  const paidKnown = paidValues.some((v) => v != null);
  const finance = hideFinance
    ? null
    : {
        damage: damageKnown ? damageValues.reduce<number>((s, v) => s + (v || 0), 0) : null,
        paid: paidKnown || financeSource.length === 0 ? paidValues.reduce<number>((s, v) => s + (v || 0), 0) : null,
        damageKnown,
        paidKnown,
        empty: financeSource.length === 0,
      };

  return { accidents: list, kpi, tabs, finance };
}

export async function suggestGeo(companyId: string, vehicleId: string, at: Date) {
  const windowMs = 30 * 60 * 1000;
  const from = new Date(at.getTime() - windowMs);
  const to = new Date(at.getTime() + windowMs);
  const sample = await prisma.fuelLevelSample.findFirst({
    where: { companyId, vehicleId, recordedAt: { gte: from, lte: to }, geoLat: { not: null } },
    orderBy: { recordedAt: "desc" },
    select: { geoLat: true, geoLng: true, recordedAt: true },
  });
  if (sample?.geoLat != null && sample.geoLng != null) {
    const addr = await reverseGeocode(sample.geoLat, sample.geoLng);
    return { lat: sample.geoLat, lng: sample.geoLng, address: addr?.label || null, source: "glonass" as const };
  }
  const event = await prisma.tripEvent.findFirst({
    where: {
      eventType: "location_update",
      geoLat: { not: null },
      eventTime: { gte: from, lte: to },
      trip: { carrierCompanyId: companyId, assignedVehicleId: vehicleId },
    },
    orderBy: { eventTime: "desc" },
    select: { geoLat: true, geoLng: true },
  });
  if (event?.geoLat != null && event.geoLng != null) {
    const addr = await reverseGeocode(event.geoLat, event.geoLng);
    return { lat: event.geoLat, lng: event.geoLng, address: addr?.label || null, source: "glonass" as const };
  }
  return null;
}

export async function resolveTripContext(companyId: string, vehicleId: string, at: Date, driverId?: string | null) {
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: vehicleId, companyId },
    select: vehicleSelect,
  });
  if (!vehicle) return { vehicle: null, driverId: driverId || null, trip: null, trailerId: null };
  const trips = await prisma.trip.findMany({
    where: {
      carrierCompanyId: companyId,
      assignedVehicleId: vehicleId,
      status: { in: [...ACTIVE_TRIP_STATUSES, "returned", "awaiting_documents"] },
      OR: [
        { actualDepartureAt: { lte: at }, actualArrivalAt: null },
        { actualDepartureAt: { lte: at }, actualArrivalAt: { gte: at } },
        { actualDepartureAt: null, plannedDepartureAt: { lte: at } },
        { actualDepartureAt: null, plannedDepartureAt: null, status: { in: ACTIVE_TRIP_STATUSES } },
      ],
    },
    include: {
      order: {
        select: {
          orderNumber: true,
          carrierInternalNumber: true,
          cargoName: true,
          containerNumbers: true,
          pickupCity: true,
          dropoffCity: true,
          externalCustomerName: true,
          shipperCompany: { select: { companyName: true } },
          carrierCustomer: { select: { name: true } },
        },
      },
    },
    take: 5,
    orderBy: { createdAt: "desc" },
  });
  const trip = trips.length === 1 ? trips[0] : trips.find((t) => t.assignedDriverId === (driverId || vehicle.driverId)) || trips[0] || null;
  return {
    vehicle,
    driverId: driverId || trip?.assignedDriverId || vehicle.driverId,
    trailerId: vehicle.assignedTrailerId,
    trip,
  };
}

function tripSnapshot(trip: Awaited<ReturnType<typeof resolveTripContext>>["trip"]) {
  if (!trip) return {};
  const order = trip.order;
  return {
    tripNumber: order?.carrierInternalNumber || order?.orderNumber || null,
    containerNumber: order?.containerNumbers?.[0] || null,
    cargoName: order?.cargoName || null,
    customerName: order?.carrierCustomer?.name || order?.externalCustomerName || order?.shipperCompany?.companyName || null,
    routeLabel: [trip.startCity || order?.pickupCity, trip.endCity || order?.dropoffCity].filter(Boolean).join(" → ") || null,
  };
}

async function syncVehicleState(tx: Prisma.TransactionClient, accident: { vehicleId?: string | null; canContinue?: string | null; vehicleState: string; status: string }) {
  if (!accident.vehicleId) return;
  const unavailable = accident.canContinue === "no" || ["unavailable", "in_repair", "inspection"].includes(accident.vehicleState);
  const closed = CLOSED_ACCIDENT_STATUSES.includes(accident.status as never) || accident.vehicleState === "on_line" || accident.vehicleState === "ready";
  if (unavailable && !closed) {
    await tx.vehicle.update({
      where: { id: accident.vehicleId },
      data: { availabilityStatus: "maintenance" },
    });
  }
}

export async function findBlockingAccident(companyId: string, vehicleId: string) {
  return prisma.accident.findFirst({
    where: {
      companyId,
      vehicleId,
      status: { notIn: [...CLOSED_ACCIDENT_STATUSES] },
      OR: [{ canContinue: "no" }, { vehicleState: { in: ["unavailable", "in_repair"] } }],
    },
    select: { id: true, caseNumber: true, vehicleState: true, canContinue: true },
    orderBy: { occurredAt: "desc" },
  });
}

type ParticipantInput = {
  name?: string | null;
  organization?: string | null;
  phone?: string | null;
  vehicle?: string | null;
  plate?: string | null;
  insurer?: string | null;
  policy?: string | null;
  comment?: string | null;
};

export type CreateAccidentInput = {
  eventType: string;
  occurredAt: string | Date;
  address?: string | null;
  geoLat?: number | string | null;
  geoLng?: number | string | null;
  geoSource?: string | null;
  vehicleId?: string | null;
  trailerId?: string | null;
  driverId?: string | null;
  tripId?: string | null;
  canContinue?: string | null;
  severity?: string | null;
  injured?: string | null;
  registrationMethod?: string | null;
  description?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  otherPartyInfo?: string | null;
  participants?: ParticipantInput[];
  createProblems?: boolean;
  problemTitles?: string[];
};

export async function createAccident(session: SessionUser, input: CreateAccidentInput) {
  if (!ACCIDENT_EVENT_TYPES.some((t) => t.value === input.eventType)) throw new Error("Укажите тип события");
  const occurredAt = asDate(input.occurredAt);
  if (!occurredAt) throw new Error("Укажите дату и время происшествия");

  const driverSelf = session.role === "driver_light" ? await resolveSessionDriver(session) : null;
  let vehicleId = input.vehicleId || driverSelf?.assignedVehicleId || null;
  let driverId = input.driverId || driverSelf?.id || null;
  let trailerId = input.trailerId || null;
  let tripId = input.tripId || null;

  if (vehicleId) {
    const v = await prisma.vehicle.findFirst({ where: { id: vehicleId, companyId: session.companyId } });
    if (!v) throw new Error("ТС не найдено");
  }
  if (driverId) {
    const d = await prisma.driver.findFirst({ where: { id: driverId, companyId: session.companyId } });
    if (!d) throw new Error("Водитель не найден");
  }

  const ctx = vehicleId ? await resolveTripContext(session.companyId, vehicleId, occurredAt, driverId) : null;
  if (ctx?.vehicle) {
    driverId = driverId || ctx.driverId || null;
    trailerId = trailerId || ctx.trailerId;
    tripId = tripId || ctx.trip?.id || null;
  }
  const snap = tripSnapshot(ctx?.trip || null);
  const policy = vehicleId
    ? await prisma.document.findFirst({
        where: { entityType: "vehicle", entityId: vehicleId, documentType: "osago", markedForDeletion: false },
        orderBy: { uploadedAt: "desc" },
        select: { documentNumber: true, expiryDate: true },
      })
    : null;

  let geoLat = asNumber(input.geoLat);
  let geoLng = asNumber(input.geoLng);
  let address = input.address?.trim() || null;
  let geoSource = input.geoSource || (geoLat != null ? "manual" : null);
  if (vehicleId && geoLat == null) {
    const suggested = await suggestGeo(session.companyId, vehicleId, occurredAt);
    if (suggested) {
      geoLat = suggested.lat;
      geoLng = suggested.lng;
      address = address || suggested.address;
      geoSource = "glonass";
    }
  }

  let severity = input.severity || "medium";
  const injured = input.injured || "no";
  if (injured === "yes") severity = "critical";
  const canContinue = input.canContinue || "needs_check";
  let vehicleState = "on_line";
  if (canContinue === "no") vehicleState = "unavailable";
  else if (canContinue === "needs_check") vehicleState = "inspection";

  const next = defaultNextAction("new");
  const responsible = await prisma.user.findFirst({
    where: { companyId: session.companyId, role: "carrier_owner", status: "active" },
    orderBy: { createdAt: "asc" },
    select: { id: true, fullName: true },
  });

  const created = await prisma.$transaction(async (tx) => {
    const caseNumber = await nextCaseNumber(tx, session.companyId);
    const accident = await tx.accident.create({
      data: {
        companyId: session.companyId,
        caseNumber,
        vehicleId,
        trailerId,
        driverId,
        tripId,
        eventType: input.eventType,
        occurredAt,
        address,
        geoLat,
        geoLng,
        geoSource,
        vehicleMakeModel: ctx?.vehicle?.displayName || ctx?.vehicle?.makeModel || [ctx?.vehicle?.make, ctx?.vehicle?.model].filter(Boolean).join(" ") || null,
        vehiclePlate: ctx?.vehicle ? plateOf(ctx.vehicle) : null,
        vehicleVin: ctx?.vehicle?.vin || null,
        vehicleSts: ctx?.vehicle ? [ctx.vehicle.stsSeries, ctx.vehicle.stsNumber].filter(Boolean).join(" ") : null,
        vehiclePolicyNumber: policy?.documentNumber || null,
        odometerKm: ctx?.vehicle?.odometerKm || null,
        ...snap,
        canContinue,
        severity,
        injured,
        registrationMethod: input.registrationMethod || (input.eventType === "accident" ? "gibdd" : "other"),
        participantsCount: Array.isArray(input.participants) ? input.participants.length + 1 : 1,
        otherPartyInfo: input.otherPartyInfo?.trim() || null,
        description: input.description?.trim() || null,
        contactName: input.contactName?.trim() || driverSelf?.fullName || session.fullName,
        contactPhone: input.contactPhone?.trim() || null,
        status: "new",
        vehicleState,
        faultParty: "not_established",
        nextAction: next.action,
        nextActionDueAt: new Date(Date.now() + next.dueHours * 3600000),
        responsibleUserId: responsible?.id || null,
        responsibleName: responsible?.fullName || null,
        policyType: policy ? "osago" : null,
        policyNumber: policy?.documentNumber || null,
        policyValidTo: policy?.expiryDate || null,
        unavailableFrom: canContinue === "no" ? occurredAt : null,
        filesJson: [],
      },
    });
    if (Array.isArray(input.participants)) {
      for (const [i, p] of input.participants.entries()) {
        if (!p.name && !p.organization && !p.plate) continue;
        await tx.accidentParticipant.create({
          data: {
            accidentId: accident.id,
            name: p.name?.trim() || null,
            organization: p.organization?.trim() || null,
            phone: p.phone?.trim() || null,
            vehicle: p.vehicle?.trim() || null,
            plate: p.plate?.trim() || null,
            insurer: p.insurer?.trim() || null,
            policy: p.policy?.trim() || null,
            comment: p.comment?.trim() || null,
            sortOrder: i,
          },
        });
      }
    }
    await logStatus(tx, accident.id, "new", "Создано происшествие", session.fullName);
    await logAudit(tx, accident.id, session, "created", "status", null, "new");
    await attachPlatformDocs(tx, accident.id, session, vehicleId, driverId);
    await syncVehicleState(tx, { vehicleId, canContinue, vehicleState, status: "new" });

    if (tripId) {
      await tx.trip.update({
        where: { id: tripId },
        data: { issueFlag: true, issueComment: `Происшествие ${caseNumber}` },
      });
      await tx.tripEvent.create({
        data: {
          tripId,
          eventType: "problem_reported",
          eventTime: occurredAt,
          geoLat,
          geoLng,
          comment: `Критическое событие: ${caseNumber}. Можно заменить тягач, прицеп или водителя.`,
          createdByUserId: session.id,
          source: session.role === "driver_light" ? "driver" : "carrier",
        },
      });
    }
    return accident;
  });

  if (input.createProblems !== false && vehicleId) {
    const suggested = suggestedProblemsForEvent(input.eventType);
    const titles = input.problemTitles?.length ? suggested.filter((s) => input.problemTitles!.includes(s.title)) : suggested;
    for (const p of titles) {
      try {
        await createFleetProblem(session, {
          vehicleId,
          trailerId,
          driverId,
          tripId,
          category: p.category,
          priority: severity === "critical" || p.priority === "critical" ? "critical" : p.priority,
          title: p.title,
          description: `Связано с происшествием ${created.caseNumber}`,
          source: "accident",
          accidentId: created.id,
          operationBan: canContinue === "no",
          discoveredAt: occurredAt,
        });
      } catch {
        /* continue */
      }
    }
  }

  await notifyAccident({
    companyId: session.companyId,
    userIds: [responsible?.id],
    type: severity === "critical" ? "accident_critical" : "accident_new",
    title: severity === "critical" ? "Критическое происшествие" : "Новое происшествие",
    body: `${created.caseNumber}: ${ACCIDENT_EVENT_TYPES.find((t) => t.value === input.eventType)?.label}`,
    link: `/carrier/fleet/accidents?id=${created.id}`,
    critical: severity === "critical",
  });

  return getAccident(session.companyId, created.id, session);
}

const AUDITED_FIELDS = [
  "status",
  "faultParty",
  "insuranceCaseNumber",
  "estimatedDamage",
  "expertAssessment",
  "agreedAmount",
  "paidAmount",
  "claimedAmount",
  "approvedAmount",
  "franchiseAmount",
  "policyNumber",
  "insurerName",
  "vehicleState",
  "canContinue",
  "severity",
  "driverId",
  "stoName",
  "repairCost",
  "insurerInspectionAt",
];

export async function updateAccident(session: SessionUser, id: string, body: Record<string, unknown>) {
  const existing = await prisma.accident.findFirst({ where: { id, companyId: session.companyId }, include: accidentInclude });
  if (!existing) throw new Error("Случай не найден");
  if (existing.status === "cancelled") throw new Error("Аннулированный случай нельзя изменить");
  const driver = session.role === "driver_light" ? await resolveSessionDriver(session) : null;
  if (driver && existing.driverId !== driver.id) throw new Error("Нет доступа");
  const manager = isManager(session.role);

  const data: Prisma.AccidentUpdateInput = {};
  const textFields = [
    "address",
    "description",
    "otherPartyInfo",
    "contactName",
    "contactPhone",
    "insuranceCaseNumber",
    "insurerName",
    "insurerContact",
    "policyType",
    "policyNumber",
    "nextAction",
    "responsibleName",
    "stoName",
    "repairWorks",
    "evacuationCompany",
    "evacuationPhone",
    "evacuationAddress",
    "evacuationStatus",
    "registrationMethod",
    "canContinue",
    "severity",
    "injured",
    "vehicleState",
    "geoSource",
  ];
  if (manager) {
    for (const key of textFields) {
      if (body[key] !== undefined) (data as Record<string, unknown>)[key] = (body[key] as string)?.toString().trim() || null;
    }
  } else {
    for (const key of ["description", "address", "contactPhone"]) {
      if (body[key] !== undefined) (data as Record<string, unknown>)[key] = (body[key] as string)?.toString().trim() || null;
    }
  }

  const numFields = [
    "geoLat",
    "geoLng",
    "estimatedDamage",
    "expertAssessment",
    "agreedAmount",
    "actualRepairCost",
    "claimedAmount",
    "approvedAmount",
    "paidAmount",
    "franchiseAmount",
    "uncoveredDamage",
    "repairCost",
    "evacuationCost",
  ];
  if (manager && hasFinanceAccess(session.role)) {
    for (const key of numFields) {
      if (body[key] !== undefined) (data as Record<string, unknown>)[key] = asDecimal(body[key] as never);
    }
  } else if (body.geoLat !== undefined) {
    data.geoLat = asNumber(body.geoLat as never);
    data.geoLng = asNumber(body.geoLng as never);
  }

  const dateFields = [
    "occurredAt",
    "nextActionDueAt",
    "insurerCaseRegisteredAt",
    "insurerInspectionAt",
    "policyValidFrom",
    "policyValidTo",
    "paidAt",
    "stoAppointmentAt",
    "vehicleHandedAt",
    "repairPlannedEndAt",
    "repairActualEndAt",
    "returnedToLineAt",
  ];
  if (manager) {
    for (const key of dateFields) {
      if (body[key] !== undefined) (data as Record<string, unknown>)[key] = asDate(body[key] as never);
    }
  }

  if (manager && body.faultParty !== undefined) {
    const allowed = ["not_established", "driver", "other"];
    data.faultParty = allowed.includes(String(body.faultParty)) ? String(body.faultParty) : "not_established";
  }
  if (manager && body.driverId !== undefined) {
    const nextDriver = body.driverId ? String(body.driverId) : null;
    if (nextDriver && nextDriver !== existing.driverId) {
      data.driverChangeHistory = [
        ...(((existing.driverChangeHistory as Array<Record<string, unknown>>) || []) as object[]),
        {
          at: new Date().toISOString(),
          from: existing.driverId,
          to: nextDriver,
          by: session.fullName,
        },
      ] as Prisma.InputJsonValue;
    }
    data.driver = nextDriver ? { connect: { id: nextDriver } } : { disconnect: true };
  }
  if (manager && body.vehicleId !== undefined) {
    data.vehicle = body.vehicleId ? { connect: { id: String(body.vehicleId) } } : { disconnect: true };
  }
  if (manager && body.trailerId !== undefined) {
    data.trailer = body.trailerId ? { connect: { id: String(body.trailerId) } } : { disconnect: true };
  }
  if (manager && body.tripId !== undefined) {
    data.trip = body.tripId ? { connect: { id: String(body.tripId) } } : { disconnect: true };
  }
  if (manager && Array.isArray(body.participants)) {
    await prisma.accidentParticipant.deleteMany({ where: { accidentId: id } });
    const rows = (body.participants as ParticipantInput[]).filter((p) => p.name || p.organization || p.plate);
    if (rows.length) {
      await prisma.accidentParticipant.createMany({
        data: rows.map((p, i) => ({
          accidentId: id,
          name: p.name?.trim() || null,
          organization: p.organization?.trim() || null,
          phone: p.phone?.trim() || null,
          vehicle: p.vehicle?.trim() || null,
          plate: p.plate?.trim() || null,
          insurer: p.insurer?.trim() || null,
          policy: p.policy?.trim() || null,
          comment: p.comment?.trim() || null,
          sortOrder: i,
        })),
      });
    }
    data.participantsCount = rows.length + 1;
  }

  if (body.injured === "yes") data.severity = "critical";
  if (body.canContinue === "no" && !existing.unavailableFrom) data.unavailableFrom = existing.occurredAt;
  if (body.canContinue === "no") data.vehicleState = existing.vehicleState === "in_repair" ? "in_repair" : "unavailable";

  const updated = await prisma.$transaction(async (tx) => {
    const item = await tx.accident.update({ where: { id }, data, include: accidentInclude });
    for (const field of AUDITED_FIELDS) {
      if (body[field] === undefined) continue;
      const oldV = String((existing as Record<string, unknown>)[field] ?? "");
      const newV = String((item as Record<string, unknown>)[field] ?? "");
      if (oldV !== newV) await logAudit(tx, id, session, "updated", field, oldV, newV);
    }
    await syncVehicleState(tx, item);
    return item;
  });

  if (body.canContinue === "no" || updated.severity === "critical") {
    await notifyAccident({
      companyId: session.companyId,
      userIds: [updated.responsibleUserId],
      type: "accident_updated",
      title: "Изменения по происшествию",
      body: `${updated.caseNumber}: обновлены данные случая`,
      link: `/carrier/fleet/accidents?id=${id}`,
    });
  }
  return getAccident(session.companyId, id, session);
}

export async function setAccidentStatus(session: SessionUser, id: string, status: string, note?: string | null) {
  if (!isManager(session.role)) throw new Error("Недостаточно прав");
  const next = normalizeAccidentStatus(status);
  if (!ACCIDENT_STATUSES.some((s) => s.value === next)) throw new Error("Неизвестный статус");
  const existing = await prisma.accident.findFirst({
    where: { id, companyId: session.companyId },
    include: { files: true, expenses: true, vehicle: true, driver: true },
  });
  if (!existing) throw new Error("Случай не найден");
  if (existing.status === "cancelled") throw new Error("Аннулированный случай нельзя изменить");
  if (next === "closed") {
    const platform = await loadPlatformDocs(session.companyId, existing.vehicleId, existing.driverId);
    const docs = buildDocChecklist(existing, platform);
    const expensesTotal = existing.expenses.reduce((s, e) => s + decimalToNumber(e.amount), 0);
    const overdue = Boolean(
      existing.nextActionDueAt &&
        existing.nextActionDueAt.getTime() < Date.now() &&
        !CLOSED_ACCIDENT_STATUSES.includes(existing.status as never)
    );
    const blockers = closeAccidentBlockers({
      status: existing.status,
      docs,
      paidAmount: money(existing.paidAmount),
      estimatedDamage: money(existing.estimatedDamage),
      expensesTotal,
      repairActualEndAt: existing.repairActualEndAt,
      stoName: existing.stoName,
      vehicleState: existing.vehicleState,
      returnedToLineAt: existing.returnedToLineAt,
      canContinue: existing.canContinue,
      nextAction: existing.nextAction,
      overdue,
    });
    if (blockers.length) {
      throw new Error(`Нельзя закрыть случай: ${blockers.join("; ")}`);
    }
  }
  const def = defaultNextAction(next);
  let vehicleState = existing.vehicleState;
  if (next === "assessment") vehicleState = "inspection";
  if (next === "in_repair") vehicleState = "in_repair";
  if (next === "ready_to_close" || next === "closed") vehicleState = existing.returnedToLineAt ? "on_line" : "ready";
  if (next === "denied") vehicleState = existing.canContinue === "no" ? existing.vehicleState : vehicleState;

  await prisma.$transaction(async (tx) => {
    await tx.accident.update({
      where: { id },
      data: {
        status: next,
        vehicleState,
        nextAction: def.action || existing.nextAction,
        nextActionDueAt: def.dueHours ? new Date(Date.now() + def.dueHours * 3600000) : existing.nextActionDueAt,
        closedAt: next === "closed" ? new Date() : existing.closedAt,
        closedByUserId: next === "closed" ? session.id : existing.closedByUserId,
        insurerCaseRegisteredAt:
          next === "sent_to_insurer" && !existing.insurerCaseRegisteredAt ? new Date() : existing.insurerCaseRegisteredAt,
      },
    });
    await logStatus(tx, id, next, note?.trim() || `Статус: ${getAccidentStatusLabel(next)}`, session.fullName);
    await logAudit(tx, id, session, "status", "status", existing.status, next, note);
    await syncVehicleState(tx, { vehicleId: existing.vehicleId, canContinue: existing.canContinue, vehicleState, status: next });
    if (next === "closed" && existing.vehicleId && (vehicleState === "on_line" || vehicleState === "ready")) {
      const other = await tx.accident.findFirst({
        where: {
          companyId: session.companyId,
          vehicleId: existing.vehicleId,
          id: { not: id },
          status: { notIn: [...CLOSED_ACCIDENT_STATUSES] },
          OR: [{ canContinue: "no" }, { vehicleState: { in: ["unavailable", "in_repair"] } }],
        },
      });
      if (!other) {
        await tx.vehicle.update({ where: { id: existing.vehicleId }, data: { availabilityStatus: "free" } });
      }
    }
  });

  await notifyAccident({
    companyId: session.companyId,
    userIds: [existing.responsibleUserId],
    type: "accident_status",
    title: `Статус ${existing.caseNumber}: ${getAccidentStatusLabel(next)}`,
    body: note?.trim() || getAccidentStatusLabel(next),
    link: `/carrier/fleet/accidents?id=${id}`,
  });
  return getAccident(session.companyId, id, session);
}

export async function cancelAccident(session: SessionUser, id: string, reason: string) {
  if (!isManager(session.role)) throw new Error("Недостаточно прав");
  const why = reason.trim();
  if (!why) throw new Error("Укажите причину аннулирования");
  const existing = await prisma.accident.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Случай не найден");
  await prisma.$transaction(async (tx) => {
    await tx.accident.update({
      where: { id },
      data: {
        status: "cancelled",
        cancelledAt: new Date(),
        cancelledByUserId: session.id,
        cancelledByName: session.fullName,
        cancelReason: why,
        nextAction: null,
        nextActionDueAt: null,
      },
    });
    await logStatus(tx, id, "cancelled", `Аннулировано: ${why}`, session.fullName);
    await logAudit(tx, id, session, "cancelled", "status", existing.status, "cancelled", why);
  });
  return getAccident(session.companyId, id, session);
}

export async function addAccidentComment(session: SessionUser, id: string, body: string) {
  const text = body.trim();
  if (!text) throw new Error("Введите сообщение");
  const existing = await prisma.accident.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Случай не найден");
  await prisma.accidentComment.create({
    data: {
      accidentId: id,
      authorUserId: session.id,
      authorName: session.fullName,
      authorRole: session.role,
      body: text,
    },
  });
  await notifyAccident({
    companyId: session.companyId,
    userIds: [existing.responsibleUserId],
    type: "accident_comment",
    title: `Новые материалы по ${existing.caseNumber}`,
    body: text.slice(0, 180),
    link: `/carrier/fleet/accidents?id=${id}`,
  });
  return getAccident(session.companyId, id, session);
}

export async function saveAccidentFile(
  session: SessionUser,
  id: string,
  file: { name: string; type: string; size: number; buffer: Buffer },
  category: string,
  kind?: string
) {
  const existing = await prisma.accident.findFirst({
    where: { id, companyId: session.companyId },
    include: { files: { select: { sizeBytes: true } } },
  });
  if (!existing) throw new Error("Случай не найден");
  if (file.size > MAX_FILE_SIZE) throw new Error("Файл слишком большой (макс. 50 МБ)");
  const total = existing.files.reduce((s, f) => s + (f.sizeBytes || 0), 0) + file.size;
  if (total > MAX_TOTAL_SIZE) throw new Error("Превышен общий объём файлов по случаю (макс. 500 МБ)");
  const ext = path.extname(file.name).toLowerCase() || ".bin";
  const allowed = [".jpg", ".jpeg", ".png", ".webp", ".heic", ".gif", ".pdf", ".mp4", ".mov", ".webm"];
  if (!allowed.includes(ext)) throw new Error("Формат не поддерживается. Допустимы JPG, PNG, WEBP, HEIC, PDF, MP4");
  const sha = createHash("sha256").update(file.buffer).digest("hex");
  const stored = `accidents/${id}/${randomUUID()}${ext}`;
  const root = path.resolve(UPLOAD_DIR);
  await mkdir(path.join(root, "accidents", id), { recursive: true });
  await writeFile(path.join(root, stored), file.buffer);
  const mime = file.type || "";
  const resolvedKind = kind || (mime.startsWith("video/") || [".mp4", ".mov", ".webm"].includes(ext) ? "video" : mime.startsWith("image/") || [".jpg", ".jpeg", ".png", ".webp", ".heic", ".gif"].includes(ext) ? "photo" : "document");
  await prisma.accidentFile.create({
    data: {
      accidentId: id,
      kind: resolvedKind,
      category: category || "other",
      fileName: file.name,
      filePath: stored,
      mimeType: mime || null,
      sizeBytes: file.size,
      sha256: sha,
      source: "upload",
      authorUserId: session.id,
      authorName: session.fullName,
    },
  });
  await prisma.accidentAudit.create({
    data: {
      accidentId: id,
      actorUserId: session.id,
      actorName: session.fullName,
      action: "file_added",
      field: category,
      newValue: file.name,
    },
  });
  await notifyAccident({
    companyId: session.companyId,
    userIds: [existing.responsibleUserId],
    type: "accident_file",
    title: `Новые материалы ${existing.caseNumber}`,
    body: file.name,
    link: `/carrier/fleet/accidents?id=${id}`,
  });
  return getAccident(session.companyId, id, session);
}

export async function moveAccidentFile(session: SessionUser, fileId: string, category: string) {
  const file = await prisma.accidentFile.findFirst({
    where: { id: fileId, accident: { companyId: session.companyId } },
    include: { accident: { select: { id: true, driverId: true } } },
  });
  if (!file) throw new Error("Файл не найден");
  if (session.role === "driver_light") {
    const driver = await resolveSessionDriver(session);
    if (!driver || file.accident.driverId !== driver.id) throw new Error("Нет доступа");
  }
  const old = file.category;
  if (old === category) return getAccident(session.companyId, file.accident.id, session);
  await prisma.$transaction(async (tx) => {
    await tx.accidentFile.update({ where: { id: fileId }, data: { category } });
    await logAudit(tx, file.accident.id, session, "file_moved", "category", old, category, file.fileName);
  });
  return getAccident(session.companyId, file.accident.id, session);
}

export async function addAccidentExpense(session: SessionUser, id: string, input: { category: string; title?: string; amount: number | string; note?: string | null }) {
  if (!hasFinanceAccess(session.role)) throw new Error("Недостаточно прав");
  if (!ACCIDENT_EXPENSE_CATEGORIES.some((c) => c.value === input.category)) throw new Error("Укажите категорию расхода");
  const amount = asNumber(input.amount);
  if (amount == null || amount < 0) throw new Error("Укажите сумму");
  const existing = await prisma.accident.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Случай не найден");
  const title = input.title?.trim() || ACCIDENT_EXPENSE_CATEGORIES.find((c) => c.value === input.category)?.label || "Расход";
  await prisma.$transaction(async (tx) => {
    await tx.accidentExpense.create({
      data: { accidentId: id, category: input.category, title, amount: new Prisma.Decimal(amount), note: input.note?.trim() || null },
    });
    if (existing.vehicleId) {
      await tx.vehicleExpense.create({
        data: {
          companyId: session.companyId,
          vehicleId: existing.vehicleId,
          tripId: existing.tripId,
          accidentId: id,
          category: "accident",
          title: `${existing.caseNumber}: ${title}`,
          amount: new Prisma.Decimal(amount),
          occurredAt: existing.occurredAt,
        },
      });
    }
    await logAudit(tx, id, session, "expense", input.category, null, String(amount));
  });
  return getAccident(session.companyId, id, session);
}

export async function setDriverDebt(session: SessionUser, id: string, input: { amount: number | string; reason: string }) {
  if (!hasFinanceAccess(session.role)) throw new Error("Недостаточно прав");
  const reason = input.reason.trim();
  if (!reason) throw new Error("Укажите основание решения о долге водителю");
  const amount = asNumber(input.amount);
  if (amount == null || amount < 0) throw new Error("Укажите сумму");
  const existing = await prisma.accident.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Случай не найден");
  await prisma.$transaction(async (tx) => {
    await tx.accident.update({
      where: { id },
      data: {
        driverDebtAmount: new Prisma.Decimal(amount),
        driverDebtReason: reason,
        driverDebtAuthorId: session.id,
        driverDebtAuthorName: session.fullName,
        driverDebtAt: new Date(),
      },
    });
    await logAudit(tx, id, session, "driver_debt", "driverDebtAmount", String(existing.driverDebtAmount ?? ""), String(amount), reason);
  });
  return getAccident(session.companyId, id, session);
}

export async function reserveAccidentPart(session: SessionUser, id: string, sparePartId: string, quantity: number, warehouseId?: string | null) {
  if (!isManager(session.role)) throw new Error("Недостаточно прав");
  const existing = await prisma.accident.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Случай не найден");
  const loc = await prisma.$transaction(async (tx) => {
    const picked = await pickWarehouseForPart(tx, session.companyId, sparePartId, warehouseId);
    if (!picked) throw new Error("Нет доступного остатка на складе");
    await applyStockMovement(
      session,
      {
        type: "reserve",
        sparePartId,
        quantity,
        fromWarehouseId: picked.warehouseId,
        accidentId: id,
        vehicleId: existing.vehicleId,
        tripId: existing.tripId,
        basis: `Резерв под ремонт ${existing.caseNumber}`,
      },
      tx
    );
    await tx.accidentPart.create({
      data: {
        accidentId: id,
        sparePartId,
        warehouseId: picked.warehouseId,
        quantityReserved: quantity,
        status: "reserved",
      },
    });
    return picked;
  });
  void loc;
  return getAccident(session.companyId, id, session);
}

export async function writeOffAccidentParts(session: SessionUser, id: string) {
  if (!isManager(session.role)) throw new Error("Недостаточно прав");
  const existing = await prisma.accident.findFirst({
    where: { id, companyId: session.companyId },
    include: { parts: { include: { sparePart: true } } },
  });
  if (!existing) throw new Error("Случай не найден");
  await prisma.$transaction(async (tx) => {
    for (const row of existing.parts.filter((p) => p.status === "reserved")) {
      const price =
        row.sparePart.averageCost != null ? decimalToNumber(row.sparePart.averageCost) : row.sparePart.price ? decimalToNumber(row.sparePart.price) : 0;
      const loc = await pickWarehouseForPart(tx, session.companyId, row.sparePartId, row.warehouseId);
      if (loc) {
        await applyStockMovement(
          session,
          {
            type: "write_off",
            sparePartId: row.sparePartId,
            quantity: row.quantityReserved,
            fromWarehouseId: loc.warehouseId,
            accidentId: id,
            vehicleId: existing.vehicleId,
            tripId: existing.tripId,
            basis: `Списание в страховой ремонт ${existing.caseNumber}`,
            unitPrice: price,
          },
          tx
        );
      }
      await tx.accidentPart.update({
        where: { id: row.id },
        data: { quantityUsed: row.quantityReserved, status: "used" },
      });
    }
  });
  return getAccident(session.companyId, id, session);
}

export async function completeAccidentRepair(session: SessionUser, id: string) {
  if (!isManager(session.role)) throw new Error("Недостаточно прав");
  const existing = await prisma.accident.findFirst({
    where: { id, companyId: session.companyId },
    include: { parts: { include: { sparePart: true } }, expenses: true },
  });
  if (!existing) throw new Error("Случай не найден");
  if (!existing.vehicleId) throw new Error("Укажите ТС, чтобы записать ремонт в сервисную книжку");
  await writeOffAccidentParts(session, id);
  const fresh = await prisma.accident.findFirst({
    where: { id },
    include: { parts: { include: { sparePart: true } }, expenses: true },
  });
  if (!fresh) throw new Error("Случай не найден");
  const partsCost = fresh.parts
    .filter((p) => p.status === "used")
    .reduce((s, p) => {
      const unit = p.sparePart.averageCost != null ? decimalToNumber(p.sparePart.averageCost) : p.sparePart.price ? decimalToNumber(p.sparePart.price) : 0;
      return s + unit * p.quantityUsed;
    }, 0);
  const sto = decimalToNumber(fresh.repairCost) || 0;
  const total = sto + partsCost;
  const partsLines = fresh.parts
    .filter((p) => p.status === "used")
    .map((p) => `${p.sparePart.name} × ${p.quantityUsed} ${p.sparePart.unit}`)
    .join("; ");
  const last = await prisma.workOrder.findFirst({
    where: { companyId: session.companyId },
    orderBy: { orderNumber: "desc" },
    select: { orderNumber: true },
  });
  const ended = fresh.repairActualEndAt || new Date();
  await prisma.$transaction(async (tx) => {
    const wo = await tx.workOrder.create({
      data: {
        companyId: session.companyId,
        vehicleId: fresh.vehicleId!,
        orderNumber: (last?.orderNumber ?? 0) + 1,
        status: "done",
        tasks: [
          `Происшествие ${fresh.caseNumber}`,
          fresh.repairWorks,
          fresh.stoName ? `СТО: ${fresh.stoName}` : null,
          partsLines ? `Детали: ${partsLines}` : null,
          fresh.odometerKm != null ? `Пробег: ${Math.round(fresh.odometerKm)} км` : null,
        ]
          .filter(Boolean)
          .join("\n"),
        cost: new Prisma.Decimal(total),
        createdByName: session.fullName,
        responsibleName: fresh.responsibleName,
        supplierName: fresh.stoName,
        labels: fresh.caseNumber,
        workStartedAt: fresh.vehicleHandedAt || fresh.occurredAt,
        workEndedAt: ended,
      },
    });
    await tx.accident.update({
      where: { id },
      data: {
        workOrderId: wo.id,
        repairActualEndAt: ended,
        actualRepairCost: new Prisma.Decimal(total),
        vehicleState: "ready",
        status: fresh.status === "in_repair" ? "ready_to_close" : fresh.status,
        nextAction: "Вернуть ТС на линию и закрыть случай",
        nextActionDueAt: new Date(Date.now() + 24 * 3600000),
      },
    });
    await logStatus(tx, id, "ready_to_close", "Ремонт завершён, запись в сервисной книжке", session.fullName);
    await logAudit(tx, id, session, "repair_done", "workOrderId", null, wo.id);
  });
  await notifyAccident({
    companyId: session.companyId,
    userIds: [fresh.responsibleUserId],
    type: "accident_repair_done",
    title: `Ремонт завершён · ${fresh.caseNumber}`,
    body: "Проверьте связанные проблемы и верните ТС на линию",
    link: `/carrier/fleet/accidents?id=${id}`,
  });
  return getAccident(session.companyId, id, session);
}

export async function returnAccidentToLine(session: SessionUser, id: string) {
  if (!isManager(session.role)) throw new Error("Недостаточно прав");
  const existing = await prisma.accident.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Случай не найден");
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.accident.update({
      where: { id },
      data: {
        vehicleState: "on_line",
        returnedToLineAt: now,
        unavailableUntil: now,
        canContinue: "yes",
      },
    });
    if (existing.vehicleId) {
      const other = await tx.accident.findFirst({
        where: {
          companyId: session.companyId,
          vehicleId: existing.vehicleId,
          id: { not: id },
          status: { notIn: [...CLOSED_ACCIDENT_STATUSES] },
          OR: [{ canContinue: "no" }, { vehicleState: { in: ["unavailable", "in_repair"] } }],
        },
      });
      if (!other) await tx.vehicle.update({ where: { id: existing.vehicleId }, data: { availabilityStatus: "free" } });
    }
    await logAudit(tx, id, session, "returned_to_line", "vehicleState", existing.vehicleState, "on_line");
  });
  return getAccident(session.companyId, id, session);
}

export async function createLinkedProblems(session: SessionUser, id: string, titles?: string[]) {
  const existing = await prisma.accident.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Случай не найден");
  const suggested = suggestedProblemsForEvent(existing.eventType);
  const pick = titles?.length ? suggested.filter((s) => titles.includes(s.title)) : suggested;
  for (const p of pick) {
    await createFleetProblem(session, {
      vehicleId: existing.vehicleId,
      trailerId: existing.trailerId,
      driverId: existing.driverId,
      tripId: existing.tripId,
      category: p.category,
      priority: existing.severity === "critical" ? "critical" : p.priority,
      title: p.title,
      description: `Связано с происшествием ${existing.caseNumber}`,
      source: "accident",
      accidentId: existing.id,
      operationBan: existing.canContinue === "no",
      discoveredAt: existing.occurredAt,
    });
  }
  return getAccident(session.companyId, id, session);
}

export async function loadAccidentContext(session: SessionUser) {
  const driver = session.role === "driver_light" ? await resolveSessionDriver(session) : null;
  const [vehicles, trailers, drivers, trips, staff, parts] = await Promise.all([
    prisma.vehicle.findMany({
      where: { companyId: session.companyId, vehicleKind: { not: "trailer" } },
      select: {
        id: true,
        truckNumber: true,
        displayName: true,
        makeModel: true,
        make: true,
        model: true,
        vin: true,
        stsSeries: true,
        stsNumber: true,
        assignedTrailerId: true,
        driverId: true,
        driver: { select: { id: true, fullName: true } },
        assignedTrailer: { select: { id: true, truckNumber: true, trailerNumber: true, displayName: true } },
      },
      orderBy: { truckNumber: "asc" },
    }),
    prisma.vehicle.findMany({
      where: { companyId: session.companyId, vehicleKind: "trailer" },
      select: { id: true, truckNumber: true, trailerNumber: true, displayName: true },
      orderBy: { truckNumber: "asc" },
    }),
    prisma.driver.findMany({
      where: { companyId: session.companyId },
      select: { id: true, fullName: true, assignedVehicleId: true, phone: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.trip.findMany({
      where: {
        carrierCompanyId: session.companyId,
        status: { in: [...ACTIVE_TRIP_STATUSES, "returned", "awaiting_documents"] },
      },
      select: {
        id: true,
        startCity: true,
        endCity: true,
        status: true,
        assignedVehicleId: true,
        assignedDriverId: true,
        order: { select: { orderNumber: true, carrierInternalNumber: true, cargoName: true, containerNumbers: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 80,
    }),
    prisma.user.findMany({
      where: { companyId: session.companyId, status: "active", role: { in: ["carrier_owner", "admin"] } },
      select: { id: true, fullName: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.sparePart.findMany({
      where: { companyId: session.companyId, isActive: true },
      select: { id: true, name: true, article: true, unit: true, quantity: true, reservedQuantity: true, price: true },
      orderBy: { name: "asc" },
      take: 200,
    }),
  ]);
  return {
    isDriver: Boolean(driver),
    canManage: isManager(session.role),
    canFinance: hasFinanceAccess(session.role),
    me: { id: session.id, fullName: session.fullName, role: session.role, driverId: driver?.id || null },
    vehicles,
    trailers,
    drivers,
    staff,
    trips: trips.map((t) => ({
      id: t.id,
      label: `${t.order?.carrierInternalNumber || t.order?.orderNumber || t.id.slice(0, 8)} · ${t.startCity} → ${t.endCity}`,
      assignedVehicleId: t.assignedVehicleId,
      assignedDriverId: t.assignedDriverId,
      cargoName: t.order?.cargoName || null,
      containerNumber: t.order?.containerNumbers?.[0] || null,
    })),
    parts: parts.map((p) => ({
      ...p,
      price: p.price != null ? decimalToNumber(p.price) : null,
      available: Math.max(0, (p.quantity || 0) - (p.reservedQuantity || 0)),
    })),
    suggested: {
      driverId: driver?.id || null,
      vehicleId: driver?.assignedVehicleId || null,
    },
  };
}
