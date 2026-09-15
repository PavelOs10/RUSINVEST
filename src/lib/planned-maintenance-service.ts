import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { decimalToNumber } from "@/lib/utils";
import { sendMaintenanceReminderEmail } from "@/lib/mailer";
import { applyStockMovement, pickWarehouseForPart } from "@/lib/warehouse-service";
import { completeRepair, listCompanyStaff } from "@/lib/fleet-problem-service";
import {
  SERVICE_TASK_CATALOG,
  MAINTENANCE_WRITE_ROLES,
  catalogDefaults,
  odometerSourceLabel,
  type MaintenanceStatus,
  type MaterialStockState,
  type ControlType,
} from "@/lib/planned-maintenance-options";
import {
  asDate,
  computeMaintenanceStatus,
  computeNextDue,
  controlTypesOf,
  intervalLabel,
  isDueWithinDays,
  lastServiceLabel,
  nextDueAfterCompletion,
  nextServiceLabel,
  notifyThresholdsLabel,
  resolveOdometerSource,
  type ReminderIntervals,
} from "@/lib/planned-maintenance";

export { MAINTENANCE_WRITE_ROLES };
export const MAINTENANCE_READ_ROLES = ["carrier_owner", "admin", "dispatcher"] as const;

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://rusinvestcargo.ru").replace(/\/$/, "");

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function money(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return null;
  return new Prisma.Decimal(Math.round(n * 100) / 100);
}

function vehicleLabel(v: { displayName?: string | null; make?: string | null; model?: string | null; makeModel?: string | null; truckNumber: string }) {
  const name = v.displayName || [v.make, v.model].filter(Boolean).join(" ") || v.makeModel || "";
  return name ? `${name} · ${v.truckNumber}` : v.truckNumber;
}

const reminderInclude = {
  vehicle: {
    select: {
      id: true,
      truckNumber: true,
      displayName: true,
      make: true,
      model: true,
      makeModel: true,
      vehicleKind: true,
      odometerKm: true,
      engineHours: true,
      gpsEnabled: true,
      odometerSource: true,
      odometerUpdatedAt: true,
      engineHoursUpdatedAt: true,
      avgDailyKm: true,
      counterType: true,
    },
  },
  catalogTask: { select: { id: true, name: true, taskType: true } },
  template: { select: { id: true, name: true, make: true, model: true } },
  materials: {
    include: {
      sparePart: {
        select: {
          id: true,
          name: true,
          article: true,
          unit: true,
          quantity: true,
          reservedQuantity: true,
          minQuantity: true,
          averageCost: true,
          purchasePrice: true,
          price: true,
        },
      },
      warehouse: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "asc" as const },
  },
  completions: {
    orderBy: { performedAt: "desc" as const },
    take: 5,
    select: {
      id: true,
      performedAt: true,
      odometerKm: true,
      engineHours: true,
      works: true,
      executorName: true,
      laborCost: true,
      partsCost: true,
      workOrderId: true,
    },
  },
  problems: {
    where: { status: { in: ["open", "in_progress"] } },
    select: { id: true, number: true, title: true, status: true },
    take: 8,
  },
} satisfies Prisma.ServiceReminderInclude;

type ReminderRow = Prisma.ServiceReminderGetPayload<{ include: typeof reminderInclude }>;

function materialStock(available: number, required: number): MaterialStockState {
  if (available <= 0) return "out";
  if (available + 1e-9 < required) return "low";
  return "ok";
}

function serializeMaterial(m: ReminderRow["materials"][number]) {
  const available = Math.max(0, (m.sparePart.quantity || 0) - (m.sparePart.reservedQuantity || 0));
  const unitCost =
    m.estimatedUnitCost != null
      ? decimalToNumber(m.estimatedUnitCost)
      : m.sparePart.averageCost != null
        ? decimalToNumber(m.sparePart.averageCost)
        : m.sparePart.purchasePrice != null
          ? decimalToNumber(m.sparePart.purchasePrice)
          : m.sparePart.price != null
            ? decimalToNumber(m.sparePart.price)
            : null;
  const stock = materialStock(available, m.quantityRequired);
  return {
    id: m.id,
    sparePartId: m.sparePartId,
    warehouseId: m.warehouseId,
    warehouseName: m.warehouse?.name || null,
    name: m.sparePart.name,
    article: m.sparePart.article,
    unit: m.sparePart.unit,
    quantityRequired: m.quantityRequired,
    quantityReserved: m.quantityReserved,
    available,
    status: m.status,
    stock,
    unitCost,
    lineCost: unitCost != null ? unitCost * m.quantityRequired : null,
  };
}

