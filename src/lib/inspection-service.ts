import { Prisma, type UserRole } from "@prisma/client";
import { copyFile, mkdir } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { createFleetProblem } from "@/lib/fleet-problem-service";
import { createReminders } from "@/lib/planned-maintenance-service";
import { writeVehicleOdometer } from "@/lib/vehicle-odometer";
import { ALL_TIRE_POSITIONS } from "@/lib/tire-options";
import {
  DRIVER_CONFIRMATION_TEXT,
  INSPECTION_ADMIN_ROLES,
  INSPECTION_DEFAULT_TZ,
  INSPECTION_EXTRAS_PROVIDER,
  INSPECTION_TYPES,
  csvValues,
  inspectionPeriodRange,
  inspectionResultLabel,
  inspectionTypeLabel,
  plateSearchVariants,
  resolveInspectionTz,
  sourceFromInspectionType,
  ymdInTimeZone,
  zonedDayBounds,
  INSPECTION_KPI_KEYS,
  type InspectionDateField,
  type InspectionKpiKey,
} from "@/lib/inspection-options";
import {
  CONTAINER_TRAILER_ITEMS,
  SYSTEM_TEMPLATES,
  expandTemplateItem,
  itemsForVehicle,
  parseItemMeta,
  serializeItemMeta,
  type TemplateItemMeta,
  type TemplateItemSeed,
} from "@/lib/inspection-templates";
import { normalizePlate } from "@/lib/formatters";

export class InspectionFieldError extends Error {
  fields: Record<string, string>;
  constructor(message: string, fields: Record<string, string> = {}) {
    super(message);
    this.name = "InspectionFieldError";
    this.fields = fields;
  }
}

export class InspectionVersionConflict extends Error {
  constructor(message = "Шаблон уже изменён другим сотрудником. Загрузите актуальную версию.") {
    super(message);
    this.name = "InspectionVersionConflict";
  }
}

type OrgInspectionExtras = {
  notifyRecipientUserIds: string[];
  preTripTemplateId: string | null;
  postTripTemplateId: string | null;
  dailyTemplateId: string | null;
  postTripDeadlineHours: number;
};

const DEFAULT_EXTRAS: OrgInspectionExtras = {
  notifyRecipientUserIds: [],
  preTripTemplateId: null,
  postTripTemplateId: null,
  dailyTemplateId: null,
  postTripDeadlineHours: 2,
};

function readExtras(config: Prisma.JsonValue | null | undefined): OrgInspectionExtras {
  const raw = config && typeof config === "object" && !Array.isArray(config) ? (config as Record<string, unknown>) : {};
  const ids = Array.isArray(raw.notifyRecipientUserIds)
    ? raw.notifyRecipientUserIds.map(String).filter(Boolean)
    : [];
  const hours = Number(raw.postTripDeadlineHours);
  return {
    notifyRecipientUserIds: [...new Set(ids)],
    preTripTemplateId: raw.preTripTemplateId ? String(raw.preTripTemplateId) : null,
    postTripTemplateId: raw.postTripTemplateId ? String(raw.postTripTemplateId) : null,
    dailyTemplateId: raw.dailyTemplateId ? String(raw.dailyTemplateId) : null,
    postTripDeadlineHours: Number.isFinite(hours) && hours > 0 ? hours : 2,
  };
}

async function getOrgExtras(companyId: string): Promise<OrgInspectionExtras> {
  const row = await prisma.companyIntegration.findUnique({
    where: { companyId_provider: { companyId, provider: INSPECTION_EXTRAS_PROVIDER } },
    select: { config: true },
  });
  return readExtras(row?.config);
}

async function saveOrgExtras(companyId: string, extras: OrgInspectionExtras) {
  await prisma.companyIntegration.upsert({
    where: { companyId_provider: { companyId, provider: INSPECTION_EXTRAS_PROVIDER } },
    create: {
      companyId,
      provider: INSPECTION_EXTRAS_PROVIDER,
      status: "available",
      config: extras,
    },
    update: { config: extras },
  });
  return extras;
}

function checklistMeta(json: Prisma.JsonValue | null | undefined) {
  const raw = json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : {};
  return {
    dueAt: typeof raw.dueAt === "string" ? raw.dueAt : null,
    assignedByUserId: typeof raw.assignedByUserId === "string" ? raw.assignedByUserId : null,
    assignedByName: typeof raw.assignedByName === "string" ? raw.assignedByName : null,
    comment: typeof raw.comment === "string" ? raw.comment : null,
    operationId: typeof raw.operationId === "string" ? raw.operationId : null,
    trailerRequired: Boolean(raw.trailerRequired),
  };
}

function isUuid(v: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
}

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

const vehicleLite = {
  id: true,
  truckNumber: true,
  displayName: true,
  makeModel: true,
  make: true,
  model: true,
  odometerKm: true,
  gpsEnabled: true,
  odometerSource: true,
  assignedTrailerId: true,
  vehicleType: true,
  vehicleKind: true,
  driverId: true,
} as const;

export const inspectionListInclude = {
  vehicle: { select: { id: true, truckNumber: true, displayName: true, make: true, model: true, makeModel: true } },
  trailer: { select: { id: true, truckNumber: true, displayName: true } },
  driver: { select: { id: true, fullName: true } },
  trip: { select: { id: true, startCity: true, endCity: true, status: true, order: { select: { orderNumber: true } } } },
  problems: { select: { id: true, number: true, title: true, status: true, priority: true, operationBan: true } },
  template: { select: { id: true, name: true, version: true, type: true } },
  task: true,
} satisfies Prisma.DriverInspectionInclude;

export const inspectionDetailInclude = {
  ...inspectionListInclude,
  items: {
    orderBy: { sortOrder: "asc" as const },
    include: {
      photos: { orderBy: { uploadedAt: "asc" as const } },
      problem: { select: { id: true, number: true, title: true, status: true, operationBan: true } },
    },
  },
  photos: { orderBy: { uploadedAt: "asc" as const } },
  audits: { orderBy: { createdAt: "desc" as const }, take: 80 },
  task: true,
  template: { select: { id: true, name: true, version: true, type: true } },
} satisfies Prisma.DriverInspectionInclude;

type InspectionListRow = Prisma.DriverInspectionGetPayload<{ include: typeof inspectionListInclude }>;
type InspectionDetailRow = Prisma.DriverInspectionGetPayload<{ include: typeof inspectionDetailInclude }>;

