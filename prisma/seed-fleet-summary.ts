import { Prisma, PrismaClient } from "@prisma/client";
import { upsertTelematicsState } from "../src/lib/fuel-control-service";

type SeedIds = {
  companyId: string;
  companyName: string;
};

const SPECS: Array<{
  plate: string;
  make: string;
  model: string;
  kind: "truck" | "trailer";
  odometer: number;
  fleetStatus: "active" | "repair";
  availability: "free" | "busy" | "maintenance";
  gps: boolean;
  staleHours?: number;
  noDriver?: boolean;
}> = [
  { plate: "Е277ХН193", make: "DAF", model: "XF", kind: "truck", odometer: 181300, fleetStatus: "active", availability: "busy", gps: true },
  { plate: "К451АМ193", make: "MAN", model: "TGX", kind: "truck", odometer: 156800, fleetStatus: "active", availability: "busy", gps: true },
  { plate: "О102ВС193", make: "Volvo", model: "FH", kind: "truck", odometer: 142200, fleetStatus: "active", availability: "free", gps: true },
  { plate: "Т318ЕК193", make: "Scania", model: "R450", kind: "truck", odometer: 198400, fleetStatus: "repair", availability: "maintenance", gps: true },
  { plate: "У764ОР193", make: "DAF", model: "XF", kind: "truck", odometer: 121050, fleetStatus: "active", availability: "maintenance", gps: true },
  { plate: "Н890УК193", make: "MAN", model: "TGX", kind: "truck", odometer: 167900, fleetStatus: "active", availability: "free", gps: true },
  { plate: "М225СН193", make: "Volvo", model: "FH", kind: "truck", odometer: 99040, fleetStatus: "active", availability: "free", gps: true, noDriver: true },
  { plate: "Р673ТТ193", make: "Scania", model: "S500", kind: "truck", odometer: 210600, fleetStatus: "active", availability: "busy", gps: true },
  { plate: "С448ХХ193", make: "DAF", model: "CF", kind: "truck", odometer: 88020, fleetStatus: "active", availability: "free", gps: true, staleHours: 18 },
  { plate: "В901КК193", make: "MAN", model: "TGS", kind: "truck", odometer: 134500, fleetStatus: "active", availability: "busy", gps: true },
  { plate: "Х117ММ193", make: "Volvo", model: "FM", kind: "truck", odometer: 76010, fleetStatus: "active", availability: "free", gps: true },
  { plate: "А330НР193", make: "Scania", model: "G410", kind: "truck", odometer: 155300, fleetStatus: "active", availability: "free", gps: false, staleHours: 40 },
  { plate: "МН268623", make: "KRONE", model: "SD", kind: "trailer", odometer: 164800, fleetStatus: "active", availability: "busy", gps: true },
  { plate: "АК441912", make: "Schmitz", model: "SCS", kind: "trailer", odometer: 121400, fleetStatus: "active", availability: "free", gps: true },
  { plate: "ЕТ902301", make: "Wielton", model: "NS", kind: "trailer", odometer: 98000, fleetStatus: "repair", availability: "maintenance", gps: true },
];

function hoursAgo(hours: number) {
  return new Date(Date.now() - hours * 3600_000);
}

function dieselSettings() {
  return {
    tanks: [
      { id: "tank-1", fuelType: "diesel", volumeLiters: "600" },
      { id: "tank-2", fuelType: "diesel", volumeLiters: "400" },
    ],
    norms: [{ id: "norm-1", fuelType: "diesel", litersPer100km: "30.5" }],
    dutTolerance: { litersEnabled: true, liters: "20", percentEnabled: true, percent: "5" },
  };
}

async function ensureVehicle(prisma: PrismaClient, companyId: string, spec: (typeof SPECS)[number], driverId: string | null) {
  const existing = await prisma.vehicle.findFirst({
    where: { companyId, truckNumber: spec.plate },
  });
  const data = {
    displayName: `${spec.make} ${spec.model}`,
    make: spec.make,
    model: spec.model,
    makeModel: `${spec.make} ${spec.model}`,
    vehicleKind: spec.kind,
    odometerKm: spec.odometer,
    gpsEnabled: spec.gps,
    odometerSource: "glonass" as const,
    avgDailyKm: spec.kind === "trailer" ? 380 : 420,
    fleetStatus: spec.fleetStatus,
    availabilityStatus: spec.availability,
    fuelSettings: spec.kind === "truck" ? (dieselSettings() as Prisma.InputJsonValue) : undefined,
    driverId: spec.kind === "truck" && !spec.noDriver ? driverId : null,
    vehicleType: spec.kind === "trailer" ? ("universal" as const) : ("container_truck" as const),
    bodyType: spec.kind === "trailer" ? "semi_trailer" : "tractor",
  };
  if (existing) {
    return prisma.vehicle.update({
      where: { id: existing.id },
      data: {
        displayName: existing.displayName || data.displayName,
        make: existing.make || data.make,
        model: existing.model || data.model,
        gpsEnabled: data.gpsEnabled,
        fleetStatus: spec.fleetStatus === "repair" ? "repair" : existing.fleetStatus,
        availabilityStatus: spec.availability === "maintenance" ? "maintenance" : existing.availabilityStatus,
        odometerKm: existing.odometerKm || spec.odometer,
        avgDailyKm: existing.avgDailyKm || data.avgDailyKm,
        fuelSettings: existing.fuelSettings || data.fuelSettings,
        driverId: spec.noDriver ? null : existing.driverId,
      },
    });
  }
  return prisma.vehicle.create({
    data: {
      companyId,
      truckNumber: spec.plate,
      trailerNumber: spec.kind === "trailer" ? spec.plate : undefined,
      ...data,
    },
  });
}

