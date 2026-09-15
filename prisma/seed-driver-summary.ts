import { Prisma, PrismaClient, type DriverStatus } from "@prisma/client";

type SeedIds = { companyId: string; companyName: string };

const PERSONAS: Array<{
  lastName: string;
  firstName: string;
  middleName: string;
  phone: string;
  status: DriverStatus;
  noVehicle?: boolean;
  licenseExpiryDays: number;
  medicalExpiryDays: number;
  skziExpiryDays: number;
}> = [
  { lastName: "Козлов", firstName: "Дмитрий", middleName: "Сергеевич", phone: "+79031110001", status: "on_trip", licenseExpiryDays: 800, medicalExpiryDays: 200, skziExpiryDays: 400 },
  { lastName: "Новиков", firstName: "Игорь", middleName: "Петрович", phone: "+79031110002", status: "active", licenseExpiryDays: 600, medicalExpiryDays: 180, skziExpiryDays: 300 },
  { lastName: "Соболев", firstName: "Андрей", middleName: "Викторович", phone: "+79031110003", status: "active", licenseExpiryDays: 500, medicalExpiryDays: 90, skziExpiryDays: 220 },
  { lastName: "Морозов", firstName: "Павел", middleName: "Ильич", phone: "+79031110004", status: "on_trip", licenseExpiryDays: 420, medicalExpiryDays: 140, skziExpiryDays: 260 },
  { lastName: "Волков", firstName: "Сергей", middleName: "Николаевич", phone: "+79031110005", status: "active", licenseExpiryDays: 350, medicalExpiryDays: 60, skziExpiryDays: 180 },
  { lastName: "Лебедев", firstName: "Алексей", middleName: "Романович", phone: "+79031110006", status: "active", licenseExpiryDays: 280, medicalExpiryDays: 110, skziExpiryDays: 90 },
  { lastName: "Орлов", firstName: "Никита", middleName: "Олегович", phone: "+79031110007", status: "active", licenseExpiryDays: 200, medicalExpiryDays: 12, skziExpiryDays: 40 },
  { lastName: "Соколов", firstName: "Максим", middleName: "Юрьевич", phone: "+79031110008", status: "active", licenseExpiryDays: 150, medicalExpiryDays: 70, skziExpiryDays: 160 },
  { lastName: "Павлов", firstName: "Егор", middleName: "Андреевич", phone: "+79031110009", status: "active", noVehicle: true, licenseExpiryDays: 90, medicalExpiryDays: 50, skziExpiryDays: 120 },
  { lastName: "Белов", firstName: "Иван", middleName: "Дмитриевич", phone: "+79031110010", status: "vacation", licenseExpiryDays: 240, medicalExpiryDays: 80, skziExpiryDays: 200 },
  { lastName: "Егоров", firstName: "Роман", middleName: "Сергеевич", phone: "+79031110011", status: "on_trip", licenseExpiryDays: 18, medicalExpiryDays: 30, skziExpiryDays: 25 },
  { lastName: "Кузнецов", firstName: "Олег", middleName: "Васильевич", phone: "+79031110012", status: "active", licenseExpiryDays: 700, medicalExpiryDays: 160, skziExpiryDays: 310 },
];

function daysFromNow(days: number) {
  return new Date(Date.now() + days * 86400000);
}
function hoursAgo(h: number) {
  return new Date(Date.now() - h * 3600000);
}
function daysAgo(d: number) {
  return new Date(Date.now() - d * 86400000);
}

