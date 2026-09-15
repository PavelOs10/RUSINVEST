import { Prisma, PrismaClient } from "@prisma/client";
import type { SessionUser } from "../src/lib/auth";
import { createFuelOperation, upsertTelematicsState } from "../src/lib/fuel-control-service";

type SeedIds = {
  companyId: string;
  companyName: string;
  carrierUserId: string;
  carrierUserName: string;
  carrierUserEmail: string;
  carrierUserPhone: string;
};

function hoursAgo(hours: number) {
  return new Date(Date.now() - hours * 3600_000);
}

function dieselTanks() {
  return {
    tanks: [
      { id: "tank-1", fuelType: "diesel", volumeLiters: "600" },
      { id: "tank-2", fuelType: "diesel", volumeLiters: "400" },
    ],
    norms: [{ id: "norm-1", fuelType: "diesel", litersPer100km: "30.5" }],
    dutTolerance: { litersEnabled: true, liters: "20", percentEnabled: true, percent: "5" },
  };
}

async function ensureTrucks(prisma: PrismaClient, companyId: string) {
  const trucks = await prisma.vehicle.findMany({
    where: { companyId, vehicleKind: { not: "trailer" } },
    include: { driver: { select: { id: true, fullName: true } } },
    orderBy: { truckNumber: "asc" },
  });
  return trucks;
}

async function buildSamples(
  prisma: PrismaClient,
  companyId: string,
  vehicleId: string,
  odometer: number
) {
  await prisma.fuelLevelSample.deleteMany({ where: { companyId, vehicleId } });
  const points: Prisma.FuelLevelSampleCreateManyInput[] = [];
  let level = 428;
  let odo = odometer - 2800;
  const start = hoursAgo(7 * 24);
  for (let i = 0; i < 90; i++) {
    const t = new Date(start.getTime() + i * 2 * 3600_000);
    const hour = t.getHours();
    const moving = hour >= 6 && hour <= 22 && i % 11 !== 0;
    const ignition = moving || i % 7 === 0;
    if (moving) {
      level = Math.max(80, level - 6.2);
      odo += 18;
    }
    // Заправка ~ сутки 3
    if (i === 36) {
      level += 300;
    }
    // Возможный слив на стоянке ~ сутки 5
    if (i === 62) {
      level -= 67;
    }
    points.push({
      companyId,
      vehicleId,
      recordedAt: t,
      levelLiters: Math.round(level * 10) / 10,
      source: "dut",
      ignitionOn: ignition,
      isMoving: moving,
      speedKmh: moving ? 72 : 0,
      odometerKm: odo,
      geoLat: 45.035 + (i % 5) * 0.01,
      geoLng: 38.975 + (i % 4) * 0.01,
    });
  }
  await prisma.fuelLevelSample.createMany({ data: points });
  await upsertTelematicsState(companyId, vehicleId, {
    lastGlonassAt: hoursAgo(0.4),
    lastDutAt: hoursAgo(0.4),
    lastLevelLiters: points[points.length - 1].levelLiters as number,
    lastLevelSource: "dut",
    lastOdometerKm: odo,
    calculatedLevelLiters: points[points.length - 1].levelLiters as number,
  });
}

