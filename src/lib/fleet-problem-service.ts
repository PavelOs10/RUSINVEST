import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { decimalToNumber } from "@/lib/utils";
import {
  BAN_ACTIVE_STATUSES,
  FLEET_PROBLEM_CATEGORIES,
  FLEET_PROBLEM_PRIORITIES,
  FLEET_PROBLEM_SOURCES,
  FLEET_PROBLEM_STATUSES,
  FLEET_REPAIR_CLASSES,
  OPERATION_PERMISSIONS,
  SLA_PAUSE_REASONS,
  ACTIVE_PROBLEM_STATUSES,
  inspectionItemToCategory,
  isFleetProblemOverdue,
  sourceFromInspectionTitle,
  type FleetProblemCategory,
  type FleetProblemPriority,
  type FleetProblemSource,
} from "@/lib/fleet-problem-options";
import { applyStockMovement, pickWarehouseForPart } from "@/lib/warehouse-service";
import {
  loadFleetHealthSettings,
  problemTiming,
  reactionSlaMinutes as reactionSlaFromPriority,
  repairSlaMinutes as repairSlaFromClass,
  reactionSlaOutcome,
  repairSlaOutcome,
  slaRemainingMinutes,
  hasOpenSlaPause,
} from "@/lib/fleet-health";

export const PROBLEM_WRITE_ROLES = ["carrier_owner", "admin", "driver_light"] as const;
export const PROBLEM_READ_ROLES = ["carrier_owner", "admin", "dispatcher", "driver_light"] as const;

const vehicleSelect = {
  id: true,
  truckNumber: true,
  displayName: true,
  makeModel: true,
  odometerKm: true,
  defaultProblemResponsibleUserId: true,
  defaultProblemResponsibleName: true,
  assignedTrailerId: true,
  driverId: true,
  driver: { select: { id: true, fullName: true } },
} as const;

export const problemInclude = {
  vehicle: { select: { id: true, truckNumber: true, displayName: true, makeModel: true, odometerKm: true } },
  tire: { select: { id: true, number: true, model: true, manufacturer: true, positionCode: true } },
  trailer: { select: { id: true, truckNumber: true, displayName: true } },
  driver: { select: { id: true, fullName: true } },
  trip: { select: { id: true, startCity: true, endCity: true, status: true } },
  workOrder: { select: { id: true, orderNumber: true, cost: true, status: true } },
  events: { orderBy: { createdAt: "desc" as const }, take: 80 },
  comments: { orderBy: { createdAt: "asc" as const } },
  files: { orderBy: { createdAt: "asc" as const } },
  slaPauses: { orderBy: { startedAt: "asc" as const } },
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
          warehouse: true,
          minQuantity: true,
        },
      },
      warehouse: { select: { id: true, name: true } },
    },
  },
  expenses: true,
} satisfies Prisma.FleetProblemInclude;

type ProblemRecord = Prisma.FleetProblemGetPayload<{ include: typeof problemInclude }>;

export type CreateProblemInput = {
  vehicleId?: string | null;
  trailerId?: string | null;
  driverId?: string | null;
  tripId?: string | null;
  category?: string;
  priority?: string;
  title: string;
  description?: string | null;
  discoveredAt?: string | Date | null;
  discoveredByName?: string | null;
  odometerKm?: number | string | null;
  dueDate?: string | Date | null;
  responsibleUserId?: string | null;
  responsibleName?: string | null;
  executorType?: string | null;
  executorName?: string | null;
  source?: string;
  sourceInspectionId?: string | null;
  sourceReminderId?: string | null;
  tireId?: string | null;
  accidentId?: string | null;
  operationBan?: boolean;
  operationPermission?: string | null;
  repairClass?: string | null;
  expectedReturnAt?: string | Date | null;
  plannedRepairAt?: string | Date | null;
  comment?: string | null;
};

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
  return n == null ? null : new Prisma.Decimal(n);
}

function syncOperation(ban?: boolean | null, permission?: string | null) {
  let operationPermission =
    permission && OPERATION_PERMISSIONS.some((p) => p.value === permission) ? permission : "allowed";
  let operationBan = ban;
  if (operationPermission === "banned") operationBan = true;
  else if (operationBan === true) operationPermission = "banned";
  if (operationBan === false && operationPermission === "banned") operationPermission = "allowed";
  return { operationBan: Boolean(operationBan), operationPermission };
}

function asLite(item: {
  status: string;
  priority: string;
  operationBan: boolean;
  operationPermission: string;
  discoveredAt: Date;
  acceptedAt: Date | null;
  resolvedAt: Date | null;
  repairStartedAt: Date | null;
  reactionSlaMinutes: number | null;
  repairSlaMinutes: number | null;
  slaPauses: Array<{ startedAt: Date; endedAt: Date | null }>;
}) {
  return item;
}

export function serializeProblem(item: ProblemRecord) {
  const overdue = isFleetProblemOverdue({ status: item.status, dueDate: item.dueDate });
  const lite = asLite(item);
  const timing = problemTiming(lite);
  return {
    ...item,
    overdue,
    slaPaused: hasOpenSlaPause(item.slaPauses),
    timing,
    slaRemainingMinutes: slaRemainingMinutes(lite),
    reactionSlaMetComputed: reactionSlaOutcome(lite),
    repairSlaMetComputed: repairSlaOutcome(lite),
    laborCost: item.laborCost != null ? decimalToNumber(item.laborCost) : null,
    partsCost: item.partsCost != null ? decimalToNumber(item.partsCost) : null,
    totalCost: item.totalCost != null ? decimalToNumber(item.totalCost) : null,
    workOrder: item.workOrder
      ? { ...item.workOrder, cost: item.workOrder.cost != null ? decimalToNumber(item.workOrder.cost) : null }
      : null,
    parts: item.parts.map((p) => ({
      ...p,
      sparePart: {
        ...p.sparePart,
        price: p.sparePart.price != null ? decimalToNumber(p.sparePart.price) : null,
        available: Math.max(0, (p.sparePart.quantity || 0) - (p.sparePart.reservedQuantity || 0)),
      },
    })),
    expenses: item.expenses.map((e) => ({ ...e, amount: decimalToNumber(e.amount) })),
    events: [...item.events].reverse(),
  };
}

async function endOpenPauses(tx: Prisma.TransactionClient, problemId: string, reasons?: string[]) {
  await tx.fleetProblemSlaPause.updateMany({
    where: {
      problemId,
      endedAt: null,
      ...(reasons?.length ? { reason: { in: reasons } } : {}),
    },
    data: { endedAt: new Date() },
  });
}

export async function nextProblemNumber(tx: Prisma.TransactionClient, companyId: string) {
  const company = await tx.company.update({
    where: { id: companyId },
    data: { problemSeq: { increment: 1 } },
    select: { problemSeq: true },
  });
  return `PR-${String(company.problemSeq).padStart(5, "0")}`;
}