function asDate(v?: string | Date | null) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function asNumber(v?: unknown) {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function vehicleTitle(v: { displayName?: string | null; make?: string | null; model?: string | null; makeModel?: string | null; truckNumber: string } | null) {
  if (!v) return "—";
  const name = v.displayName || v.makeModel || [v.make, v.model].filter(Boolean).join(" ");
  return name ? `${name} ${v.truckNumber}` : v.truckNumber;
}

function tripLabel(trip: InspectionListRow["trip"]) {
  if (!trip) return null;
  const number = trip.order?.orderNumber || null;
  const route = [trip.startCity, trip.endCity].filter(Boolean).join(" – ");
  return { id: trip.id, number, route, status: trip.status, label: number || route || trip.id };
}

function countsFromItems(items: Array<{ result: string }>) {
  const total = items.length;
  const ok = items.filter((i) => i.result === "ok").length;
  const remarks = items.filter((i) => i.result === "remark").length;
  const critical = items.filter((i) => i.result === "critical").length;
  const skipped = items.filter((i) => i.result === "skipped").length;
  const pending = items.filter((i) => i.result === "pending").length;
  const checked = total - pending;
  return { total, ok, remarks, critical, skipped, pending, checked };
}

function resultFromCounts(c: ReturnType<typeof countsFromItems>, lifecycle: string) {
  if (lifecycle === "missed") return "missed";
  if (c.critical > 0) return "critical";
  if (c.remarks > 0) return "remarks";
  return "ok";
}

function legacyStatus(result: string, problemsCount: number) {
  if (result === "critical" || problemsCount > 0) return "problem_open";
  if (result === "remarks" || result === "missed") return "action_required";
  return "closed";
}

async function nextNumber(companyId: string) {
  const company = await prisma.company.update({
    where: { id: companyId },
    data: { inspectionSeq: { increment: 1 } },
    select: { inspectionSeq: true },
  });
  return `INS-${String(company.inspectionSeq).padStart(6, "0")}`;
}

async function createDraftInspection(opts: {
  companyId: string;
  type: string;
  vehicleId?: string | null;
  trailerId?: string | null;
  driverId?: string | null;
  tripId?: string | null;
  dueAt: Date;
  title?: string;
  lifecycle?: string;
  result?: string;
  notes?: string;
  status?: string;
}) {
  const number = await nextNumber(opts.companyId);
  return prisma.driverInspection.create({
    data: {
      companyId: opts.companyId,
      number,
      vehicleId: opts.vehicleId || null,
      trailerId: opts.trailerId || null,
      driverId: opts.driverId || null,
      tripId: opts.tripId || null,
      title: opts.title || inspectionTypeLabel(opts.type),
      type: opts.type,
      lifecycle: opts.lifecycle || "draft",
      result: opts.result || "ok",
      status: opts.status || "all",
      source: "system",
      performedAt: opts.dueAt,
      notes: opts.notes || null,
    },
  });
}

async function backfillTaskDrafts(companyId: string) {
  const orphans = await prisma.inspectionTask.findMany({
    where: { companyId, inspectionId: null, status: { in: ["pending", "missed"] } },
    take: 80,
  });
  for (const task of orphans) {
    const draft = await createDraftInspection({
      companyId,
      type: task.type,
      vehicleId: task.vehicleId,
      trailerId: task.trailerId,
      driverId: task.driverId,
      tripId: task.tripId,
      dueAt: task.dueAt,
      title: task.status === "missed" ? "Осмотр не пройден" : inspectionTypeLabel(task.type),
      lifecycle: task.status === "missed" ? "missed" : "draft",
      result: task.status === "missed" ? "missed" : "ok",
      status: task.status === "missed" ? "action_required" : "all",
      notes: task.status === "missed" ? "Обязательный осмотр не выполнен" : undefined,
    });
    await prisma.inspectionTask.update({
      where: { id: task.id },
      data: { inspectionId: draft.id },
    });
  }
}

async function notifyUsers(params: {
  companyId: string;
  type: string;
  title: string;
  body: string;
  link: string;
  userIds: string[];
}) {
  const ids = [...new Set(params.userIds.filter(Boolean))];
  if (!ids.length) return;
  const existing = await prisma.notification.findMany({
    where: {
      companyId: params.companyId,
      type: params.type,
      link: params.link,
      userId: { in: ids },
      createdAt: { gte: new Date(Date.now() - 6 * 60 * 60 * 1000) },
    },
    select: { userId: true },
  });
  const have = new Set(existing.map((n) => n.userId).filter(Boolean));
  const data: Prisma.NotificationCreateManyInput[] = ids
    .filter((userId) => !have.has(userId))
    .map((userId) => ({
      userId,
      companyId: params.companyId,
      type: params.type,
      title: params.title,
      body: params.body,
      link: params.link,
    }));
  if (data.length) await prisma.notification.createMany({ data });
}

async function notifyCompany(params: {
  companyId: string;
  type: string;
  title: string;
  body: string;
  link: string;
  extraUserIds?: Array<string | null | undefined>;
}) {
  const extras = await getOrgExtras(params.companyId);
  const selected = extras.notifyRecipientUserIds;
  const extra = (params.extraUserIds || []).filter((id): id is string => Boolean(id));
  const userIds = [...new Set(selected.length ? [...selected, ...extra] : extra)];
  if (userIds.length) {
    await notifyUsers({ ...params, userIds });
    return;
  }
  await prisma.notification.create({
    data: {
      companyId: params.companyId,
      role: "carrier_owner",
      type: params.type,
      title: params.title,
      body: params.body,
      link: params.link,
    },
  });
}

async function notifyDriverById(params: {
  companyId: string;
  driverId: string | null | undefined;
  type: string;
  title: string;
  body: string;
  link: string;
}) {
  if (!params.driverId) return;
  const driver = await prisma.driver.findFirst({
    where: { id: params.driverId, companyId: params.companyId },
    select: { phone: true },
  });
  if (!driver?.phone) return;
  const user = await prisma.user.findFirst({
    where: { companyId: params.companyId, phone: driver.phone, status: "active" },
    select: { id: true },
  });
  if (!user) return;
  await notifyUsers({
    companyId: params.companyId,
    type: params.type,
    title: params.title,
    body: params.body,
    link: params.link,
    userIds: [user.id],
  });
}

export async function resolveSessionDriver(session: SessionUser) {
  if (session.role !== "driver_light") return null;
  return prisma.driver.findFirst({
    where: { companyId: session.companyId, phone: session.phone },
    select: { id: true, fullName: true, assignedVehicleId: true },
  });
}

export async function ensureCompanyInspectionSetup(companyId: string) {
  const [settings, templates] = await Promise.all([
    prisma.inspectionSettings.upsert({
      where: { companyId },
      update: {},
      create: { companyId },
    }),
    prisma.inspectionTemplate.findMany({ where: { companyId, isSystem: true }, select: { type: true, vehicleKind: true } }),
  ]);
  const have = new Set(templates.map((t) => `${t.type}:${t.vehicleKind}`));
  for (const spec of SYSTEM_TEMPLATES) {
    if (have.has(`${spec.type}:${spec.vehicleKind}`)) continue;
    await prisma.inspectionTemplate.create({
      data: {
        companyId,
        name: spec.name,
        type: spec.type,
        vehicleKind: spec.vehicleKind,
        isSystem: true,
        isActive: true,
        items: {
          create: spec.items.map((item, idx) => ({
            groupKey: item.groupKey,
            groupLabel: item.groupLabel,
            code: item.code,
            label: item.label,
            sortOrder: idx,
            appliesTo: item.appliesTo,
            category: item.category,
            isTireRelated: Boolean(item.isTireRelated),
            photoRequiredOnCritical: item.photoRequiredOnCritical !== false,
            wheelPositionHint: item.wheelPositionHint || null,
          })),
        },
      },
    });
  }
  const daily = await prisma.inspectionSchedule.findFirst({
    where: { companyId, type: "daily", vehicleId: null },
  });
  if (!daily) {
    const dailyTpl = await prisma.inspectionTemplate.findFirst({
      where: { companyId, type: "daily", isActive: true },
      select: { id: true },
    });
    await prisma.inspectionSchedule.create({
      data: {
        companyId,
        templateId: dailyTpl?.id || null,
        type: "daily",
        intervalDays: 7,
        intervalKm: 10000,
        enabled: true,
      },
    });
  }
  return settings;
}

async function pickTemplate(companyId: string, type: string, vehicleKind: string) {
  const exact = await prisma.inspectionTemplate.findFirst({
    where: { companyId, type, isActive: true, vehicleKind },
    include: { items: { orderBy: { sortOrder: "asc" } } },
    orderBy: [{ isSystem: "asc" }, { version: "desc" }],
  });
  if (exact) return exact;
  const any = await prisma.inspectionTemplate.findFirst({
    where: { companyId, type, isActive: true, vehicleKind: "any" },
    include: { items: { orderBy: { sortOrder: "asc" } } },
    orderBy: [{ isSystem: "asc" }, { version: "desc" }],
  });
  if (any) return any;
  return prisma.inspectionTemplate.findFirst({
    where: { companyId, isActive: true },
    include: { items: { orderBy: { sortOrder: "asc" } } },
    orderBy: { createdAt: "asc" },
  });
}

function dueFromInspection(row: { checklistJson?: Prisma.JsonValue | null; task?: { dueAt: Date } | null; performedAt: Date; startedAt?: Date | null }) {
  if (row.task?.dueAt) return row.task.dueAt;
  const meta = checklistMeta(row.checklistJson);
  if (meta.dueAt) {
    const d = new Date(meta.dueAt);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return row.startedAt || row.performedAt;
}

function assignmentStatusOf(opts: {
  lifecycle: string;
  dueAt: Date | null;
  result?: string | null;
  problems?: Array<{ status: string }>;
  now?: Date;
}) {
  const now = opts.now || new Date();
  if (opts.lifecycle === "cancelled") return "cancelled" as const;
  if (opts.lifecycle === "completed") {
    const openProblems = (opts.problems || []).some((p) => !["resolved", "closed", "cancelled"].includes(p.status));
    if ((opts.result === "critical" || opts.result === "remarks") && openProblems) return "needs_review" as const;
    return "completed" as const;
  }
  if (opts.lifecycle === "in_progress") {
    if (opts.dueAt && opts.dueAt.getTime() < now.getTime()) return "overdue" as const;
    return "in_progress" as const;
  }
  if (opts.dueAt && opts.dueAt.getTime() < now.getTime()) return "overdue" as const;
  return "assigned" as const;
}

function serializeList(row: InspectionListRow) {
  const trip = tripLabel(row.trip);
  const meta = checklistMeta(row.checklistJson);
  const dueAt = dueFromInspection(row);
  const assignmentStatus = assignmentStatusOf({
    lifecycle: row.lifecycle,
    dueAt,
    result: row.result,
    problems: row.problems,
  });
  const overdue = assignmentStatus === "overdue";
  return {
    id: row.id,
    kind: "inspection" as "inspection" | "task",
    taskId: row.task?.id || null,
    number: row.number,
    title: row.title,
    type: row.type,
    typeLabel: inspectionTypeLabel(row.type),
    lifecycle: row.lifecycle,
    assignmentStatus,
    assignmentStatusLabel:
      assignmentStatus === "assigned"
        ? "Ожидает выполнения"
        : assignmentStatus === "in_progress"
          ? "В процессе"
          : assignmentStatus === "overdue"
            ? "Просрочен"
            : assignmentStatus === "needs_review"
              ? "Требует проверки"
              : assignmentStatus === "cancelled"
                ? "Отменён"
                : "Завершён",
    result: row.lifecycle === "completed" ? row.result : null,
    resultLabel: row.lifecycle === "completed" ? inspectionResultLabel(row.result) : null,
    status: row.status,
    overdue,
    needsReview: assignmentStatus === "needs_review",
    dueAt: dueAt.toISOString(),
    assignedAt: row.createdAt.toISOString(),
    assignedByUserId: meta.assignedByUserId,
    assignedByName: meta.assignedByName,
    assignComment: meta.comment,
    performedAt: row.performedAt.toISOString(),
    startedAt: row.startedAt?.toISOString() || null,
    completedAt: row.completedAt?.toISOString() || null,
    createdAt: row.createdAt.toISOString(),
    durationSec: row.durationSec,
    odometerKm: row.odometerKm,
    odometerManual: row.odometerManual,
    checkedCount: row.checkedCount,
    totalCount: row.totalCount,
    okCount: row.okCount,
    remarksCount: row.remarksCount,
    criticalCount: row.criticalCount,
    faultsCount: row.faultsCount,
    problemsCount: row.problemsCount,
    skipsCount: row.skipsCount,
    geoLat: row.geoLat,
    geoLng: row.geoLng,
    templateId: row.templateId,
    templateName: row.template?.name || null,
    vehicle: row.vehicle
      ? { id: row.vehicle.id, truckNumber: row.vehicle.truckNumber, displayName: row.vehicle.displayName, title: vehicleTitle(row.vehicle) }
      : null,
    trailer: row.trailer
      ? { id: row.trailer.id, truckNumber: row.trailer.truckNumber, displayName: row.trailer.displayName, title: vehicleTitle(row.trailer) }
      : null,
    driver: row.driver,
    performedByName: row.performedByName,
    trip,
    problems: row.problems,
  };
}

function serializeDetail(row: InspectionDetailRow) {
  return {
    ...serializeList(row),
    templateId: row.templateId,
    templateVersion: row.templateVersion,
    template: row.template,
    source: row.source,
    notes: row.notes,
    confirmationText: row.confirmationText,
    confirmedAt: row.confirmedAt?.toISOString() || null,
    clientCreatedAt: row.clientCreatedAt?.toISOString() || null,
    uploadedAt: row.uploadedAt?.toISOString() || null,
    cancelledAt: row.cancelledAt?.toISOString() || null,
    cancelReason: row.cancelReason,
    items: row.items.map((item) => {
      const snapshot =
        row.checklistJson && typeof row.checklistJson === "object" && !Array.isArray(row.checklistJson)
          ? ((row.checklistJson as Record<string, unknown>).itemsMeta as Record<string, unknown> | undefined)?.[item.code]
          : undefined;
      const expanded = expandTemplateItem({
        ...item,
        wheelPositionHint:
          snapshot && typeof snapshot === "object"
            ? serializeItemMeta(snapshot as Parameters<typeof serializeItemMeta>[0], item.wheelPosition)
            : item.wheelPosition,
      });
      return {
      id: item.id,
      groupKey: item.groupKey,
      groupLabel: item.groupLabel,
      code: item.code,
      label: item.label,
      sortOrder: item.sortOrder,
      appliesTo: item.appliesTo,
      category: item.category,
      isTireRelated: item.isTireRelated,
      photoRequired: expanded.photoRequired,
      photoRequiredOnCritical: expanded.photoRequiredOnCritical,
      allowPhotoException: expanded.allowPhotoException,
      hint: expanded.hint,
      answerType: expanded.answerType,
      required: expanded.required,
      allowNA: expanded.allowNA,
      criticalOnRemark: expanded.criticalOnRemark,
      photoRule: expanded.photoRule,
      commentRule: expanded.commentRule,
      unit: expanded.unit,
      result: item.result,
      note: item.note,
      priority: item.priority,
      tireId: item.tireId,
      wheelPosition: item.wheelPosition,
      wheelPositionLabel: ALL_TIRE_POSITIONS.find((p) => p.code === item.wheelPosition)?.label || item.wheelPosition,
      treadDepthMm: item.treadDepthMm,
      pressureBar: item.pressureBar,
      temperatureC: item.temperatureC,
      pressureManual: item.pressureManual,
      problemId: item.problemId,
      createProblem: item.createProblem,
      problem: item.problem,
      photos: item.photos.map((p) => ({
        id: p.id,
        fileName: p.fileName,
        url: `/api/driver-inspections/photos/${p.id}`,
        mimeType: p.mimeType,
        capturedAt: p.capturedAt?.toISOString() || null,
      })),
    };
    }),
    photos: row.photos.map((p) => ({
      id: p.id,
      itemId: p.itemId,
      fileName: p.fileName,
      url: `/api/driver-inspections/photos/${p.id}`,
      mimeType: p.mimeType,
    })),
    audits: row.audits,
    task: row.task,
  };
}

export type SerializedInspection = ReturnType<typeof serializeDetail>;

async function getDetail(companyId: string, id: string) {
  const row = await prisma.driverInspection.findFirst({
    where: { id, companyId },
    include: inspectionDetailInclude,
  });
  if (!row) throw new Error("Осмотр не найден");
  return serializeDetail(row);
}

type ListQuery = {
  result?: string | null;
  results?: string | null;
  type?: string | null;
  types?: string | null;
  from?: string | null;
  to?: string | null;
  period?: string | null;
  dateField?: string | null;
  tz?: string | null;
  vehicleId?: string | null;
  vehicleIds?: string | null;
  trailerId?: string | null;
  driverId?: string | null;
  driverIds?: string | null;
  tripId?: string | null;
  q?: string | null;
  id?: string | null;
  statuses?: string | null;
  overdueOnly?: string | boolean | null;
  overdueAny?: string | boolean | null;
  kpi?: string | null;
  templateId?: string | null;
  assignedByUserId?: string | null;
  remarkState?: string | null;
  page?: string | number | null;
  pageSize?: string | number | null;
};

type UnifiedRow = ReturnType<typeof serializeList>;

function truthyFlag(v?: string | boolean | null) {
  if (v === true) return true;
  const s = String(v || "").toLowerCase();
  return s === "1" || s === "true" || s === "yes";
}

function lifecycleBucket(row: UnifiedRow) {
  if (row.lifecycle === "cancelled" || row.assignmentStatus === "cancelled") return "cancelled";
  if (row.lifecycle === "completed" || row.assignmentStatus === "completed" || row.assignmentStatus === "needs_review") return "completed";
  if (row.lifecycle === "in_progress" || row.assignmentStatus === "in_progress") return "in_progress";
  return "assigned";
}

function rowDate(row: UnifiedRow, field: InspectionDateField) {
  if (field === "completed") return row.completedAt;
  if (field === "assigned") return row.assignedAt || row.createdAt;
  return row.dueAt;
}

function matchesSearch(row: UnifiedRow, q: string) {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const plateNeedles = plateSearchVariants(q).map((v) => v.toLowerCase());
  const plateHay = [row.vehicle?.truckNumber, row.trailer?.truckNumber]
    .filter(Boolean)
    .map((p) => [String(p), String(p).replace(/[\s-]/g, ""), normalizePlate(String(p))])
    .flat()
    .map((v) => v.toLowerCase());
  if (plateNeedles.some((n) => plateHay.some((h) => h.includes(n)))) return true;
  const text = [
    row.number,
    row.title,
    row.driver?.fullName,
    row.performedByName,
    row.trip?.number,
    row.trip?.route,
    row.assignedByName,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return text.includes(needle);
}

function matchesPeriod(row: UnifiedRow, field: InspectionDateField, from?: Date | null, to?: Date | null) {
  if (!from && !to) return true;
  const raw = rowDate(row, field);
  if (!raw) return false;
  const t = new Date(raw).getTime();
  if (from && t < from.getTime()) return false;
  if (to && t > to.getTime()) return false;
  return true;
}

function serializeTaskRow(task: {
  id: string;
  type: string;
  status: string;
  dueAt: Date;
  createdAt: Date;
  vehicle: { id: string; truckNumber: string; displayName: string | null } | null;
  trailer: { id: string; truckNumber: string; displayName: string | null } | null;
  driver: { id: string; fullName: string } | null;
  trip: { id: string; startCity: string; endCity: string; order: { orderNumber: string } | null } | null;
}): UnifiedRow {
  const overdue = task.status !== "cancelled" && task.status !== "completed" && task.dueAt.getTime() < Date.now();
  const assignmentStatus = task.status === "cancelled" ? "cancelled" : overdue ? "overdue" : "assigned";
  const trip = task.trip
    ? {
        id: task.trip.id,
        number: task.trip.order?.orderNumber || null,
        route: `${task.trip.startCity} – ${task.trip.endCity}`,
        status: null as string | null,
        label: task.trip.order?.orderNumber || `${task.trip.startCity} – ${task.trip.endCity}`,
      }
    : null;
  return {
    id: `task:${task.id}`,
    kind: "task",
    taskId: task.id,
    number: null,
    title: inspectionTypeLabel(task.type),
    type: task.type,
    typeLabel: inspectionTypeLabel(task.type),
    lifecycle: task.status === "cancelled" ? "cancelled" : "draft",
    assignmentStatus,
    assignmentStatusLabel:
      assignmentStatus === "overdue" ? "Просрочен" : assignmentStatus === "cancelled" ? "Отменён" : "Ожидает выполнения",
    result: null,
    resultLabel: null,
    status: "all",
    overdue,
    needsReview: false,
    dueAt: task.dueAt.toISOString(),
    assignedAt: task.createdAt.toISOString(),
    assignedByUserId: null,
    assignedByName: null,
    assignComment: null,
    performedAt: task.dueAt.toISOString(),
    startedAt: null,
    completedAt: null,
    createdAt: task.createdAt.toISOString(),
    durationSec: null,
    odometerKm: null,
    odometerManual: false,
    checkedCount: 0,
    totalCount: 0,
    okCount: 0,
    remarksCount: 0,
    criticalCount: 0,
    faultsCount: 0,
    problemsCount: 0,
    skipsCount: 0,
    geoLat: null,
    geoLng: null,
    templateId: null,
    templateName: null,
    vehicle: task.vehicle
      ? { id: task.vehicle.id, truckNumber: task.vehicle.truckNumber, displayName: task.vehicle.displayName, title: vehicleTitle(task.vehicle) }
      : null,
    trailer: task.trailer
      ? { id: task.trailer.id, truckNumber: task.trailer.truckNumber, displayName: task.trailer.displayName, title: vehicleTitle(task.trailer) }
      : null,
    driver: task.driver,
    performedByName: task.driver?.fullName || null,
    trip,
    problems: [],
  } as UnifiedRow;
}

function applyKpiFilter(row: UnifiedRow, kpi: InspectionKpiKey | "", today: { start: Date; end: Date }, now: Date) {
  if (!kpi) return true;
  const due = row.dueAt ? new Date(row.dueAt) : null;
  const completed = row.completedAt ? new Date(row.completedAt) : null;
  const unfinished = !["completed", "cancelled", "needs_review"].includes(row.assignmentStatus) && row.lifecycle !== "completed" && row.lifecycle !== "cancelled";
  if (kpi === "pending_today") {
    return unfinished && due != null && due >= today.start && due <= today.end && due.getTime() >= now.getTime();
  }
  if (kpi === "done_today") {
    return row.lifecycle === "completed" && completed != null && completed >= today.start && completed <= today.end;
  }
  if (kpi === "remarks_today") {
    return row.lifecycle === "completed" && row.result === "remarks" && completed != null && completed >= today.start && completed <= today.end;
  }
  if (kpi === "critical_today") {
    return row.lifecycle === "completed" && row.result === "critical" && completed != null && completed >= today.start && completed <= today.end;
  }
  if (kpi === "overdue") {
    return unfinished && due != null && due.getTime() < now.getTime();
  }
  return true;
}

function scopeWhere(
  session: SessionUser,
  driverId: string | null,
  vehicleIds: string[],
  driverIds: string[],
  types: string[]
): Prisma.DriverInspectionWhereInput {
  const where: Prisma.DriverInspectionWhereInput = { companyId: session.companyId };
  const and: Prisma.DriverInspectionWhereInput[] = [];
  if (driverId) where.driverId = driverId;
  else if (driverIds.length) where.driverId = { in: driverIds };
  if (vehicleIds.length) {
    and.push({
      OR: [{ vehicleId: { in: vehicleIds } }, { trailerId: { in: vehicleIds } }],
    });
  }
  if (types.length) where.type = { in: types };
  if (and.length) where.AND = and;
  return where;
}

export async function listInspections(session: SessionUser, query: ListQuery) {
  await ensureCompanyInspectionSetup(session.companyId);
  const driver = await resolveSessionDriver(session);
  const tz = resolveInspectionTz(query.tz);
  const now = new Date();
  const todayYmd = ymdInTimeZone(now, tz);
  const today = zonedDayBounds(todayYmd, tz);
  const kpi = (INSPECTION_KPI_KEYS as readonly string[]).includes(String(query.kpi || ""))
    ? (query.kpi as InspectionKpiKey)
    : "";
  const types = csvValues(query.types || query.type);
  const vehicleIds = csvValues(query.vehicleIds || query.vehicleId);
  const driverIds = driver ? [driver.id] : csvValues(query.driverIds || query.driverId);
  const statuses = csvValues(query.statuses);
  const results = csvValues(query.results || (query.result && query.result !== "all" ? query.result : ""));
  const dateField = (["due", "completed", "assigned"].includes(String(query.dateField || ""))
    ? query.dateField
    : "due") as InspectionDateField;
  const overdueOnly = truthyFlag(query.overdueOnly);
  const overdueAny = truthyFlag(query.overdueAny);
  const periodPreset = ["today", "yesterday", "days7", "month"].includes(String(query.period || ""))
    ? (query.period as "today" | "yesterday" | "days7" | "month")
    : "";
  let from = query.from || "";
  let to = query.to || "";
  if (!from && !to && periodPreset) {
    const range = inspectionPeriodRange(periodPreset, tz, now);
    if (range) {
      from = range.from;
      to = range.to;
    }
  }
  if (kpi === "pending_today" || kpi === "done_today" || kpi === "remarks_today" || kpi === "critical_today") {
    from = todayYmd;
    to = todayYmd;
  }
  if (kpi === "overdue" || overdueAny) {
    from = "";
    to = "";
  }
  const fromBound = from ? zonedDayBounds(from, tz).start : null;
  const toBound = to ? zonedDayBounds(to, tz).end : null;
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(10, Number(query.pageSize) || 50));

  const inspWhere = scopeWhere(session, driver?.id || null, vehicleIds, driverIds, types);
  if (query.trailerId) inspWhere.trailerId = query.trailerId;
  if (query.tripId) inspWhere.tripId = query.tripId;
  if (query.id) inspWhere.id = query.id;
  if (query.templateId) inspWhere.templateId = query.templateId;

  const taskWhere: Prisma.InspectionTaskWhereInput = {
    companyId: session.companyId,
    inspectionId: null,
    status: { in: ["pending", "missed"] },
  };
  if (driver?.id) taskWhere.driverId = driver.id;
  else if (driverIds.length) taskWhere.driverId = { in: driverIds };
  if (vehicleIds.length) {
    taskWhere.OR = [{ vehicleId: { in: vehicleIds } }, { trailerId: { in: vehicleIds } }];
  }
  if (types.length) taskWhere.type = { in: types };
  if (query.trailerId) taskWhere.trailerId = query.trailerId;
  if (query.tripId) taskWhere.tripId = query.tripId;

  const kpiWhere = scopeWhere(session, driver?.id || null, vehicleIds, driverIds, types);
  const kpiTaskWhere: Prisma.InspectionTaskWhereInput = {
    companyId: session.companyId,
    status: { in: ["pending", "missed"] },
  };
  if (driver?.id) kpiTaskWhere.driverId = driver.id;
  else if (driverIds.length) kpiTaskWhere.driverId = { in: driverIds };
  if (vehicleIds.length) kpiTaskWhere.OR = [{ vehicleId: { in: vehicleIds } }, { trailerId: { in: vehicleIds } }];
  if (types.length) kpiTaskWhere.type = { in: types };

  const [rows, orphanTasks, kpiInspections, kpiTasks, analytics, lastCritical] = await Promise.all([
    prisma.driverInspection.findMany({
      where: inspWhere,
      include: inspectionListInclude,
      orderBy: { createdAt: "desc" },
      take: 1500,
    }),
    prisma.inspectionTask.findMany({
      where: taskWhere,
      include: {
        vehicle: { select: { id: true, truckNumber: true, displayName: true } },
        trailer: { select: { id: true, truckNumber: true, displayName: true } },
        driver: { select: { id: true, fullName: true } },
        trip: { select: { id: true, startCity: true, endCity: true, order: { select: { orderNumber: true } } } },
      },
      take: 500,
    }),
    prisma.driverInspection.findMany({
      where: kpiWhere,
      include: { task: true, problems: { select: { status: true } } },
      take: 2000,
    }),
    prisma.inspectionTask.findMany({
      where: kpiTaskWhere,
      include: { inspection: { select: { id: true, lifecycle: true, completedAt: true, result: true } } },
      take: 2000,
    }),
    companyAnalytics(session.companyId),
    prisma.driverInspection.findFirst({
      where: { companyId: session.companyId, result: "critical", lifecycle: { not: "cancelled" } },
      include: inspectionDetailInclude,
      orderBy: { performedAt: "desc" },
    }),
  ]);

  const merged: UnifiedRow[] = [
    ...rows.map(serializeList),
    ...orphanTasks.map(serializeTaskRow),
  ];

  const filtered = merged.filter((row) => {
    if (query.id && row.id !== query.id && row.taskId !== query.id) return false;
    if (query.assignedByUserId && row.assignedByUserId !== query.assignedByUserId) return false;
    if (query.remarkState) {
      const open = row.problems.some((p) => !["resolved", "closed", "cancelled"].includes(p.status));
      const hasProblems = row.problems.length > 0 || row.remarksCount > 0 || row.criticalCount > 0;
      if (!hasProblems || row.lifecycle !== "completed") return false;
      if (query.remarkState === "open" && !open) return false;
      if (query.remarkState === "resolved" && open) return false;
    }
    if (qMatches(query.q) && !matchesSearch(row, String(query.q))) return false;
    const bucket = lifecycleBucket(row);
    const kpiActive = Boolean(kpi);
    if (!kpiActive && statuses.length && !statuses.includes(bucket)) return false;
    if (!kpiActive && results.length) {
      if (row.lifecycle !== "completed" || !row.result || !results.includes(row.result)) return false;
    }
    if (kpiActive) return applyKpiFilter(row, kpi, today, now) && matchesSearch(row, String(query.q || ""));
    if (overdueAny || overdueOnly) {
      if (!row.overdue) return false;
      if (overdueAny) return true;
    }
    if (!matchesPeriod(row, dateField, fromBound, toBound)) return false;
    if (overdueOnly && !row.overdue) return false;
    return true;
  });

  filtered.sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    return new Date(b.dueAt || b.createdAt).getTime() - new Date(a.dueAt || a.createdAt).getTime();
  });

  const unique = dedupeRows(filtered);
  const total = unique.length;
  const pageRows = unique.slice((page - 1) * pageSize, page * pageSize);

  const kpiRows: UnifiedRow[] = [
    ...kpiInspections.map((row) =>
      serializeList({
        ...row,
        vehicle: null,
        trailer: null,
        driver: null,
        trip: null,
        template: null,
      } as InspectionListRow)
    ),
    ...kpiTasks
      .filter((t) => !t.inspectionId)
      .map((t) =>
        serializeTaskRow({
          id: t.id,
          type: t.type,
          status: t.status,
          dueAt: t.dueAt,
          createdAt: t.createdAt,
          vehicle: null,
          trailer: null,
          driver: null,
          trip: null,
        })
      ),
  ];

  const kpiCounts = {
    pendingToday: 0,
    doneToday: 0,
    remarksToday: 0,
    criticalToday: 0,
    overdue: 0,
  };
  const seenKpi = {
    pendingToday: new Set<string>(),
    doneToday: new Set<string>(),
    remarksToday: new Set<string>(),
    criticalToday: new Set<string>(),
    overdue: new Set<string>(),
  };
  for (const row of [...merged, ...kpiRows]) {
    if (qMatches(query.q) && !matchesSearch(row, String(query.q))) continue;
    const id = row.taskId || row.id;
    if (applyKpiFilter(row, "pending_today", today, now) && !seenKpi.pendingToday.has(id)) {
      seenKpi.pendingToday.add(id);
      kpiCounts.pendingToday += 1;
    }
    if (applyKpiFilter(row, "done_today", today, now) && !seenKpi.doneToday.has(id)) {
      seenKpi.doneToday.add(id);
      kpiCounts.doneToday += 1;
    }
    if (applyKpiFilter(row, "remarks_today", today, now) && !seenKpi.remarksToday.has(id)) {
      seenKpi.remarksToday.add(id);
      kpiCounts.remarksToday += 1;
    }
    if (applyKpiFilter(row, "critical_today", today, now) && !seenKpi.criticalToday.has(id)) {
      seenKpi.criticalToday.add(id);
      kpiCounts.criticalToday += 1;
    }
    if (applyKpiFilter(row, "overdue", today, now) && !seenKpi.overdue.has(id)) {
      seenKpi.overdue.add(id);
      kpiCounts.overdue += 1;
    }
  }

  return {
    inspections: pageRows,
    total,
    page,
    pageSize,
    kpi: {
      pendingToday: kpiCounts.pendingToday,
      doneToday: kpiCounts.doneToday,
      remarksToday: kpiCounts.remarksToday,
      criticalToday: kpiCounts.criticalToday,
      overdue: kpiCounts.overdue,
      requiredToday: kpiCounts.pendingToday,
      missedToday: kpiCounts.overdue,
    },
    analytics,
    lastCritical: lastCritical ? serializeDetail(lastCritical) : null,
    applied: {
      from: from || null,
      to: to || null,
      dateField: kpi === "overdue" || overdueAny ? "due" : kpi === "done_today" || kpi === "remarks_today" || kpi === "critical_today" ? "completed" : dateField,
      kpi: kpi || null,
      tz,
    },
  };
}