export function serializeReminder(row: ReminderRow) {
  const computed = computeMaintenanceStatus(row, row.vehicle);
  const source = resolveOdometerSource(row.vehicle);
  const updatedAt = row.vehicle.odometerUpdatedAt || row.vehicle.engineHoursUpdatedAt;
  const materials = row.materials.map(serializeMaterial);
  const estimatedPartsFromStock = materials.reduce((s, m) => s + (m.lineCost || 0), 0);
  const estimatedLabor = row.estimatedLaborCost != null ? decimalToNumber(row.estimatedLaborCost) : null;
  const estimatedParts =
    row.estimatedPartsCost != null ? decimalToNumber(row.estimatedPartsCost) : estimatedPartsFromStock || null;
  return {
    id: row.id,
    companyId: row.companyId,
    vehicleId: row.vehicleId,
    catalogTaskId: row.catalogTaskId,
    templateId: row.templateId,
    taskName: row.taskName,
    taskType: row.taskType,
    enabled: row.enabled,
    intervalKm: row.intervalKm,
    intervalEngineHours: row.intervalEngineHours,
    intervalMonths: row.intervalMonths,
    remindBeforeKm: row.remindBeforeKm,
    remindBeforeHours: row.remindBeforeHours,
    remindBeforeDays: row.remindBeforeDays,
    emailNotify: row.emailNotify,
    notifyUserName: row.notifyUserName,
    responsibleUserId: row.responsibleUserId,
    responsibleName: row.responsibleName,
    lastDoneAt: row.lastDoneAt,
    lastDoneOdometer: row.lastDoneOdometer,
    lastDoneEngineHours: row.lastDoneEngineHours,
    nextDueAt: row.nextDueAt,
    nextDueOdometer: row.nextDueOdometer,
    nextDueEngineHours: row.nextDueEngineHours,
    estimatedLaborCost: estimatedLabor,
    estimatedPartsCost: estimatedParts,
    plannedCost: (estimatedLabor || 0) + (estimatedParts || 0) || null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    vehicle: {
      ...row.vehicle,
      label: vehicleLabel(row.vehicle),
    },
    catalogTask: row.catalogTask,
    template: row.template,
    status: computed.status,
    remainingText: computed.remainingText,
    forecastDays: computed.forecastDays,
    forecastDate: computed.forecastDate,
    forecastText: computed.forecastText,
    criteria: computed.criteria,
    governingKind: computed.governing?.kind || null,
    intervalLabel: intervalLabel(row),
    nextServiceLabel: nextServiceLabel(row),
    lastServiceLabel: lastServiceLabel(row),
    notifyLabel: notifyThresholdsLabel(row),
    controlTypes: controlTypesOf(row),
    odometerSource: source,
    odometerSourceLabel: odometerSourceLabel(source),
    odometerUpdatedAt: updatedAt,
    materials,
    materialsMissing: materials.filter((m) => m.stock !== "ok").length,
    completions: row.completions.map((c) => ({
      ...c,
      laborCost: c.laborCost != null ? decimalToNumber(c.laborCost) : null,
      partsCost: c.partsCost != null ? decimalToNumber(c.partsCost) : null,
    })),
    openProblems: row.problems,
  };
}

export type SerializedReminder = ReturnType<typeof serializeReminder>;

export async function ensureServiceCatalog(companyId: string) {
  const existing = await prisma.serviceTaskCatalog.findMany({ where: { companyId }, select: { name: true } });
  const have = new Set(existing.map((r) => r.name));
  const missing = SERVICE_TASK_CATALOG.filter((t) => !have.has(t.label));
  if (missing.length) {
    await prisma.serviceTaskCatalog.createMany({
      data: missing.map((t) => ({
        companyId,
        name: t.label,
        taskType: t.value,
        isSystem: true,
        defaultIntervalKm: t.intervalKm,
        defaultIntervalMonths: t.intervalMonths,
        estimatedLaborCost: money(t.labor),
      })),
    });
  }
  return prisma.serviceTaskCatalog.findMany({ where: { companyId }, orderBy: [{ isSystem: "desc" }, { name: "asc" }] });
}

function reminderDataFromBody(body: Record<string, unknown>, extras: { companyId: string; vehicleId: string }) {
  const taskName = String(body.taskName || "").trim();
  if (!taskName) throw new Error("Укажите сервисную задачу");
  const defaults = catalogDefaults(String(body.taskType || "other"));
  const lastDoneAt = body.lastDoneAt ? asDate(String(body.lastDoneAt)) : null;
  const lastDoneOdometer = num(body.lastDoneOdometer);
  const lastDoneEngineHours = num(body.lastDoneEngineHours);
  const intervalKm = num(body.intervalKm);
  const intervalEngineHours = num(body.intervalEngineHours);
  const intervalMonths = num(body.intervalMonths) != null ? Math.round(num(body.intervalMonths)!) : null;
  if (!intervalKm && !intervalEngineHours && !intervalMonths) {
    throw new Error("Задайте периодичность: километры, моточасы и/или время");
  }
  const computed = computeNextDue(
    {
      enabled: true,
      intervalKm,
      intervalEngineHours,
      intervalMonths,
      lastDoneAt,
      lastDoneOdometer,
      lastDoneEngineHours,
      nextDueAt: body.nextDueAt ? asDate(String(body.nextDueAt)) : null,
      nextDueOdometer: num(body.nextDueOdometer),
      nextDueEngineHours: num(body.nextDueEngineHours),
    },
    {
      at: lastDoneAt,
      odometer: lastDoneOdometer,
      hours: lastDoneEngineHours,
    }
  );
  return {
    companyId: extras.companyId,
    vehicleId: extras.vehicleId,
    catalogTaskId: body.catalogTaskId ? String(body.catalogTaskId) : null,
    templateId: body.templateId ? String(body.templateId) : null,
    taskName,
    taskType: String(body.taskType || defaults.value || "other"),
    enabled: body.enabled !== false,
    intervalKm,
    intervalEngineHours,
    intervalMonths,
    remindBeforeKm: num(body.remindBeforeKm),
    remindBeforeHours: num(body.remindBeforeHours),
    remindBeforeDays: num(body.remindBeforeDays) != null ? Math.round(num(body.remindBeforeDays)!) : 14,
    emailNotify: !!body.emailNotify,
    notifyUserName: body.notifyUserName ? String(body.notifyUserName).trim() : null,
    responsibleUserId: body.responsibleUserId ? String(body.responsibleUserId) : null,
    responsibleName: body.responsibleName ? String(body.responsibleName).trim() : null,
    lastDoneAt,
    lastDoneOdometer,
    lastDoneEngineHours,
    nextDueAt: computed.nextDueAt,
    nextDueOdometer: computed.nextDueOdometer,
    nextDueEngineHours: computed.nextDueEngineHours,
    estimatedLaborCost: money(num(body.estimatedLaborCost) ?? defaults.labor),
    estimatedPartsCost: money(num(body.estimatedPartsCost)),
  };
}