async function ensureDriver(prisma: PrismaClient, companyId: string, p: (typeof PERSONAS)[number]) {
  const fullName = `${p.lastName} ${p.firstName} ${p.middleName}`;
  const existing =
    (await prisma.driver.findFirst({ where: { companyId, phone: p.phone } })) ||
    (await prisma.driver.findFirst({ where: { companyId, fullName } }));
  const data = {
    lastName: p.lastName,
    firstName: p.firstName,
    middleName: p.middleName,
    fullName,
    phone: p.phone,
    status: p.status,
    licenseNumber: `99 00 ${String(p.phone.slice(-6))}`,
    licenseCategories: ["C", "CE"],
    drivingExperienceYears: 8 + (p.phone.charCodeAt(p.phone.length - 1) % 12),
  };
  const driver = existing
    ? await prisma.driver.update({ where: { id: existing.id }, data })
    : await prisma.driver.create({ data: { companyId, ...data } });

  await prisma.driverIdentityDocument.deleteMany({
    where: { driverId: driver.id, documentType: { in: ["driver_license", "medical_cert", "skzi_card"] } },
  });
  await prisma.driverIdentityDocument.createMany({
    data: [
      {
        driverId: driver.id,
        documentType: "driver_license",
        series: "99 00",
        number: p.phone.slice(-6),
        issueDate: daysAgo(1200),
        expiryDate: daysFromNow(p.licenseExpiryDays),
        issuedBy: "ГИБДД",
      },
      {
        driverId: driver.id,
        documentType: "medical_cert",
        number: `МС-${p.phone.slice(-4)}`,
        issueDate: daysAgo(200),
        expiryDate: daysFromNow(p.medicalExpiryDays),
        issuedBy: "Медкомиссия",
      },
      {
        driverId: driver.id,
        documentType: "skzi_card",
        number: `СКЗИ-${p.phone.slice(-5)}`,
        issueDate: daysAgo(400),
        expiryDate: daysFromNow(p.skziExpiryDays),
        issuedBy: "Тахограф",
      },
    ],
  });
  return driver;
}