export async function seedFuelControlModule(prisma: PrismaClient, ids: SeedIds) {
  const trucks = await ensureTrucks(prisma, ids.companyId);
  if (trucks.length < 2) {
    console.log(`${ids.companyName}: мало ТС для контроля топлива, пропуск`);
    return;
  }

  await prisma.vehicleExpense.deleteMany({ where: { companyId: ids.companyId, category: "fuel" } });
  await prisma.fuelAlert.deleteMany({ where: { companyId: ids.companyId } });
  await prisma.fuelRefuel.deleteMany({ where: { companyId: ids.companyId } });

  const primary = trucks.find((t) => t.truckNumber.includes("Е277") || t.displayName?.includes("DAF")) || trucks[0];
  const second = trucks.find((t) => t.id !== primary.id) || trucks[1];
  const third = trucks.find((t) => t.id !== primary.id && t.id !== second.id) || second;

  for (const v of [primary, second, third]) {
    const settings = v.fuelSettings && typeof v.fuelSettings === "object" ? (v.fuelSettings as Record<string, unknown>) : {};
    const tanks = Array.isArray(settings.tanks) ? settings.tanks : [];
    if (tanks.length < 2) {
      await prisma.vehicle.update({
        where: { id: v.id },
        data: { fuelSettings: dieselTanks() as Prisma.InputJsonValue, gpsEnabled: true, odometerSource: v.odometerSource || "glonass" },
      });
    }
  }

  await prisma.vehicle.update({
    where: { id: third.id },
    data: { gpsEnabled: true },
  });
  await upsertTelematicsState(ids.companyId, third.id, {
    lastDutAt: hoursAgo(8),
    lastGlonassAt: hoursAgo(8),
    lastLevelLiters: 190,
    lastLevelSource: "dut",
  });

  const odo = primary.odometerKm || 181300;
  await buildSamples(prisma, ids.companyId, primary.id, odo);

  const trip = await prisma.trip.findFirst({
    where: { carrierCompanyId: ids.companyId, assignedVehicleId: primary.id },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  }) || await prisma.trip.findFirst({
    where: { carrierCompanyId: ids.companyId },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  const session: SessionUser = {
    id: ids.carrierUserId,
    email: ids.carrierUserEmail,
    fullName: ids.carrierUserName,
    phone: ids.carrierUserPhone,
    role: "carrier_owner",
    companyId: ids.companyId,
    companyName: ids.companyName,
  };

  const allDrivers = await prisma.driver.findMany({
    where: { companyId: ids.companyId },
    select: { id: true },
    orderBy: { fullName: "asc" },
  });
  const driverId = primary.driver?.id || primary.driverId || allDrivers[0]?.id;
  const driver2 = second.driver?.id || second.driverId || allDrivers[1]?.id || driverId;

  type Spec = Parameters<typeof createFuelOperation>[1] & { tx: string };
  const specs: Spec[] = [
    {
      tx: "DEMO-FUEL-01",
      vehicleId: primary.id,
      driverId,
      tripId: trip?.id,
      source: "fuel_card",
      kind: "refuel",
      stationName: "LUKOIL №623",
      providerName: "ЛУКОЙЛ",
      volumeLiters: 300,
      pricePerLiter: 68.4,
      odometerKm: odo - 2100,
      dutDeltaLiters: 298,
      fuelLevelBefore: 128,
      fuelLevelAfter: 426,
      fuelLevelSource: "dut",
      geoAddress: "Краснодар, Ростовское шоссе",
      ignitionOn: false,
      refueledAt: hoursAgo(120),
      comment: "Подтверждённая заправка: карта + ДУТ",
    },
    {
      tx: "DEMO-FUEL-02",
      vehicleId: primary.id,
      driverId,
      tripId: trip?.id,
      source: "glonass_dut",
      kind: "refuel",
      stationName: "LUKOIL №623",
      volumeLiters: 300,
      dutDeltaLiters: 300,
      fuelLevelBefore: 128,
      fuelLevelAfter: 428,
      fuelLevelSource: "dut",
      odometerKm: odo - 2098,
      refueledAt: hoursAgo(119.7),
      comment: "Событие ДУТ — объединяется с картой",
    },
    {
      tx: "DEMO-FUEL-03",
      vehicleId: primary.id,
      driverId,
      source: "fuel_card",
      kind: "refuel",
      stationName: "Газпромнефть 41",
      providerName: "Газпромнефть",
      volumeLiters: 280,
      pricePerLiter: 69.1,
      odometerKm: odo - 1600,
      dutDeltaLiters: 215,
      fuelLevelBefore: 210,
      fuelLevelAfter: 425,
      fuelLevelSource: "dut",
      refueledAt: hoursAgo(96),
      comment: "Карта 280 л, ДУТ +215 л",
    },
    {
      tx: "DEMO-FUEL-04",
      vehicleId: primary.id,
      driverId,
      source: "manual",
      kind: "refuel",
      stationName: "Роснефть трасса М4",
      volumeLiters: 180,
      pricePerLiter: 67.9,
      odometerKm: odo - 1100,
      refueledAt: hoursAgo(72),
      comment: "Внесено вручную, чек у водителя",
    },
    {
      tx: "DEMO-FUEL-05",
      vehicleId: primary.id,
      driverId,
      source: "glonass_dut",
      kind: "detected_refuel",
      volumeLiters: 140,
      dutDeltaLiters: 140,
      fuelLevelBefore: 290,
      fuelLevelAfter: 430,
      fuelLevelSource: "dut",
      odometerKm: odo - 700,
      refueledAt: hoursAgo(54),
      comment: "ДУТ зафиксировал рост без транзакции карты",
      skipMerge: true,
    },
    {
      tx: "DEMO-FUEL-06",
      vehicleId: primary.id,
      driverId,
      source: "fuel_card",
      kind: "refuel",
      stationName: "Tatneft 12",
      volumeLiters: 220,
      pricePerLiter: 70.2,
      odometerKm: odo - 400,
      fuelLevelBefore: 180,
      dutDeltaLiters: 218,
      fuelLevelAfter: 398,
      fuelLevelSource: "dut",
      refueledAt: hoursAgo(18),
      comment: "Перерасход: мало км при большом объёме",
    },
    {
      tx: "DEMO-FUEL-07",
      vehicleId: primary.id,
      driverId,
      source: "glonass_dut",
      kind: "drain_suspect",
      volumeLiters: 67,
      fuelLevelBefore: 410,
      fuelLevelAfter: 343,
      fuelLevelSource: "dut",
      dutDeltaLiters: -67,
      parkingDurationMin: 42,
      ignitionOn: false,
      geoAddress: "стоянка, Краснодарский край",
      refueledAt: hoursAgo(40),
      comment: "Резкое снижение уровня на стоянке",
      skipMerge: true,
    },
    {
      tx: "DEMO-FUEL-08",
      vehicleId: primary.id,
      driverId,
      source: "fuel_card",
      kind: "refuel",
      stationName: "LUKOIL №8",
      volumeLiters: 850,
      pricePerLiter: 68.6,
      fuelLevelBefore: 720,
      fuelLevelAfter: 990,
      fuelLevelSource: "dut",
      odometerKm: odo - 40,
      refueledAt: hoursAgo(8),
      comment: "Физически невозможный объём относительно свободного бака",
    },
    {
      tx: "DEMO-FUEL-09",
      vehicleId: primary.id,
      driverId,
      tripId: trip?.id,
      source: "rusinvest_finance",
      kind: "refuel",
      stationName: "Партнёр ГСМ",
      providerName: "РУСИНВЕСТ Финансирование",
      volumeLiters: 250,
      totalAmount: 17125,
      odometerKm: odo - 400,
      financedFromTrip: true,
      refueledAt: hoursAgo(30),
      comment: "Оплачено через «Деньги на рейс»",
    },
    {
      tx: "DEMO-FUEL-10",
      vehicleId: second.id,
      driverId: driver2,
      source: "fuel_card",
      kind: "refuel",
      stationName: "Shell 5",
      volumeLiters: 310,
      pricePerLiter: 68.8,
      odometerKm: (second.odometerKm || 200000) - 900,
      dutDeltaLiters: 308,
      fuelLevelSource: "dut",
      refueledAt: hoursAgo(50),
    },
    {
      tx: "DEMO-FUEL-11",
      vehicleId: second.id,
      driverId: driver2,
      source: "partner_azs",
      kind: "refuel",
      stationName: "Партнёр АЗС Юг",
      volumeLiters: 190,
      pricePerLiter: 67.5,
      odometerKm: (second.odometerKm || 200000) - 400,
      refueledAt: hoursAgo(22),
    },
    {
      tx: "DEMO-FUEL-12",
      vehicleId: second.id,
      driverId: driver2,
      source: "import_xls",
      kind: "refuel",
      stationName: "Роснефть 77",
      volumeLiters: 200,
      pricePerLiter: 69,
      odometerKm: (second.odometerKm || 200000) - 120,
      refueledAt: hoursAgo(10),
    },
  ];

  const extraStations = ["Башнефть 3", "Газпром 19", "Татнефть М4", "LUKOIL 101", "Роснефть порт"];
  const extraVehicles = [primary, second, third];
  for (let i = 0; i < 16; i++) {
    const v = extraVehicles[i % extraVehicles.length];
    const d = v.driver?.id || v.driverId || (i % 2 === 0 ? driverId : driver2);
    const liters = 175 + (i % 5) * 12;
    const baseOdo = (v.odometerKm || 150000) - 9000 + i * 620;
    specs.push({
      tx: `DEMO-FUEL-${String(13 + i).padStart(2, "0")}`,
      vehicleId: v.id,
      driverId: d,
      tripId: i === 2 && trip ? trip.id : undefined,
      source: i % 4 === 0 ? "fuel_card" : i % 4 === 1 ? "partner_azs" : i % 4 === 2 ? "manual" : "glonass_dut",
      kind: "refuel",
      stationName: extraStations[i % extraStations.length],
      volumeLiters: liters,
      pricePerLiter: 67.4 + (i % 5) * 0.4,
      odometerKm: baseOdo,
      ignoreOdometer: true,
      fuelLevelBefore: 220,
      dutDeltaLiters: liters - 2,
      fuelLevelAfter: 220 + liters - 2,
      fuelLevelSource: "dut",
      refueledAt: hoursAgo(200 - i * 8),
    });
  }

  for (const spec of specs) {
    const { tx, ...input } = spec;
    try {
      await createFuelOperation(session, { ...input, transactionId: tx });
    } catch (e) {
      console.log(`  ${tx}: ${e instanceof Error ? e.message : e}`);
    }
  }

  const air = await prisma.serviceReminder.findFirst({
    where: { companyId: ids.companyId, vehicleId: primary.id, taskType: { in: ["air_filter", "fuel_filter"] } },
  });
  if (air && primary.odometerKm != null) {
    await prisma.serviceReminder.update({
      where: { id: air.id },
      data: { nextDueOdometer: primary.odometerKm - 4800, enabled: true },
    });
  }

  const count = await prisma.fuelRefuel.count({ where: { companyId: ids.companyId } });
  const alerts = await prisma.fuelAlert.count({ where: { companyId: ids.companyId, status: "open" } });
  console.log(`${ids.companyName}: топливных операций ${count}, сигналов ${alerts}`);
}