export async function listReminders(companyId: string) {
  const rows = await prisma.serviceReminder.findMany({
    where: { companyId },
    include: reminderInclude,
    orderBy: [{ enabled: "desc" }, { taskName: "asc" }],
  });
  const rank: Record<string, number> = { overdue: 0, due: 1, soon: 2, ok: 3, paused: 4 };
  return rows.map(serializeReminder).sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9));
}

export function summaryFromReminders(items: SerializedReminder[]) {
  const counts = { overdue: 0, soon: 0, due: 0, ok: 0, paused: 0 };
  let plannedCost30d = 0;
  let upcomingCount30d = 0;
  let missingParts30d = 0;
  for (const r of items) {
    counts[r.status] += 1;
    const dueSoon = isDueWithinDays(r, r.vehicle, 30);
    if (dueSoon) {
      upcomingCount30d += 1;
      plannedCost30d += r.plannedCost || 0;
      missingParts30d += r.materialsMissing;
    }
  }
  return {
    overdue: counts.overdue,
    soon: counts.soon,
    ok: counts.ok,
    paused: counts.paused,
    due: counts.due,
    plannedCost30d,
    upcomingCount30d,
    missingParts30d,
  };
}

export async function getReminder(companyId: string, id: string) {
  const row = await prisma.serviceReminder.findFirst({ where: { id, companyId }, include: reminderInclude });
  if (!row) throw new Error("Правило не найдено");
  return serializeReminder(row);
}

export async function createReminders(session: SessionUser, body: Record<string, unknown>) {
  const vehicleIds = Array.isArray(body.vehicleIds)
    ? (body.vehicleIds as unknown[]).map(String).filter(Boolean)
    : body.vehicleId
      ? [String(body.vehicleId)]
      : [];
  if (!vehicleIds.length) throw new Error("Выберите ТС или группу ТС");
  const vehicles = await prisma.vehicle.findMany({
    where: { id: { in: vehicleIds }, companyId: session.companyId },
    select: { id: true, odometerKm: true, engineHours: true },
  });
  if (vehicles.length !== vehicleIds.length) throw new Error("Одно или несколько ТС не найдены");

  const created = [];
  for (const v of vehicles) {
    const data = reminderDataFromBody(
      {
        ...body,
        lastDoneOdometer: body.lastDoneOdometer || v.odometerKm,
        lastDoneEngineHours: body.lastDoneEngineHours || v.engineHours,
      },
      { companyId: session.companyId, vehicleId: v.id }
    );
    const row = await prisma.serviceReminder.create({ data, include: reminderInclude });
    if (Array.isArray(body.materials) && body.materials.length) {
      await replaceMaterials(session, row.id, body.materials as Array<Record<string, unknown>>);
    }
    created.push(await getReminder(session.companyId, row.id));
  }
  return created;
}