async function ensureMonthSamples(prisma: PrismaClient, companyId: string, vehicleId: string, odometer: number, busy: boolean) {
  const from = new Date(Date.now() - 30 * 86400_000);
  from.setHours(0, 0, 0, 0);
  await prisma.fuelLevelSample.deleteMany({
    where: { companyId, vehicleId, recordedAt: { gte: from }, source: "dut" },
  });
  const points: Prisma.FuelLevelSampleCreateManyInput[] = [];
  const days = Math.max(1, Math.round((Date.now() - from.getTime()) / 86400_000));
  let odo = Math.max(1000, odometer - days * (busy ? 380 : 90));
  let level = 410;
  const now = Date.now();
  const step = 6 * 3600_000;
  for (let t = from.getTime(); t < now; t += step) {
    const d = new Date(t);
    const hour = d.getHours();
    const moving = busy ? hour >= 6 && hour <= 22 && d.getDate() % 9 !== 0 : hour >= 9 && hour <= 17 && d.getDate() % 4 === 0;
    const ignition = moving || hour === 7;
    if (moving) {
      odo += 18;
      level = Math.max(70, level - 4.8);
    }
    if (d.getDate() % 6 === 0 && hour === 6) level = Math.min(980, level + 320);
    points.push({
      companyId,
      vehicleId,
      recordedAt: d,
      levelLiters: Math.round(level * 10) / 10,
      source: "dut",
      ignitionOn: ignition,
      isMoving: moving,
      speedKmh: moving ? 68 : 0,
      odometerKm: Math.round(odo),
    });
  }
  if (points.length) await prisma.fuelLevelSample.createMany({ data: points });
}

