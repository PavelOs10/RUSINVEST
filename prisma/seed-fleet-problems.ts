import { Prisma, PrismaClient } from "@prisma/client";
import { seedWarehouseModule } from "./seed-warehouse";

type SeedIds = {
  companyId: string;
  carrierUserId: string;
  carrierUserName: string;
  vehicle1Id: string;
  vehicle2Id: string;
  vehicle3Id: string;
  trailer1Id: string | null;
  trailer2Id: string | null;
  driver1Id: string | null;
  driver2Id: string | null;
  trip1Id: string | null;
};

function daysFromNow(days: number, hour = 10) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d;
}

export async function seedFleetProblemsModule(prisma: PrismaClient, ids: SeedIds) {
  const { pads, filter, tire } = await seedWarehouseModule(prisma, {
    companyId: ids.companyId,
    carrierUserId: ids.carrierUserId,
    carrierUserName: ids.carrierUserName,
    vehicle1Id: ids.vehicle1Id,
    vehicle2Id: ids.vehicle2Id,
  });

  const existing = await prisma.fleetProblem.count({ where: { companyId: ids.companyId } });
  if (existing >= 10) return;
  if (!pads || !filter || !tire) return;

  const mainWh = await prisma.warehouseLocation.findFirst({
    where: { companyId: ids.companyId, name: "Основной склад" },
  });

  await prisma.vehicle.update({
    where: { id: ids.vehicle1Id },
    data: {
      defaultProblemResponsibleUserId: ids.carrierUserId,
      defaultProblemResponsibleName: ids.carrierUserName,
    },
  });

  const reminder = await prisma.serviceReminder.create({
    data: {
      companyId: ids.companyId,
      vehicleId: ids.vehicle2Id,
      taskName: "ТО-2: замена масла и фильтров",
      intervalKm: 40000,
      remindBeforeKm: 2000,
      remindBeforeDays: 7,
      nextDueAt: daysFromNow(-3),
      nextDueOdometer: 560000,
      notifyUserName: ids.carrierUserName,
      enabled: true,
    },
  });

  const inspection = await prisma.driverInspection.create({
    data: {
      companyId: ids.companyId,
      vehicleId: ids.vehicle1Id,
      driverId: ids.driver1Id,
      performedByName: "Козлов Дмитрий Сергеевич",
      title: "Предрейсовый осмотр",
      status: "problem_open",
      faultsCount: 1,
      problemsCount: 1,
      checklistJson: [
        { id: "lights", label: "Свет / габариты", ok: true },
        { id: "tires", label: "Шины / давление", ok: true },
        { id: "brakes", label: "Тормоза", ok: false, note: "Вибрация и биение при торможении" },
        { id: "docs", label: "Документы", ok: true },
        { id: "body", label: "Кузов / повреждения", ok: true },
      ],
      notes: "Водитель отметил вибрацию педали на спуске",
      performedAt: daysFromNow(-2, 9),
    },
  });

  async function createProblem(
    data: Omit<Prisma.FleetProblemUncheckedCreateInput, "companyId" | "number">,
    events: Array<{ action: string; message: string; at?: Date }>
  ) {
    const seq = await prisma.company.update({
      where: { id: ids.companyId },
      data: { problemSeq: { increment: 1 } },
      select: { problemSeq: true },
    });
    const number = `PR-${String(seq.problemSeq).padStart(5, "0")}`;
    const problem = await prisma.fleetProblem.create({
      data: { ...data, companyId: ids.companyId, number },
    });
    for (const ev of events) {
      await prisma.fleetProblemEvent.create({
        data: {
          problemId: problem.id,
          actorUserId: ids.carrierUserId,
          actorName: ids.carrierUserName,
          action: ev.action,
          message: ev.message,
          createdAt: ev.at || data.discoveredAt || new Date(),
        },
      });
    }
    return problem;
  }

  const pBrakes = await createProblem(
    {
      vehicleId: ids.vehicle1Id,
      trailerId: ids.trailer1Id,
      driverId: ids.driver1Id,
      tripId: ids.trip1Id,
      category: "brakes",
      priority: "critical",
      title: "Тормозная система — критическая",
      description: "Вибрация и биение при торможении",
      status: "in_progress",
      source: "pre_trip_inspection",
      sourceInspectionId: inspection.id,
      operationBan: true,
      discoveredAt: daysFromNow(-2, 9),
      discoveredByName: "Козлов Д.С.",
      odometerKm: 642350,
      dueDate: daysFromNow(-1),
      responsibleUserId: ids.carrierUserId,
      responsibleName: ids.carrierUserName,
      executorType: "mechanic",
      executorName: "Сергей Петров",
    },
    [
      { action: "created", message: "Создана из предрейсового осмотра", at: daysFromNow(-2, 9) },
      { action: "operation_ban_changed", message: "Включён запрет эксплуатации ТС", at: daysFromNow(-2, 9) },
      { action: "taken", message: "Проблема принята в работу", at: daysFromNow(-2, 11) },
    ]
  );

  await prisma.fleetProblemPart.create({
    data: {
      problemId: pBrakes.id,
      sparePartId: pads.id,
      warehouseId: mainWh?.id,
      quantityReserved: 2,
      status: "reserved",
    },
  });
  await prisma.fleetProblemEvent.create({
    data: {
      problemId: pBrakes.id,
      actorUserId: ids.carrierUserId,
      actorName: ids.carrierUserName,
      action: "parts_reserved",
      message: "Резерв на складе: Тормозные колодки диск. (комплект) × 2 шт. (списание не выполнено)",
    },
  });

  await createProblem(
    {
      vehicleId: ids.vehicle2Id,
      driverId: ids.driver2Id,
      category: "engine",
      priority: "high",
      title: "Двигатель — высокая",
      description: "Повышенный расход масла",
      status: "in_progress",
      source: "manual",
      discoveredAt: daysFromNow(-1, 8),
      discoveredByName: "Новиков И.П.",
      odometerKm: 812900,
      dueDate: daysFromNow(1),
      responsibleName: "Алексей Смирнов",
      executorType: "external",
      executorName: "СТО «ТракСервис»",
    },
    [
      { action: "created", message: "Создана вручную" },
      { action: "taken", message: "Проблема принята в работу" },
      { action: "executor_assigned", message: "Назначен исполнитель: СТО «ТракСервис»" },
    ]
  );

  await createProblem(
    {
      vehicleId: ids.vehicle1Id,
      driverId: ids.driver1Id,
      category: "tires",
      priority: "medium",
      title: "Шины — средняя",
      description: "Износ протектора правой оси",
      status: "open",
      source: "manual",
      discoveredAt: daysFromNow(-1, 18),
      discoveredByName: "Козлов Д.С.",
      odometerKm: 521100,
      dueDate: daysFromNow(3),
      responsibleName: "Дмитрий Волков",
    },
    [{ action: "created", message: "Создана вручную" }]
  );

  await createProblem(
    {
      vehicleId: ids.vehicle2Id,
      driverId: ids.driver2Id,
      category: "electrical",
      priority: "low",
      title: "Электрика — низкая",
      description: "Не работает правый габарит",
      status: "open",
      source: "post_trip_inspection",
      discoveredAt: daysFromNow(-2, 14),
      discoveredByName: "Новиков И.П.",
      odometerKm: 433200,
      dueDate: daysFromNow(6),
      responsibleName: "Олег Николаев",
    },
    [{ action: "created", message: "Создана из послерейсового осмотра" }]
  );

  await createProblem(
    {
      vehicleId: ids.vehicle3Id,
      category: "chassis",
      priority: "medium",
      title: "Подвеска — средняя",
      description: "Стук в передней левой стойке",
      status: "in_progress",
      source: "manual",
      discoveredAt: daysFromNow(-3, 11),
      discoveredByName: "Петров С.",
      odometerKm: 701450,
      dueDate: daysFromNow(2),
      responsibleName: "Алексей Смирнов",
    },
    [
      { action: "created", message: "Создана вручную" },
      { action: "taken", message: "Проблема принята в работу" },
    ]
  );

  await createProblem(
    {
      vehicleId: ids.vehicle2Id,
      trailerId: ids.trailer2Id,
      driverId: ids.driver2Id,
      category: "trailer",
      priority: "critical",
      title: "Прицеп — критическая",
      description: "Повреждена тормозная магистраль",
      status: "open",
      source: "driver_mobile",
      tripId: ids.trip1Id,
      operationBan: true,
      discoveredAt: daysFromNow(-2, 9),
      discoveredByName: "Новиков И.П.",
      odometerKm: 901200,
      dueDate: daysFromNow(-2),
      responsibleUserId: ids.carrierUserId,
      responsibleName: ids.carrierUserName,
    },
    [
      { action: "created", message: "Создана водителем во время рейса" },
      { action: "operation_ban_changed", message: "Включён запрет эксплуатации ТС" },
    ]
  );

  await createProblem(
    {
      vehicleId: ids.vehicle3Id,
      category: "documents",
      priority: "low",
      title: "Документы — низкая",
      description: "Истекает ТО",
      status: "open",
      source: "planned_maintenance",
      sourceReminderId: reminder.id,
      discoveredAt: daysFromNow(-4, 8),
      discoveredByName: "Система",
      odometerKm: 123600,
      dueDate: daysFromNow(22),
      responsibleName: "Ольга Белова",
    },
    [{ action: "created", message: "Создана из планового обслуживания" }]
  );

  const pResolved = await createProblem(
    {
      vehicleId: ids.vehicle2Id,
      category: "transmission",
      priority: "high",
      title: "КПП — высокая",
      description: "Затруднённое включение 3 передачи",
      status: "resolved",
      source: "manual",
      discoveredAt: daysFromNow(-5, 10),
      discoveredByName: ids.carrierUserName,
      odometerKm: 555000,
      dueDate: daysFromNow(1),
      responsibleUserId: ids.carrierUserId,
      responsibleName: ids.carrierUserName,
      executorType: "external",
      executorName: "СТО «ЮгТрак»",
      repairDescription: "Замена синхронизатора 3 передачи, регулировка кулисы.",
      repairedAt: daysFromNow(-1, 16),
      repairOdometerKm: 555280,
      laborCost: new Prisma.Decimal(42000),
      partsCost: new Prisma.Decimal(0),
      totalCost: new Prisma.Decimal(42000),
      resolvedAt: daysFromNow(-1, 16),
    },
    [
      { action: "created", message: "Создана вручную" },
      { action: "executor_assigned", message: "Назначен исполнитель: СТО «ЮгТрак»" },
      { action: "repair_completed", message: "Ремонт завершён исполнителем СТО «ЮгТрак». Ожидает подтверждения ответственного." },
    ]
  );

  const pClosed = await createProblem(
    {
      vehicleId: ids.vehicle3Id,
      category: "body",
      priority: "medium",
      title: "Кузов — средняя",
      description: "Трещина обтекателя",
      status: "closed",
      source: "manual",
      discoveredAt: daysFromNow(-12, 9),
      discoveredByName: ids.carrierUserName,
      odometerKm: 98000,
      dueDate: daysFromNow(-8),
      responsibleUserId: ids.carrierUserId,
      responsibleName: ids.carrierUserName,
      executorType: "mechanic",
      executorName: "Иван механик",
      repairDescription: "Замена обтекателя, покраска.",
      repairedAt: daysFromNow(-9, 15),
      repairOdometerKm: 98200,
      laborCost: new Prisma.Decimal(15000),
      partsCost: new Prisma.Decimal(2100),
      totalCost: new Prisma.Decimal(17100),
      resolvedAt: daysFromNow(-9, 15),
      closedAt: daysFromNow(-8, 11),
      closedByUserId: ids.carrierUserId,
    },
    [
      { action: "created", message: "Создана вручную" },
      { action: "repair_completed", message: "Ремонт завершён" },
    ]
  );

  await prisma.fleetProblemPart.create({
    data: {
      problemId: pClosed.id,
      sparePartId: filter.id,
      warehouseId: mainWh?.id,
      quantityReserved: 1,
      quantityUsed: 1,
      status: "used",
    },
  });

  const lastWo = await prisma.workOrder.findFirst({
    where: { companyId: ids.companyId },
    orderBy: { orderNumber: "desc" },
    select: { orderNumber: true },
  });
  const workOrder = await prisma.workOrder.create({
    data: {
      companyId: ids.companyId,
      vehicleId: ids.vehicle3Id,
      orderNumber: (lastWo?.orderNumber ?? 0) + 1,
      status: "done",
      tasks: `${pClosed.title}\n${pClosed.repairDescription}\nИсточник: проблема ${pClosed.number}`,
      cost: new Prisma.Decimal(17100),
      createdByName: ids.carrierUserName,
      responsibleName: ids.carrierUserName,
      labels: pClosed.number,
      workStartedAt: pClosed.discoveredAt,
      workEndedAt: pClosed.repairedAt,
    },
  });
  await prisma.fleetProblem.update({ where: { id: pClosed.id }, data: { workOrderId: workOrder.id } });
  await prisma.vehicleExpense.create({
    data: {
      companyId: ids.companyId,
      vehicleId: ids.vehicle3Id,
      fleetProblemId: pClosed.id,
      workOrderId: workOrder.id,
      category: "repair",
      title: `${pClosed.number}: ${pClosed.title}`,
      amount: new Prisma.Decimal(17100),
      occurredAt: pClosed.repairedAt || new Date(),
    },
  });
  await prisma.fleetProblemEvent.create({
    data: {
      problemId: pClosed.id,
      actorUserId: ids.carrierUserId,
      actorName: ids.carrierUserName,
      action: "closed",
      message: `Проблема закрыта. Создана запись сервисной книжки №${workOrder.orderNumber}, расходы ТС 17 100 ₽.`,
    },
  });

  await createProblem(
    {
      vehicleId: ids.vehicle1Id,
      driverId: ids.driver1Id,
      tripId: ids.trip1Id,
      category: "other",
      priority: "medium",
      title: "Посторонний шум в рейсе",
      description: "Водитель сообщил о шуме со стороны редуктора на трассе",
      status: "open",
      source: "driver_mobile",
      discoveredAt: daysFromNow(0, 7),
      discoveredByName: "Козлов Дмитрий",
      odometerKm: 766210,
      dueDate: daysFromNow(4),
      responsibleUserId: ids.carrierUserId,
      responsibleName: ids.carrierUserName,
    },
    [{ action: "created", message: "Создана водителем во время рейса" }]
  );

  const tireWh = await prisma.sparePartBalance.findFirst({
    where: { sparePartId: tire.id, quantity: { gt: 0 } },
    orderBy: { quantity: "desc" },
  });
  if (tireWh) {
    await prisma.sparePartBalance.update({
      where: { id: tireWh.id },
      data: { reservedQuantity: { increment: 1 } },
    });
    await prisma.sparePart.update({
      where: { id: tire.id },
      data: { reservedQuantity: { increment: 1 } },
    });
    await prisma.sparePartMovement.create({
      data: {
        companyId: ids.companyId,
        sparePartId: tire.id,
        type: "reserve",
        occurredAt: new Date(),
        quantity: 1,
        quantityDelta: 0,
        reservedDelta: 1,
        fromWarehouseId: tireWh.warehouseId,
        actorUserId: ids.carrierUserId,
        actorName: ids.carrierUserName,
        vehicleId: ids.vehicle1Id,
        basis: "Ожидание ремонта",
        comment: "Порез боковины",
        quantityAfter: tireWh.quantity,
        reservedAfter: tireWh.reservedQuantity + 1,
      },
    });
  }
  const pTiresWait = await createProblem(
    {
      vehicleId: ids.vehicle1Id,
      category: "tires",
      priority: "high",
      title: "Замена шины ведущей оси",
      description: "Порез боковины, ожидает запчасть со склада",
      status: "open",
      waitingReason: "waiting_parts",
      source: "manual",
      discoveredAt: daysFromNow(-1, 12),
      discoveredByName: ids.carrierUserName,
      odometerKm: 766500,
      dueDate: daysFromNow(2),
      responsibleName: "Дмитрий Волков",
    },
    [{ action: "created", message: "Создана вручную" }]
  );
  await prisma.fleetProblemPart.create({
    data: {
      problemId: pTiresWait.id,
      sparePartId: tire.id,
      warehouseId: tireWh?.warehouseId,
      quantityReserved: 1,
      status: "reserved",
    },
  });

  void pResolved;
  void pads;
}