export async function updateReminder(session: SessionUser, id: string, body: Record<string, unknown>) {
  const existing = await prisma.serviceReminder.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Правило не найдено");
  const data: Prisma.ServiceReminderUpdateInput = {};
  if (body.taskName !== undefined) data.taskName = String(body.taskName).trim();
  if (body.taskType !== undefined) data.taskType = String(body.taskType);
  if (body.enabled !== undefined) data.enabled = !!body.enabled;
  if (body.catalogTaskId !== undefined) data.catalogTask = body.catalogTaskId ? { connect: { id: String(body.catalogTaskId) } } : { disconnect: true };
  if (body.intervalKm !== undefined) data.intervalKm = num(body.intervalKm);
  if (body.intervalEngineHours !== undefined) data.intervalEngineHours = num(body.intervalEngineHours);
  if (body.intervalMonths !== undefined) data.intervalMonths = num(body.intervalMonths) != null ? Math.round(num(body.intervalMonths)!) : null;
  if (body.remindBeforeKm !== undefined) data.remindBeforeKm = num(body.remindBeforeKm);
  if (body.remindBeforeHours !== undefined) data.remindBeforeHours = num(body.remindBeforeHours);
  if (body.remindBeforeDays !== undefined) data.remindBeforeDays = num(body.remindBeforeDays) != null ? Math.round(num(body.remindBeforeDays)!) : null;
  if (body.emailNotify !== undefined) data.emailNotify = !!body.emailNotify;
  if (body.notifyUserName !== undefined) data.notifyUserName = String(body.notifyUserName || "").trim() || null;
  if (body.responsibleUserId !== undefined) data.responsibleUserId = body.responsibleUserId ? String(body.responsibleUserId) : null;
  if (body.responsibleName !== undefined) data.responsibleName = String(body.responsibleName || "").trim() || null;
  if (body.lastDoneAt !== undefined) data.lastDoneAt = body.lastDoneAt ? asDate(String(body.lastDoneAt)) : null;
  if (body.lastDoneOdometer !== undefined) data.lastDoneOdometer = num(body.lastDoneOdometer);
  if (body.lastDoneEngineHours !== undefined) data.lastDoneEngineHours = num(body.lastDoneEngineHours);
  if (body.nextDueAt !== undefined) data.nextDueAt = body.nextDueAt ? asDate(String(body.nextDueAt)) : null;
  if (body.nextDueOdometer !== undefined) data.nextDueOdometer = num(body.nextDueOdometer);
  if (body.nextDueEngineHours !== undefined) data.nextDueEngineHours = num(body.nextDueEngineHours);
  if (body.estimatedLaborCost !== undefined) data.estimatedLaborCost = money(num(body.estimatedLaborCost));
  if (body.estimatedPartsCost !== undefined) data.estimatedPartsCost = money(num(body.estimatedPartsCost));

  const merged: ReminderIntervals = {
    enabled: data.enabled !== undefined ? Boolean(data.enabled) : existing.enabled,
    intervalKm: (data.intervalKm as number | null | undefined) ?? existing.intervalKm,
    intervalEngineHours: (data.intervalEngineHours as number | null | undefined) ?? existing.intervalEngineHours,
    intervalMonths: (data.intervalMonths as number | null | undefined) ?? existing.intervalMonths,
    lastDoneAt: (data.lastDoneAt as Date | null | undefined) ?? existing.lastDoneAt,
    lastDoneOdometer: (data.lastDoneOdometer as number | null | undefined) ?? existing.lastDoneOdometer,
    lastDoneEngineHours: (data.lastDoneEngineHours as number | null | undefined) ?? existing.lastDoneEngineHours,
    nextDueAt: (data.nextDueAt as Date | null | undefined) ?? existing.nextDueAt,
    nextDueOdometer: (data.nextDueOdometer as number | null | undefined) ?? existing.nextDueOdometer,
    nextDueEngineHours: (data.nextDueEngineHours as number | null | undefined) ?? existing.nextDueEngineHours,
  };
  const next = computeNextDue(merged);
  if (body.recalculate !== false && (body.lastDoneAt !== undefined || body.lastDoneOdometer !== undefined || body.intervalKm !== undefined || body.intervalMonths !== undefined || body.intervalEngineHours !== undefined)) {
    if (body.nextDueAt === undefined) data.nextDueAt = next.nextDueAt;
    if (body.nextDueOdometer === undefined) data.nextDueOdometer = next.nextDueOdometer;
    if (body.nextDueEngineHours === undefined) data.nextDueEngineHours = next.nextDueEngineHours;
  }

  await prisma.serviceReminder.update({ where: { id }, data });
  if (Array.isArray(body.materials)) {
    await replaceMaterials(session, id, body.materials as Array<Record<string, unknown>>);
  }
  return getReminder(session.companyId, id);
}

export async function deleteReminder(session: SessionUser, id: string) {
  const existing = await prisma.serviceReminder.findFirst({ where: { id, companyId: session.companyId }, select: { id: true } });
  if (!existing) throw new Error("Правило не найдено");
  await prisma.serviceReminder.delete({ where: { id } });
  return { ok: true };
}

export async function replaceMaterials(session: SessionUser, reminderId: string, items: Array<Record<string, unknown>>) {
  const reminder = await prisma.serviceReminder.findFirst({
    where: { id: reminderId, companyId: session.companyId },
    include: { materials: true },
  });
  if (!reminder) throw new Error("Правило не найдено");
  const keepIds = new Set(items.map((i) => i.id).filter(Boolean).map(String));
  for (const old of reminder.materials) {
    if (!keepIds.has(old.id) && old.quantityReserved > 0) {
      const loc = await prisma.sparePartBalance.findFirst({
        where: { sparePartId: old.sparePartId, warehouse: { companyId: session.companyId } },
      });
      if (loc) {
        await applyStockMovement(session, {
          type: "unreserve",
          sparePartId: old.sparePartId,
          quantity: old.quantityReserved,
          fromWarehouseId: old.warehouseId || loc.warehouseId,
          reminderId,
          vehicleId: reminder.vehicleId,
          basis: "Снят резерв планового ТО",
        });
      }
    }
  }
  await prisma.serviceReminderMaterial.deleteMany({
    where: { reminderId, id: { notIn: [...keepIds] } },
  });
  for (const item of items) {
    const sparePartId = String(item.sparePartId || "");
    const qty = num(item.quantityRequired) || 0;
    if (!sparePartId || qty <= 0) continue;
    const part = await prisma.sparePart.findFirst({ where: { id: sparePartId, companyId: session.companyId } });
    if (!part) throw new Error("Запчасть не найдена");
    const unit = money(num(item.estimatedUnitCost));
    if (item.id) {
      await prisma.serviceReminderMaterial.updateMany({
        where: { id: String(item.id), reminderId },
        data: {
          quantityRequired: qty,
          warehouseId: item.warehouseId ? String(item.warehouseId) : null,
          estimatedUnitCost: unit,
        },
      });
    } else {
      await prisma.serviceReminderMaterial.upsert({
        where: { reminderId_sparePartId: { reminderId, sparePartId } },
        update: {
          quantityRequired: qty,
          warehouseId: item.warehouseId ? String(item.warehouseId) : null,
          estimatedUnitCost: unit,
        },
        create: {
          reminderId,
          sparePartId,
          quantityRequired: qty,
          warehouseId: item.warehouseId ? String(item.warehouseId) : null,
          estimatedUnitCost: unit,
        },
      });
    }
  }
}