function qMatches(q?: string | null) {
  return Boolean(q && q.trim());
}

function dedupeRows(rows: UnifiedRow[]) {
  const seen = new Set<string>();
  const out: UnifiedRow[] = [];
  for (const row of rows) {
    const key = row.kind === "task" ? `task:${row.taskId}` : row.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

async function companyAnalytics(companyId: string) {
  const from = new Date();
  from.setDate(from.getDate() - 30);
  const items = await prisma.driverInspectionItem.findMany({
    where: {
      inspection: { companyId, lifecycle: "completed", performedAt: { gte: from } },
      result: { in: ["remark", "critical"] },
    },
    select: { category: true, label: true, code: true },
  });
  const byCat = new Map<string, number>();
  for (const item of items) {
    const key = item.category || "other";
    byCat.set(key, (byCat.get(key) || 0) + 1);
  }
  const total = items.length || 1;
  const frequent = [...byCat.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([category, count]) => ({ category, count, share: Math.round((count / total) * 100) }));
  return { periodDays: 30, totalRemarks: items.length, frequent };
}

export async function vehicleInspectionFacts(companyId: string, vehicleId: string) {
  const [last, missed, remarks] = await Promise.all([
    prisma.driverInspection.findFirst({
      where: {
        companyId,
        lifecycle: { in: ["completed", "missed"] },
        OR: [{ vehicleId }, { trailerId: vehicleId }],
      },
      orderBy: { performedAt: "desc" },
      select: { id: true, performedAt: true, result: true, type: true },
    }),
    prisma.inspectionTask.count({
      where: { companyId, status: "missed", OR: [{ vehicleId }, { trailerId: vehicleId }] },
    }),
    prisma.driverInspection.count({
      where: {
        companyId,
        lifecycle: "completed",
        result: { in: ["remarks", "critical"] },
        OR: [{ vehicleId }, { trailerId: vehicleId }],
      },
    }),
  ]);
  return {
    lastInspectionAt: last?.performedAt.toISOString() || null,
    lastInspectionResult: last?.result || null,
    lastInspectionType: last?.type || null,
    lastInspectionId: last?.id || null,
    missedCount: missed,
    remarksCount: remarks,
    warning: !last || last.result === "missed" || missed > 0,
  };
}

function attentionTasks(
  tasks: Array<{
    id: string;
    type: string;
    status: string;
    dueAt: Date;
    createdAt: Date;
    inspectionId: string | null;
    vehicle: { id: string; truckNumber: string; displayName: string | null } | null;
    trailer: { id: string; truckNumber: string; displayName: string | null } | null;
    driver: { id: string; fullName: string } | null;
    trip: { id: string; startCity: string; endCity: string; order: { orderNumber: string } | null } | null;
    inspection: {
      id: string;
      number: string | null;
      lifecycle: string;
      result: string;
      startedAt: Date | null;
      createdAt: Date;
      checklistJson: Prisma.JsonValue | null;
      problems: Array<{ id: string; status: string }>;
    } | null;
  }>,
  reviews: InspectionListRow[]
) {
  const now = Date.now();
  const fromTasks = tasks
    .filter((t) => t.status !== "cancelled" && (!t.inspection || (t.inspection.lifecycle !== "completed" && t.inspection.lifecycle !== "cancelled")))
    .map((t) => {
      const dueMs = t.dueAt.getTime();
      const overdue = dueMs < now && t.status !== "cancelled";
      const inProgress = t.inspection?.lifecycle === "in_progress";
      const displayStatus = overdue ? "overdue" : inProgress ? "in_progress" : "assigned";
      return {
        id: t.id,
        inspectionId: t.inspection?.id || t.inspectionId,
        number: t.inspection?.number || null,
        type: t.type,
        typeLabel: inspectionTypeLabel(t.type),
        status: displayStatus,
        statusLabel:
          displayStatus === "overdue" ? "Просрочен" : displayStatus === "in_progress" ? "В процессе" : "Ожидает выполнения",
        overdue,
        dueAt: t.dueAt.toISOString(),
        assignedAt: t.createdAt.toISOString(),
        vehicle: t.vehicle,
        trailer: t.trailer,
        driver: t.driver,
        trip: t.trip
          ? { id: t.trip.id, number: t.trip.order?.orderNumber || null, route: `${t.trip.startCity} – ${t.trip.endCity}` }
          : null,
        canRemind: Boolean(t.driver),
      };
    });
  const reviewIds = new Set(fromTasks.map((t) => t.inspectionId).filter(Boolean));
  const fromReviews = reviews
    .filter((row) => !reviewIds.has(row.id))
    .map((row) => {
      const serialized = serializeList(row);
      return {
        id: serialized.taskId || serialized.id,
        inspectionId: serialized.id,
        number: serialized.number,
        type: serialized.type,
        typeLabel: serialized.typeLabel,
        status: "needs_review" as const,
        statusLabel: "Требует проверки",
        overdue: false,
        dueAt: serialized.dueAt,
        assignedAt: serialized.assignedAt,
        vehicle: serialized.vehicle,
        trailer: serialized.trailer,
        driver: serialized.driver,
        trip: serialized.trip,
        canRemind: false,
      };
    });
  const merged = [...fromTasks, ...fromReviews].sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    if (a.status === "needs_review" && b.status !== "needs_review") return 1;
    if (b.status === "needs_review" && a.status !== "needs_review") return -1;
    return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
  });
  const seen = new Set<string>();
  return merged.filter((row) => {
    const key = `${row.vehicle?.id || ""}|${row.type}|${row.dueAt.slice(0, 10)}|${row.inspectionId || row.id}`;
    const loose = `${row.vehicle?.id || ""}|${row.type}|${row.dueAt.slice(0, 10)}`;
    if (seen.has(loose) || seen.has(key)) return false;
    seen.add(loose);
    seen.add(key);
    return true;
  });
}