export async function resolveDefaultResponsible(companyId: string, vehicleId?: string | null) {
  if (vehicleId) {
    const v = await prisma.vehicle.findFirst({
      where: { id: vehicleId, companyId },
      select: { defaultProblemResponsibleUserId: true, defaultProblemResponsibleName: true },
    });
    if (v?.defaultProblemResponsibleUserId || v?.defaultProblemResponsibleName) {
      return {
        userId: v.defaultProblemResponsibleUserId,
        name: v.defaultProblemResponsibleName,
        fromVehicle: true,
        missing: false,
      };
    }
  }
  const owner = await prisma.user.findFirst({
    where: { companyId, role: "carrier_owner", status: "active" },
    orderBy: { createdAt: "asc" },
    select: { id: true, fullName: true },
  });
  if (owner) {
    return { userId: owner.id, name: owner.fullName, fromVehicle: false, missing: false };
  }
  return { userId: null as string | null, name: null as string | null, fromVehicle: false, missing: true };
}

async function logEvent(
  tx: Prisma.TransactionClient,
  problemId: string,
  session: SessionUser,
  action: string,
  message: string,
  payload?: Prisma.InputJsonValue
) {
  await tx.fleetProblemEvent.create({
    data: {
      problemId,
      actorUserId: session.id,
      actorName: session.fullName,
      action,
      message,
      payloadJson: payload,
    },
  });
}