export async function reserveReminderMaterials(session: SessionUser, id: string) {
  const reminder = await prisma.serviceReminder.findFirst({
    where: { id, companyId: session.companyId },
    include: { materials: { include: { sparePart: true } } },
  });
  if (!reminder) throw new Error("Правило не найдено");
  await prisma.$transaction(async (tx) => {
    for (const row of reminder.materials) {
      const need = Math.max(0, row.quantityRequired - row.quantityReserved);
      if (need <= 0) continue;
      const loc = await pickWarehouseForPart(tx, session.companyId, row.sparePartId, row.warehouseId);
      if (!loc) throw new Error(`Нет остатка для «${row.sparePart.name}»`);
      await applyStockMovement(
        session,
        {
          type: "reserve",
          sparePartId: row.sparePartId,
          quantity: need,
          fromWarehouseId: loc.warehouseId,
          reminderId: id,
          vehicleId: reminder.vehicleId,
          basis: `Резерв под плановое ТО · ${reminder.taskName}`,
        },
        tx
      );
      await tx.serviceReminderMaterial.update({
        where: { id: row.id },
        data: { quantityReserved: row.quantityRequired, warehouseId: loc.warehouseId, status: "reserved" },
      });
    }
  });
  return getReminder(session.companyId, id);
}

type UsedPartInput = { sparePartId: string; quantity: number; warehouseId?: string | null };

