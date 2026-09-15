import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { PrismaClient } from "@prisma/client";
import { DRIVER_CONFIRMATION_TEXT, inspectionTypeLabel } from "../src/lib/inspection-options";
import { DEFAULT_TRAILER_ITEMS, DEFAULT_TRUCK_ITEMS, SYSTEM_TEMPLATES, type TemplateItemSeed } from "../src/lib/inspection-templates";
import { ensureDemoFleet } from "./seed-tires";

type SeedIds = {
  companyId: string;
  companyName: string;
  carrierUserId: string;
  carrierUserName: string;
};

const TAG = "[seed-inspections-tz]";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);
const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const KRASNODAR = { lat: 45.03547, lng: 38.975313 };

function atDaysAgo(days: number, hour = 7, minute = 12) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d;
}

async function ensureTemplates(prisma: PrismaClient, companyId: string) {
  await prisma.inspectionSettings.upsert({
    where: { companyId },
    update: {},
    create: { companyId },
  });
  const existing = await prisma.inspectionTemplate.findMany({
    where: { companyId, isSystem: true },
    select: { type: true, vehicleKind: true },
  });
  const have = new Set(existing.map((t) => `${t.type}:${t.vehicleKind}`));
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
}

async function nextNumber(prisma: PrismaClient, companyId: string) {
  const company = await prisma.company.update({
    where: { id: companyId },
    data: { inspectionSeq: { increment: 1 } },
    select: { inspectionSeq: true },
  });
  return `INS-${String(company.inspectionSeq).padStart(6, "0")}`;
}

type ItemOverride = {
  result?: "ok" | "remark" | "critical" | "skipped";
  note?: string | null;
  wheelPosition?: string | null;
  treadDepthMm?: number | null;
  pressureBar?: number | null;
  pressureManual?: boolean;
  tireId?: string | null;
  createProblem?: boolean;
  photo?: boolean;
};

function counts(results: string[]) {
  const total = results.length;
  const ok = results.filter((r) => r === "ok").length;
  const remarks = results.filter((r) => r === "remark").length;
  const critical = results.filter((r) => r === "critical").length;
  const skipped = results.filter((r) => r === "skipped").length;
  return {
    total,
    ok,
    remarks,
    critical,
    skipped,
    checked: total,
    faults: remarks + critical,
    result: critical ? "critical" : remarks ? "remarks" : "ok",
    status: critical ? "problem_open" : remarks ? "action_required" : "closed",
  };
}

async function writePhoto(inspectionId: string, name: string) {
  const stored = `inspections/${inspectionId}/${randomUUID()}.png`;
  const root = path.resolve(UPLOAD_DIR);
  await mkdir(path.join(root, "inspections", inspectionId), { recursive: true });
  await writeFile(path.join(root, stored), PNG);
  return { fileName: name, filePath: stored, mimeType: "image/png", sizeBytes: PNG.length };
}