export async function bootstrapInspectionPage(session: SessionUser) {
  await ensureCompanyInspectionSetup(session.companyId);
  await generatePeriodicTasks(session.companyId);
  await backfillTaskDrafts(session.companyId);
  const driver = await resolveSessionDriver(session);
  const extras = await getOrgExtras(session.companyId);
  const [vehicles, drivers, trips, templates, tasks, settings, tires, staff, reviewInspections] = await Promise.all([
    prisma.vehicle.findMany({
      where: { companyId: session.companyId },
      select: {
        ...vehicleLite,
        assignedTrailer: { select: { id: true, truckNumber: true, displayName: true, vehicleType: true } },
        driver: { select: { id: true, fullName: true } },
      },
      orderBy: { displayName: "asc" },
    }),
    prisma.driver.findMany({
      where: { companyId: session.companyId },
      select: { id: true, fullName: true, assignedVehicleId: true, phone: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.trip.findMany({
      where: {
        carrierCompanyId: session.companyId,
        status: { notIn: ["completed", "issue"] },
      },
      select: {
        id: true,
        startCity: true,
        endCity: true,
        status: true,
        assignedVehicleId: true,
        assignedDriverId: true,
        assignedVehicle: { select: { assignedTrailerId: true, odometerKm: true } },
        order: { select: { orderNumber: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 80,
    }),
    prisma.inspectionTemplate.findMany({
      where: { companyId: session.companyId },
      include: { items: { orderBy: { sortOrder: "asc" } } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.inspectionTask.findMany({
      where: {
        companyId: session.companyId,
        status: { in: ["pending", "missed"] },
        ...(driver ? { driverId: driver.id } : {}),
      },
      include: {
        vehicle: { select: { id: true, truckNumber: true, displayName: true } },
        trailer: { select: { id: true, truckNumber: true, displayName: true } },
        driver: { select: { id: true, fullName: true } },
        trip: { select: { id: true, startCity: true, endCity: true, order: { select: { orderNumber: true } } } },
        inspection: {
          select: {
            id: true,
            number: true,
            lifecycle: true,
            result: true,
            startedAt: true,
            createdAt: true,
            checklistJson: true,
            problems: { select: { id: true, status: true } },
          },
        },
        schedule: { select: { templateId: true } },
      },
      orderBy: { dueAt: "asc" },
      take: 120,
    }),
    prisma.inspectionSettings.findUnique({ where: { companyId: session.companyId } }),
    prisma.tire.findMany({
      where: { companyId: session.companyId, status: { in: ["installed", "warehouse", "reserve"] } },
      select: {
        id: true,
        number: true,
        vehicleId: true,
        positionCode: true,
        status: true,
        size: true,
        model: true,
        manufacturer: true,
        currentTreadMm: true,
        pressureBar: true,
        temperatureC: true,
        warehouse: true,
      },
    }),
    prisma.user.findMany({
      where: {
        companyId: session.companyId,
        status: "active",
        role: { in: ["carrier_owner", "admin", "dispatcher"] },
      },
      select: { id: true, fullName: true, role: true, staffRole: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.driverInspection.findMany({
      where: {
        companyId: session.companyId,
        lifecycle: "completed",
        result: { in: ["remarks", "critical"] },
        ...(driver ? { driverId: driver.id } : {}),
        problems: { some: { status: { notIn: ["resolved", "closed", "cancelled"] } } },
      },
      include: inspectionListInclude,
      orderBy: { completedAt: "desc" },
      take: 40,
    }),
  ]);
  return {
    me: { id: session.id, fullName: session.fullName, role: session.role, driver },
    settings: settings
      ? {
          ...settings,
          ...extras,
          notifyRecipientUserIds: extras.notifyRecipientUserIds,
          preTripTemplateId: extras.preTripTemplateId,
          postTripTemplateId: extras.postTripTemplateId,
          dailyTemplateId: extras.dailyTemplateId,
          postTripDeadlineHours: extras.postTripDeadlineHours,
        }
      : { ...DEFAULT_EXTRAS, requirePreTrip: true, requirePostTrip: true, notifyOnRemark: false, notifyOnCritical: true, photoRequiredOnCritical: true },
    staff,
    vehicles,
    drivers,
    trips: trips.map((t) => ({
      id: t.id,
      number: t.order?.orderNumber || null,
      route: `${t.startCity} – ${t.endCity}`,
      status: t.status,
      assignedVehicleId: t.assignedVehicleId,
      assignedDriverId: t.assignedDriverId,
      assignedTrailerId: t.assignedVehicle?.assignedTrailerId || null,
      odometerKm: t.assignedVehicle?.odometerKm || null,
    })),
    templates: templates.map((t) => ({
      ...t,
      sourceLabel: t.isSystem ? "Системный" : "Мой шаблон",
      itemCount: t.items.length,
      vehicleKindLabel: t.vehicleKind === "trailer" ? "Полуприцеп" : t.vehicleKind === "truck" ? "Тягач" : "Любая техника",
      items: t.items.map((item) => expandTemplateItem(item)),
    })),
    tasks: attentionTasks(tasks, reviewInspections),
    tires,
  };
}

export async function startInspection(
  session: SessionUser,
  body: Record<string, unknown>
) {
  await ensureCompanyInspectionSetup(session.companyId);
  const sessionDriver = await resolveSessionDriver(session);
  if (body.taskId) {
    const existingTask = await prisma.inspectionTask.findFirst({
      where: { id: String(body.taskId), companyId: session.companyId },
      include: { inspection: { select: { id: true, lifecycle: true } } },
    });
    if (existingTask?.inspection && existingTask.inspection.lifecycle !== "cancelled") {
      if (existingTask.inspection.lifecycle === "draft") {
        await prisma.driverInspection.update({
          where: { id: existingTask.inspection.id },
          data: { lifecycle: "in_progress", startedAt: new Date() },
        });
      }
      return getDetail(session.companyId, existingTask.inspection.id);
    }
  }
  let driverId = (body.driverId as string) || sessionDriver?.id || null;
  if (session.role === "driver_light") driverId = sessionDriver?.id || null;
  const type = INSPECTION_TYPES.some((t) => t.value === body.type) ? String(body.type) : "pre_trip";
  let vehicleId = (body.vehicleId as string) || sessionDriver?.assignedVehicleId || null;
  let trailerId = (body.trailerId as string) || null;
  let tripId = (body.tripId as string) || null;

  if (!vehicleId) throw new Error("Выберите тягач");
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: vehicleId, companyId: session.companyId },
    select: { ...vehicleLite, assignedTrailer: { select: { id: true, vehicleType: true, vehicleKind: true } } },
  });
  if (!vehicle) throw new Error("ТС не найдено");
  if (!trailerId) trailerId = vehicle.assignedTrailerId;
  if (trailerId) {
    const trailer = await prisma.vehicle.findFirst({ where: { id: trailerId, companyId: session.companyId } });
    if (!trailer) throw new Error("Прицеп не найден");
  }
  if (driverId) {
    const d = await prisma.driver.findFirst({ where: { id: driverId, companyId: session.companyId } });
    if (!d) throw new Error("Водитель не найден");
  }
  if (!tripId && driverId && body.autoTrip !== false) {
    const trip = await prisma.trip.findFirst({
      where: {
        carrierCompanyId: session.companyId,
        assignedDriverId: driverId,
        status: { notIn: ["completed", "issue"] },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    tripId = trip?.id || null;
  }

  const isContainer =
    vehicle.vehicleType === "container_truck" || vehicle.assignedTrailer?.vehicleType === "container_truck";
  const template =
    (body.templateId
      ? await prisma.inspectionTemplate.findFirst({
          where: { id: String(body.templateId), companyId: session.companyId },
          include: { items: { orderBy: { sortOrder: "asc" } } },
        })
      : null) || (await pickTemplate(session.companyId, type, vehicle.vehicleKind));
  if (!template) throw new Error("Нет шаблона осмотра — создайте его в конструкторе");

  const seeds: TemplateItemSeed[] = template.items.map((i) => ({
    groupKey: i.groupKey,
    groupLabel: i.groupLabel,
    code: i.code,
    label: i.label,
    appliesTo: (i.appliesTo as "truck" | "trailer" | "both") || "both",
    category: i.category,
    isTireRelated: i.isTireRelated,
    photoRequiredOnCritical: i.photoRequiredOnCritical,
    wheelPositionHint: i.wheelPositionHint || undefined,
  }));
  if (isContainer && !seeds.some((s) => s.code === "trailer_container_locks") && trailerId) {
    seeds.push(...CONTAINER_TRAILER_ITEMS);
  }
  const selected = itemsForVehicle({ items: seeds, hasTrailer: Boolean(trailerId), isContainer });

  const installedTires = await prisma.tire.findMany({
    where: {
      companyId: session.companyId,
      status: "installed",
      vehicleId: { in: [vehicleId, trailerId].filter(Boolean) as string[] },
    },
    select: { id: true, vehicleId: true, positionCode: true, pressureBar: true, temperatureC: true, currentTreadMm: true },
  });

  const odometerFromGlonass = vehicle.gpsEnabled || vehicle.odometerSource === "glonass";
  const odometerKm = asNumber(body.odometerKm) ?? vehicle.odometerKm ?? null;
  const odometerManual = body.odometerManual === true || (!odometerFromGlonass && odometerKm != null);
  const startedAt = asDate(body.startedAt as string) || asDate(body.clientCreatedAt as string) || new Date();
  const clientCreatedAt = asDate(body.clientCreatedAt as string) || startedAt;
  const driverName =
    (body.performedByName as string) ||
    sessionDriver?.fullName ||
    (driverId ? (await prisma.driver.findFirst({ where: { id: driverId } }))?.fullName : null) ||
    session.fullName;

  const number = await nextNumber(session.companyId);
  const inspection = await prisma.driverInspection.create({
    data: {
      companyId: session.companyId,
      number,
      vehicleId,
      trailerId,
      driverId,
      tripId,
      templateId: template.id,
      templateVersion: template.version,
      performedByName: driverName,
      title: template.name || inspectionTypeLabel(type),
      type,
      lifecycle: "in_progress",
      result: "ok",
      status: "all",
      source: session.role === "driver_light" ? "driver_app" : body.source === "offline" ? "offline" : "web",
      odometerKm,
      odometerManual,
      geoLat: asNumber(body.geoLat),
      geoLng: asNumber(body.geoLng),
      startedAt,
      clientCreatedAt,
      uploadedAt: new Date(),
      performedAt: clientCreatedAt,
      totalCount: selected.length,
      checklistJson: {
        itemsMeta: Object.fromEntries(
          selected.map((item) => {
            const tpl = template.items.find((t) => t.code === item.code);
            const meta = parseItemMeta(tpl?.wheelPositionHint, {
              photoRequired: Boolean(tpl?.photoRequired),
              photoRequiredOnCritical: tpl?.photoRequiredOnCritical !== false,
              allowPhotoException: Boolean(tpl?.allowPhotoException),
              wheelPositionHint: item.wheelPositionHint,
            });
            return [item.code, meta];
          })
        ),
      },
      items: {
        create: selected.map((item, idx) => {
          const tpl = template.items.find((t) => t.code === item.code);
          const tire =
            item.isTireRelated && item.wheelPositionHint
              ? installedTires.find((t) => t.positionCode === item.wheelPositionHint)
              : item.isTireRelated
                ? installedTires.find((t) => t.vehicleId === (item.appliesTo === "trailer" ? trailerId : vehicleId))
                : null;
          return {
            templateItemId: tpl?.id || null,
            groupKey: item.groupKey,
            groupLabel: item.groupLabel,
            code: item.code,
            label: item.label,
            sortOrder: idx,
            appliesTo: item.appliesTo,
            category: item.category,
            isTireRelated: Boolean(item.isTireRelated),
            photoRequired: Boolean(tpl?.photoRequired) || parseItemMeta(tpl?.wheelPositionHint).photoRule === "always",
            photoRequiredOnCritical: tpl?.photoRequiredOnCritical !== false,
            allowPhotoException: Boolean(tpl?.allowPhotoException) || Boolean(parseItemMeta(tpl?.wheelPositionHint).allowNA),
            wheelPosition: parseItemMeta(tpl?.wheelPositionHint || item.wheelPositionHint).wheel || item.wheelPositionHint || tire?.positionCode || null,
            tireId: tire?.id || null,
            pressureBar: tire?.pressureBar ?? null,
            temperatureC: tire?.temperatureC ?? null,
            treadDepthMm: tire?.currentTreadMm ?? null,
            pressureManual: tire?.pressureBar == null,
          };
        }),
      },
    },
  });

  if (body.taskId) {
    await prisma.inspectionTask.updateMany({
      where: { id: String(body.taskId), companyId: session.companyId, status: { in: ["pending", "missed"] } },
      data: { inspectionId: inspection.id },
    });
  } else if (tripId) {
    await prisma.inspectionTask.updateMany({
      where: {
        companyId: session.companyId,
        tripId,
        type,
        status: { in: ["pending", "missed"] },
        inspectionId: null,
      },
      data: { inspectionId: inspection.id },
    });
  }

  await prisma.driverInspectionAudit.create({
    data: {
      inspectionId: inspection.id,
      actorUserId: session.id,
      actorName: session.fullName,
      action: "started",
      newValue: type,
    },
  });
  return getDetail(session.companyId, inspection.id);
}

export async function assignInspection(session: SessionUser, body: Record<string, unknown>) {
  if (!INSPECTION_ADMIN(session.role)) throw new Error("Назначать осмотр может администратор компании");
  const fields: Record<string, string> = {};
  const templateId = String(body.templateId || "").trim();
  const vehicleId = String(body.vehicleId || "").trim();
  const driverId = String(body.driverId || "").trim();
  const dueAt = asDate(body.dueAt as string);
  const trailerId = String(body.trailerId || "").trim() || null;
  const tripId = String(body.tripId || "").trim() || null;
  const comment = String(body.comment || "").trim() || null;
  const operationId = String(body.operationId || "").trim();
  if (!templateId) fields.templateId = "Выберите шаблон";
  if (!vehicleId) fields.vehicleId = "Выберите транспортное средство";
  if (!driverId) fields.driverId = "Выберите водителя";
  if (!dueAt) fields.dueAt = "Укажите срок выполнения";
  else if (dueAt.getTime() < Date.now() - 60_000) fields.dueAt = "Срок не может быть в прошлом";
  if (Object.keys(fields).length) throw new InspectionFieldError("Проверьте обязательные поля", fields);

  if (operationId) {
    const existing = await prisma.driverInspection.findFirst({
      where: {
        companyId: session.companyId,
        checklistJson: { path: ["operationId"], equals: operationId },
      },
      select: { id: true },
    });
    if (existing) return getDetail(session.companyId, existing.id);
    if (isUuid(operationId)) {
      const task = await prisma.inspectionTask.findFirst({
        where: { id: operationId, companyId: session.companyId },
        select: { inspectionId: true },
      });
      if (task?.inspectionId) return getDetail(session.companyId, task.inspectionId);
    }
  }

  const template = await prisma.inspectionTemplate.findFirst({
    where: { id: templateId, companyId: session.companyId },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });
  if (!template || !template.isActive) {
    throw new InspectionFieldError("Шаблон недоступен", { templateId: "Выберите активный шаблон" });
  }
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: vehicleId, companyId: session.companyId },
    select: { ...vehicleLite, fleetStatus: true, assignedTrailer: { select: { id: true, vehicleType: true } } },
  });
  if (!vehicle) throw new InspectionFieldError("ТС не найдено", { vehicleId: "ТС недоступно" });
  if (vehicle.fleetStatus && vehicle.fleetStatus !== "active") {
    throw new InspectionFieldError("ТС не в работе", { vehicleId: "Назначить можно только активное ТС" });
  }
  const driver = await prisma.driver.findFirst({ where: { id: driverId, companyId: session.companyId } });
  if (!driver) throw new InspectionFieldError("Водитель не найден", { driverId: "Водитель недоступен" });
  if (driver.status !== "active") {
    throw new InspectionFieldError("Водитель неактивен", { driverId: "Назначить можно только активного водителя" });
  }
  const needsTrailer = template.vehicleKind === "trailer" || template.items.some((i) => i.appliesTo === "trailer") && template.vehicleKind !== "truck";
  const resolvedTrailer = trailerId || vehicle.assignedTrailerId;
  if (needsTrailer && template.vehicleKind === "trailer" && !resolvedTrailer) {
    throw new InspectionFieldError("Нужен полуприцеп", { trailerId: "Для этого шаблона выберите полуприцеп" });
  }
  if (resolvedTrailer) {
    const trailer = await prisma.vehicle.findFirst({ where: { id: resolvedTrailer, companyId: session.companyId } });
    if (!trailer) throw new InspectionFieldError("Полуприцеп не найден", { trailerId: "Полуприцеп недоступен" });
  }
  if (tripId) {
    const trip = await prisma.trip.findFirst({ where: { id: tripId, carrierCompanyId: session.companyId }, select: { id: true } });
    if (!trip) throw new InspectionFieldError("Рейс не найден", { tripId: "Рейс недоступен" });
  }

  const started = await startInspection(session, {
    templateId: template.id,
    type: template.type,
    vehicleId,
    trailerId: resolvedTrailer,
    driverId,
    tripId,
    source: "assigned",
    autoTrip: false,
  });
  const current = await prisma.driverInspection.findFirst({
    where: { id: started.id },
    select: { checklistJson: true },
  });
  const prev =
    current?.checklistJson && typeof current.checklistJson === "object" && !Array.isArray(current.checklistJson)
      ? (current.checklistJson as Record<string, unknown>)
      : {};
  await prisma.driverInspection.update({
    where: { id: started.id },
    data: {
      lifecycle: "draft",
      startedAt: null,
      checklistJson: {
        ...prev,
        dueAt: dueAt!.toISOString(),
        assignedByUserId: session.id,
        assignedByName: session.fullName,
        comment,
        operationId: operationId || null,
      },
    },
  });
  const taskId = operationId && isUuid(operationId) ? operationId : undefined;
  const existingTask = await prisma.inspectionTask.findFirst({
    where: { inspectionId: started.id, companyId: session.companyId },
  });
  if (existingTask) {
    await prisma.inspectionTask.update({
      where: { id: existingTask.id },
      data: { dueAt: dueAt!, driverId, vehicleId, trailerId: resolvedTrailer, tripId, status: "pending" },
    });
  } else {
    await prisma.inspectionTask.create({
      data: {
        id: taskId,
        companyId: session.companyId,
        driverId,
        vehicleId,
        trailerId: resolvedTrailer,
        tripId,
        inspectionId: started.id,
        type: template.type,
        source: "manual",
        dueAt: dueAt!,
        status: "pending",
      },
    });
  }
  await notifyDriverById({
    companyId: session.companyId,
    driverId,
    type: "inspection_assigned",
    title: "Назначен осмотр транспорта",
    body: `${template.name}. Выполнить до ${dueAt!.toLocaleString("ru-RU")}`,
    link: `/driver/inspections?taskId=${existingTask?.id || taskId || started.id}`,
  }).catch(() => undefined);
  return getDetail(session.companyId, started.id);
}

export async function remindInspection(session: SessionUser, id: string) {
  if (!INSPECTION_ADMIN(session.role) && session.role !== "dispatcher") {
    throw new Error("Напоминание может отправить сотрудник компании");
  }
  const task = await prisma.inspectionTask.findFirst({
    where: {
      companyId: session.companyId,
      OR: [{ id }, { inspectionId: id }],
    },
    include: { inspection: { select: { id: true, title: true, number: true } } },
  });
  const inspection = task
    ? task.inspection
    : await prisma.driverInspection.findFirst({
        where: { id, companyId: session.companyId },
        select: { id: true, title: true, number: true, driverId: true },
      });
  const driverId =
    task?.driverId ||
    (inspection && "driverId" in inspection ? String((inspection as { driverId?: string | null }).driverId || "") : "");
  if (!driverId) throw new Error("У задания нет водителя");
  const link = `/driver/inspections?${task ? `taskId=${task.id}` : `id=${inspection?.id}`}`;
  await notifyDriverById({
    companyId: session.companyId,
    driverId,
    type: "inspection_remind",
    title: "Напоминание об осмотре",
    body: String(inspection?.title || inspectionTypeLabel(task?.type) || "Осмотр"),
    link,
  });
  return { ok: true };
}

export async function saveInspectionItems(
  session: SessionUser,
  id: string,
  body: Record<string, unknown>
) {
  const existing = await prisma.driverInspection.findFirst({
    where: { id, companyId: session.companyId },
    include: { items: true },
  });
  if (!existing) throw new Error("Осмотр не найден");
  if (existing.lifecycle === "cancelled") throw new Error("Осмотр аннулирован");
  const items = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
  for (const patch of items) {
    const item = existing.items.find((i) => i.id === patch.id);
    if (!item) continue;
    await prisma.driverInspectionItem.update({
      where: { id: item.id },
      data: {
        result: typeof patch.result === "string" ? patch.result : item.result,
        note: patch.note !== undefined ? String(patch.note || "").trim() || null : item.note,
        priority: patch.priority !== undefined ? (String(patch.priority || "") || null) : item.priority,
        tireId: patch.tireId !== undefined ? (patch.tireId ? String(patch.tireId) : null) : item.tireId,
        wheelPosition: patch.wheelPosition !== undefined ? (patch.wheelPosition ? String(patch.wheelPosition) : null) : item.wheelPosition,
        treadDepthMm: patch.treadDepthMm !== undefined ? asNumber(patch.treadDepthMm as number) : item.treadDepthMm,
        pressureBar: patch.pressureBar !== undefined ? asNumber(patch.pressureBar as number) : item.pressureBar,
        temperatureC: patch.temperatureC !== undefined ? asNumber(patch.temperatureC as number) : item.temperatureC,
        pressureManual: patch.pressureManual !== undefined ? Boolean(patch.pressureManual) : item.pressureManual,
        createProblem: patch.createProblem !== undefined ? Boolean(patch.createProblem) : item.createProblem,
      },
    });
  }
  if (body.odometerKm !== undefined) {
    await prisma.driverInspection.update({
      where: { id },
      data: {
        odometerKm: asNumber(body.odometerKm as number),
        odometerManual: body.odometerManual !== undefined ? Boolean(body.odometerManual) : existing.odometerManual,
        geoLat: body.geoLat !== undefined ? asNumber(body.geoLat as number) : existing.geoLat,
        geoLng: body.geoLng !== undefined ? asNumber(body.geoLng as number) : existing.geoLng,
        notes: body.notes !== undefined ? String(body.notes || "").trim() || null : existing.notes,
      },
    });
  }
  const fresh = await prisma.driverInspection.findFirst({ where: { id }, include: { items: true } });
  if (fresh) {
    const c = countsFromItems(fresh.items);
    await prisma.driverInspection.update({
      where: { id },
      data: {
        checkedCount: c.checked,
        totalCount: c.total,
        okCount: c.ok,
        remarksCount: c.remarks,
        criticalCount: c.critical,
        faultsCount: c.remarks + c.critical,
        skipsCount: c.skipped + c.pending,
      },
    });
  }
  return getDetail(session.companyId, id);
}

export async function completeInspection(session: SessionUser, id: string, body: Record<string, unknown>) {
  if (Array.isArray(body.items)) {
    await saveInspectionItems(session, id, body);
  }
  const existing = await prisma.driverInspection.findFirst({
    where: { id, companyId: session.companyId },
    include: { items: { include: { photos: true } }, vehicle: { select: vehicleLite } },
  });
  if (!existing) throw new Error("Осмотр не найден");
  if (existing.lifecycle === "cancelled") throw new Error("Осмотр аннулирован");
  if (existing.lifecycle === "completed") return getDetail(session.companyId, id);
  if (!body.confirmed) throw new Error("Нужно подтвердить, что осмотр выполнен лично");

  const settings = await prisma.inspectionSettings.findUnique({ where: { companyId: session.companyId } });
  const itemsMeta =
    existing.checklistJson && typeof existing.checklistJson === "object" && !Array.isArray(existing.checklistJson)
      ? ((existing.checklistJson as Record<string, unknown>).itemsMeta as Record<string, Record<string, unknown>> | undefined)
      : undefined;
  const pending = existing.items.filter((i) => {
    const meta = parseItemMeta(null, itemsMeta?.[i.code] as TemplateItemSeed | undefined);
    if (i.result === "skipped") return !meta.allowNA && meta.required !== false;
    if (i.result === "pending") return meta.required !== false;
    return false;
  });
  if (pending.length) throw new Error(`Не отмечены пункты: ${pending.map((p) => p.label).join(", ")}`);

  for (const item of existing.items) {
    if (item.result === "skipped") {
      const meta = parseItemMeta(null, itemsMeta?.[item.code] as TemplateItemSeed | undefined);
      if (!meta.allowNA) throw new Error(`Для пункта «${item.label}» ответ «Не применимо» не разрешён`);
      continue;
    }
    const meta = parseItemMeta(null, {
      ...(itemsMeta?.[item.code] as TemplateItemSeed | undefined),
      photoRequired: item.photoRequired,
      photoRequiredOnCritical: item.photoRequiredOnCritical,
      allowPhotoException: item.allowPhotoException,
    });
    const remark = item.result === "remark" || item.result === "critical";
    const needComment =
      meta.commentRule === "always" || (meta.commentRule === "on_remark" && remark);
    if (needComment && !String(item.note || "").trim()) {
      throw new Error(`Для пункта «${item.label}» нужен комментарий`);
    }
    const needPhoto =
      meta.photoRule === "always" ||
      (meta.photoRule === "on_remark" && remark) ||
      (item.result === "critical" && item.photoRequiredOnCritical && (settings?.photoRequiredOnCritical ?? true));
    if (needPhoto && item.photos.length === 0 && !item.allowPhotoException) {
      throw new Error(`Для пункта «${item.label}» нужна фотография`);
    }
  }

  const completedAt = asDate(body.completedAt as string) || new Date();
  const startedAt = existing.startedAt || existing.clientCreatedAt || existing.performedAt;
  const durationSec = Math.max(0, Math.round((completedAt.getTime() - startedAt.getTime()) / 1000));
  const c = countsFromItems(existing.items);
  const result = resultFromCounts(c, "completed");
  const performedAt = existing.clientCreatedAt || startedAt;

  const odometerKm = body.odometerKm !== undefined ? asNumber(body.odometerKm as number) : existing.odometerKm;
  const odometerManual = body.odometerManual !== undefined ? Boolean(body.odometerManual) : existing.odometerManual;
  await prisma.driverInspection.update({
    where: { id },
    data: {
      lifecycle: "completed",
      result,
      status: legacyStatus(result, c.critical),
      checkedCount: c.checked,
      totalCount: c.total,
      okCount: c.ok,
      remarksCount: c.remarks,
      criticalCount: c.critical,
      faultsCount: c.remarks + c.critical,
      skipsCount: c.skipped,
      completedAt,
      confirmedAt: new Date(),
      confirmationText: DRIVER_CONFIRMATION_TEXT,
      durationSec,
      performedAt,
      uploadedAt: new Date(),
      geoLat: body.geoLat !== undefined ? asNumber(body.geoLat as number) : existing.geoLat,
      geoLng: body.geoLng !== undefined ? asNumber(body.geoLng as number) : existing.geoLng,
      odometerKm,
      odometerManual,
      notes: body.notes !== undefined ? String(body.notes || "").trim() || null : existing.notes,
    },
  });

  if (existing.vehicleId && odometerKm != null) {
    await writeVehicleOdometer({
      vehicleId: existing.vehicleId,
      companyId: session.companyId,
      odometerKm,
      source: odometerManual ? "manual" : existing.vehicle?.odometerSource === "glonass" ? "glonass" : "inspection",
      at: performedAt,
    });
  }

  const createdProblems = await createProblemsFromCompletedInspection(session, id, Boolean(body.createRemarkProblems));
  await writeTireFactsFromInspection(session, id);

  await prisma.inspectionTask.updateMany({
    where: { inspectionId: id },
    data: { status: "completed", completedAt },
  });
  if (existing.tripId) {
    await prisma.inspectionTask.updateMany({
      where: {
        companyId: session.companyId,
        tripId: existing.tripId,
        type: existing.type,
        status: "pending",
      },
      data: { status: "completed", completedAt, inspectionId: id },
    });
  }

  await prisma.driverInspectionAudit.create({
    data: {
      inspectionId: id,
      actorUserId: session.id,
      actorName: session.fullName,
      action: "completed",
      newValue: result,
    },
  });

  const detail = await getDetail(session.companyId, id);
  return { ...detail, createdProblems };
}

async function createProblemsFromCompletedInspection(session: SessionUser, inspectionId: string, createRemarks: boolean) {
  const inspection = await prisma.driverInspection.findFirst({
    where: { id: inspectionId, companyId: session.companyId },
    include: { items: { include: { photos: true } } },
  });
  if (!inspection) return [];
  const settings = await prisma.inspectionSettings.findUnique({ where: { companyId: session.companyId } });
  const targets = inspection.items.filter((i) => i.result === "critical" || (createRemarks && i.result === "remark") || i.createProblem);
  const created: Array<{ id: string; number: string; title: string }> = [];
  for (const item of targets) {
    if (item.problemId) continue;
    const priority = item.result === "critical" ? "critical" : item.priority || "medium";
    const result = await createFleetProblem(session, {
      vehicleId: item.appliesTo === "trailer" ? inspection.trailerId : inspection.vehicleId,
      trailerId: inspection.trailerId,
      driverId: inspection.driverId,
      tripId: inspection.tripId,
      category: item.category,
      priority,
      title: item.label,
      description: item.note || inspection.notes,
      discoveredAt: inspection.performedAt,
      discoveredByName: inspection.performedByName || session.fullName,
      odometerKm: inspection.odometerKm,
      source: sourceFromInspectionType(inspection.type),
      sourceInspectionId: inspection.id,
      tireId: item.tireId,
      operationBan: item.result === "critical",
    });
    await prisma.driverInspectionItem.update({
      where: { id: item.id },
      data: { problemId: result.problem.id },
    });
    for (const photo of item.photos) {
      try {
        const dest = `fleet-problems/${result.problem.id}/${randomUUID()}${path.extname(photo.filePath)}`;
        const root = path.resolve(UPLOAD_DIR);
        await mkdir(path.join(root, "fleet-problems", result.problem.id), { recursive: true });
        await copyFile(path.join(root, photo.filePath), path.join(root, dest));
        await prisma.fleetProblemFile.create({
          data: {
            problemId: result.problem.id,
            fileName: photo.fileName,
            filePath: dest,
            mimeType: photo.mimeType,
            sizeBytes: photo.sizeBytes,
            kind: "photo",
            authorUserId: session.id,
            authorName: session.fullName,
          },
        });
      } catch {
        /* файл мог не сохраниться локально */
      }
    }
    created.push({ id: result.problem.id, number: result.problem.number, title: result.problem.title });
    if (item.result === "critical" && (settings?.notifyOnCritical ?? true)) {
      await notifyCompany({
        companyId: session.companyId,
        type: "inspection_critical",
        title: `Критическая неисправность ${result.problem.number}`,
        body: `${item.label}. ТС ограничено в эксплуатации.`,
        link: `/carrier/fleet/maintenance?id=${result.problem.id}`,
      });
    } else if (item.result === "remark" && settings?.notifyOnRemark) {
      await notifyCompany({
        companyId: session.companyId,
        type: "inspection_remark",
        title: `Замечание по осмотру: ${item.label}`,
        body: item.note || inspection.title,
        link: `/carrier/fleet/driver-inspections?id=${inspection.id}`,
      });
    }
  }
  await prisma.driverInspection.update({
    where: { id: inspectionId },
    data: { problemsCount: created.length, status: created.some((p) => p) && inspection.result === "critical" ? "problem_open" : inspection.status },
  });
  return created;
}

async function writeTireFactsFromInspection(session: SessionUser, inspectionId: string) {
  const inspection = await prisma.driverInspection.findFirst({
    where: { id: inspectionId, companyId: session.companyId },
    include: { items: true },
  });
  if (!inspection) return;
  for (const item of inspection.items) {
    if (!item.tireId) continue;
    if (item.treadDepthMm == null && item.pressureBar == null) continue;
    const already = await prisma.tireEvent.findFirst({
      where: { inspectionId: inspection.id, tireId: item.tireId, type: { in: ["measured", "inspection_remark"] } },
    });
    if (!already) {
      await prisma.tireEvent.create({
        data: {
          companyId: session.companyId,
          tireId: item.tireId,
          type: item.treadDepthMm != null ? "measured" : "inspection_remark",
          inspectionId: inspection.id,
          problemId: item.problemId,
          vehicleId: inspection.vehicleId,
          positionCode: item.wheelPosition,
          treadMm: item.treadDepthMm,
          pressureBar: item.pressureBar,
          temperatureC: item.temperatureC,
          comment: item.note || item.label,
          actorUserId: session.id,
          actorName: session.fullName,
          occurredAt: inspection.performedAt,
        },
      });
    }
    if (item.treadDepthMm != null) {
      const measured = await prisma.tireMeasurement.findFirst({
        where: { tireId: item.tireId, comment: "Замер из осмотра водителя", measuredAt: inspection.performedAt },
      });
      if (!measured) {
        await prisma.tireMeasurement.create({
          data: {
            tireId: item.tireId,
            averageMm: item.treadDepthMm,
            minMm: item.treadDepthMm,
            pressureBar: item.pressureBar,
            temperatureC: item.temperatureC,
            actorUserId: session.id,
            actorName: session.fullName,
            comment: "Замер из осмотра водителя",
            measuredAt: inspection.performedAt,
          },
        });
      }
      await prisma.tire.update({
        where: { id: item.tireId },
        data: {
          currentTreadMm: item.treadDepthMm,
          pressureBar: item.pressureBar ?? undefined,
          temperatureC: item.temperatureC ?? undefined,
        },
      });
    }
  }
}

export async function cancelInspection(session: SessionUser, id: string, reason: string) {
  if (!INSPECTION_ADMIN(session.role)) throw new Error("Аннулировать осмотр может только администратор компании");
  const existing = await prisma.driverInspection.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Осмотр не найден");
  const text = reason.trim();
  if (!text) throw new Error("Укажите причину аннулирования");
  await prisma.driverInspection.update({
    where: { id },
    data: {
      lifecycle: "cancelled",
      cancelledAt: new Date(),
      cancelledByUserId: session.id,
      cancelReason: text,
    },
  });
  await prisma.inspectionTask.updateMany({
    where: { inspectionId: id, companyId: session.companyId, status: { not: "cancelled" } },
    data: { status: "cancelled" },
  });
  await prisma.driverInspectionAudit.create({
    data: {
      inspectionId: id,
      actorUserId: session.id,
      actorName: session.fullName,
      action: "cancelled",
      reason: text,
    },
  });
  return getDetail(session.companyId, id);
}

function INSPECTION_ADMIN(role: UserRole) {
  return role === "carrier_owner" || role === "admin";
}

export async function amendInspectionItem(
  session: SessionUser,
  id: string,
  itemId: string,
  body: Record<string, unknown>
) {
  if (!INSPECTION_ADMIN(session.role)) throw new Error("Исправлять завершённый осмотр может только администратор");
  const reason = String(body.reason || "").trim();
  if (!reason) throw new Error("Укажите причину исправления");
  const existing = await prisma.driverInspection.findFirst({
    where: { id, companyId: session.companyId },
    include: { items: true },
  });
  if (!existing) throw new Error("Осмотр не найден");
  const item = existing.items.find((i) => i.id === itemId);
  if (!item) throw new Error("Пункт не найден");
  const nextResult = typeof body.result === "string" ? body.result : item.result;
  const nextNote = body.note !== undefined ? String(body.note || "").trim() || null : item.note;
  await prisma.driverInspectionItem.update({
    where: { id: itemId },
    data: { result: nextResult, note: nextNote },
  });
  await prisma.driverInspectionAudit.create({
    data: {
      inspectionId: id,
      actorUserId: session.id,
      actorName: session.fullName,
      action: "amended",
      field: item.code,
      oldValue: `${item.result}${item.note ? `: ${item.note}` : ""}`,
      newValue: `${nextResult}${nextNote ? `: ${nextNote}` : ""}`,
      reason,
    },
  });
  const fresh = await prisma.driverInspection.findFirst({ where: { id }, include: { items: true } });
  if (fresh) {
    const c = countsFromItems(fresh.items);
    const result = resultFromCounts(c, fresh.lifecycle);
    await prisma.driverInspection.update({
      where: { id },
      data: {
        result,
        status: legacyStatus(result, c.critical),
        checkedCount: c.checked,
        okCount: c.ok,
        remarksCount: c.remarks,
        criticalCount: c.critical,
        faultsCount: c.remarks + c.critical,
      },
    });
  }
  return getDetail(session.companyId, id);
}

export async function compareWithPrevious(session: SessionUser, id: string) {
  const current = await prisma.driverInspection.findFirst({
    where: { id, companyId: session.companyId },
    include: { items: true, vehicle: { select: { truckNumber: true, displayName: true } } },
  });
  if (!current) throw new Error("Осмотр не найден");
  const prev = await prisma.driverInspection.findFirst({
    where: {
      companyId: session.companyId,
      vehicleId: current.vehicleId,
      lifecycle: "completed",
      performedAt: { lt: current.performedAt },
      id: { not: current.id },
    },
    include: { items: true },
    orderBy: { performedAt: "desc" },
  });
  if (!prev) return { current: await getDetail(session.companyId, id), previous: null, diffs: [] };
  const diffs = current.items
    .map((item) => {
      const before = prev.items.find((p) => p.code === item.code);
      if (!before) return { code: item.code, label: item.label, from: "—", to: item.result, kind: "new" as const };
      if (before.result === item.result && (before.note || "") === (item.note || "")) return null;
      const kind =
        before.result === "ok" && (item.result === "remark" || item.result === "critical")
          ? ("new_remark" as const)
          : ("changed" as const);
      return { code: item.code, label: item.label, from: before.result, to: item.result, kind, fromNote: before.note, toNote: item.note };
    })
    .filter(Boolean);
  return {
    current: await getDetail(session.companyId, id),
    previous: { id: prev.id, performedAt: prev.performedAt.toISOString(), result: prev.result },
    diffs,
  };
}

export async function getInspection(session: SessionUser, id: string) {
  return getDetail(session.companyId, id);
}

export async function matchingWarehouseTires(session: SessionUser, inspectionId: string, itemId: string) {
  const item = await prisma.driverInspectionItem.findFirst({
    where: { id: itemId, inspection: { id: inspectionId, companyId: session.companyId } },
  });
  if (!item?.tireId) {
    return prisma.tire.findMany({
      where: { companyId: session.companyId, status: { in: ["warehouse", "reserve"] } },
      select: { id: true, number: true, size: true, model: true, manufacturer: true, status: true, warehouse: true },
      take: 12,
    });
  }
  const tire = await prisma.tire.findFirst({ where: { id: item.tireId, companyId: session.companyId } });
  return prisma.tire.findMany({
    where: {
      companyId: session.companyId,
      status: { in: ["warehouse", "reserve"] },
      ...(tire?.size ? { size: tire.size } : {}),
    },
    select: { id: true, number: true, size: true, model: true, manufacturer: true, status: true, warehouse: true },
    take: 12,
  });
}

export async function createServiceTaskFromInspection(session: SessionUser, id: string, body: Record<string, unknown>) {
  const inspection = await prisma.driverInspection.findFirst({
    where: { id, companyId: session.companyId },
    select: { vehicleId: true, title: true, odometerKm: true },
  });
  if (!inspection?.vehicleId) throw new Error("У осмотра нет ТС");
  const created = await createReminders(session, {
    vehicleId: inspection.vehicleId,
    taskName: String(body.taskName || `По осмотру: ${inspection.title}`),
    taskType: "repair",
    intervalKm: body.intervalKm || 10000,
    lastDoneOdometer: inspection.odometerKm,
  });
  await prisma.driverInspectionAudit.create({
    data: {
      inspectionId: id,
      actorUserId: session.id,
      actorName: session.fullName,
      action: "service_task_created",
      newValue: String(body.taskName || inspection.title),
    },
  });
  return created;
}

function mapTemplateItemCreate(item: Record<string, unknown>, idx: number) {
  const label = String(item.label || "").trim();
  if (!label) throw new Error("У каждого пункта должна быть формулировка");
  const answerType = item.answerType === "number" || item.answerType === "text" ? item.answerType : "state";
  const photoRule =
    item.photoRule === "always" || item.photoRule === "on_remark" || item.photoRule === "optional"
      ? item.photoRule
      : item.photoRequired
        ? "always"
        : "optional";
  const commentRule =
    item.commentRule === "always" || item.commentRule === "on_remark" || item.commentRule === "optional"
      ? item.commentRule
      : "optional";
  const meta = {
    hint: String(item.hint || ""),
    answerType,
    required: item.required !== false,
    allowNA: Boolean(item.allowNA),
    criticalOnRemark: answerType === "state" && item.criticalOnRemark !== false,
    photoRule,
    commentRule,
    unit: String(item.unit || ""),
    wheel: item.wheelPositionHint ? String(item.wheelPositionHint) : null,
  };
  return {
    groupKey: String(item.groupKey || "tractor"),
    groupLabel: String(item.groupLabel || "Тягач"),
    code: String(item.code || `item_${idx + 1}`),
    label,
    sortOrder: idx,
    appliesTo: String(item.appliesTo || "both"),
    category: String(item.category || "other"),
    isTireRelated: Boolean(item.isTireRelated),
    photoRequired: photoRule === "always",
    photoRequiredOnCritical: photoRule !== "optional",
    allowPhotoException: Boolean(item.allowNA),
    wheelPositionHint: serializeItemMeta(meta as TemplateItemMeta, meta.wheel),
  };
}

function templateFingerprint(name: string, type: string, vehicleKind: string, isActive: boolean, items: ReturnType<typeof mapTemplateItemCreate>[]) {
  return JSON.stringify({
    name,
    type,
    vehicleKind,
    isActive,
    items: items.map((i) => ({
      code: i.code,
      label: i.label,
      groupKey: i.groupKey,
      appliesTo: i.appliesTo,
      category: i.category,
      photoRequired: i.photoRequired,
      photoRequiredOnCritical: i.photoRequiredOnCritical,
      allowPhotoException: i.allowPhotoException,
      wheelPositionHint: i.wheelPositionHint,
    })),
  });
}

export async function saveTemplate(session: SessionUser, body: Record<string, unknown>, id?: string) {
  if (!INSPECTION_ADMIN(session.role)) throw new Error("Шаблоны меняет администратор компании");
  const name = String(body.name || "").trim();
  if (!name) throw new Error("Укажите название шаблона");
  const rawItems = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
  if (!rawItems.length) throw new Error("Добавьте хотя бы один пункт чек-листа");
  const items = rawItems.map((item, idx) => mapTemplateItemCreate(item, idx));
  const type = String(body.type || "custom");
  const vehicleKind = String(body.vehicleKind || "any");
  const isActive = body.isActive !== false;
  if (id) {
    const existing = await prisma.inspectionTemplate.findFirst({
      where: { id, companyId: session.companyId },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    });
    if (!existing) throw new Error("Шаблон не найден");
    if (existing.isSystem) throw new Error("Системный шаблон нельзя изменить. Создайте копию.");
    if (body.expectedVersion != null && Number(body.expectedVersion) !== existing.version) {
      throw new InspectionVersionConflict();
    }
    if (!isActive) {
      const extras = await getOrgExtras(session.companyId);
      if ([extras.preTripTemplateId, extras.postTripTemplateId, extras.dailyTemplateId].includes(id)) {
        throw new Error("Нельзя отключить шаблон, выбранный в обязательных правилах. Сначала выберите другой.");
      }
    }
    const prev = templateFingerprint(
      existing.name,
      existing.type,
      existing.vehicleKind,
      existing.isActive,
      existing.items.map((item, idx) =>
        mapTemplateItemCreate(
          {
            ...item,
            ...expandTemplateItem(item),
          },
          idx
        )
      )
    );
    const next = templateFingerprint(name, type, vehicleKind, isActive, items);
    if (prev === next) {
      return existing;
    }
    await prisma.inspectionTemplateItem.deleteMany({ where: { templateId: id } });
    await prisma.inspectionTemplate.update({
      where: { id },
      data: {
        name,
        type,
        vehicleKind,
        isActive,
        version: existing.version + 1,
        items: { create: items },
      },
    });
    return prisma.inspectionTemplate.findFirst({ where: { id }, include: { items: { orderBy: { sortOrder: "asc" } } } });
  }
  return prisma.inspectionTemplate.create({
    data: {
      companyId: session.companyId,
      name,
      type,
      vehicleKind,
      isActive,
      isSystem: false,
      items: { create: items },
    },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });
}

export async function copyTemplate(session: SessionUser, sourceId: string) {
  if (!INSPECTION_ADMIN(session.role)) throw new Error("Шаблоны меняет администратор компании");
  const source = await prisma.inspectionTemplate.findFirst({
    where: { id: sourceId, companyId: session.companyId },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });
  if (!source) throw new Error("Шаблон не найден");
  return prisma.inspectionTemplate.create({
    data: {
      companyId: session.companyId,
      name: `${source.name} (копия)`,
      type: source.type,
      vehicleKind: source.vehicleKind,
      isActive: true,
      isSystem: false,
      version: 1,
      items: {
        create: source.items.map((item, idx) => mapTemplateItemCreate({ ...item, ...expandTemplateItem(item) }, idx)),
      },
    },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });
}

export async function saveSettings(session: SessionUser, body: Record<string, unknown>) {
  if (!INSPECTION_ADMIN(session.role)) throw new Error("Настройки меняет администратор компании");
  const notifyOnRemark = body.notifyOnRemark !== undefined ? Boolean(body.notifyOnRemark) : undefined;
  const notifyOnCritical = body.notifyOnCritical !== undefined ? Boolean(body.notifyOnCritical) : undefined;
  const recipientIds = Array.isArray(body.notifyRecipientUserIds)
    ? [...new Set(body.notifyRecipientUserIds.map(String).filter(Boolean))]
    : undefined;
  const nextNotifyRemark = notifyOnRemark;
  const nextNotifyCritical = notifyOnCritical;
  const extras = await getOrgExtras(session.companyId);
  const recipients = recipientIds ?? extras.notifyRecipientUserIds;
  const settingsNow = await prisma.inspectionSettings.findUnique({ where: { companyId: session.companyId } });
  const remarkOn = nextNotifyRemark ?? settingsNow?.notifyOnRemark ?? false;
  const criticalOn = nextNotifyCritical ?? settingsNow?.notifyOnCritical ?? true;
  if ((remarkOn || criticalOn) && recipients.length === 0) {
    throw new InspectionFieldError("Укажите получателей уведомлений", {
      notifyRecipientUserIds: "При включённых уведомлениях нужен хотя бы один сотрудник",
    });
  }
  if (recipients.length) {
    const staff = await prisma.user.findMany({
      where: { id: { in: recipients }, companyId: session.companyId, status: "active" },
      select: { id: true },
    });
    if (staff.length !== recipients.length) {
      throw new InspectionFieldError("Получатель недоступен", { notifyRecipientUserIds: "Можно выбрать только сотрудников своей организации" });
    }
  }
  const hours = asNumber(body.postTripDeadlineHours as number);
  if (body.requirePostTrip && hours != null && hours <= 0) {
    throw new InspectionFieldError("Укажите интервал после рейса", { postTripDeadlineHours: "Нужно положительное число часов" });
  }
  const saved = await prisma.inspectionSettings.upsert({
    where: { companyId: session.companyId },
    update: {
      requirePreTrip: body.requirePreTrip !== undefined ? Boolean(body.requirePreTrip) : undefined,
      requirePostTrip: body.requirePostTrip !== undefined ? Boolean(body.requirePostTrip) : undefined,
      notifyOnRemark: remarkOn,
      notifyOnCritical: criticalOn,
      photoRequiredOnCritical: body.photoRequiredOnCritical !== undefined ? Boolean(body.photoRequiredOnCritical) : undefined,
    },
    create: { companyId: session.companyId },
  });
  const nextExtras: OrgInspectionExtras = {
    notifyRecipientUserIds: recipients,
    preTripTemplateId: body.preTripTemplateId ? String(body.preTripTemplateId) : extras.preTripTemplateId,
    postTripTemplateId: body.postTripTemplateId ? String(body.postTripTemplateId) : extras.postTripTemplateId,
    dailyTemplateId: body.dailyTemplateId ? String(body.dailyTemplateId) : extras.dailyTemplateId,
    postTripDeadlineHours: hours && hours > 0 ? hours : extras.postTripDeadlineHours,
  };
  await saveOrgExtras(session.companyId, nextExtras);
  return { ...saved, ...nextExtras };
}

export async function saveSchedule(session: SessionUser, body: Record<string, unknown>, id?: string) {
  if (!INSPECTION_ADMIN(session.role)) throw new Error("Расписание меняет администратор компании");
  const data = {
    templateId: body.templateId ? String(body.templateId) : null,
    vehicleId: body.vehicleId ? String(body.vehicleId) : null,
    vehicleKind: body.vehicleKind ? String(body.vehicleKind) : null,
    type: String(body.type || "daily"),
    intervalDays: asNumber(body.intervalDays as number),
    intervalKm: asNumber(body.intervalKm as number),
    enabled: body.enabled !== false,
  };
  if (id) {
    return prisma.inspectionSchedule.update({ where: { id }, data });
  }
  return prisma.inspectionSchedule.create({ data: { companyId: session.companyId, ...data } });
}

export async function ensureTripInspectionTasks(opts: {
  companyId: string;
  tripId: string;
  vehicleId?: string | null;
  driverId?: string | null;
  trailerId?: string | null;
  plannedDepartureAt?: Date | null;
}) {
  const settings = await prisma.inspectionSettings.findUnique({ where: { companyId: opts.companyId } });
  const trailerId =
    opts.trailerId ||
    (opts.vehicleId
      ? (await prisma.vehicle.findFirst({ where: { id: opts.vehicleId }, select: { assignedTrailerId: true } }))?.assignedTrailerId
      : null);
  if (settings?.requirePreTrip !== false) {
    if (!opts.vehicleId || !opts.driverId || !opts.plannedDepartureAt) return;
    const existing = await prisma.inspectionTask.findFirst({
      where: { tripId: opts.tripId, type: "pre_trip", status: { not: "cancelled" } },
    });
    const existingInspection = await prisma.driverInspection.findFirst({
      where: { tripId: opts.tripId, type: "pre_trip", lifecycle: { not: "cancelled" } },
      select: { id: true },
    });
    if (!existing && !existingInspection) {
      const draft = await createDraftInspection({
        companyId: opts.companyId,
        type: "pre_trip",
        vehicleId: opts.vehicleId,
        trailerId,
        driverId: opts.driverId,
        tripId: opts.tripId,
        dueAt: opts.plannedDepartureAt,
      });
      await prisma.inspectionTask.create({
        data: {
          companyId: opts.companyId,
          tripId: opts.tripId,
          vehicleId: opts.vehicleId,
          trailerId,
          driverId: opts.driverId,
          type: "pre_trip",
          source: "trip_pre",
          dueAt: opts.plannedDepartureAt,
          inspectionId: draft.id,
        },
      });
    }
  }
}

export async function onTripStatusChanged(opts: {
  companyId: string;
  tripId: string;
  status: string;
  vehicleId?: string | null;
  driverId?: string | null;
}) {
  const started = ["en_route", "at_pickup", "loaded", "at_dropoff", "unloaded", "returned", "awaiting_documents", "completed"].includes(
    opts.status
  );
  if (started) {
    const pending = await prisma.inspectionTask.findMany({
      where: { tripId: opts.tripId, type: "pre_trip", status: "pending" },
    });
    for (const task of pending) {
      const done = await prisma.driverInspection.findFirst({
        where: { tripId: opts.tripId, type: "pre_trip", lifecycle: "completed" },
      });
      if (done) {
        await prisma.inspectionTask.update({
          where: { id: task.id },
          data: { status: "completed", completedAt: done.completedAt, inspectionId: done.id },
        });
      } else {
        let inspectionId = task.inspectionId;
        if (inspectionId) {
          await prisma.driverInspection.update({
            where: { id: inspectionId },
            data: {
              lifecycle: "missed",
              result: "missed",
              status: "action_required",
              title: "Осмотр не пройден",
              notes: "Обязательный предрейсовый осмотр не пройден, рейс уже начат",
              performedAt: new Date(),
            },
          });
        } else {
          const missed = await createDraftInspection({
            companyId: opts.companyId,
            type: "pre_trip",
            vehicleId: opts.vehicleId || task.vehicleId,
            trailerId: task.trailerId,
            driverId: opts.driverId || task.driverId,
            tripId: opts.tripId,
            dueAt: new Date(),
            title: "Осмотр не пройден",
            lifecycle: "missed",
            result: "missed",
            status: "action_required",
            notes: "Обязательный предрейсовый осмотр не пройден, рейс уже начат",
          });
          inspectionId = missed.id;
        }
        await prisma.inspectionTask.update({
          where: { id: task.id },
          data: { status: "missed", missedAt: new Date(), inspectionId },
        });
        await notifyCompany({
          companyId: opts.companyId,
          type: "inspection_missed",
          title: "Осмотр не пройден",
          body: "Предрейсовый осмотр не выполнен, но рейс начат",
          link: `/carrier/fleet/driver-inspections?result=missed`,
        });
      }
    }
  }
  if (opts.status === "completed") {
    const settings = await prisma.inspectionSettings.findUnique({ where: { companyId: opts.companyId } });
    if (settings?.requirePostTrip !== false && opts.vehicleId && opts.driverId) {
      const existing = await prisma.inspectionTask.findFirst({
        where: { tripId: opts.tripId, type: "post_trip", status: { not: "cancelled" } },
      });
      const existingInspection = await prisma.driverInspection.findFirst({
        where: { tripId: opts.tripId, type: "post_trip", lifecycle: { not: "cancelled" } },
        select: { id: true },
      });
      if (!existing && !existingInspection) {
        const extras = await getOrgExtras(opts.companyId);
        const dueAt = new Date(Date.now() + extras.postTripDeadlineHours * 3600 * 1000);
        const draft = await createDraftInspection({
          companyId: opts.companyId,
          type: "post_trip",
          vehicleId: opts.vehicleId,
          driverId: opts.driverId,
          tripId: opts.tripId,
          dueAt,
        });
        await prisma.inspectionTask.create({
          data: {
            companyId: opts.companyId,
            tripId: opts.tripId,
            vehicleId: opts.vehicleId,
            driverId: opts.driverId,
            type: "post_trip",
            source: "trip_post",
            dueAt,
            inspectionId: draft.id,
          },
        });
      }
    }
  }
}

export async function generatePeriodicTasks(companyId: string) {
  const schedules = await prisma.inspectionSchedule.findMany({
    where: { companyId, enabled: true },
  });
  if (!schedules.length) return;
  const stale = schedules.some(
    (s) => !s.lastGeneratedAt || Date.now() - s.lastGeneratedAt.getTime() > 10 * 60 * 1000
  );
  if (!stale) return;
  await prisma.inspectionTask.deleteMany({
    where: {
      companyId,
      status: "pending",
      source: "periodic",
      inspectionId: null,
      vehicle: {
        vehicleKind: { not: "trailer" },
        OR: [{ driverId: null }, { fleetStatus: { not: "active" } }],
      },
    },
  });
  const now = new Date();
  const tz = INSPECTION_DEFAULT_TZ;
  const today = zonedDayBounds(ymdInTimeZone(now, tz), tz);
  for (const schedule of schedules) {
    const vehicles = schedule.vehicleId
      ? await prisma.vehicle.findMany({ where: { id: schedule.vehicleId, companyId } })
      : await prisma.vehicle.findMany({
          where: {
            companyId,
            fleetStatus: "active",
            vehicleKind: schedule.vehicleKind === "trailer" ? "trailer" : "truck",
            ...(schedule.vehicleKind === "trailer" ? {} : { driverId: { not: null } }),
          },
        });
    for (const vehicle of vehicles) {
      const last = await prisma.driverInspection.findFirst({
        where: { companyId, vehicleId: vehicle.id, type: schedule.type, lifecycle: "completed" },
        orderBy: { performedAt: "desc" },
      });
      let due = false;
      if (schedule.intervalDays) {
        const next = last ? new Date(last.performedAt.getTime() + schedule.intervalDays * 86400000) : now;
        due = next <= now;
      }
      if (schedule.intervalKm && vehicle.odometerKm != null && last?.odometerKm != null) {
        if (vehicle.odometerKm - last.odometerKm >= schedule.intervalKm) due = true;
      }
      if (!last) due = true;
      if (!due) continue;
      const taskType = schedule.type === "daily" ? "daily" : schedule.type === "periodic" ? "periodic" : schedule.type;
      const existingOpen = await prisma.inspectionTask.findFirst({
        where: {
          companyId,
          vehicleId: vehicle.id,
          type: taskType,
          status: { notIn: ["cancelled", "completed"] },
        },
      });
      if (existingOpen) continue;
      const existingToday = await prisma.inspectionTask.findFirst({
        where: {
          companyId,
          vehicleId: vehicle.id,
          type: taskType,
          dueAt: { gte: today.start, lte: today.end },
          status: { not: "cancelled" },
        },
      });
      if (existingToday) continue;
      const doneToday = await prisma.driverInspection.findFirst({
        where: {
          companyId,
          vehicleId: vehicle.id,
          type: taskType,
          lifecycle: "completed",
          OR: [{ completedAt: { gte: today.start, lte: today.end } }, { performedAt: { gte: today.start, lte: today.end } }],
        },
        select: { id: true },
      });
      if (doneToday) continue;
      const draft = await createDraftInspection({
        companyId,
        type: taskType,
        vehicleId: vehicle.id,
        driverId: vehicle.driverId,
        dueAt: today.end,
      });
      await prisma.inspectionTask.create({
        data: {
          companyId,
          vehicleId: vehicle.id,
          driverId: vehicle.driverId,
          scheduleId: schedule.id,
          type: taskType,
          source: "periodic",
          dueAt: today.end,
          dueOdometerKm: schedule.intervalKm && vehicle.odometerKm != null ? vehicle.odometerKm + (last ? 0 : 0) : null,
          inspectionId: draft.id,
        },
      });
    }
    await prisma.inspectionSchedule.update({ where: { id: schedule.id }, data: { lastGeneratedAt: now } });
  }
  await backfillTaskDrafts(companyId);
}

export async function driverPendingTasks(session: SessionUser) {
  const driver = await resolveSessionDriver(session);
  if (!driver) return [];
  await generatePeriodicTasks(session.companyId);
  return prisma.inspectionTask.findMany({
    where: { companyId: session.companyId, driverId: driver.id, status: { in: ["pending", "missed"] } },
    include: {
      vehicle: { select: { id: true, truckNumber: true, displayName: true, odometerKm: true, assignedTrailerId: true } },
      trailer: { select: { id: true, truckNumber: true, displayName: true } },
      trip: { select: { id: true, startCity: true, endCity: true, order: { select: { orderNumber: true } } } },
    },
    orderBy: { dueAt: "asc" },
  });
}

export { serializeDetail, serializeList };