export async function completeReminder(
  session: SessionUser,
  id: string,
  body: {
    performedAt?: string | Date | null;
    odometerKm?: number | string | null;
    engineHours?: number | string | null;
    works?: string | null;
    executorName?: string | null;
    laborCost?: number | string | null;
    partsCost?: number | string | null;
    comment?: string | null;
    usedParts?: UsedPartInput[];
    resolveProblemIds?: string[];
    writeOffMaterials?: boolean;
  }
) {
  const reminder = await prisma.serviceReminder.findFirst({
    where: { id, companyId: session.companyId },
    include: { materials: { include: { sparePart: true } }, vehicle: true },
  });
  if (!reminder) throw new Error("Правило не найдено");
  const works = String(body.works || reminder.taskName).trim();
  if (!works) throw new Error("Укажите выполненные работы");
  const performedAt = asDate(body.performedAt) || new Date();
  const odometerKm = num(body.odometerKm) ?? reminder.vehicle.odometerKm;
  const engineHours = num(body.engineHours) ?? reminder.vehicle.engineHours;
  const executorName = String(body.executorName || session.fullName).trim();
  const laborCost = num(body.laborCost) || 0;
  const writeOff = body.writeOffMaterials !== false;

  const usedParts: UsedPartInput[] =
    body.usedParts && body.usedParts.length
      ? body.usedParts
      : reminder.materials.map((m) => ({
          sparePartId: m.sparePartId,
          quantity: m.quantityRequired,
          warehouseId: m.warehouseId,
        }));

  const completion = await prisma.$transaction(async (tx) => {
    const created = await tx.serviceReminderCompletion.create({
      data: {
        companyId: session.companyId,
        reminderId: id,
        vehicleId: reminder.vehicleId,
        performedAt,
        odometerKm,
        engineHours,
        works,
        executorName,
        laborCost: money(laborCost),
        partsCost: money(num(body.partsCost)),
        comment: body.comment ? String(body.comment).trim() : null,
        createdByName: session.fullName,
        resolvedProblemIds: (body.resolveProblemIds || []).filter(Boolean),
      },
    });

    let partsCost = 0;
    if (writeOff) {
      for (const part of usedParts) {
        const qty = Number(part.quantity);
        if (!Number.isFinite(qty) || qty <= 0) continue;
        const loc = await pickWarehouseForPart(tx, session.companyId, part.sparePartId, part.warehouseId);
        if (!loc) throw new Error("Недостаточно запчастей на складе для списания");
        const sp = await tx.sparePart.findFirst({ where: { id: part.sparePartId, companyId: session.companyId } });
        const unit =
          sp?.averageCost != null
            ? decimalToNumber(sp.averageCost)
            : sp?.price != null
              ? decimalToNumber(sp.price)
              : 0;
        const line = unit * qty;
        partsCost += line;
        await applyStockMovement(
          session,
          {
            type: "write_off",
            sparePartId: part.sparePartId,
            quantity: qty,
            fromWarehouseId: loc.warehouseId,
            reminderId: id,
            completionId: created.id,
            vehicleId: reminder.vehicleId,
            basis: `Списание в плановое ТО · ${reminder.taskName}`,
            comment: works,
          },
          tx
        );
        await tx.serviceReminderCompletionPart.create({
          data: {
            completionId: created.id,
            sparePartId: part.sparePartId,
            warehouseId: loc.warehouseId,
            quantity: qty,
            unitCost: money(unit),
            totalCost: money(line),
          },
        });
        await tx.serviceReminderMaterial.updateMany({
          where: { reminderId: id, sparePartId: part.sparePartId },
          data: { status: "used", quantityReserved: 0 },
        });
      }
    }

    const last = await tx.workOrder.findFirst({
      where: { companyId: session.companyId },
      orderBy: { orderNumber: "desc" },
      select: { orderNumber: true },
    });
    const total = laborCost + (num(body.partsCost) ?? partsCost);
    const workOrder = await tx.workOrder.create({
      data: {
        companyId: session.companyId,
        vehicleId: reminder.vehicleId,
        orderNumber: (last?.orderNumber ?? 0) + 1,
        status: "done",
        tasks: [
          reminder.taskName,
          works,
          executorName ? `Исполнитель: ${executorName}` : null,
          odometerKm != null ? `Пробег: ${Math.round(odometerKm)} км` : null,
          engineHours != null ? `Моточасы: ${engineHours}` : null,
          `Источник: плановое обслуживание`,
        ]
          .filter(Boolean)
          .join("\n"),
        cost: money(total),
        createdByName: session.fullName,
        responsibleName: reminder.responsibleName,
        supplierName: executorName,
        labels: "planned_maintenance",
        workStartedAt: performedAt,
        workEndedAt: performedAt,
      },
    });

    await tx.serviceReminderCompletion.update({
      where: { id: created.id },
      data: { workOrderId: workOrder.id, partsCost: money(num(body.partsCost) ?? partsCost) },
    });

    const finalParts = num(body.partsCost) ?? partsCost;
    if (laborCost > 0) {
      await tx.vehicleExpense.create({
        data: {
          companyId: session.companyId,
          vehicleId: reminder.vehicleId,
          workOrderId: workOrder.id,
          serviceCompletionId: created.id,
          category: "repair",
          title: `ТО: работы · ${reminder.taskName}`,
          amount: money(laborCost) || new Prisma.Decimal(0),
          occurredAt: performedAt,
        },
      });
    }
    if (finalParts > 0) {
      await tx.vehicleExpense.create({
        data: {
          companyId: session.companyId,
          vehicleId: reminder.vehicleId,
          workOrderId: workOrder.id,
          serviceCompletionId: created.id,
          category: "parts",
          title: `ТО: материалы · ${reminder.taskName}`,
          amount: money(finalParts) || new Prisma.Decimal(0),
          occurredAt: performedAt,
        },
      });
    }

    const next = nextDueAfterCompletion({
      intervalKm: reminder.intervalKm,
      intervalEngineHours: reminder.intervalEngineHours,
      intervalMonths: reminder.intervalMonths,
      performedAt,
      odometerKm,
      engineHours,
    });
    await tx.serviceReminder.update({
      where: { id },
      data: {
        ...next,
        lastSoonNotifiedAt: null,
        lastDueNotifiedAt: null,
        lastOverdueNotifiedAt: null,
        lastEmailNotifiedAt: null,
      },
    });

    const vehiclePatch: Prisma.VehicleUpdateInput = {};
    if (odometerKm != null && (reminder.vehicle.odometerKm == null || odometerKm >= reminder.vehicle.odometerKm)) {
      vehiclePatch.odometerKm = odometerKm;
      vehiclePatch.odometerUpdatedAt = performedAt;
      if (!reminder.vehicle.odometerSource) vehiclePatch.odometerSource = reminder.vehicle.gpsEnabled ? "glonass" : "manual";
    }
    if (engineHours != null && (reminder.vehicle.engineHours == null || engineHours >= reminder.vehicle.engineHours)) {
      vehiclePatch.engineHours = engineHours;
      vehiclePatch.engineHoursUpdatedAt = performedAt;
    }
    if (Object.keys(vehiclePatch).length) {
      await tx.vehicle.update({ where: { id: reminder.vehicleId }, data: vehiclePatch });
    }

    return created;
  });

  for (const problemId of body.resolveProblemIds || []) {
    const problem = await prisma.fleetProblem.findFirst({
      where: { id: problemId, companyId: session.companyId },
      select: { status: true },
    });
    if (!problem || problem.status === "resolved" || problem.status === "closed") continue;
    try {
      await completeRepair(session, problemId, {
        repairDescription: `Устранено в рамках планового обслуживания: ${works}`,
        repairedAt: performedAt,
        repairOdometerKm: odometerKm,
        executorType: "mechanic",
        executorName: executorName || session.fullName || "Плановое ТО",
        laborCost: 0,
        useReservedParts: false,
      });
    } catch (err) {
      console.error("Не удалось перевести проблему в «Решённая» после ТО", problemId, err);
    }
  }

  return {
    completionId: completion.id,
    workOrderId: completion.workOrderId,
    reminder: await getReminder(session.companyId, id),
  };
}