export async function seedDriverSummaryModule(prisma: PrismaClient, ids: SeedIds) {
  const drivers: Array<{ id: string; lastName: string | null; firstName: string | null; fullName: string; phone: string; status: DriverStatus; assignedVehicleId: string | null }> = [];
  for (const p of PERSONAS) drivers.push(await ensureDriver(prisma, ids.companyId, p));

  const trucks = await prisma.vehicle.findMany({
    where: { companyId: ids.companyId, vehicleKind: "truck" },
    orderBy: { truckNumber: "asc" },
  });
  if (!trucks.length) {
    console.log(`  ${ids.companyName}: нет тягачей — сводку по водителям посеять нельзя`);
    return;
  }

  const assigned = new Set<string>();
  for (let i = 0; i < drivers.length; i++) {
    const persona = PERSONAS[i];
    const driver = drivers[i];
    if (persona.noVehicle) {
      await prisma.driver.update({ where: { id: driver.id }, data: { assignedVehicleId: null } });
      const taken = await prisma.vehicle.findFirst({ where: { companyId: ids.companyId, driverId: driver.id } });
      if (taken) await prisma.vehicle.update({ where: { id: taken.id }, data: { driverId: null } });
      continue;
    }
    const keep = trucks.find((t) => t.driverId === driver.id && !assigned.has(t.id));
    const truck = keep || trucks.find((t) => !assigned.has(t.id));
    if (!truck) continue;
    assigned.add(truck.id);
    await prisma.driver.updateMany({ where: { assignedVehicleId: truck.id, id: { not: driver.id } }, data: { assignedVehicleId: null } });
    await prisma.vehicle.updateMany({ where: { driverId: driver.id, id: { not: truck.id } }, data: { driverId: null } });
    await prisma.vehicle.update({ where: { id: truck.id }, data: { driverId: driver.id } });
    await prisma.driver.update({ where: { id: driver.id }, data: { assignedVehicleId: truck.id } });
  }

  const byName = (last: string) => drivers.find((d) => d.lastName === last || d.fullName.startsWith(last));
  const kozlov = byName("Козлов")!;
  const novikov = byName("Новиков")!;
  const sobolev = byName("Соболев")!;
  const morozov = byName("Морозов")!;
  const volkov = byName("Волков")!;
  const lebedev = byName("Лебедев")!;
  const orlov = byName("Орлов")!;
  const sokolov = byName("Соколов")!;
  const egorov = byName("Егоров")!;
  const kuznetsov = byName("Кузнецов")!;

  const vehicleOf = async (driverId: string) => {
    const d = await prisma.driver.findUnique({ where: { id: driverId }, select: { assignedVehicleId: true } });
    return d?.assignedVehicleId || trucks[0].id;
  };

  const order = await prisma.order.findFirst({
    where: { OR: [{ ownerCarrierCompanyId: ids.companyId }, { trips: { some: { carrierCompanyId: ids.companyId } } }] },
    select: { id: true, pickupCity: true, dropoffCity: true, ratePrice: true },
  });
  const actor = await prisma.user.findFirst({ where: { companyId: ids.companyId }, select: { id: true } });

  async function ensureTrip(opts: {
    driverId: string;
    vehicleId: string;
    status: "completed" | "en_route" | "issue" | "at_pickup";
    daysAgo: number;
    hours: number;
    loaded: number;
    empty: number;
    revenue: number;
    issue?: string;
    delayedComment?: string;
    secondVehicleId?: string;
    timely?: boolean;
  }) {
    const start = daysAgo(opts.daysAgo);
    const end = new Date(start.getTime() + opts.hours * 3600000);
    const existing = await prisma.trip.findFirst({
      where: {
        carrierCompanyId: ids.companyId,
        assignedDriverId: opts.driverId,
        startCity: "Новороссийск",
        createdAt: { gte: new Date(start.getTime() - 3600000), lte: new Date(start.getTime() + 3600000) },
      },
    });
    const orderId = order?.id || (await prisma.order.findFirst({ select: { id: true } }))?.id;
    if (!orderId) return null;
    const data = {
      assignedDriverId: opts.driverId,
      assignedVehicleId: opts.vehicleId,
      status: opts.status,
      startCity: "Новороссийск",
      endCity: opts.daysAgo % 2 === 0 ? "Москва" : "Краснодар",
      plannedDepartureAt: start,
      plannedArrivalAt: end,
      actualDepartureAt: opts.timely === false ? new Date(start.getTime() + 4 * 3600000) : start,
      actualArrivalAt: opts.status === "en_route" || opts.status === "at_pickup" ? null : end,
      loadedMiles: opts.loaded,
      emptyMilesBefore: Math.round(opts.empty * 0.4),
      emptyMilesAfter: Math.round(opts.empty * 0.6),
      revenue: new Prisma.Decimal(opts.revenue),
      issueFlag: Boolean(opts.issue),
      issueComment: opts.issue || null,
      createdAt: start,
    };
    const trip = existing
      ? await prisma.trip.update({ where: { id: existing.id }, data })
      : await prisma.trip.create({
          data: { orderId, carrierCompanyId: ids.companyId, ...data },
        });
    if (!(await prisma.financeRecord.findUnique({ where: { tripId: trip.id } }))) {
      const fuel = Math.round(opts.revenue * 0.26);
      const platon = Math.round(opts.revenue * 0.05);
      const avtodor = Math.round(opts.revenue * 0.03);
      const perDiem = 3500;
      const extra = Math.round(opts.revenue * 0.03);
      const costs = fuel + platon + avtodor + perDiem + extra;
      await prisma.financeRecord.create({
        data: {
          tripId: trip.id,
          revenueAmount: new Prisma.Decimal(opts.revenue),
          fuelCostEstimate: new Prisma.Decimal(fuel),
          platonCost: new Prisma.Decimal(platon),
          avtodorCost: new Prisma.Decimal(avtodor),
          perDiemCost: new Prisma.Decimal(perDiem),
          extraCosts: new Prisma.Decimal(extra),
          driverPayment: new Prisma.Decimal(Math.round(opts.revenue * 0.12)),
          marginFact: new Prisma.Decimal(opts.revenue - costs),
        },
      });
    }
    if (actor) {
      await prisma.tripEvent.deleteMany({ where: { tripId: trip.id, comment: "seed-drivers" } });
      const offset = opts.timely === false ? 5 * 3600000 : 20 * 60000;
      await prisma.tripEvent.createMany({
        data: [
          { tripId: trip.id, eventType: "arrived_pickup", createdByUserId: actor.id, source: "driver", eventTime: new Date(start.getTime() + offset), comment: "seed-drivers" },
          { tripId: trip.id, eventType: "loaded", createdByUserId: actor.id, source: "driver", eventTime: new Date(start.getTime() + offset + 3600000), comment: "seed-drivers" },
          { tripId: trip.id, eventType: "arrived_dropoff", createdByUserId: actor.id, source: "driver", eventTime: new Date(end.getTime() - 3600000), comment: "seed-drivers" },
          { tripId: trip.id, eventType: "unloaded", createdByUserId: actor.id, source: "driver", eventTime: end, comment: "seed-drivers" },
        ],
      });
      if (opts.delayedComment) {
        await prisma.tripEvent.create({
          data: {
            tripId: trip.id,
            eventType: "delayed",
            createdByUserId: actor.id,
            source: "driver",
            eventTime: start,
            comment: opts.delayedComment,
          },
        });
      }
    }
    return trip;
  }

  const kozlovV = await vehicleOf(kozlov.id);
  const novikovV = await vehicleOf(novikov.id);
  const sobolevV = await vehicleOf(sobolev.id);
  const morozovV = await vehicleOf(morozov.id);
  const volkovV = await vehicleOf(volkov.id);
  const lebedevV = await vehicleOf(lebedev.id);
  const orlovV = await vehicleOf(orlov.id);
  const sokolovV = await vehicleOf(sokolov.id);
  const egorovV = await vehicleOf(egorov.id);
  const kuznetsovV = await vehicleOf(kuznetsov.id);
  const altTruck = trucks.find((t) => t.id !== lebedevV)?.id || trucks[0].id;

  await ensureTrip({ driverId: kozlov.id, vehicleId: kozlovV, status: "completed", daysAgo: 2, hours: 18, loaded: 720, empty: 90, revenue: 186000, timely: true });
  await ensureTrip({ driverId: kozlov.id, vehicleId: kozlovV, status: "en_route", daysAgo: 0, hours: 10, loaded: 540, empty: 60, revenue: 142000, timely: true });
  await ensureTrip({ driverId: novikov.id, vehicleId: novikovV, status: "completed", daysAgo: 3, hours: 20, loaded: 610, empty: 210, revenue: 128000, timely: true });
  await ensureTrip({ driverId: sobolev.id, vehicleId: sobolevV, status: "completed", daysAgo: 4, hours: 16, loaded: 480, empty: 140, revenue: 98000, timely: true });
  await ensureTrip({ driverId: morozov.id, vehicleId: morozovV, status: "en_route", daysAgo: 1, hours: 14, loaded: 690, empty: 80, revenue: 154000, delayedComment: "Очередь на терминале, выпуск контейнера задержан" });
  await ensureTrip({ driverId: volkov.id, vehicleId: volkovV, status: "completed", daysAgo: 5, hours: 22, loaded: 530, empty: 160, revenue: 110000 });
  await ensureTrip({ driverId: lebedev.id, vehicleId: lebedevV, status: "completed", daysAgo: 6, hours: 15, loaded: 400, empty: 70, revenue: 91000 });
  await ensureTrip({ driverId: lebedev.id, vehicleId: altTruck, status: "completed", daysAgo: 2, hours: 12, loaded: 310, empty: 95, revenue: 76000 });
  await ensureTrip({ driverId: orlov.id, vehicleId: orlovV, status: "completed", daysAgo: 1, hours: 11, loaded: 360, empty: 110, revenue: 82000, timely: false });
  await ensureTrip({ driverId: sokolov.id, vehicleId: sokolovV, status: "completed", daysAgo: 3, hours: 13, loaded: 450, empty: 130, revenue: 88000 });
  await ensureTrip({ driverId: egorov.id, vehicleId: egorovV, status: "en_route", daysAgo: 0, hours: 8, loaded: 280, empty: 40, revenue: 67000, timely: false });
  await ensureTrip({
    driverId: kuznetsov.id,
    vehicleId: kuznetsovV,
    status: "issue",
    daysAgo: 2,
    hours: 19,
    loaded: 500,
    empty: 180,
    revenue: 101000,
    issue: "Отклонение от маршрута без внешней причины",
    timely: false,
  });

  async function upsertFine(driverId: string, vehicleId: string, n: string, status: "unpaid" | "paid" | "appealed", amount: number) {
    const existing = await prisma.fine.findFirst({ where: { companyId: ids.companyId, fineNumber: n } });
    const data = {
      vehicleId,
      driverId,
      article: "12.9 ч.2 КоАП РФ",
      violationDate: daysAgo(4),
      amount: new Prisma.Decimal(amount),
      status,
      dueDate: daysFromNow(status === "unpaid" ? -2 : 10),
      source: "gibdd",
    };
    if (existing) await prisma.fine.update({ where: { id: existing.id }, data });
    else await prisma.fine.create({ data: { companyId: ids.companyId, fineNumber: n, ...data } });
  }
  await upsertFine(sobolev.id, sobolevV, "SEED-DRV-SH-01", "unpaid", 5000);
  await upsertFine(sobolev.id, sobolevV, "SEED-DRV-SH-02", "paid", 2500);
  await upsertFine(egorov.id, egorovV, "SEED-DRV-SH-03", "appealed", 7500);

  async function upsertAccident(driverId: string, vehicleId: string, marker: string, faultParty: "driver" | "other" | "not_established") {
    const existing = await prisma.accident.findFirst({ where: { companyId: ids.companyId, description: marker } });
    const data = {
      driverId,
      vehicleId,
      eventType: "accident",
      occurredAt: daysAgo(6),
      address: "М-4 Дон, 187 км",
      description: marker,
      status: "reviewing",
      faultParty,
    };
    if (existing) await prisma.accident.update({ where: { id: existing.id }, data });
    else {
      const seq = await prisma.company.update({
        where: { id: ids.companyId },
        data: { accidentSeq: { increment: 1 } },
        select: { accidentSeq: true },
      });
      await prisma.accident.create({
        data: {
          companyId: ids.companyId,
          caseNumber: `INC-${new Date().getFullYear()}-${String(seq.accidentSeq).padStart(6, "0")}`,
          ...data,
        },
      });
    }
  }
  await upsertAccident(morozov.id, morozovV, "seed-drivers:dtp-other", "other");
  await upsertAccident(volkov.id, volkovV, "seed-drivers:dtp-driver", "driver");

  async function upsertInspection(driverId: string, vehicleId: string, title: string, skips: number, faults: number, days: number) {
    const at = daysAgo(days);
    const existing = await prisma.driverInspection.findFirst({
      where: { companyId: ids.companyId, driverId, title, performedAt: { gte: new Date(at.getTime() - 3600000), lte: new Date(at.getTime() + 3600000) } },
    });
    const data = { vehicleId, driverId, title, skipsCount: skips, faultsCount: faults, problemsCount: faults > 0 ? 1 : 0, performedAt: at, status: skips ? "action_required" : "closed" };
    if (existing) await prisma.driverInspection.update({ where: { id: existing.id }, data });
    else await prisma.driverInspection.create({ data: { companyId: ids.companyId, ...data } });
  }
  await upsertInspection(kozlov.id, kozlovV, "Предрейсовый осмотр", 0, 1, 1);
  await upsertInspection(orlov.id, orlovV, "Предрейсовый осмотр", 2, 0, 2);
  await upsertInspection(sokolov.id, sokolovV, "Послерейсовый осмотр", 0, 0, 3);

  async function upsertFuel(driverId: string, vehicleId: string, kind: string, consumption: number | null, tx: string, flags?: Record<string, boolean>) {
    const existing = await prisma.fuelRefuel.findFirst({ where: { companyId: ids.companyId, transactionId: tx } });
    const data = {
      vehicleId,
      driverId,
      kind,
      source: "glonass_dut",
      status: kind === "drain_suspect" || (consumption && consumption > 35) ? "needs_review" : "confirmed",
      volumeLiters: kind === "drain_suspect" ? 38 : 420,
      totalAmount: new Prisma.Decimal(kind === "drain_suspect" ? 0 : 26880),
      mileageDeltaKm: 1100,
      consumptionLPer100km: consumption,
      flags: flags || {},
      refueledAt: daysAgo(2),
    };
    if (existing) await prisma.fuelRefuel.update({ where: { id: existing.id }, data });
    else await prisma.fuelRefuel.create({ data: { companyId: ids.companyId, transactionId: tx, ...data } });
  }
  await upsertFuel(kozlov.id, kozlovV, "refuel", 28.4, "SEED-DRV-FUEL-KOZ");
  await upsertFuel(novikov.id, novikovV, "refuel", 37.8, "SEED-DRV-FUEL-NOV", { overconsumption: true });
  await upsertFuel(sokolov.id, sokolovV, "drain_suspect", null, "SEED-DRV-FUEL-SOK", { possible_drain: true });

  const drainAlert = await prisma.fuelAlert.findFirst({ where: { companyId: ids.companyId, title: "seed-drivers:drain" } });
  if (!drainAlert) {
    await prisma.fuelAlert.create({
      data: {
        companyId: ids.companyId,
        vehicleId: sokolovV,
        kind: "possible_drain",
        status: "open",
        title: "seed-drivers:drain",
        detail: "Требует проверки: падение уровня на стоянке",
        volumeLiters: 38,
        occurredAt: daysAgo(2),
        parkingDurationMin: 25,
      },
    });
  }

  const speedSamples = await prisma.fuelLevelSample.findMany({
    where: { companyId: ids.companyId, vehicleId: egorovV, isMoving: true },
    orderBy: { recordedAt: "desc" },
    take: 8,
  });
  for (const s of speedSamples) {
    await prisma.fuelLevelSample.update({ where: { id: s.id }, data: { speedKmh: 118 } });
  }

  await prisma.driverAnalyticsSettings.upsert({
    where: { companyId: ids.companyId },
    create: { companyId: ids.companyId },
    update: {},
  });

  console.log(`  ${ids.companyName}: сводка по водителям — ${drivers.length} водителей`);
}
