import { Prisma, PrismaClient } from "@prisma/client";

type SeedIds = {
  companyId: string;
  companyName: string;
  carrierUserId: string;
  carrierUserName: string;
};

function daysAgo(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(11, 20, 0, 0);
  return d;
}

function hoursFrom(base: Date, hours: number) {
  return new Date(base.getTime() + hours * 3600000);
}

export async function seedAccidentsModule(prisma: PrismaClient, ids: SeedIds) {
  const existing = await prisma.accident.count({
    where: { companyId: ids.companyId, caseNumber: { startsWith: "INC-ACC-" } },
  });
  if (existing >= 8) {
    console.log(`${ids.companyName}: демо-ДТП уже есть (${existing}), не затираем`);
    return;
  }

  const truck = await prisma.vehicle.findFirst({
    where: { companyId: ids.companyId, vehicleKind: { not: "trailer" } },
    include: { assignedTrailer: true, driver: true },
  });
  const truck2 = await prisma.vehicle.findFirst({
    where: { companyId: ids.companyId, vehicleKind: { not: "trailer" }, id: { not: truck?.id || "" } },
  });
  const trailer = await prisma.vehicle.findFirst({ where: { companyId: ids.companyId, vehicleKind: "trailer" } });
  const driver = await prisma.driver.findFirst({ where: { companyId: ids.companyId } });
  const driver2 = await prisma.driver.findFirst({
    where: { companyId: ids.companyId, id: { not: driver?.id || "" } },
  });
  if (!truck || !driver) {
    console.log(`${ids.companyName}: нет ТС или водителя для посева ДТП`);
    return;
  }

  const trip = await prisma.trip.findFirst({
    where: { carrierCompanyId: ids.companyId, assignedVehicleId: truck.id },
    include: { order: { select: { orderNumber: true, carrierInternalNumber: true, cargoName: true, containerNumbers: true } } },
  });

  const specs: Array<Prisma.AccidentUncheckedCreateInput> = [
    {
      companyId: ids.companyId,
      caseNumber: "INC-ACC-000001",
      vehicleId: truck.id,
      trailerId: trailer?.id || truck.assignedTrailerId,
      driverId: driver.id,
      tripId: trip?.id || null,
      eventType: "accident",
      occurredAt: daysAgo(1),
      address: "М-4 «Дон», 154 км",
      geoLat: 47.2313,
      geoLng: 39.723,
      geoSource: "glonass",
      status: "new",
      vehicleState: "unavailable",
      canContinue: "no",
      severity: "serious",
      injured: "no",
      registrationMethod: "gibdd",
      description: "Новое ДТП, материалы ещё собираются.",
      nextAction: "Проверить материалы и комплект документов",
      nextActionDueAt: hoursFrom(new Date(), 8),
      responsibleName: ids.carrierUserName,
      vehiclePlate: truck.truckNumber,
      vehicleMakeModel: truck.displayName || truck.makeModel,
      tripNumber: trip?.order?.carrierInternalNumber || trip?.order?.orderNumber || null,
      containerNumber: trip?.order?.containerNumbers?.[0] || "MSKU 7784521",
      estimatedDamage: new Prisma.Decimal(420000),
    },
    {
      companyId: ids.companyId,
      caseNumber: "INC-ACC-000002",
      vehicleId: truck.id,
      driverId: driver.id,
      eventType: "accident",
      occurredAt: daysAgo(4),
      address: "А-289, объезд Новороссийска",
      status: "needs_docs",
      vehicleState: "inspection",
      canContinue: "needs_check",
      severity: "medium",
      injured: "no",
      registrationMethod: "gibdd",
      description: "Не хватает постановления и схемы ДТП.",
      nextAction: "Загрузить постановление",
      nextActionDueAt: hoursFrom(new Date(), -12),
      responsibleName: ids.carrierUserName,
      vehiclePlate: truck.truckNumber,
      estimatedDamage: new Prisma.Decimal(180000),
    },
    {
      companyId: ids.companyId,
      caseNumber: "INC-ACC-000003",
      vehicleId: (truck2 || truck).id,
      driverId: (driver2 || driver).id,
      eventType: "accident",
      occurredAt: daysAgo(8),
      address: "Крымск, ул. Ленина",
      status: "sent_to_insurer",
      vehicleState: "unavailable",
      canContinue: "no",
      severity: "serious",
      injured: "no",
      registrationMethod: "europrotocol",
      insuranceCaseNumber: "ОСАГО-2026-4412",
      insurerName: "Ингосстрах",
      insurerContact: "Иванова О.П., +7 918 000-11-22",
      insurerCaseRegisteredAt: daysAgo(6),
      claimedAmount: new Prisma.Decimal(650000),
      estimatedDamage: new Prisma.Decimal(650000),
      description: "Передано в страховую, ждём оценку.",
      nextAction: "Ожидаем ответ страховой",
      nextActionDueAt: hoursFrom(new Date(), 24),
      responsibleName: ids.carrierUserName,
      policyType: "osago",
    },
    {
      companyId: ids.companyId,
      caseNumber: "INC-ACC-000004",
      vehicleId: truck.id,
      driverId: driver.id,
      eventType: "loading_damage",
      occurredAt: daysAgo(12),
      address: "НЛЭ, Новороссийск",
      status: "assessment",
      vehicleState: "inspection",
      canContinue: "no",
      severity: "medium",
      injured: "no",
      registrationMethod: "other",
      insuranceCaseNumber: "КАСКО-7781",
      insurerName: "РЕСО-Гарантия",
      expertAssessment: new Prisma.Decimal(210000),
      estimatedDamage: new Prisma.Decimal(240000),
      description: "Оценка ущерба после повреждения при погрузке.",
      nextAction: "Получить акт осмотра",
      nextActionDueAt: hoursFrom(new Date(), 36),
      responsibleName: ids.carrierUserName,
    },
    {
      companyId: ids.companyId,
      caseNumber: "INC-ACC-000005",
      vehicleId: (truck2 || truck).id,
      driverId: driver.id,
      eventType: "accident",
      occurredAt: daysAgo(18),
      address: "М-4 «Дон», 198 км",
      status: "in_repair",
      vehicleState: "in_repair",
      canContinue: "no",
      severity: "serious",
      injured: "no",
      registrationMethod: "gibdd",
      insuranceCaseNumber: "ОСАГО-2026-3901",
      stoName: "СТО «ЮгТрак»",
      vehicleHandedAt: daysAgo(14),
      repairPlannedEndAt: daysAgo(-3),
      repairWorks: "Замена бампера, ремонт кабины, диагностика ходовой",
      repairCost: new Prisma.Decimal(380000),
      estimatedDamage: new Prisma.Decimal(410000),
      description: "ТС в ремонте на СТО.",
      nextAction: "Передать ТС на СТО / контролировать ремонт",
      nextActionDueAt: hoursFrom(new Date(), -20),
      unavailableFrom: daysAgo(18),
      responsibleName: ids.carrierUserName,
    },
    {
      companyId: ids.companyId,
      caseNumber: "INC-ACC-000006",
      vehicleId: truck.id,
      driverId: driver.id,
      eventType: "parking_damage",
      occurredAt: daysAgo(30),
      address: "Стоянка ТК, Новороссийск",
      status: "payout",
      vehicleState: "ready",
      canContinue: "yes",
      severity: "minor",
      injured: "no",
      registrationMethod: "europrotocol",
      insuranceCaseNumber: "КАСКО-5520",
      claimedAmount: new Prisma.Decimal(120000),
      approvedAmount: new Prisma.Decimal(95000),
      paidAmount: new Prisma.Decimal(95000),
      paidAt: daysAgo(2),
      estimatedDamage: new Prisma.Decimal(120000),
      description: "Случай с выплатой, ТС готово к закрытию.",
      nextAction: "Проконтролировать выплату и закрыть случай",
      nextActionDueAt: hoursFrom(new Date(), 10),
      responsibleName: ids.carrierUserName,
    },
    {
      companyId: ids.companyId,
      caseNumber: "INC-ACC-000007",
      vehicleId: (truck2 || truck).id,
      driverId: (driver2 || driver).id,
      eventType: "vandalism",
      occurredAt: daysAgo(40),
      address: "Аксай, промышленная зона",
      status: "denied",
      vehicleState: "on_line",
      canContinue: "yes",
      severity: "medium",
      injured: "no",
      registrationMethod: "other",
      insuranceCaseNumber: "ОСАГО-2026-1107",
      insurerName: "ВСК",
      claimedAmount: new Prisma.Decimal(80000),
      estimatedDamage: new Prisma.Decimal(80000),
      description: "Отказ страховой. Долг водителю не создан автоматически.",
      nextAction: null,
      responsibleName: ids.carrierUserName,
    },
    {
      companyId: ids.companyId,
      caseNumber: "INC-ACC-000008",
      vehicleId: truck.id,
      driverId: driver.id,
      eventType: "accident",
      occurredAt: daysAgo(55),
      address: "М-4 «Дон», 210 км",
      status: "closed",
      vehicleState: "on_line",
      canContinue: "yes",
      severity: "medium",
      injured: "no",
      registrationMethod: "gibdd",
      insuranceCaseNumber: "ОСАГО-2026-0888",
      claimedAmount: new Prisma.Decimal(310000),
      approvedAmount: new Prisma.Decimal(280000),
      paidAmount: new Prisma.Decimal(280000),
      paidAt: daysAgo(20),
      estimatedDamage: new Prisma.Decimal(310000),
      repairActualEndAt: daysAgo(22),
      returnedToLineAt: daysAgo(21),
      closedAt: daysAgo(19),
      description: "Полностью закрытый случай: ремонт, выплата, возврат на линию.",
      responsibleName: ids.carrierUserName,
    },
  ];

  for (const spec of specs) {
    const found = await prisma.accident.findFirst({
      where: { companyId: ids.companyId, caseNumber: spec.caseNumber },
    });
    const row = found
      ? await prisma.accident.update({ where: { id: found.id }, data: spec })
      : await prisma.accident.create({ data: spec });
    const partsCount = await prisma.accidentParticipant.count({ where: { accidentId: row.id } });
    if (!partsCount) {
      await prisma.accidentParticipant.create({
        data: {
          accidentId: row.id,
          name: "Петров А.С.",
          organization: "ООО «Автолайн»",
          phone: "+7 918 555-01-01",
          vehicle: "Kia Rio",
          plate: "А123АА123",
          insurer: "Ингосстрах",
          policy: "ААА 0102030405",
        },
      });
    }
    const logs = await prisma.accidentStatusLog.count({ where: { accidentId: row.id } });
    if (!logs) {
      await prisma.accidentStatusLog.create({
        data: {
          accidentId: row.id,
          status: spec.status || "new",
          event: `Посев: ${spec.status}`,
          createdBy: ids.carrierUserName,
        },
      });
    }
  }

  await prisma.company.update({
    where: { id: ids.companyId },
    data: { accidentSeq: { set: 8 } },
  });

  if (truck.id) {
    await prisma.vehicle.update({
      where: { id: truck.id },
      data: { availabilityStatus: "maintenance" },
    }).catch(() => undefined);
  }

  console.log(`${ids.companyName}: посеяно 8 страховых случаев для приёмки`);
}