async function notifyMaintenance(params: {
  companyId: string;
  userIds?: Array<string | null | undefined>;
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

export async function maybeNotifyMaintenance(companyId: string) {
  const rows = await prisma.serviceReminder.findMany({
    where: { companyId, enabled: true },
    include: reminderInclude,
  });
  const now = Date.now();
  const day = 20 * 60 * 60 * 1000;
  for (const row of rows) {
    const view = serializeReminder(row);
    if (view.status === "ok" || view.status === "paused") continue;
    const link = `/carrier/fleet/service-reminders?id=${row.id}`;
    const title =
      view.status === "overdue"
        ? "Просрочено плановое ТО"
        : view.status === "due"
          ? "Пора провести обслуживание"
          : "Скоро плановое обслуживание";
    const body = `${vehicleLabel(row.vehicle)} · ${row.taskName}. ${view.remainingText}`;
    const stamp =
      view.status === "overdue" ? row.lastOverdueNotifiedAt : view.status === "due" ? row.lastDueNotifiedAt : row.lastSoonNotifiedAt;
    if (stamp && now - stamp.getTime() < day) continue;
    await notifyMaintenance({
      companyId,
      userIds: [row.responsibleUserId],
      type: `maintenance_${view.status}`,
      title,
      body,
      link,
    });
    const patch: Prisma.ServiceReminderUpdateInput =
      view.status === "overdue"
        ? { lastOverdueNotifiedAt: new Date() }
        : view.status === "due"
          ? { lastDueNotifiedAt: new Date() }
          : { lastSoonNotifiedAt: new Date() };
    if (row.emailNotify && (!row.lastEmailNotifiedAt || now - row.lastEmailNotifiedAt.getTime() > day)) {
      const users = await prisma.user.findMany({
        where: {
          companyId,
          status: "active",
          OR: [
            row.responsibleUserId ? { id: row.responsibleUserId } : undefined,
            row.notifyUserName ? { fullName: { contains: row.notifyUserName, mode: "insensitive" } } : undefined,
            { role: "carrier_owner" },
          ].filter(Boolean) as Prisma.UserWhereInput[],
        },
        select: { email: true },
      });
      for (const u of users) {
        try {
          await sendMaintenanceReminderEmail({
            to: u.email,
            vehicleLabel: vehicleLabel(row.vehicle),
            taskName: row.taskName,
            remainingText: view.remainingText,
            link: `${APP_URL}${link}`,
          });
        } catch {
          /* SMTP optional */
        }
      }
      patch.lastEmailNotifiedAt = new Date();
    }
    await prisma.serviceReminder.update({ where: { id: row.id }, data: patch });
  }
}

export async function createCatalogTask(session: SessionUser, body: { name?: string; taskType?: string }) {
  const name = String(body.name || "").trim();
  if (!name) throw new Error("Укажите название задачи");
  const existing = await prisma.serviceTaskCatalog.findFirst({
    where: { companyId: session.companyId, name },
  });
  if (existing) return existing;
  return prisma.serviceTaskCatalog.create({
    data: {
      companyId: session.companyId,
      name,
      taskType: body.taskType || "custom",
      isSystem: false,
    },
  });
}

export async function listTemplates(companyId: string) {
  return prisma.serviceReminderTemplate.findMany({
    where: { companyId },
    include: { tasks: { include: { catalogTask: true }, orderBy: { sortOrder: "asc" } } },
    orderBy: { name: "asc" },
  });
}

export async function saveTemplate(
  session: SessionUser,
  body: {
    id?: string;
    name?: string;
    make?: string | null;
    model?: string | null;
    tasks?: Array<Record<string, unknown>>;
    applyToExisting?: boolean;
  }
) {
  const name = String(body.name || "").trim();
  if (!name) throw new Error("Укажите название шаблона");
  const tasks = Array.isArray(body.tasks) ? body.tasks : [];
  const data = {
    name,
    make: body.make ? String(body.make).trim() : null,
    model: body.model ? String(body.model).trim() : null,
  };
  const template = body.id
    ? await prisma.serviceReminderTemplate.update({
        where: { id: body.id },
        data,
      })
    : await prisma.serviceReminderTemplate.create({
        data: { ...data, companyId: session.companyId },
      });
  if (body.id) {
    await prisma.serviceReminderTemplateTask.deleteMany({ where: { templateId: template.id } });
  }
  if (tasks.length) {
    await prisma.serviceReminderTemplateTask.createMany({
      data: tasks.map((t, i) => ({
        templateId: template.id,
        catalogTaskId: t.catalogTaskId ? String(t.catalogTaskId) : null,
        taskName: String(t.taskName || "").trim() || "Задача",
        taskType: String(t.taskType || "other"),
        intervalKm: num(t.intervalKm),
        intervalEngineHours: num(t.intervalEngineHours),
        intervalMonths: num(t.intervalMonths) != null ? Math.round(num(t.intervalMonths)!) : null,
        remindBeforeKm: num(t.remindBeforeKm),
        remindBeforeHours: num(t.remindBeforeHours),
        remindBeforeDays: num(t.remindBeforeDays) != null ? Math.round(num(t.remindBeforeDays)!) : 14,
        estimatedLaborCost: money(num(t.estimatedLaborCost)),
        estimatedPartsCost: money(num(t.estimatedPartsCost)),
        sortOrder: i,
      })),
    });
  }
  if (body.applyToExisting && body.id) {
    const linked = await prisma.serviceReminder.findMany({ where: { companyId: session.companyId, templateId: template.id } });
    const savedTasks = await prisma.serviceReminderTemplateTask.findMany({ where: { templateId: template.id } });
    for (const reminder of linked) {
      const match = savedTasks.find((t) => t.taskName === reminder.taskName || t.catalogTaskId === reminder.catalogTaskId);
      if (!match) continue;
      await prisma.serviceReminder.update({
        where: { id: reminder.id },
        data: {
          intervalKm: match.intervalKm,
          intervalEngineHours: match.intervalEngineHours,
          intervalMonths: match.intervalMonths,
          remindBeforeKm: match.remindBeforeKm,
          remindBeforeHours: match.remindBeforeHours,
          remindBeforeDays: match.remindBeforeDays,
          estimatedLaborCost: match.estimatedLaborCost,
          estimatedPartsCost: match.estimatedPartsCost,
        },
      });
    }
  }
  return prisma.serviceReminderTemplate.findFirst({
    where: { id: template.id },
    include: { tasks: { orderBy: { sortOrder: "asc" } } },
  });
}

export async function applyTemplate(
  session: SessionUser,
  templateId: string,
  vehicleIds: string[],
  applyToExisting = false
) {
  const template = await prisma.serviceReminderTemplate.findFirst({
    where: { id: templateId, companyId: session.companyId },
    include: { tasks: true },
  });
  if (!template) throw new Error("Шаблон не найден");
  if (!vehicleIds.length) throw new Error("Выберите ТС");
  const vehicles = await prisma.vehicle.findMany({
    where: { id: { in: vehicleIds }, companyId: session.companyId },
  });
  const created: SerializedReminder[] = [];
  let skipped = 0;
  for (const v of vehicles) {
    for (const task of template.tasks) {
      const exists = await prisma.serviceReminder.findFirst({
        where: { companyId: session.companyId, vehicleId: v.id, taskName: task.taskName },
      });
      if (exists) {
        skipped += 1;
        if (applyToExisting) {
          await prisma.serviceReminder.update({
            where: { id: exists.id },
            data: {
              templateId: template.id,
              intervalKm: task.intervalKm,
              intervalEngineHours: task.intervalEngineHours,
              intervalMonths: task.intervalMonths,
              remindBeforeKm: task.remindBeforeKm,
              remindBeforeHours: task.remindBeforeHours,
              remindBeforeDays: task.remindBeforeDays,
              estimatedLaborCost: task.estimatedLaborCost,
              estimatedPartsCost: task.estimatedPartsCost,
            },
          });
        }
        continue;
      }
      const data = reminderDataFromBody(
        {
          taskName: task.taskName,
          taskType: task.taskType,
          catalogTaskId: task.catalogTaskId,
          templateId: template.id,
          intervalKm: task.intervalKm,
          intervalEngineHours: task.intervalEngineHours,
          intervalMonths: task.intervalMonths,
          remindBeforeKm: task.remindBeforeKm,
          remindBeforeHours: task.remindBeforeHours,
          remindBeforeDays: task.remindBeforeDays,
          estimatedLaborCost: task.estimatedLaborCost != null ? decimalToNumber(task.estimatedLaborCost) : null,
          estimatedPartsCost: task.estimatedPartsCost != null ? decimalToNumber(task.estimatedPartsCost) : null,
          lastDoneAt: new Date().toISOString(),
          lastDoneOdometer: v.odometerKm,
          lastDoneEngineHours: v.engineHours,
        },
        { companyId: session.companyId, vehicleId: v.id }
      );
      const row = await prisma.serviceReminder.create({ data, include: reminderInclude });
      created.push(serializeReminder(row));
    }
  }
  return { reminders: created, created: created.length, skipped };
}

export async function metaForCompany(companyId: string) {
  const [catalog, templates, staff, vehicles, parts, openProblems] = await Promise.all([
    ensureServiceCatalog(companyId),
    listTemplates(companyId),
    listCompanyStaff(companyId),
    prisma.vehicle.findMany({
      where: { companyId, fleetStatus: { not: "archived" } },
      select: {
        id: true,
        truckNumber: true,
        displayName: true,
        make: true,
        model: true,
        makeModel: true,
        vehicleKind: true,
        odometerKm: true,
        engineHours: true,
        gpsEnabled: true,
        odometerSource: true,
        odometerUpdatedAt: true,
      },
      orderBy: { truckNumber: "asc" },
    }),
    prisma.sparePart.findMany({
      where: { companyId, isActive: true },
      select: {
        id: true,
        name: true,
        article: true,
        unit: true,
        quantity: true,
        reservedQuantity: true,
        averageCost: true,
        price: true,
      },
      orderBy: { name: "asc" },
      take: 400,
    }),
    prisma.fleetProblem.findMany({
      where: { companyId, status: { in: ["open", "in_progress"] } },
      select: {
        id: true,
        number: true,
        title: true,
        status: true,
        vehicleId: true,
        vehicle: { select: { truckNumber: true, displayName: true } },
      },
      orderBy: { discoveredAt: "desc" },
      take: 80,
    }),
  ]);
  return {
    catalog: catalog.map((c) => ({
      ...c,
      estimatedLaborCost: c.estimatedLaborCost != null ? decimalToNumber(c.estimatedLaborCost) : null,
    })),
    templates,
    staff,
    vehicles: vehicles.map((v) => ({ ...v, label: vehicleLabel(v) })),
    parts: parts.map((p) => ({
      ...p,
      available: Math.max(0, (p.quantity || 0) - (p.reservedQuantity || 0)),
      unitCost: p.averageCost != null ? decimalToNumber(p.averageCost) : p.price != null ? decimalToNumber(p.price) : null,
    })),
    openProblems,
  };
}

export function matchesFilters(
  item: SerializedReminder,
  f: { q?: string; status?: string; taskType?: string; responsible?: string; control?: string }
) {
  if (f.status && item.status !== f.status) return false;
  if (f.taskType && item.taskType !== f.taskType) return false;
  if (f.responsible && item.responsibleUserId !== f.responsible && item.responsibleName !== f.responsible) return false;
  if (f.control && !(item.controlTypes as ControlType[]).includes(f.control as ControlType)) return false;
  if (f.q) {
    const q = f.q.toLowerCase();
    const hay = [item.taskName, item.vehicle.truckNumber, item.vehicle.displayName, item.vehicle.makeModel, item.vehicle.label]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}
