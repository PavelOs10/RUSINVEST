import { Prisma, PrismaClient } from "@prisma/client";
import { SERVICE_TASK_CATALOG } from "../src/lib/planned-maintenance-options";

type SeedIds = {
  companyId: string;
  carrierUserId: string;
  carrierUserName: string;
  carrierUserEmail?: string;
};

function daysAgo(days: number, hour = 9) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 12, 0, 0);
  return d;
}

function hoursAgo(hours: number) {
  return new Date(Date.now() - hours * 3600_000);
}

const EXTRA_TRUCKS: Array<{
  truckNumber: string;
  displayName: string;
  make: string;
  model: string;
  odometerKm: number;
  engineHours?: number;
  gpsEnabled: boolean;
  odometerSource: "glonass" | "inspection" | "manual";
  avgDailyKm: number;
  garageNumber: string;
}> = [
  { truckNumber: "Е277ХН193", displayName: "DAF XF", make: "DAF", model: "XF", odometerKm: 181300, gpsEnabled: true, odometerSource: "glonass", avgDailyKm: 410, garageNumber: "101" },
  { truckNumber: "К412ОР193", displayName: "DAF XF", make: "DAF", model: "XF", odometerKm: 204800, gpsEnabled: true, odometerSource: "glonass", avgDailyKm: 390, garageNumber: "102" },
  { truckNumber: "М508СТ93", displayName: "Scania R500", make: "Scania", model: "R500", odometerKm: 312400, gpsEnabled: false, odometerSource: "inspection", avgDailyKm: 360, garageNumber: "103" },
  { truckNumber: "О901УХ23", displayName: "Volvo FH", make: "Volvo", model: "FH", odometerKm: 428900, gpsEnabled: true, odometerSource: "glonass", avgDailyKm: 420, garageNumber: "104" },
  { truckNumber: "Р233КК61", displayName: "MAN TGX", make: "MAN", model: "TGX", odometerKm: 156200, engineHours: 9840, gpsEnabled: false, odometerSource: "manual", avgDailyKm: 280, garageNumber: "105" },
  { truckNumber: "С144ВЕ777", displayName: "Mercedes Actros", make: "Mercedes-Benz", model: "Actros", odometerKm: 98050, gpsEnabled: true, odometerSource: "glonass", avgDailyKm: 450, garageNumber: "106" },
  { truckNumber: "Т671НА161", displayName: "КАМАЗ 5490", make: "КАМАЗ", model: "5490", odometerKm: 267800, gpsEnabled: false, odometerSource: "inspection", avgDailyKm: 310, garageNumber: "107" },
  { truckNumber: "У088МР93", displayName: "Iveco Stralis", make: "Iveco", model: "Stralis", odometerKm: 190440, engineHours: 12100, gpsEnabled: true, odometerSource: "glonass", avgDailyKm: 330, garageNumber: "108" },
];

async function ensureDueAcceptanceSample(prisma: PrismaClient, companyId: string, demoFleet: boolean) {
  if (!demoFleet) return;
  const pads = await prisma.serviceReminder.findFirst({
    where: { companyId, taskType: "brake_pads" },
    include: { vehicle: { select: { id: true, odometerKm: true, odometerSource: true, engineHours: true } } },
  });
  if (!pads) return;
  let odo = pads.vehicle.odometerKm;
  if (odo == null) {
    odo = 156200;
    await prisma.vehicle.update({
      where: { id: pads.vehicleId },
      data: {
        odometerKm: odo,
        engineHours: pads.vehicle.engineHours ?? 9840,
        odometerSource: pads.vehicle.odometerSource || "manual",
        odometerUpdatedAt: hoursAgo(4),
      },
    });
  }
  await prisma.serviceReminder.update({
    where: { id: pads.id },
    data: {
      nextDueOdometer: odo + 200,
      remindBeforeKm: 2000,
      enabled: true,
    },
  });
}