async function notifyUsers(params: {
  companyId: string;
  userIds?: Array<string | null | undefined>;
  role?: "carrier_owner";
  type: string;
  title: string;
  body: string;
  link: string;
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
  if (params.role) {
    data.push({
      companyId: params.companyId,
      role: params.role,
      type: params.type,
      title: params.title,
      body: params.body,
      link: params.link,
    });
  }
  if (!data.length) return;
  await prisma.notification.createMany({ data });
}

export async function listCompanyStaff(companyId: string) {
  return prisma.user.findMany({
    where: { companyId, status: "active", role: { in: ["carrier_owner", "driver_light"] } },
    select: { id: true, fullName: true, role: true },
    orderBy: { fullName: "asc" },
  });
}

export async function findActiveOperationBan(companyId: string, vehicleId: string) {
  return prisma.fleetProblem.findFirst({
    where: {
      companyId,
      vehicleId,
      status: { in: [...BAN_ACTIVE_STATUSES] },
      OR: [{ operationBan: true }, { operationPermission: "banned" }],
    },
    select: {
      id: true,
      number: true,
      title: true,
      priority: true,
      status: true,
      vehicle: { select: { truckNumber: true, displayName: true } },
    },
    orderBy: { discoveredAt: "desc" },
  });
}

export async function assertVehicleAssignable(
  companyId: string,
  vehicleId?: string | null,
  opts?: { override?: boolean; reason?: string; session?: SessionUser }
) {
  if (!vehicleId) return;
  const blockingAccident = await prisma.accident.findFirst({
    where: {
      companyId,
      vehicleId,
      status: { notIn: ["closed", "denied", "cancelled"] },
      OR: [{ canContinue: "no" }, { vehicleState: { in: ["unavailable", "in_repair"] } }],
    },
    select: { id: true, caseNumber: true },
    orderBy: { occurredAt: "desc" },
  });
  if (blockingAccident) {
    const message = `Назначение невозможно: ТС недоступно из-за происшествия ${blockingAccident.caseNumber}.`;
    if (
      opts?.override &&
      opts.reason?.trim() &&
      opts.session &&
      (opts.session.role === "carrier_owner" || opts.session.role === "admin")
    ) {
      await prisma.platformActionLog.create({
        data: {
          companyId,
          userId: opts.session.id,
          action: "accident_assign_override",
          entityType: "vehicle",
          entityId: vehicleId,
          summary: `${message} Override: ${opts.reason.trim()}`,
          payload: { accidentId: blockingAccident.id, caseNumber: blockingAccident.caseNumber, reason: opts.reason.trim() },
        },
      });
    } else {
      throw new Error(message);
    }
  }
  const ban = await findActiveOperationBan(companyId, vehicleId);
  if (!ban) return;
  const message = `Назначение невозможно: открыта критическая неисправность №${ban.number} «${ban.title}».`;
  if (
    opts?.override &&
    opts.reason?.trim() &&
    opts.session &&
    (opts.session.role === "carrier_owner" || opts.session.role === "admin")
  ) {
    await prisma.platformActionLog.create({
      data: {
        companyId,
        userId: opts.session.id,
        action: "operation_ban_override",
        entityType: "vehicle",
        entityId: vehicleId,
        summary: `${message} Override: ${opts.reason.trim()}`,
        payload: { problemId: ban.id, number: ban.number, reason: opts.reason.trim() },
      },
    });
    return;
  }
  throw new Error(message);
}

export async function listOperationBans(companyId: string) {
  return prisma.fleetProblem.findMany({
    where: {
      companyId,
      OR: [{ operationBan: true }, { operationPermission: "banned" }],
      status: { in: [...BAN_ACTIVE_STATUSES] },
      vehicleId: { not: null },
    },
    select: {
      id: true,
      number: true,
      title: true,
      priority: true,
      status: true,
      vehicleId: true,
      vehicle: { select: { id: true, truckNumber: true, displayName: true, makeModel: true } },
    },
    orderBy: { discoveredAt: "desc" },
  });
}

export async function createFleetProblem(session: SessionUser, input: CreateProblemInput) {
  const title = String(input.title || "").trim();
  if (!title) throw new Error("Укажите название проблемы");
  const category = FLEET_PROBLEM_CATEGORIES.some((c) => c.value === input.category)
    ? (input.category as FleetProblemCategory)
    : "other";
  const priority = FLEET_PROBLEM_PRIORITIES.some((p) => p.value === input.priority)
    ? (input.priority as FleetProblemPriority)
    : "medium";
  const source = FLEET_PROBLEM_SOURCES.some((s) => s.value === input.source)
    ? (input.source as FleetProblemSource)
    : "manual";

  let vehicleId = input.vehicleId || null;
  let trailerId = input.trailerId || null;
  let driverId = input.driverId || null;
  let tripId = input.tripId || null;
  let odometerKm = asNumber(input.odometerKm);

  if (vehicleId) {
    const v = await prisma.vehicle.findFirst({
      where: { id: vehicleId, companyId: session.companyId },
      select: vehicleSelect,
    });
    if (!v) throw new Error("ТС не найдено");
    if (!trailerId) trailerId = v.assignedTrailerId;
    if (!driverId) driverId = v.driverId;
    if (odometerKm == null) odometerKm = v.odometerKm;
  }
  if (trailerId) {
    const t = await prisma.vehicle.findFirst({ where: { id: trailerId, companyId: session.companyId } });
    if (!t) throw new Error("Прицеп не найден");
  }
  if (driverId) {
    const d = await prisma.driver.findFirst({ where: { id: driverId, companyId: session.companyId } });
    if (!d) throw new Error("Водитель не найден");
  }
  if (tripId) {
    const trip = await prisma.trip.findFirst({
      where: { id: tripId, carrierCompanyId: session.companyId },
      select: { id: true, assignedVehicleId: true, assignedDriverId: true },
    });
    if (!trip) throw new Error("Рейс не найден");
    if (!vehicleId) vehicleId = trip.assignedVehicleId;
    if (!driverId) driverId = trip.assignedDriverId;
  }

  let responsibleUserId = input.responsibleUserId || null;
  let responsibleName = input.responsibleName?.trim() || null;
  let missingResponsible = false;
  if (!responsibleUserId && !responsibleName) {
    const def = await resolveDefaultResponsible(session.companyId, vehicleId);
    responsibleUserId = def.userId;
    responsibleName = def.name;
    missingResponsible = def.missing;
  } else if (responsibleUserId && !responsibleName) {
    const u = await prisma.user.findFirst({
      where: { id: responsibleUserId, companyId: session.companyId },
      select: { fullName: true },
    });
    responsibleName = u?.fullName || null;
  }

  const operation = syncOperation(
    input.operationBan != null ? Boolean(input.operationBan) : priority === "critical",
    input.operationPermission
  );
  const settings = await loadFleetHealthSettings(session.companyId);
  const reactionMins = reactionSlaFromPriority(priority, settings);
  const repairClass = FLEET_REPAIR_CLASSES.some((c) => c.value === input.repairClass)
    ? String(input.repairClass)
    : "standard";
  const repairMins = repairSlaFromClass(repairClass, settings);
  const discoveredAt = asDate(input.discoveredAt) || new Date();
  const repairDeadline =
    repairMins != null ? new Date(discoveredAt.getTime() + repairMins * 60000) : asDate(input.dueDate);

  const item = await prisma.$transaction(async (tx) => {
    const number = await nextProblemNumber(tx, session.companyId);
    const created = await tx.fleetProblem.create({
      data: {
        companyId: session.companyId,
        number,
        vehicleId,
        trailerId,
        driverId,
        tripId,
        category,
        priority,
        title,
        description: input.description?.trim() || null,
        discoveredAt,
        discoveredByUserId: session.id,
        discoveredByName: input.discoveredByName?.trim() || session.fullName,
        odometerKm,
        dueDate: asDate(input.dueDate),
        responsibleUserId,
        responsibleName,
        executorType: input.executorType || null,
        executorName: input.executorName?.trim() || null,
        source,
        sourceInspectionId: input.sourceInspectionId || null,
        sourceReminderId: input.sourceReminderId || null,
        tireId: input.tireId || null,
        accidentId: input.accidentId || null,
        operationBan: operation.operationBan,
        operationPermission: operation.operationPermission,
        repairClass,
        reactionSlaMinutes: reactionMins,
        repairSlaMinutes: repairMins,
        repairDeadline,
        expectedReturnAt: asDate(input.expectedReturnAt),
        plannedRepairAt: asDate(input.plannedRepairAt),
        comment: input.comment?.trim() || null,
        status: "open",
      },
      include: problemInclude,
    });
    await logEvent(
      tx,
      created.id,
      session,
      "created",
      `Создана проблема ${number}: ${title}`,
      { source, priority, category, operationBan: operation.operationBan, operationPermission: operation.operationPermission, repairClass }
    );
    if (operation.operationBan) {
      await logEvent(tx, created.id, session, "operation_ban_changed", "Включён запрет эксплуатации ТС", {
        operationBan: true,
        operationPermission: operation.operationPermission,
      });
    }
    if (missingResponsible) {
      await logEvent(
        tx,
        created.id,
        session,
        "responsible_missing",
        "Ответственный не назначен: нет сотрудника по умолчанию и владельца компании"
      );
    }
    return tx.fleetProblem.findFirstOrThrow({ where: { id: created.id }, include: problemInclude });
  });

  const link = `/carrier/fleet/maintenance?id=${item.id}`;
  if (priority === "critical") {
    await notifyUsers({
      companyId: session.companyId,
      userIds: [responsibleUserId],
      role: "carrier_owner",
      type: "fleet_problem_critical",
      title: `Критическая проблема ${item.number}`,
      body: `${title}${item.vehicle ? ` · ${item.vehicle.displayName || item.vehicle.truckNumber}` : ""}`,
      link,
    });
  } else if (responsibleUserId && responsibleUserId !== session.id) {
    await notifyUsers({
      companyId: session.companyId,
      userIds: [responsibleUserId],
      type: "fleet_problem_new",
      title: `Новая проблема ${item.number}`,
      body: title,
      link,
    });
  }

  return { problem: serializeProblem(item), missingResponsible };
}

export async function getFleetProblem(companyId: string, id: string) {
  const item = await prisma.fleetProblem.findFirst({ where: { id, companyId }, include: problemInclude });
  if (!item) return null;
  return serializeProblem(item);
}

export async function updateFleetProblem(
  session: SessionUser,
  id: string,
  body: Record<string, unknown>
) {
  const existing = await prisma.fleetProblem.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Проблема не найдена");
  if (existing.status === "closed" || existing.status === "cancelled") {
    throw new Error("Закрытую или отменённую проблему нельзя изменить");
  }

  const data: Prisma.FleetProblemUpdateInput = {};
  const events: Array<{ action: string; message: string; payload?: Prisma.InputJsonValue }> = [];

  if (body.title !== undefined) data.title = String(body.title).trim();
  if (body.description !== undefined) data.description = String(body.description || "").trim() || null;
  if (body.comment !== undefined) data.comment = String(body.comment || "").trim() || null;
  if (body.category !== undefined) {
    if (!FLEET_PROBLEM_CATEGORIES.some((c) => c.value === body.category)) throw new Error("Неизвестная категория");
    data.category = String(body.category);
  }
  if (body.priority !== undefined) {
    if (!FLEET_PROBLEM_PRIORITIES.some((p) => p.value === body.priority)) throw new Error("Неизвестный приоритет");
    if (existing.priority !== body.priority) {
      events.push({
        action: "priority_changed",
        message: `Приоритет изменён: ${existing.priority} → ${body.priority}`,
        payload: { from: existing.priority, to: String(body.priority) },
      });
    }
    data.priority = String(body.priority);
    const settings = await loadFleetHealthSettings(session.companyId);
    data.reactionSlaMinutes = reactionSlaFromPriority(String(body.priority), settings);
    if (body.priority === "critical" && body.operationBan === undefined && !existing.operationBan) {
      data.operationBan = true;
      data.operationPermission = "banned";
      events.push({ action: "operation_ban_changed", message: "Включён запрет эксплуатации ТС (критический приоритет)" });
    }
  }
  if (body.dueDate !== undefined) {
    const next = asDate(body.dueDate as string | null);
    data.dueDate = next;
    events.push({
      action: "due_changed",
      message: next ? `Срок устранения: ${next.toLocaleDateString("ru-RU")}` : "Срок устранения снят",
    });
  }
  if (body.executorType !== undefined || body.executorName !== undefined) {
    data.executorType = body.executorType != null ? String(body.executorType) : existing.executorType;
    data.executorName = body.executorName != null ? String(body.executorName).trim() || null : existing.executorName;
    events.push({
      action: "executor_assigned",
      message: `Назначен исполнитель: ${String(data.executorName || data.executorType || "—")}`,
    });
  }
  if (body.responsibleUserId !== undefined || body.responsibleName !== undefined) {
    const userId = body.responsibleUserId ? String(body.responsibleUserId) : null;
    let name = body.responsibleName != null ? String(body.responsibleName).trim() || null : existing.responsibleName;
    if (userId) {
      const u = await prisma.user.findFirst({ where: { id: userId, companyId: session.companyId }, select: { fullName: true } });
      if (!u) throw new Error("Сотрудник не найден");
      name = u.fullName;
    }
    data.responsibleUserId = userId;
    data.responsibleName = name;
    events.push({ action: "responsible_assigned", message: `Ответственный: ${name || "не назначен"}` });
  }
  if (body.operationBan !== undefined || body.operationPermission !== undefined) {
    const nextBan = body.operationBan !== undefined ? Boolean(body.operationBan) : existing.operationBan;
    const nextPerm =
      body.operationPermission != null ? String(body.operationPermission) : existing.operationPermission;
    const synced = syncOperation(nextBan, nextPerm);
    if (synced.operationBan !== existing.operationBan || synced.operationPermission !== existing.operationPermission) {
      data.operationBan = synced.operationBan;
      data.operationPermission = synced.operationPermission;
      events.push({
        action: "operation_ban_changed",
        message: synced.operationBan ? "Включён запрет эксплуатации ТС" : "Снят запрет эксплуатации ТС",
        payload: synced,
      });
    }
  }
  if (body.repairClass !== undefined) {
    const next = body.repairClass ? String(body.repairClass) : null;
    if (next && !FLEET_REPAIR_CLASSES.some((c) => c.value === next)) throw new Error("Неизвестный класс ремонта");
    data.repairClass = next;
    const settings = await loadFleetHealthSettings(session.companyId);
    const mins = repairSlaFromClass(next, settings);
    data.repairSlaMinutes = mins;
    if (mins != null) {
      data.repairDeadline = new Date((existing.discoveredAt || new Date()).getTime() + mins * 60000);
    }
    events.push({ action: "repair_class_changed", message: `Класс ремонта: ${next || "не задан"}` });
  }
  if (body.expectedReturnAt !== undefined) data.expectedReturnAt = asDate(body.expectedReturnAt as string | null);
  if (body.plannedRepairAt !== undefined) data.plannedRepairAt = asDate(body.plannedRepairAt as string | null);
  if (body.waitingReason !== undefined) {
    data.waitingReason = body.waitingReason ? String(body.waitingReason) : null;
  }
  if (body.odometerKm !== undefined) data.odometerKm = asNumber(body.odometerKm as number | string | null);
  if (body.trailerId !== undefined) data.trailer = body.trailerId ? { connect: { id: String(body.trailerId) } } : { disconnect: true };
  if (body.driverId !== undefined) data.driver = body.driverId ? { connect: { id: String(body.driverId) } } : { disconnect: true };

  if (body.status !== undefined && body.status !== existing.status) {
    if (!FLEET_PROBLEM_STATUSES.some((s) => s.value === body.status)) throw new Error("Неизвестный статус");
    const next = String(body.status);
    if (existing.status === "closed" || existing.status === "cancelled") {
      throw new Error("Закрытую или отменённую проблему нельзя изменить");
    }
    if (next === "closed") throw new Error("Закрытие выполняется отдельным подтверждением ответственного");
    if (next === "resolved") throw new Error("Перевод в «Решённая» выполняется через завершение ремонта");
    if (next === "cancelled") throw new Error("Отмена выполняется отдельным действием с причиной");
    if (next === "awaiting_trip_return") {
      const perm = String((data.operationPermission as string | undefined) || existing.operationPermission);
      const banned = data.operationBan === true || (data.operationBan !== false && (existing.operationBan || perm === "banned"));
      if (banned || perm === "banned") {
        throw new Error("Нельзя поставить «ожидает возвращения из рейса», пока эксплуатация запрещена");
      }
      data.expectedReturnAt = asDate((body.expectedReturnAt as string | null) ?? existing.expectedReturnAt);
      data.plannedRepairAt = asDate((body.plannedRepairAt as string | null) ?? existing.plannedRepairAt);
    }
    if (next === "in_repair" && !existing.repairStartedAt) data.repairStartedAt = new Date();
    if (next === "accepted" && !existing.acceptedAt) data.acceptedAt = new Date();
    if (next === "in_progress" && !existing.acceptedAt) data.acceptedAt = new Date();
    data.status = next;
    events.push({
      action: "status_changed",
      message: `Статус: ${existing.status} → ${next}`,
      payload: { from: existing.status, to: next },
    });
  }

  const item = await prisma.$transaction(async (tx) => {
    const updated = await tx.fleetProblem.update({ where: { id }, data, include: problemInclude });
    for (const ev of events) {
      await logEvent(tx, id, session, ev.action, ev.message, ev.payload);
    }
    if (body.status === "awaiting_trip_return" && existing.status !== "awaiting_trip_return") {
      const already = await tx.fleetProblemSlaPause.findFirst({ where: { problemId: id, endedAt: null, reason: "in_trip" } });
      if (!already) {
        await tx.fleetProblemSlaPause.create({
          data: {
            problemId: id,
            reason: "in_trip",
            startedAt: new Date(),
            createdById: session.id,
            createdByName: session.fullName,
            comment: body.comment ? String(body.comment) : "Автомобиль находится в рейсе",
          },
        });
        await logEvent(tx, id, session, "sla_paused", "SLA приостановлен: автомобиль в рейсе", { reason: "in_trip" });
      }
    }
    if (body.status === "waiting_parts" && existing.status !== "waiting_parts") {
      const already = await tx.fleetProblemSlaPause.findFirst({ where: { problemId: id, endedAt: null, reason: "waiting_parts" } });
      if (!already) {
        await tx.fleetProblemSlaPause.create({
          data: {
            problemId: id,
            reason: "waiting_parts",
            startedAt: new Date(),
            createdById: session.id,
            createdByName: session.fullName,
            comment: body.comment ? String(body.comment) : "Ожидание запчастей",
          },
        });
        await logEvent(tx, id, session, "sla_paused", "SLA приостановлен: ожидание запчастей", { reason: "waiting_parts" });
      }
    }
    if (body.status === "waiting_service" && existing.status !== "waiting_service") {
      const already = await tx.fleetProblemSlaPause.findFirst({ where: { problemId: id, endedAt: null, reason: "waiting_service" } });
      if (!already) {
        await tx.fleetProblemSlaPause.create({
          data: {
            problemId: id,
            reason: "waiting_service",
            startedAt: new Date(),
            createdById: session.id,
            createdByName: session.fullName,
            comment: body.comment ? String(body.comment) : "Ожидание сервиса",
          },
        });
        await logEvent(tx, id, session, "sla_paused", "SLA приостановлен: ожидание сервиса", { reason: "waiting_service" });
      }
    }
    if (
      existing.status === "awaiting_trip_return" ||
      existing.status === "waiting_parts" ||
      existing.status === "waiting_service"
    ) {
      const next = body.status != null ? String(body.status) : existing.status;
      if (next !== existing.status && next !== "awaiting_trip_return" && next !== "waiting_parts" && next !== "waiting_service") {
        await endOpenPauses(tx, id);
        await logEvent(tx, id, session, "sla_resumed", "SLA возобновлён");
      }
    }
    return tx.fleetProblem.findFirstOrThrow({ where: { id }, include: problemInclude });
  });
  return serializeProblem(item);
}

export async function takeProblem(session: SessionUser, id: string) {
  const existing = await prisma.fleetProblem.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Проблема не найдена");
  if (existing.status === "closed" || existing.status === "cancelled") throw new Error("Проблему нельзя принять в работу");
  const item = await prisma.$transaction(async (tx) => {
    const updated = await tx.fleetProblem.update({
      where: { id },
      data: {
        status: existing.status === "open" || existing.status === "detected" ? "accepted" : "in_progress",
        acceptedAt: existing.acceptedAt || new Date(),
      },
      include: problemInclude,
    });
    await logEvent(tx, id, session, "taken", "Проблема принята в работу");
    return updated;
  });
  return serializeProblem(item);
}

export async function startRepair(session: SessionUser, id: string) {
  const existing = await prisma.fleetProblem.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Проблема не найдена");
  if (existing.status === "closed" || existing.status === "cancelled") throw new Error("Проблема уже закрыта");
  const item = await prisma.$transaction(async (tx) => {
    await endOpenPauses(tx, id);
    const updated = await tx.fleetProblem.update({
      where: { id },
      data: {
        status: "in_repair",
        repairStartedAt: existing.repairStartedAt || new Date(),
        waitingReason: null,
      },
      include: problemInclude,
    });
    await logEvent(tx, id, session, "repair_started", "Начат ремонт");
    return updated;
  });
  return serializeProblem(item);
}

export async function pauseProblemSla(
  session: SessionUser,
  id: string,
  body: { reason?: string; comment?: string; expectedReturnAt?: string | Date | null; plannedRepairAt?: string | Date | null }
) {
  const existing = await prisma.fleetProblem.findFirst({
    where: { id, companyId: session.companyId },
    include: { slaPauses: true },
  });
  if (!existing) throw new Error("Проблема не найдена");
  if (existing.status === "closed" || existing.status === "cancelled" || existing.status === "resolved") {
    throw new Error("SLA нельзя поставить на паузу");
  }
  const reason = String(body.reason || "");
  if (!SLA_PAUSE_REASONS.some((r) => r.value === reason)) throw new Error("Укажите причину паузы SLA");
  const comment = String(body.comment || "").trim();
  if (!comment) throw new Error("Укажите комментарий к паузе SLA");
  if (reason === "in_trip" && (existing.operationPermission === "banned" || existing.operationBan)) {
    throw new Error("Нельзя поставить SLA на паузу «в рейсе», пока эксплуатация запрещена");
  }
  if (hasOpenSlaPause(existing.slaPauses)) throw new Error("Уже есть активная пауза SLA — сначала возобновите");

  const nextStatus =
    reason === "in_trip" ? "awaiting_trip_return" : reason === "waiting_parts" ? "waiting_parts" : reason === "waiting_service" ? "waiting_service" : existing.status;

  const item = await prisma.$transaction(async (tx) => {
    await tx.fleetProblemSlaPause.create({
      data: {
        problemId: id,
        reason,
        startedAt: new Date(),
        createdById: session.id,
        createdByName: session.fullName,
        comment,
      },
    });
    const updated = await tx.fleetProblem.update({
      where: { id },
      data: {
        status: nextStatus,
        waitingReason: reason,
        expectedReturnAt: reason === "in_trip" ? asDate(body.expectedReturnAt) : existing.expectedReturnAt,
        plannedRepairAt: reason === "in_trip" ? asDate(body.plannedRepairAt) : existing.plannedRepairAt,
      },
      include: problemInclude,
    });
    await logEvent(tx, id, session, "sla_paused", `SLA приостановлен: ${reason}`, {
      reason,
      comment,
      expectedReturnAt: body.expectedReturnAt || null,
      plannedRepairAt: body.plannedRepairAt || null,
      allowedBy: session.fullName,
    });
    return updated;
  });
  return serializeProblem(item);
}

export async function resumeProblemSla(session: SessionUser, id: string, comment?: string | null) {
  const existing = await prisma.fleetProblem.findFirst({
    where: { id, companyId: session.companyId },
    include: { slaPauses: true },
  });
  if (!existing) throw new Error("Проблема не найдена");
  if (!hasOpenSlaPause(existing.slaPauses)) throw new Error("Нет активной паузы SLA");
  const nextStatus =
    existing.repairStartedAt ? "in_repair" : existing.acceptedAt ? "in_progress" : "accepted";
  const item = await prisma.$transaction(async (tx) => {
    await endOpenPauses(tx, id);
    const updated = await tx.fleetProblem.update({
      where: { id },
      data: { status: nextStatus, waitingReason: null },
      include: problemInclude,
    });
    await logEvent(tx, id, session, "sla_resumed", comment ? `SLA возобновлён: ${comment}` : "SLA возобновлён");
    return updated;
  });
  return serializeProblem(item);
}

export async function cancelProblem(session: SessionUser, id: string, cancelReason: string) {
  const reason = String(cancelReason || "").trim();
  if (!reason) throw new Error("Укажите причину отмены");
  const existing = await prisma.fleetProblem.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Проблема не найдена");
  if (existing.status === "closed") throw new Error("Закрытую проблему нельзя отменить");
  if (existing.status === "cancelled") throw new Error("Проблема уже отменена");
  const item = await prisma.$transaction(async (tx) => {
    await endOpenPauses(tx, id);
    const updated = await tx.fleetProblem.update({
      where: { id },
      data: {
        status: "cancelled",
        cancelReason: reason,
        operationBan: false,
        operationPermission: "allowed",
      },
      include: problemInclude,
    });
    await logEvent(tx, id, session, "cancelled", `Проблема отменена: ${reason}`);
    return updated;
  });
  return serializeProblem(item);
}

export async function addProblemComment(session: SessionUser, id: string, body: string) {
  const text = String(body || "").trim();
  if (!text) throw new Error("Введите комментарий");
  const existing = await prisma.fleetProblem.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Проблема не найдена");
  await prisma.$transaction(async (tx) => {
    await tx.fleetProblemComment.create({
      data: { problemId: id, authorUserId: session.id, authorName: session.fullName, body: text },
    });
    await logEvent(tx, id, session, "comment_added", `Комментарий: ${text.slice(0, 140)}`);
  });
  return getFleetProblem(session.companyId, id);
}

export async function reserveProblemParts(
  session: SessionUser,
  id: string,
  items: Array<{ sparePartId: string; quantity: number; warehouseId?: string | null }>
) {
  const existing = await prisma.fleetProblem.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Проблема не найдена");
  if (existing.status === "closed" || existing.status === "cancelled") {
    throw new Error("Закрытую или отменённую проблему нельзя изменить");
  }
  if (!items?.length) throw new Error("Выберите запчасти");

  await prisma.$transaction(async (tx) => {
    let waiting = existing.waitingReason === "waiting_parts";
    for (const row of items) {
      const qty = Number(row.quantity);
      if (!(qty > 0)) throw new Error("Укажите количество");
      const part = await tx.sparePart.findFirst({
        where: { id: row.sparePartId, companyId: session.companyId, isActive: true },
      });
      if (!part) throw new Error("Запчасть не найдена");
      const available = (part.quantity || 0) - (part.reservedQuantity || 0);
      if (available < qty) waiting = true;
      if (available <= 0) throw new Error(`Нет свободного остатка: ${part.name}`);
      const reserveQty = Math.min(qty, available);
      const loc = await pickWarehouseForPart(tx, session.companyId, part.id, row.warehouseId);
      if (!loc) throw new Error(`Нет остатка на складе: ${part.name}`);
      await applyStockMovement(
        session,
        {
          type: "reserve",
          sparePartId: part.id,
          quantity: reserveQty,
          fromWarehouseId: loc.warehouseId,
          problemId: id,
          vehicleId: existing.vehicleId,
          tripId: existing.tripId,
          basis: `Проблема ${existing.number}`,
          comment: existing.title,
        },
        tx
      );
      await tx.fleetProblemPart.create({
        data: {
          problemId: id,
          sparePartId: part.id,
          warehouseId: loc.warehouseId,
          quantityReserved: reserveQty,
          status: "reserved",
        },
      });
      await logEvent(
        tx,
        id,
        session,
        "parts_reserved",
        `Резерв на складе: ${part.name} × ${reserveQty} ${part.unit} (списание не выполнено)`,
        { sparePartId: part.id, warehouseId: loc.warehouseId, quantity: reserveQty }
      );
    }
    if (waiting) {
      await tx.fleetProblem.update({ where: { id }, data: { waitingReason: "waiting_parts" } });
    }
  });
  return getFleetProblem(session.companyId, id);
}

export async function releaseProblemPart(session: SessionUser, id: string, partRowId: string) {
  const existing = await prisma.fleetProblem.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Проблема не найдена");
  await prisma.$transaction(async (tx) => {
    const row = await tx.fleetProblemPart.findFirst({ where: { id: partRowId, problemId: id } });
    if (!row || row.status !== "reserved") throw new Error("Резерв не найден");
    const leftover = Math.max(0, row.quantityReserved - row.quantityUsed);
    if (leftover > 0) {
      const loc = await pickWarehouseForPart(tx, session.companyId, row.sparePartId, row.warehouseId);
      if (loc) {
        await applyStockMovement(
          session,
          {
            type: "unreserve",
            sparePartId: row.sparePartId,
            quantity: leftover,
            fromWarehouseId: loc.warehouseId,
            problemId: id,
            vehicleId: existing.vehicleId,
            basis: `Проблема ${existing.number}`,
            comment: "Снятие резерва",
          },
          tx
        );
      }
    }
    await tx.fleetProblemPart.update({ where: { id: partRowId }, data: { status: "released" } });
    await logEvent(tx, id, session, "parts_released", "Резерв запчастей снят");
    const still = await tx.fleetProblemPart.count({ where: { problemId: id, status: "reserved" } });
    if (!still && existing.waitingReason === "waiting_parts") {
      await tx.fleetProblem.update({ where: { id }, data: { waitingReason: null } });
    }
  });
  return getFleetProblem(session.companyId, id);
}

export async function completeRepair(
  session: SessionUser,
  id: string,
  body: {
    repairDescription?: string;
    repairedAt?: string | Date | null;
    repairOdometerKm?: number | string | null;
    executorType?: string | null;
    executorName?: string | null;
    laborCost?: number | string | null;
    useReservedParts?: boolean;
  }
) {
  const existing = await prisma.fleetProblem.findFirst({
    where: { id, companyId: session.companyId },
    include: { parts: { include: { sparePart: true } }, slaPauses: true },
  });
  if (!existing) throw new Error("Проблема не найдена");
  if (existing.status === "closed" || existing.status === "cancelled") throw new Error("Проблема уже закрыта");
  const repairDescription = String(body.repairDescription || "").trim();
  if (!repairDescription) throw new Error("Опишите, что сделано");
  const repairedAt = asDate(body.repairedAt) || new Date();
  const executorType = body.executorType || existing.executorType;
  const executorName = (body.executorName ?? existing.executorName)?.toString().trim() || null;
  if (!executorType || !executorName) throw new Error("Укажите исполнителя / сервис");

  const laborCost = asDecimal(body.laborCost);
  const useParts = body.useReservedParts !== false;

  const item = await prisma.$transaction(async (tx) => {
    let partsCost = 0;
    if (useParts) {
      const reserved = existing.parts.filter((p) => p.status === "reserved");
      for (const row of reserved) {
        const qty = row.quantityReserved;
        const price =
          row.sparePart.averageCost != null
            ? decimalToNumber(row.sparePart.averageCost)
            : row.sparePart.price
              ? decimalToNumber(row.sparePart.price)
              : 0;
        partsCost += price * qty;
        const loc = await pickWarehouseForPart(tx, session.companyId, row.sparePartId, row.warehouseId);
        if (loc) {
          await applyStockMovement(
            session,
            {
              type: "write_off",
              sparePartId: row.sparePartId,
              quantity: qty,
              fromWarehouseId: loc.warehouseId,
              problemId: id,
              vehicleId: existing.vehicleId,
              tripId: existing.tripId,
              basis: `Списать в ремонт · ${existing.number}`,
              comment: existing.title,
              unitPrice: price,
            },
            tx
          );
        }
        await tx.fleetProblemPart.update({
          where: { id: row.id },
          data: { quantityUsed: qty, status: "used" },
        });
        await logEvent(
          tx,
          id,
          session,
          "parts_used",
          `Списание со склада: ${row.sparePart.name} × ${qty} ${row.sparePart.unit}`
        );
      }
    }
    const labor = laborCost ? decimalToNumber(laborCost) : 0;
    const total = labor + partsCost;
    const resolvedAt = new Date();
    await endOpenPauses(tx, id);
    const pauses = await tx.fleetProblemSlaPause.findMany({ where: { problemId: id } });
    const lite = asLite({
      status: "resolved",
      priority: existing.priority,
      operationBan: existing.operationBan,
      operationPermission: existing.operationPermission,
      discoveredAt: existing.discoveredAt,
      acceptedAt: existing.acceptedAt,
      resolvedAt,
      repairStartedAt: existing.repairStartedAt,
      reactionSlaMinutes: existing.reactionSlaMinutes,
      repairSlaMinutes: existing.repairSlaMinutes,
      slaPauses: pauses,
    });
    const updated = await tx.fleetProblem.update({
      where: { id },
      data: {
        status: "resolved",
        resolvedAt,
        repairDescription,
        repairedAt,
        repairOdometerKm: asNumber(body.repairOdometerKm) ?? existing.odometerKm,
        executorType,
        executorName,
        laborCost,
        partsCost: new Prisma.Decimal(partsCost),
        totalCost: new Prisma.Decimal(total),
        waitingReason: null,
        reactionSlaMet: reactionSlaOutcome(lite, resolvedAt),
        repairSlaMet: repairSlaOutcome(lite, resolvedAt),
      },
      include: problemInclude,
    });
    const timing = problemTiming(lite, resolvedAt);
    await logEvent(
      tx,
      id,
      session,
      "repair_completed",
      `Ремонт завершён исполнителем ${executorName}. Ожидает подтверждения ответственного.`,
      { labor, partsCost, total, timing }
    );
    return updated;
  });

  await notifyUsers({
    companyId: session.companyId,
    userIds: [existing.responsibleUserId],
    role: existing.responsibleUserId ? undefined : "carrier_owner",
    type: "fleet_problem_resolved",
    title: `Проблема ${existing.number} ожидает закрытия`,
    body: `${existing.title}. Исполнитель сообщил об устранении — подтвердите результат, стоимость и документы.`,
    link: `/carrier/fleet/maintenance?id=${id}`,
  });

  return serializeProblem(item);
}

export async function closeProblem(session: SessionUser, id: string) {
  const existing = await prisma.fleetProblem.findFirst({
    where: { id, companyId: session.companyId },
    include: { vehicle: true, parts: { include: { sparePart: true } } },
  });
  if (!existing) throw new Error("Проблема не найдена");
  if (existing.status === "closed") throw new Error("Проблема уже закрыта");
  if (existing.status !== "resolved") {
    throw new Error("Сначала зафиксируйте завершение ремонта — проблема должна быть в статусе «Решённая»");
  }
  if (!existing.repairDescription || !existing.repairedAt) {
    throw new Error("Не заполнены обязательные данные ремонта");
  }
  if (!existing.vehicleId) throw new Error("Для закрытия укажите ТС — запись попадёт в сервисную книжку");

  const item = await prisma.$transaction(async (tx) => {
    const last = await tx.workOrder.findFirst({
      where: { companyId: session.companyId },
      orderBy: { orderNumber: "desc" },
      select: { orderNumber: true },
    });
    const labor = existing.laborCost != null ? decimalToNumber(existing.laborCost) : 0;
    const partsAmount = existing.partsCost != null ? decimalToNumber(existing.partsCost) : 0;
    const partsLines = existing.parts
      .filter((p) => p.status === "used")
      .map((p) => {
        const unitCost =
          p.sparePart.averageCost != null
            ? decimalToNumber(p.sparePart.averageCost)
            : p.sparePart.price
              ? decimalToNumber(p.sparePart.price)
              : null;
        const lineCost = unitCost != null ? unitCost * p.quantityUsed : null;
        const costTxt = lineCost != null ? ` · ${lineCost.toLocaleString("ru-RU")} ₽` : "";
        return `${p.sparePart.name} × ${p.quantityUsed} ${p.sparePart.unit}${costTxt}`;
      })
      .join("; ");
    const total = existing.totalCost != null ? decimalToNumber(existing.totalCost) : 0;
    const workOrder = await tx.workOrder.create({
      data: {
        companyId: session.companyId,
        vehicleId: existing.vehicleId!,
        orderNumber: (last?.orderNumber ?? 0) + 1,
        status: "done",
        tasks: [
          existing.title,
          existing.repairDescription,
          existing.executorName ? `Исполнитель: ${existing.executorName}` : null,
          partsLines ? `Запчасти: ${partsLines}` : null,
          partsAmount > 0 ? `Стоимость материалов: ${partsAmount.toLocaleString("ru-RU")} ₽` : null,
          existing.repairOdometerKm != null ? `Пробег: ${Math.round(existing.repairOdometerKm)} км` : null,
          existing.repairedAt ? `Дата ремонта: ${existing.repairedAt.toISOString().slice(0, 10)}` : null,
          `Источник: проблема ${existing.number}`,
        ]
          .filter(Boolean)
          .join("\n"),
        cost: existing.totalCost,
        createdByName: session.fullName,
        responsibleName: existing.responsibleName,
        supplierName: existing.executorType === "external" ? existing.executorName : null,
        labels: existing.number,
        workStartedAt: existing.discoveredAt,
        workEndedAt: existing.repairedAt,
      },
    });
    if (labor > 0) {
      await tx.vehicleExpense.create({
        data: {
          companyId: session.companyId,
          vehicleId: existing.vehicleId!,
          tripId: existing.tripId,
          fleetProblemId: id,
          workOrderId: workOrder.id,
          category: "repair",
          title: `${existing.number}: работы · ${existing.title}`,
          amount: existing.laborCost || new Prisma.Decimal(0),
          occurredAt: existing.repairedAt || new Date(),
        },
      });
    }
    if (partsAmount > 0) {
      await tx.vehicleExpense.create({
        data: {
          companyId: session.companyId,
          vehicleId: existing.vehicleId!,
          tripId: existing.tripId,
          fleetProblemId: id,
          workOrderId: workOrder.id,
          category: "parts",
          title: `${existing.number}: материалы · ${existing.title}`,
          amount: existing.partsCost || new Prisma.Decimal(0),
          occurredAt: existing.repairedAt || new Date(),
        },
      });
    }
    if (labor <= 0 && partsAmount <= 0 && total > 0) {
      await tx.vehicleExpense.create({
        data: {
          companyId: session.companyId,
          vehicleId: existing.vehicleId!,
          tripId: existing.tripId,
          fleetProblemId: id,
          workOrderId: workOrder.id,
          category: "repair",
          title: `${existing.number}: ${existing.title}`,
          amount: existing.totalCost || new Prisma.Decimal(0),
          occurredAt: existing.repairedAt || new Date(),
        },
      });
    }

    if (existing.tripId && total > 0) {
      const trip = await tx.trip.findUnique({
        where: { id: existing.tripId },
        include: { financeRecord: true, order: { select: { ratePrice: true } } },
      });
      if (trip) {
        const prev = trip.financeRecord?.repairCost ? decimalToNumber(trip.financeRecord.repairCost) : 0;
        const extraPrev = trip.financeRecord?.extraCosts ? decimalToNumber(trip.financeRecord.extraCosts) : 0;
        await tx.financeRecord.upsert({
          where: { tripId: trip.id },
          create: {
            tripId: trip.id,
            revenueAmount: trip.revenue ?? trip.order.ratePrice ?? 0,
            repairCost: total,
            extraCosts: extraPrev,
            paymentStatus: "unpaid",
          },
          update: { repairCost: prev + total },
        });
      }
    }

    const updated = await tx.fleetProblem.update({
      where: { id },
      data: {
        status: "closed",
        closedAt: new Date(),
        closedByUserId: session.id,
        operationBan: false,
        operationPermission: "allowed",
        workOrderId: workOrder.id,
      },
      include: problemInclude,
    });
    await logEvent(
      tx,
      id,
      session,
      "closed",
      `Проблема закрыта. Создана запись сервисной книжки №${workOrder.orderNumber}, расходы ТС ${total.toLocaleString("ru-RU")} ₽.`,
      { workOrderId: workOrder.id, total, operationBan: false }
    );
    if (existing.operationBan) {
      await logEvent(tx, id, session, "operation_ban_changed", "Запрет эксплуатации снят после подтверждения ответственного");
    }
    return updated;
  });

  return serializeProblem(item);
}

export async function maybeNotifyDueDates(companyId: string) {
  const now = new Date();
  const soon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const open = await prisma.fleetProblem.findMany({
    where: {
      companyId,
      status: { in: [...ACTIVE_PROBLEM_STATUSES] },
      dueDate: { not: null },
    },
    select: {
      id: true,
      number: true,
      title: true,
      dueDate: true,
      responsibleUserId: true,
      dueSoonNotifiedAt: true,
      overdueNotifiedAt: true,
    },
  });
  for (const p of open) {
    if (!p.dueDate) continue;
    const link = `/carrier/fleet/maintenance?id=${p.id}`;
    if (p.dueDate < now && !p.overdueNotifiedAt) {
      await notifyUsers({
        companyId,
        userIds: [p.responsibleUserId],
        role: "carrier_owner",
        type: "fleet_problem_overdue",
        title: `Просрочена проблема ${p.number}`,
        body: p.title,
        link,
      });
      await prisma.fleetProblem.update({ where: { id: p.id }, data: { overdueNotifiedAt: now } });
    } else if (p.dueDate >= now && p.dueDate <= soon && !p.dueSoonNotifiedAt) {
      await notifyUsers({
        companyId,
        userIds: [p.responsibleUserId],
        type: "fleet_problem_due_soon",
        title: `Срок устранения ${p.number} скоро истечёт`,
        body: p.title,
        link,
      });
      await prisma.fleetProblem.update({ where: { id: p.id }, data: { dueSoonNotifiedAt: now } });
    }
  }
}

export async function createProblemsFromInspection(
  session: SessionUser,
  inspection: {
    id: string;
    title: string;
    vehicleId: string | null;
    driverId: string | null;
    performedAt: Date;
    performedByName: string | null;
    notes: string | null;
    checklistJson: unknown;
  }
) {
  const full = await prisma.driverInspection.findFirst({
    where: { id: inspection.id, companyId: session.companyId },
    include: { items: true },
  });
  const itemFaults = (full?.items || []).filter(
    (i) => !i.problemId && (i.result === "critical" || i.result === "remark" || i.createProblem)
  );
  if (itemFaults.length) {
    const created = [];
    for (const item of itemFaults) {
      const result = await createFleetProblem(session, {
        vehicleId: item.appliesTo === "trailer" ? full?.trailerId || null : inspection.vehicleId,
        trailerId: full?.trailerId,
        driverId: inspection.driverId,
        tripId: full?.tripId,
        category: item.category,
        priority: item.result === "critical" ? "critical" : item.priority || "medium",
        title: item.label,
        description: [item.note, inspection.notes].filter(Boolean).join("\n") || null,
        discoveredAt: inspection.performedAt,
        discoveredByName: inspection.performedByName || session.fullName,
        odometerKm: full?.odometerKm,
        source: sourceFromInspectionTitle(inspection.title),
        sourceInspectionId: inspection.id,
        tireId: item.tireId,
        operationBan: item.result === "critical",
      });
      await prisma.driverInspectionItem.update({
        where: { id: item.id },
        data: { problemId: result.problem.id },
      });
      created.push(result);
    }
    await prisma.driverInspection.update({
      where: { id: inspection.id },
      data: { status: "problem_open", problemsCount: created.length },
    });
    return created;
  }

  const checklist = Array.isArray(inspection.checklistJson) ? inspection.checklistJson : [];
  const faults = checklist.filter((c: { ok?: boolean }) => c && c.ok === false) as Array<{
    id?: string;
    label?: string;
    note?: string;
  }>;
  if (!faults.length) return [] as ReturnType<typeof serializeProblem>[];
  const source = sourceFromInspectionTitle(inspection.title);
  const created = [];
  for (const fault of faults) {
    const category = inspectionItemToCategory(String(fault.id || fault.label || ""));
    let tireId: string | null = null;
    if (category === "tires" && inspection.vehicleId) {
      const installed = await prisma.tire.findMany({
        where: { companyId: session.companyId, vehicleId: inspection.vehicleId, status: "installed" },
        select: { id: true, currentTreadMm: true, number: true, positionCode: true },
        orderBy: { currentTreadMm: "asc" },
      });
      const note = String(fault.note || "").toLowerCase();
      const byNote = installed.find((t) => t.positionCode && note.includes(t.positionCode.toLowerCase()));
      tireId = byNote?.id || installed[0]?.id || null;
    }
    const result = await createFleetProblem(session, {
      vehicleId: inspection.vehicleId,
      driverId: inspection.driverId,
      category,
      priority: "medium",
      title: fault.label || "Замечание по осмотру",
      description: [fault.note, inspection.notes].filter(Boolean).join("\n") || null,
      discoveredAt: inspection.performedAt,
      discoveredByName: inspection.performedByName || session.fullName,
      source,
      sourceInspectionId: inspection.id,
      tireId,
    });
    if (tireId) {
      await prisma.tireEvent.create({
        data: {
          companyId: session.companyId,
          tireId,
          type: "inspection_remark",
          inspectionId: inspection.id,
          problemId: result.problem.id,
          vehicleId: inspection.vehicleId,
          comment: fault.note || fault.label || "Замечание по осмотру водителя",
          actorUserId: session.id,
          actorName: session.fullName,
        },
      });
    }
    created.push(result.problem);
  }
  await prisma.driverInspection.update({
    where: { id: inspection.id },
    data: { status: "problem_open", problemsCount: faults.length },
  });
  return created;
}

export async function companyProblemFacts(companyId: string) {
  const [open, critical, overdue, bans, reminders, recentRepairs] = await Promise.all([
    prisma.fleetProblem.count({ where: { companyId, status: { in: [...ACTIVE_PROBLEM_STATUSES] } } }),
    prisma.fleetProblem.count({
      where: { companyId, priority: "critical", status: { notIn: ["closed", "cancelled"] } },
    }),
    prisma.fleetProblem.findMany({
      where: { companyId, status: { in: [...ACTIVE_PROBLEM_STATUSES] }, dueDate: { lt: new Date() } },
      select: { id: true },
    }),
    listOperationBans(companyId),
    prisma.serviceReminder.count({
      where: { companyId, enabled: true, nextDueAt: { lte: new Date() } },
    }),
    prisma.fleetProblem.count({
      where: {
        companyId,
        status: { in: ["resolved", "closed"] },
        resolvedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
        source: { not: "planned_maintenance" },
        NOT: { repairClass: "planned_to" },
      },
    }),
  ]);
  return {
    open,
    critical,
    overdue: overdue.length,
    bans: bans.length,
    overdueMaintenance: reminders,
    repairs30d: recentRepairs,
  };
}