export async function seedDriverInspectionsModule(prisma: PrismaClient, ids: SeedIds) {
  const company = await prisma.company.findUnique({ where: { id: ids.companyId }, select: { companyName: true } });
  const demo = /демо|трансконтейнер|русинвест/i.test(company?.companyName || ids.companyName);
  if (!demo) {
    console.log(`${ids.companyName}: не демо-парк, посев осмотров пропущен`);
    return;
  }

  await ensureTemplates(prisma, ids.companyId);
  const { truck, trailer } = await ensureDemoFleet(prisma, ids.companyId);

  const old = await prisma.driverInspection.findMany({
    where: { companyId: ids.companyId, notes: { contains: TAG } },
    select: { id: true },
  });
  const oldIds = old.map((o) => o.id);
  if (oldIds.length) {
    const problems = await prisma.fleetProblem.findMany({
      where: { sourceInspectionId: { in: oldIds } },
      select: { id: true },
    });
    const problemIds = problems.map((p) => p.id);
    if (problemIds.length) {
      await prisma.driverInspectionItem.updateMany({ where: { problemId: { in: problemIds } }, data: { problemId: null } });
      await prisma.fleetProblemEvent.deleteMany({ where: { problemId: { in: problemIds } } });
      await prisma.fleetProblemComment.deleteMany({ where: { problemId: { in: problemIds } } });
      await prisma.fleetProblemSlaPause.deleteMany({ where: { problemId: { in: problemIds } } });
      await prisma.fleetProblemFile.deleteMany({ where: { problemId: { in: problemIds } } });
      await prisma.fleetProblemPart.deleteMany({ where: { problemId: { in: problemIds } } });
      await prisma.tireEvent.deleteMany({ where: { problemId: { in: problemIds } } });
      await prisma.fleetProblem.deleteMany({ where: { id: { in: problemIds } } });
    }
    await prisma.inspectionTask.deleteMany({ where: { inspectionId: { in: oldIds } } });
    await prisma.driverInspection.deleteMany({ where: { id: { in: oldIds } } });
  }
  await prisma.inspectionTask.deleteMany({
    where: { companyId: ids.companyId, vehicleId: truck.id, source: "manual", status: "pending", type: "pre_trip" },
  });

  const drivers = await prisma.driver.findMany({
    where: { companyId: ids.companyId },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, assignedVehicleId: true },
  });
  const driver =
    drivers.find((d) => d.assignedVehicleId === truck.id) ||
    drivers.find((d) => /козлов/i.test(d.fullName)) ||
    drivers[0];
  const driver2 =
    drivers.find((d) => d.id !== driver?.id && /новиков|соболев|морозов/i.test(d.fullName)) ||
    drivers.find((d) => d.id !== driver?.id) ||
    driver;

  const secondTruck = await prisma.vehicle.findFirst({
    where: {
      companyId: ids.companyId,
      vehicleKind: { not: "trailer" },
      id: { not: truck.id },
    },
    orderBy: { truckNumber: "asc" },
  });

  const trip = await prisma.trip.findFirst({
    where: {
      carrierCompanyId: ids.companyId,
      OR: [{ assignedVehicleId: truck.id }, { assignedDriverId: driver?.id || undefined }],
    },
    include: { order: { select: { orderNumber: true } } },
    orderBy: { createdAt: "desc" },
  });

  const templates = await prisma.inspectionTemplate.findMany({
    where: { companyId: ids.companyId, isActive: true },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });
  const templateByType = (type: string) =>
    templates.find((t) => t.type === type && t.vehicleKind === "any") || templates.find((t) => t.type === type);

  const steerTire = await prisma.tire.findFirst({
    where: { companyId: ids.companyId, vehicleId: truck.id, status: "installed", positionCode: "STEER_L" },
    select: { id: true },
  });

  const specs = (hasTrailer: boolean): TemplateItemSeed[] =>
    hasTrailer ? [...DEFAULT_TRUCK_ITEMS, ...DEFAULT_TRAILER_ITEMS] : [...DEFAULT_TRUCK_ITEMS];

  async function createInspection(opts: {
    type: string;
    daysAgo: number;
    hour?: number;
    vehicleId: string;
    trailerId?: string | null;
    driverId?: string | null;
    driverName: string;
    tripId?: string | null;
    odometerKm: number;
    odometerManual?: boolean;
    durationSec?: number;
    overrides?: Record<string, ItemOverride>;
    lifecycle?: "completed" | "missed" | "cancelled";
    cancelReason?: string;
    extraNotes?: string;
    geo?: boolean;
  }) {
    const itemsSpec = specs(Boolean(opts.trailerId));
    const results = itemsSpec.map((item) => opts.overrides?.[item.code]?.result || "ok");
    const c = counts(results);
    const lifecycle = opts.lifecycle || "completed";
    const result = lifecycle === "missed" ? "missed" : lifecycle === "cancelled" ? c.result : c.result;
    const startedAt = atDaysAgo(opts.daysAgo, opts.hour ?? 7, 8);
    const completedAt = new Date(startedAt.getTime() + (opts.durationSec || 540) * 1000);
    const tpl = templateByType(opts.type);
    const number = lifecycle === "missed" ? null : await nextNumber(prisma, ids.companyId);
    const inspection = await prisma.driverInspection.create({
      data: {
        companyId: ids.companyId,
        number,
        vehicleId: opts.vehicleId,
        trailerId: opts.trailerId || null,
        driverId: opts.driverId || null,
        tripId: opts.tripId || null,
        templateId: tpl?.id || null,
        templateVersion: tpl?.version || 1,
        performedByName: opts.driverName,
        title: inspectionTypeLabel(opts.type),
        type: opts.type,
        lifecycle,
        result,
        status: lifecycle === "cancelled" ? "closed" : lifecycle === "missed" ? "action_required" : c.status,
        source: "seed",
        skipsCount: c.skipped,
        faultsCount: c.faults,
        problemsCount: 0,
        checkedCount: lifecycle === "missed" ? 0 : c.checked,
        totalCount: c.total,
        okCount: lifecycle === "missed" ? 0 : c.ok,
        remarksCount: lifecycle === "missed" ? 0 : c.remarks,
        criticalCount: lifecycle === "missed" ? 0 : c.critical,
        odometerKm: opts.odometerKm,
        odometerManual: Boolean(opts.odometerManual),
        durationSec: lifecycle === "completed" ? opts.durationSec || 540 : null,
        geoLat: opts.geo === false ? null : KRASNODAR.lat,
        geoLng: opts.geo === false ? null : KRASNODAR.lng,
        notes: [TAG, opts.extraNotes].filter(Boolean).join(" "),
        startedAt: lifecycle === "missed" ? null : startedAt,
        completedAt: lifecycle === "completed" ? completedAt : null,
        clientCreatedAt: startedAt,
        uploadedAt: lifecycle === "completed" ? completedAt : null,
        confirmedAt: lifecycle === "completed" ? completedAt : null,
        confirmationText: lifecycle === "completed" ? DRIVER_CONFIRMATION_TEXT : null,
        cancelledAt: lifecycle === "cancelled" ? completedAt : null,
        cancelledByUserId: lifecycle === "cancelled" ? ids.carrierUserId : null,
        cancelReason: opts.cancelReason || null,
        performedAt: startedAt,
      },
    });

    const createdItems = [];
    for (const [idx, item] of itemsSpec.entries()) {
      const over = opts.overrides?.[item.code] || {};
      const row = await prisma.driverInspectionItem.create({
        data: {
          inspectionId: inspection.id,
          templateItemId: tpl?.items.find((t) => t.code === item.code)?.id || null,
          groupKey: item.groupKey,
          groupLabel: item.groupLabel,
          code: item.code,
          label: item.label,
          sortOrder: idx,
          appliesTo: item.appliesTo,
          category: item.category,
          isTireRelated: Boolean(item.isTireRelated),
          photoRequiredOnCritical: item.photoRequiredOnCritical !== false,
          result: lifecycle === "missed" ? "pending" : over.result || "ok",
          note: over.note || null,
          tireId: over.tireId || null,
          wheelPosition: over.wheelPosition || item.wheelPositionHint || null,
          treadDepthMm: over.treadDepthMm ?? null,
          pressureBar: over.pressureBar ?? null,
          pressureManual: Boolean(over.pressureManual),
          createProblem: Boolean(over.createProblem) || over.result === "critical",
        },
      });
      createdItems.push({ ...row, photo: Boolean(over.photo) });
    }

    await prisma.driverInspectionAudit.create({
      data: {
        inspectionId: inspection.id,
        actorUserId: ids.carrierUserId,
        actorName: opts.driverName,
        action: lifecycle === "missed" ? "missed" : lifecycle === "cancelled" ? "cancelled" : "completed",
        newValue: result,
        reason: opts.cancelReason || null,
      },
    });

    for (const item of createdItems) {
      if (!item.photo) continue;
      const file = await writePhoto(inspection.id, `${item.code}.png`);
      await prisma.driverInspectionPhoto.create({
        data: {
          inspectionId: inspection.id,
          itemId: item.id,
          fileName: file.fileName,
          filePath: file.filePath,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
          capturedAt: startedAt,
        },
      });
    }

    return { inspection, items: createdItems, counts: c };
  }

  const driverName = driver?.fullName || "Козлов Дмитрий Сергеевич";
  const driverId = driver?.id || null;
  const tripId = trip?.id || null;
  const odo = Math.round(truck.odometerKm || 181300);

  const yesterdayOk = await createInspection({
    type: "pre_trip",
    daysAgo: 1,
    hour: 6,
    vehicleId: truck.id,
    trailerId: trailer.id,
    driverId,
    driverName,
    tripId,
    odometerKm: odo - 420,
    durationSec: 480,
    extraNotes: "Сравнение: вчера без замечаний",
  });

  const todayRemarks = await createInspection({
    type: "pre_trip",
    daysAgo: 0,
    hour: 6,
    vehicleId: truck.id,
    trailerId: trailer.id,
    driverId,
    driverName,
    tripId,
    odometerKm: odo,
    durationSec: 620,
    extraNotes: "Сравнение: сегодня замечание по свету",
    overrides: {
      truck_lights: { result: "remark", note: "Не горит правый габарит", photo: true },
    },
  });

  const critical = await createInspection({
    type: "pre_trip",
    daysAgo: 2,
    hour: 5,
    vehicleId: truck.id,
    trailerId: trailer.id,
    driverId,
    driverName,
    tripId,
    odometerKm: odo - 890,
    durationSec: 780,
    extraNotes: "Критический порез шины, автосоздание проблемы и запрет эксплуатации",
    overrides: {
      truck_tires: {
        result: "critical",
        note: "Порез боковины рулевой левой, корд виден",
        wheelPosition: "STEER_L",
        treadDepthMm: 4.2,
        pressureBar: 6.1,
        pressureManual: true,
        tireId: steerTire?.id || null,
        createProblem: true,
        photo: true,
      },
    },
  });

  const tireItem = critical.items.find((i) => i.code === "truck_tires");
  if (tireItem) {
    const seq = await prisma.company.update({
      where: { id: ids.companyId },
      data: { problemSeq: { increment: 1 } },
      select: { problemSeq: true },
    });
    const problem = await prisma.fleetProblem.create({
      data: {
        companyId: ids.companyId,
        number: `PR-${String(seq.problemSeq).padStart(5, "0")}`,
        vehicleId: truck.id,
        trailerId: trailer.id,
        driverId,
        tripId,
        category: "tires",
        priority: "critical",
        title: "Шины и колёса",
        description: `Порез боковины рулевой левой, корд виден ${TAG}`,
        status: "open",
        source: "pre_trip_inspection",
        sourceInspectionId: critical.inspection.id,
        operationBan: true,
        operationPermission: "banned",
        discoveredAt: critical.inspection.performedAt,
        discoveredByName: driverName,
        odometerKm: odo - 890,
        tireId: steerTire?.id || null,
        responsibleUserId: ids.carrierUserId,
        responsibleName: ids.carrierUserName,
      },
    });
    await prisma.fleetProblemEvent.createMany({
      data: [
        {
          problemId: problem.id,
          actorUserId: ids.carrierUserId,
          actorName: driverName,
          action: "created",
          message: "Создана автоматически из предрейсового осмотра",
          createdAt: critical.inspection.performedAt,
        },
        {
          problemId: problem.id,
          actorUserId: ids.carrierUserId,
          actorName: ids.carrierUserName,
          action: "operation_ban_changed",
          message: "Включён запрет эксплуатации ТС",
          createdAt: critical.inspection.performedAt,
        },
      ],
    });
    await prisma.driverInspectionItem.update({ where: { id: tireItem.id }, data: { problemId: problem.id } });
    await prisma.driverInspection.update({
      where: { id: critical.inspection.id },
      data: { problemsCount: 1, status: "problem_open" },
    });
    if (steerTire) {
      await prisma.tireEvent.create({
        data: {
          companyId: ids.companyId,
          tireId: steerTire.id,
          type: "inspection_remark",
          inspectionId: critical.inspection.id,
          problemId: problem.id,
          vehicleId: truck.id,
          positionCode: "STEER_L",
          treadMm: 4.2,
          pressureBar: 6.1,
          comment: "Порез боковины рулевой левой, корд виден",
          actorUserId: ids.carrierUserId,
          actorName: driverName,
          occurredAt: critical.inspection.performedAt,
        },
      });
    }
  }

  const missed = await createInspection({
    type: "pre_trip",
    daysAgo: 0,
    hour: 4,
    vehicleId: truck.id,
    trailerId: trailer.id,
    driverId,
    driverName,
    tripId,
    odometerKm: odo - 1280,
    lifecycle: "missed",
    extraNotes: "Обязательный предрейсовый осмотр не пройден, рейс уже начат",
    geo: false,
  });
  await prisma.inspectionTask.create({
    data: {
      companyId: ids.companyId,
      driverId,
      vehicleId: truck.id,
      trailerId: trailer.id,
      tripId,
      inspectionId: missed.inspection.id,
      type: "pre_trip",
      source: "trip_pre",
      dueAt: missed.inspection.performedAt,
      status: "missed",
      missedAt: missed.inspection.performedAt,
    },
  });

  await createInspection({
    type: "post_trip",
    daysAgo: 4,
    hour: 19,
    vehicleId: truck.id,
    trailerId: trailer.id,
    driverId,
    driverName,
    tripId,
    odometerKm: odo - 1600,
    durationSec: 510,
    extraNotes: "Послерейсовый без замечаний",
  });

  await createInspection({
    type: "daily",
    daysAgo: 5,
    hour: 8,
    vehicleId: truck.id,
    trailerId: trailer.id,
    driverId,
    driverName,
    odometerKm: odo - 2100,
    odometerManual: true,
    durationSec: 390,
    extraNotes: "Ежедневный, пробег внесён вручную",
    overrides: {
      truck_fluids: { result: "remark", note: "Уровень омывателя ниже нормы" },
    },
  });

  await createInspection({
    type: "handover",
    daysAgo: 6,
    hour: 10,
    vehicleId: truck.id,
    trailerId: trailer.id,
    driverId: driver2?.id || driverId,
    driverName: driver2?.fullName || driverName,
    odometerKm: odo - 2480,
    durationSec: 700,
    extraNotes: "Передача ТС другому водителю",
    overrides: {
      truck_cabin: { result: "remark", note: "Грязь в кабине, нужна уборка" },
      trailer_platform: { result: "remark", note: "Следы груза на площадке" },
    },
  });

  await createInspection({
    type: "receive",
    daysAgo: 7,
    hour: 9,
    vehicleId: truck.id,
    trailerId: trailer.id,
    driverId,
    driverName,
    odometerKm: odo - 2900,
    durationSec: 860,
    extraNotes: "Приём ТС, фото повреждений прицепа",
    overrides: {
      trailer_damage: { result: "remark", note: "Царапина на правом борту", photo: true },
    },
  });

  await createInspection({
    type: "unscheduled",
    daysAgo: 8,
    hour: 14,
    vehicleId: truck.id,
    trailerId: trailer.id,
    driverId,
    driverName,
    odometerKm: odo - 3200,
    durationSec: 450,
    extraNotes: "Внеплановый осмотр тягача и прицепа",
  });

  if (secondTruck) {
    await createInspection({
      type: "pre_trip",
      daysAgo: 0,
      hour: 8,
      vehicleId: secondTruck.id,
      trailerId: null,
      driverId: drivers.find((d) => d.assignedVehicleId === secondTruck.id)?.id || driverId,
      driverName: drivers.find((d) => d.assignedVehicleId === secondTruck.id)?.fullName || driverName,
      odometerKm: Math.round(secondTruck.odometerKm || 156800),
      durationSec: 360,
      extraNotes: "Осмотр второго тягача без прицепа",
    });
  }

  await createInspection({
    type: "pre_trip",
    daysAgo: 9,
    hour: 6,
    vehicleId: truck.id,
    trailerId: trailer.id,
    driverId,
    driverName,
    tripId,
    odometerKm: odo - 3600,
    durationSec: 500,
    extraNotes: "Ещё один без замечаний для истории ТС",
  });

  await createInspection({
    type: "daily",
    daysAgo: 1,
    hour: 20,
    vehicleId: truck.id,
    trailerId: null,
    driverId,
    driverName,
    odometerKm: odo - 380,
    durationSec: 240,
    extraNotes: "Аннулирован диспетчером",
    lifecycle: "cancelled",
    cancelReason: "Осмотр начат по ошибке, дубль предрейсового",
  });

  await prisma.inspectionTask.create({
    data: {
      companyId: ids.companyId,
      driverId,
      vehicleId: truck.id,
      trailerId: trailer.id,
      tripId,
      type: "pre_trip",
      source: "manual",
      dueAt: atDaysAgo(0, 22, 0),
      status: "pending",
    },
  });

  void yesterdayOk;
  void todayRemarks;

  console.log(
    `${ids.companyName}: посеяны осмотры ТЗ (${truck.truckNumber}${trailer ? ` + ${trailer.truckNumber}` : ""}${
      trip?.order?.orderNumber ? `, рейс ${trip.order.orderNumber}` : ""
    })`
  );
}