export async function seedFleetSummaryModule(prisma: PrismaClient, ids: SeedIds) {
  const drivers = await prisma.driver.findMany({
    where: { companyId: ids.companyId },
    select: { id: true },
    orderBy: { fullName: "asc" },
  });
  const takenDrivers = await prisma.vehicle.findMany({
    where: { companyId: ids.companyId, driverId: { not: null } },
    select: { driverId: true },
  });
  const assigned = new Set(takenDrivers.map((v) => v.driverId).filter((id): id is string => !!id));
  const vehicles: Array<{ id: string; plate: string; spec: (typeof SPECS)[number] }> = [];
  for (let i = 0; i < SPECS.length; i++) {
    const spec = SPECS[i];
    const freeDriver = spec.noDriver || spec.kind === "trailer" ? null : drivers.find((d) => !assigned.has(d.id))?.id || null;
    if (freeDriver) assigned.add(freeDriver);
    const v = await ensureVehicle(prisma, ids.companyId, spec, freeDriver);
    vehicles.push({ id: v.id, plate: spec.plate, spec });
    const stale = spec.staleHours || 0.5;
    if (spec.kind === "truck") {
      await ensureMonthSamples(prisma, ids.companyId, v.id, spec.odometer, spec.availability === "busy");
    }
    await upsertTelematicsState(ids.companyId, v.id, {
      lastGlonassAt: hoursAgo(stale),
      lastDutAt: hoursAgo(stale + 0.2),
      lastCanAt: spec.gps ? hoursAgo(stale + 0.3) : null,
      lastLevelLiters: 240,
      lastLevelSource: "dut",
      lastOdometerKm: spec.odometer,
    });
  }

  const extraTrucks = await prisma.vehicle.findMany({
    where: { companyId: ids.companyId, vehicleKind: "truck", id: { notIn: vehicles.map((v) => v.id) } },
    select: { id: true, odometerKm: true, availabilityStatus: true },
  });
  for (const v of extraTrucks) {
    await ensureMonthSamples(prisma, ids.companyId, v.id, v.odometerKm || 150000, v.availabilityStatus === "busy");
  }

  const trips = await prisma.trip.findMany({
    where: { carrierCompanyId: ids.companyId, assignedVehicleId: { not: null } },
    include: { financeRecord: true, order: { select: { ratePrice: true, id: true } } },
    orderBy: { createdAt: "desc" },
    take: 80,
  });

  const truckIds = vehicles.filter((v) => v.spec.kind === "truck").map((v) => v.id);
  let vi = 0;
  for (const trip of trips) {
    const loaded = 420 + (vi % 7) * 35;
    const emptyBefore = 40 + (vi % 5) * 12;
    const emptyAfter = vi % 4 === 0 ? 90 + (vi % 3) * 20 : 25;
    const revenue = Number(trip.revenue ?? trip.order.ratePrice ?? 120000);
    await prisma.trip.update({
      where: { id: trip.id },
      data: {
        loadedMiles: trip.loadedMiles ?? loaded,
        emptyMilesBefore: trip.emptyMilesBefore ?? emptyBefore,
        emptyMilesAfter: trip.emptyMilesAfter ?? emptyAfter,
        revenue: trip.revenue ?? new Prisma.Decimal(revenue),
        assignedVehicleId: trip.assignedVehicleId || truckIds[vi % truckIds.length],
      },
    });
    if (!trip.financeRecord) {
      const fuel = Math.round(revenue * 0.28);
      const platon = Math.round(revenue * 0.06);
      const avtodor = Math.round(revenue * 0.03);
      const repair = vi % 5 === 0 ? 18000 : 0;
      const extra = Math.round(revenue * 0.04);
      const costs = fuel + platon + avtodor + repair + extra;
      await prisma.financeRecord.create({
        data: {
          tripId: trip.id,
          revenueAmount: new Prisma.Decimal(revenue),
          fuelCostEstimate: new Prisma.Decimal(fuel),
          platonCost: new Prisma.Decimal(platon),
          avtodorCost: new Prisma.Decimal(avtodor),
          repairCost: repair ? new Prisma.Decimal(repair) : null,
          extraCosts: new Prisma.Decimal(extra),
          marginFact: new Prisma.Decimal(revenue - costs),
        },
      });
    }
    vi += 1;
  }

  const counts = new Map<string, number>();
  for (const t of trips) {
    if (t.assignedVehicleId) counts.set(t.assignedVehicleId, (counts.get(t.assignedVehicleId) || 0) + 1);
  }
  const donors = trips.filter((t) => t.assignedVehicleId && (counts.get(t.assignedVehicleId) || 0) > 1 && t.status === "completed");
  let donorIdx = 0;
  for (const id of truckIds) {
    if ((counts.get(id) || 0) > 0) continue;
    const donor = donors[donorIdx++];
    if (!donor?.assignedVehicleId) break;
    await prisma.trip.update({ where: { id: donor.id }, data: { assignedVehicleId: id } });
    counts.set(id, 1);
    counts.set(donor.assignedVehicleId, (counts.get(donor.assignedVehicleId) || 1) - 1);
  }

  const busyTrucks = vehicles.filter((v) => v.spec.availability === "busy" && v.spec.kind === "truck");
  const activeTrip = await prisma.trip.findFirst({
    where: { carrierCompanyId: ids.companyId, status: { in: ["en_route", "at_pickup", "loaded", "at_dropoff"] } },
  });
  if (!activeTrip && busyTrucks[0] && trips[0]) {
    await prisma.trip.update({
      where: { id: trips[0].id },
      data: { status: "en_route", assignedVehicleId: busyTrucks[0].id, actualDepartureAt: hoursAgo(18) },
    });
  } else if (busyTrucks.length && trips.length) {
    for (let i = 0; i < Math.min(3, busyTrucks.length); i++) {
      const t = trips[i];
      if (!t || t.status === "completed") continue;
      await prisma.trip.update({
        where: { id: t.id },
        data: {
          assignedVehicleId: busyTrucks[i].id,
          status: i === 0 ? "en_route" : t.status === "assigned" ? "en_route" : t.status,
          actualDepartureAt: t.actualDepartureAt || hoursAgo(12 + i * 4),
        },
      });
    }
  }

  const repairTruck = vehicles.find((v) => v.spec.fleetStatus === "repair");
  if (repairTruck) {
    const open = await prisma.fleetProblem.findFirst({
      where: { companyId: ids.companyId, vehicleId: repairTruck.id, status: { in: ["in_repair", "open", "detected"] } },
    });
    if (!open) {
      await prisma.fleetProblem.create({
        data: {
          companyId: ids.companyId,
          number: `P-SUM-${Date.now().toString().slice(-6)}`,
          vehicleId: repairTruck.id,
          category: "brakes",
          priority: "high",
          title: "Ремонт тормозной системы",
          status: "in_repair",
          operationPermission: "banned",
          operationBan: true,
          discoveredAt: hoursAgo(48),
          repairStartedAt: hoursAgo(30),
        },
      });
    }
  }

  const critTruck = vehicles.find((v) => v.plate === "Н890УК193");
  if (critTruck) {
    const open = await prisma.fleetProblem.findFirst({
      where: { companyId: ids.companyId, vehicleId: critTruck.id, priority: "critical", status: { notIn: ["closed", "cancelled", "resolved"] } },
    });
    if (!open) {
      await prisma.fleetProblem.create({
        data: {
          companyId: ids.companyId,
          number: `P-CRIT-${Date.now().toString().slice(-5)}`,
          vehicleId: critTruck.id,
          category: "engine",
          priority: "critical",
          title: "Критическая неисправность двигателя",
          status: "detected",
          operationPermission: "until_trip_end",
          discoveredAt: hoursAgo(6),
        },
      });
    }
  }

  console.log(`${ids.companyName}: сводка по ТС — ${vehicles.length} единиц, рейсы и телематика обновлены`);
}