export async function seedPlannedMaintenanceModule(prisma: PrismaClient, ids: SeedIds) {
  const company = await prisma.company.findUnique({ where: { id: ids.companyId }, select: { companyName: true } });
  const demoFleet = /демо|трансконтейнер|русинвест/i.test(company?.companyName || "");

  await ensureDueAcceptanceSample(prisma, ids.companyId, demoFleet);

  const existing = await prisma.serviceReminder.count({ where: { companyId: ids.companyId, taskType: { not: "other" } } });
  if (existing >= 12) return;

  const existingNames = new Set(
    (await prisma.serviceTaskCatalog.findMany({ where: { companyId: ids.companyId }, select: { name: true } })).map((r) => r.name)
  );
  await prisma.serviceTaskCatalog.createMany({
    data: SERVICE_TASK_CATALOG.filter((t) => !existingNames.has(t.label)).map((t) => ({
      companyId: ids.companyId,
      name: t.label,
      taskType: t.value,
      isSystem: true,
      defaultIntervalKm: t.intervalKm,
      defaultIntervalMonths: t.intervalMonths,
      estimatedLaborCost: new Prisma.Decimal(t.labor),
    })),
  });
  const catalog = await prisma.serviceTaskCatalog.findMany({ where: { companyId: ids.companyId } });
  const byType = (t: string) => catalog.find((c) => c.taskType === t);

  const trucks = await prisma.vehicle.findMany({
    where: { companyId: ids.companyId, vehicleKind: "truck" },
    orderBy: { truckNumber: "asc" },
  });

  for (const spec of EXTRA_TRUCKS) {
    if (!demoFleet) break;
    const found = trucks.find((t) => t.truckNumber.replace(/\s/g, "") === spec.truckNumber.replace(/\s/g, ""));
    if (found) continue;
    const created = await prisma.vehicle.create({
      data: {
        companyId: ids.companyId,
        truckNumber: spec.truckNumber,
        vehicleKind: "truck",
        displayName: spec.displayName,
        make: spec.make,
        model: spec.model,
        makeModel: `${spec.make} ${spec.model}`,
        manufactureYear: 2020,
        odometerKm: spec.odometerKm,
        engineHours: spec.engineHours ?? null,
        gpsEnabled: spec.gpsEnabled,
        odometerSource: spec.odometerSource,
        odometerUpdatedAt: spec.odometerSource === "glonass" ? hoursAgo(2) : daysAgo(1, 8),
        avgDailyKm: spec.avgDailyKm,
        garageNumber: spec.garageNumber,
        bodyType: "tractor",
        ownershipType: "own",
        vehicleGroup: "Юг",
        fleetStatus: "active",
        vehicleType: "container_truck",
        containerTypesSupported: ["ft40"],
        payloadTons: 28,
        currentCity: "Новороссийск",
        availabilityStatus: "free",
        defaultProblemResponsibleUserId: ids.carrierUserId,
        defaultProblemResponsibleName: ids.carrierUserName,
      },
    });
    trucks.push(created);
  }

  await prisma.vehicle.updateMany({
    where: { companyId: ids.companyId, gpsEnabled: true, odometerSource: null },
    data: { odometerSource: "glonass", odometerUpdatedAt: hoursAgo(3), avgDailyKm: 400 },
  });

  const dafA = trucks.find((t) => t.displayName?.includes("DAF") && t.truckNumber.includes("277")) || trucks.find((t) => t.make === "DAF");
  const dafB = trucks.filter((t) => t.displayName?.includes("DAF") || t.make === "DAF")[1];
  const volvo = trucks.find((t) => (t.displayName || "").includes("Volvo")) || trucks[0];
  const man =
    trucks.find((t) => t.truckNumber.replace(/\s/g, "") === "Р233КК61") ||
    trucks.find((t) => (t.displayName || "").includes("MAN") && t.odometerKm != null) ||
    trucks.find((t) => (t.displayName || "").includes("MAN")) ||
    trucks[1];
  const actros = trucks.find((t) => (t.displayName || "").includes("Actros")) || trucks[2];
  const scania = trucks.find((t) => (t.displayName || "").includes("Scania"));
  const kamaz = trucks.find((t) => (t.displayName || "").includes("КАМАЗ"));
  const iveco = trucks.find((t) => (t.displayName || "").includes("Iveco"));
  const manHours = trucks.find((t) => t.engineHours != null) || man;

  const oil = await prisma.sparePart.findFirst({ where: { companyId: ids.companyId, name: { contains: "Масло моторное" } } });
  const oilFilter = await prisma.sparePart.findFirst({ where: { companyId: ids.companyId, OR: [{ article: "W950/26" }, { name: { contains: "масляный" } }] } });
  const fuelFilter = await prisma.sparePart.findFirst({ where: { companyId: ids.companyId, name: { contains: "Топливный фильтр" } } });
  const airFilter = await prisma.sparePart.findFirst({ where: { companyId: ids.companyId, name: { contains: "Воздушный" } } });
  const pads = await prisma.sparePart.findFirst({ where: { companyId: ids.companyId, name: { contains: "колод" } } });

  let template = await prisma.serviceReminderTemplate.findFirst({
    where: { companyId: ids.companyId, name: "Регламент DAF XF" },
  });
  if (!template) {
    template = await prisma.serviceReminderTemplate.create({
      data: { companyId: ids.companyId, name: "Регламент DAF XF", make: "DAF", model: "XF" },
    });
  }
  await prisma.serviceReminderTemplateTask.deleteMany({ where: { templateId: template.id } });
  await prisma.serviceReminderTemplateTask.createMany({
    data: [
      { templateId: template.id, catalogTaskId: byType("engine_oil")?.id, taskName: "Замена масла двигателя", taskType: "engine_oil", intervalKm: 20000, intervalMonths: 12, remindBeforeKm: 2000, remindBeforeDays: 14, estimatedLaborCost: new Prisma.Decimal(4500), estimatedPartsCost: new Prisma.Decimal(11000), sortOrder: 0 },
      { templateId: template.id, catalogTaskId: byType("oil_filter")?.id, taskName: "Замена масляного фильтра", taskType: "oil_filter", intervalKm: 20000, intervalMonths: 12, remindBeforeKm: 2000, remindBeforeDays: 14, estimatedLaborCost: new Prisma.Decimal(800), sortOrder: 1 },
    ],
  });

  async function rule(opts: {
    vehicleId: string;
    taskType: string;
    taskName: string;
    intervalKm?: number;
    intervalEngineHours?: number;
    intervalMonths?: number;
    lastDoneAt: Date;
    lastDoneOdometer?: number;
    lastDoneEngineHours?: number;
    nextDueAt?: Date;
    nextDueOdometer?: number;
    nextDueEngineHours?: number;
    enabled?: boolean;
    templateId?: string;
    labor?: number;
    partsCost?: number;
    materials?: Array<{ sparePartId: string; qty: number }>;
  }) {
    const dup = await prisma.serviceReminder.findFirst({
      where: { companyId: ids.companyId, vehicleId: opts.vehicleId, taskName: opts.taskName },
    });
    if (dup) return dup;
    const created = await prisma.serviceReminder.create({
      data: {
        companyId: ids.companyId,
        vehicleId: opts.vehicleId,
        catalogTaskId: byType(opts.taskType)?.id,
        templateId: opts.templateId,
        taskName: opts.taskName,
        taskType: opts.taskType,
        enabled: opts.enabled !== false,
        intervalKm: opts.intervalKm ?? null,
        intervalEngineHours: opts.intervalEngineHours ?? null,
        intervalMonths: opts.intervalMonths ?? null,
        remindBeforeKm: opts.intervalKm ? 2000 : null,
        remindBeforeHours: opts.intervalEngineHours ? 20 : null,
        remindBeforeDays: 14,
        emailNotify: true,
        notifyUserName: ids.carrierUserName,
        responsibleUserId: ids.carrierUserId,
        responsibleName: ids.carrierUserName,
        lastDoneAt: opts.lastDoneAt,
        lastDoneOdometer: opts.lastDoneOdometer ?? null,
        lastDoneEngineHours: opts.lastDoneEngineHours ?? null,
        nextDueAt: opts.nextDueAt ?? null,
        nextDueOdometer: opts.nextDueOdometer ?? null,
        nextDueEngineHours: opts.nextDueEngineHours ?? null,
        estimatedLaborCost: opts.labor != null ? new Prisma.Decimal(opts.labor) : null,
        estimatedPartsCost: opts.partsCost != null ? new Prisma.Decimal(opts.partsCost) : null,
      },
    });
    if (opts.materials?.length) {
      await prisma.serviceReminderMaterial.createMany({
        data: opts.materials.map((m) => ({
          reminderId: created.id,
          sparePartId: m.sparePartId,
          quantityRequired: m.qty,
          estimatedUnitCost: null,
        })),
      });
    }
    return created;
  }

  if (dafA) {
    const v = await prisma.vehicle.findUnique({ where: { id: dafA.id } });
    const odo = v?.odometerKm || 181300;
    await rule({
      vehicleId: dafA.id,
      taskType: "engine_oil",
      taskName: "Замена масла двигателя",
      intervalKm: 20000,
      intervalMonths: 12,
      lastDoneAt: daysAgo(40),
      lastDoneOdometer: odo - 16300,
      nextDueOdometer: odo + 3700,
      nextDueAt: daysAgo(-9),
      templateId: template.id,
      labor: 4500,
      partsCost: 11000,
      materials: [
        oil ? { sparePartId: oil.id, qty: 1 } : null,
        oilFilter ? { sparePartId: oilFilter.id, qty: 1 } : null,
        fuelFilter ? { sparePartId: fuelFilter.id, qty: 2 } : null,
      ].filter(Boolean) as Array<{ sparePartId: string; qty: number }>,
    });
  }

  if (dafB) {
    const v = await prisma.vehicle.findUnique({ where: { id: dafB.id } });
    const odo = v?.odometerKm || 204800;
    await rule({
      vehicleId: dafB.id,
      taskType: "oil_filter",
      taskName: "Замена масляного фильтра",
      intervalKm: 20000,
      lastDoneAt: daysAgo(90),
      lastDoneOdometer: odo - 22400,
      nextDueOdometer: odo - 2400,
      nextDueAt: daysAgo(6),
      templateId: template.id,
      labor: 800,
      materials: oilFilter ? [{ sparePartId: oilFilter.id, qty: 1 }] : [],
    });
  }

  if (volvo) {
    const v = await prisma.vehicle.findUnique({ where: { id: volvo.id } });
    const odo = v?.odometerKm || 766000;
    await rule({
      vehicleId: volvo.id,
      taskType: "fuel_filter",
      taskName: "Замена топливного фильтра",
      intervalKm: 40000,
      lastDoneAt: daysAgo(10),
      lastDoneOdometer: odo - 8000,
      nextDueOdometer: odo + 32000,
      nextDueAt: daysAgo(-70),
      labor: 1200,
      materials: fuelFilter ? [{ sparePartId: fuelFilter.id, qty: 1 }] : [],
    });
  }

  if (man) {
    const v = await prisma.vehicle.findUnique({ where: { id: man.id } });
    let odo = v?.odometerKm ?? null;
    if (odo == null) {
      odo = 156200;
      await prisma.vehicle.update({
        where: { id: man.id },
        data: {
          odometerKm: odo,
          engineHours: v?.engineHours ?? 9840,
          odometerSource: v?.odometerSource || "manual",
          odometerUpdatedAt: hoursAgo(4),
        },
      });
    }
    const odoValue = odo ?? 156200;
    await rule({
      vehicleId: man.id,
      taskType: "brake_pads",
      taskName: "Замена тормозных колодок",
      intervalKm: 80000,
      lastDoneAt: daysAgo(200),
      lastDoneOdometer: odoValue - 79800,
      nextDueOdometer: odoValue + 200,
      labor: 5200,
      partsCost: 12500,
      materials: pads ? [{ sparePartId: pads.id, qty: 1 }] : [],
    });
  }

  if (actros) {
    const v = await prisma.vehicle.findUnique({ where: { id: actros.id } });
    const odo = v?.odometerKm || 123600;
    await rule({
      vehicleId: actros.id,
      taskType: "coolant",
      taskName: "Замена охлаждающей жидкости",
      intervalMonths: 24,
      lastDoneAt: daysAgo(700),
      lastDoneOdometer: odo - 90000,
      nextDueAt: daysAgo(12),
      labor: 3500,
    });
  }

  if (manHours) {
    const v = await prisma.vehicle.findUnique({ where: { id: manHours.id } });
    const hours = v?.engineHours || 9840;
    await rule({
      vehicleId: manHours.id,
      taskType: "dryer",
      taskName: "Обслуживание осушителя",
      intervalEngineHours: 500,
      lastDoneAt: daysAgo(20),
      lastDoneEngineHours: hours - 80,
      nextDueEngineHours: hours + 420,
      labor: 2800,
    });
  }

  if (scania) {
    const v = await prisma.vehicle.findUnique({ where: { id: scania.id } });
    const odo = v?.odometerKm || 312400;
    await rule({
      vehicleId: scania.id,
      taskType: "air_filter",
      taskName: "Замена воздушного фильтра",
      intervalKm: 40000,
      lastDoneAt: daysAgo(5),
      lastDoneOdometer: odo - 2000,
      nextDueOdometer: odo + 38000,
      labor: 900,
      materials: airFilter ? [{ sparePartId: airFilter.id, qty: 1 }] : [],
    });
  }

  if (kamaz) {
    await rule({
      vehicleId: kamaz.id,
      taskType: "gearbox_oil",
      taskName: "Замена масла КПП",
      intervalKm: 120000,
      intervalMonths: 24,
      lastDoneAt: daysAgo(400),
      lastDoneOdometer: (kamaz.odometerKm || 267800) - 118000,
      nextDueOdometer: (kamaz.odometerKm || 267800) + 2000,
      nextDueAt: daysAgo(-20),
      labor: 6500,
    });
  }

  if (iveco) {
    await rule({
      vehicleId: iveco.id,
      taskType: "belts",
      taskName: "Замена ремней",
      intervalKm: 100000,
      lastDoneAt: daysAgo(15),
      lastDoneOdometer: (iveco.odometerKm || 190440) - 4000,
      nextDueOdometer: (iveco.odometerKm || 190440) + 96000,
      enabled: false,
      labor: 4200,
    });
  }

  const rest = trucks.filter((t) => ![dafA?.id, dafB?.id, volvo?.id, man?.id, actros?.id, scania?.id, kamaz?.id, iveco?.id, manHours?.id].includes(t.id));
  for (const t of rest.slice(0, 3)) {
    const odo = t.odometerKm || 100000;
    await rule({
      vehicleId: t.id,
      taskType: "engine_oil",
      taskName: "Замена масла двигателя",
      intervalKm: 20000,
      intervalMonths: 12,
      lastDoneAt: daysAgo(25),
      lastDoneOdometer: odo - 5000,
      nextDueOdometer: odo + 15000,
      nextDueAt: daysAgo(-200),
      labor: 4500,
    });
  }

  const chain = await prisma.serviceReminder.findFirst({
    where: { companyId: ids.companyId, vehicleId: volvo?.id, taskName: "Замена топливного фильтра" },
  });
  const alreadyDone = chain
    ? await prisma.serviceReminderCompletion.count({ where: { reminderId: chain.id } })
    : 0;
  if (chain && alreadyDone === 0 && volvo) {
    const performedAt = daysAgo(2, 11);
    const odo = volvo.odometerKm || 766000;
    const lastWo = await prisma.workOrder.findFirst({
      where: { companyId: ids.companyId },
      orderBy: { orderNumber: "desc" },
      select: { orderNumber: true },
    });
    const workOrder = await prisma.workOrder.create({
      data: {
        companyId: ids.companyId,
        vehicleId: volvo.id,
        orderNumber: (lastWo?.orderNumber ?? 0) + 1,
        status: "done",
        tasks: "Замена топливного фильтра\nИсполнитель: СТО «Юг-Сервис»\nИсточник: плановое обслуживание",
        cost: new Prisma.Decimal(7900),
        createdByName: ids.carrierUserName,
        responsibleName: ids.carrierUserName,
        supplierName: "СТО «Юг-Сервис»",
        labels: "planned_maintenance",
        workStartedAt: performedAt,
        workEndedAt: performedAt,
      },
    });
    const completion = await prisma.serviceReminderCompletion.create({
      data: {
        companyId: ids.companyId,
        reminderId: chain.id,
        vehicleId: volvo.id,
        workOrderId: workOrder.id,
        performedAt,
        odometerKm: odo,
        works: "Замена топливного фильтра, контроль герметичности магистрали",
        executorName: "СТО «Юг-Сервис»",
        laborCost: new Prisma.Decimal(1200),
        partsCost: new Prisma.Decimal(3400),
        comment: "Сквозной сценарий: напоминание → ТО → склад → книжка → расходы ТС",
        createdByName: ids.carrierUserName,
      },
    });
    await prisma.vehicleExpense.create({
      data: {
        companyId: ids.companyId,
        vehicleId: volvo.id,
        workOrderId: workOrder.id,
        serviceCompletionId: completion.id,
        category: "repair",
        title: "ТО: работы · Замена топливного фильтра",
        amount: new Prisma.Decimal(1200),
        occurredAt: performedAt,
      },
    });
    await prisma.vehicleExpense.create({
      data: {
        companyId: ids.companyId,
        vehicleId: volvo.id,
        workOrderId: workOrder.id,
        serviceCompletionId: completion.id,
        category: "parts",
        title: "ТО: материалы · Замена топливного фильтра",
        amount: new Prisma.Decimal(3400),
        occurredAt: performedAt,
      },
    });
    if (fuelFilter) {
      const mainWh = await prisma.warehouseLocation.findFirst({ where: { companyId: ids.companyId, name: "Основной склад" } });
      const bal = mainWh
        ? await prisma.sparePartBalance.findFirst({ where: { sparePartId: fuelFilter.id, warehouseId: mainWh.id } })
        : null;
      if (bal && mainWh) {
        await prisma.sparePartBalance.update({
          where: { id: bal.id },
          data: { quantity: { decrement: 1 } },
        });
        await prisma.sparePart.update({
          where: { id: fuelFilter.id },
          data: { quantity: { decrement: 1 } },
        });
        await prisma.sparePartMovement.create({
          data: {
            companyId: ids.companyId,
            sparePartId: fuelFilter.id,
            type: "write_off",
            quantity: 1,
            quantityDelta: -1,
            fromWarehouseId: mainWh.id,
            actorUserId: ids.carrierUserId,
            actorName: ids.carrierUserName,
            basis: "Списание в плановое ТО · Замена топливного фильтра",
            vehicleId: volvo.id,
            workOrderId: workOrder.id,
            reminderId: chain.id,
            completionId: completion.id,
            quantityAfter: bal.quantity - 1,
            reservedAfter: bal.reservedQuantity,
          },
        });
        await prisma.serviceReminderCompletionPart.create({
          data: {
            completionId: completion.id,
            sparePartId: fuelFilter.id,
            warehouseId: mainWh.id,
            quantity: 1,
            unitCost: new Prisma.Decimal(3400),
            totalCost: new Prisma.Decimal(3400),
          },
        });
      }
    }
    await prisma.serviceReminder.update({
      where: { id: chain.id },
      data: {
        lastDoneAt: performedAt,
        lastDoneOdometer: odo,
        nextDueOdometer: odo + 40000,
        nextDueAt: daysAgo(-350),
      },
    });
    const openProblem = await prisma.fleetProblem.findFirst({
      where: { companyId: ids.companyId, vehicleId: volvo.id, status: { in: ["open", "in_progress"] } },
    });
    if (openProblem) {
      await prisma.fleetProblem.update({
        where: { id: openProblem.id },
        data: {
          status: "resolved",
          repairDescription: "Устранено в рамках планового обслуживания: замена топливного фильтра",
          repairedAt: performedAt,
          repairOdometerKm: odo,
          executorType: "external",
          executorName: "СТО «Юг-Сервис»",
          resolvedAt: performedAt,
        },
      });
      await prisma.serviceReminderCompletion.update({
        where: { id: completion.id },
        data: { resolvedProblemIds: [openProblem.id] },
      });
    }
  }

  await ensureDueAcceptanceSample(prisma, ids.companyId, demoFleet);
}
