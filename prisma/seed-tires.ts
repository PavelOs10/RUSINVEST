import { Prisma, PrismaClient } from "@prisma/client";
import { TRAILER_3AXLE_POSITIONS, TRUCK_6X4_POSITIONS } from "../src/lib/tire-options";
import { ensureCompanyWarehouses } from "../src/lib/warehouse-service";

type SeedIds = {
  companyId: string;
  companyName: string;
  carrierUserId: string;
  carrierUserName: string;
};

function daysAgo(days: number, hour = 10) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 15, 0, 0);
  return d;
}

function money(n: number) {
  return new Prisma.Decimal(n);
}

export async function ensureDemoFleet(prisma: PrismaClient, companyId: string) {
  let truck = await prisma.vehicle.findFirst({
    where: {
      companyId,
      vehicleKind: { not: "trailer" },
      OR: [{ truckNumber: { contains: "Е277" } }, { displayName: { contains: "DAF" } }, { make: "DAF" }],
    },
  });
  if (!truck) {
    truck = await prisma.vehicle.create({
      data: {
        companyId,
        truckNumber: "Е277ХН193",
        vehicleKind: "truck",
        displayName: "DAF XF",
        make: "DAF",
        model: "XF",
        makeModel: "DAF XF",
        odometerKm: 181300,
        gpsEnabled: true,
        odometerSource: "glonass",
        avgDailyKm: 410,
        garageNumber: "101",
        vehicleType: "universal",
        fleetStatus: "active",
      },
    });
  } else if (!truck.odometerKm) {
    truck = await prisma.vehicle.update({
      where: { id: truck.id },
      data: { odometerKm: 181300, gpsEnabled: true, odometerSource: "glonass", avgDailyKm: truck.avgDailyKm || 410 },
    });
  }

  let trailer = await prisma.vehicle.findFirst({
    where: { companyId, vehicleKind: "trailer", OR: [{ make: "KRONE" }, { displayName: { contains: "KRONE" } }, { makeModel: { contains: "KRONE" } }] },
  });
  if (!trailer) {
    trailer = await prisma.vehicle.create({
      data: {
        companyId,
        truckNumber: "МН268623",
        trailerNumber: "МН268623",
        vehicleKind: "trailer",
        displayName: "KRONE SD",
        make: "KRONE",
        model: "SD",
        makeModel: "KRONE SD",
        odometerKm: 164800,
        gpsEnabled: true,
        odometerSource: "glonass",
        avgDailyKm: 400,
        vehicleType: "universal",
        fleetStatus: "active",
        bodyType: "semi_trailer",
      },
    });
  }
  if (truck.assignedTrailerId !== trailer.id) {
    await prisma.vehicle.updateMany({ where: { assignedTrailerId: trailer.id }, data: { assignedTrailerId: null } });
    await prisma.vehicle.update({ where: { id: truck.id }, data: { assignedTrailerId: trailer.id } });
  }
  return { truck, trailer };
}

export async function seedTiresModule(prisma: PrismaClient, ids: SeedIds) {
  const company = await prisma.company.findUnique({ where: { id: ids.companyId }, select: { companyName: true } });
  const demo = /демо|трансконтейнер|русинвест/i.test(company?.companyName || ids.companyName);
  if (!demo) {
    console.log(`${ids.companyName}: не демо-парк, посев шин пропущен`);
    return;
  }

  const { truck, trailer } = await ensureDemoFleet(prisma, ids.companyId);
  const warehouses = await ensureCompanyWarehouses(ids.companyId);
  const warehouseId = warehouses[0]?.id || null;
  const actor = ids.carrierUserName;
  const odo = truck.odometerKm || 181300;
  const trailerOdo = trailer.odometerKm || 164800;

  await prisma.tire.deleteMany({ where: { companyId: ids.companyId } });
  await prisma.tireSet.deleteMany({ where: { companyId: ids.companyId } });

  const summer = await prisma.tireSet.create({
    data: { companyId: ids.companyId, name: "Лето DAF 2026", seasonality: "лето", purpose: "рулевая", vehicleId: truck.id, rotationIntervalKm: 40000 },
  });
  const winter = await prisma.tireSet.create({
    data: { companyId: ids.companyId, name: "Зима склад", seasonality: "зима", rotationIntervalKm: 40000 },
  });

  type Spec = {
    seq: number;
    manufacturer: string;
    model: string;
    size?: string;
    type: string;
    season: string;
    status: string;
    vehicleId?: string | null;
    position?: string | null;
    tread: number;
    initial?: number;
    mileageStart?: number;
    installAgoDays?: number;
    price: number;
    condition?: string;
    pressure?: number;
    dot?: string;
    setId?: string;
    supplier?: string;
    restore?: boolean;
    writeOff?: string;
    repair?: boolean;
    events?: Array<{ type: string; days: number; comment?: string; tread?: number; cost?: number; reason?: string; odo?: number }>;
  };

  const truckPos = TRUCK_6X4_POSITIONS.filter((p) => p.code !== "SPARE");
  const specs: Spec[] = [];

  specs.push({
    seq: 154,
    manufacturer: "Michelin",
    model: "X Multi Z",
    type: "рулевая",
    season: "всесезон",
    status: "installed",
    vehicleId: truck.id,
    position: "STEER_L",
    tread: 4.2,
    initial: 16,
    mileageStart: 0,
    installAgoDays: 120,
    price: 67400,
    condition: "uneven",
    pressure: 8.1,
    dot: "1423",
    setId: summer.id,
    supplier: "ООО «ШинаЮг»",
    events: [
      { type: "created", days: 180, comment: "Карточка шины создана" },
      { type: "received", days: 180, comment: "Поступление на склад" },
      { type: "installed", days: 120, comment: "Установлена на DAF, передняя левая", odo: odo - 142340 },
      { type: "measured", days: 45, comment: "Замер протектора", tread: 6.1 },
      { type: "rotated", days: 30, comment: "Перестановка с правой рулевой", tread: 5.0 },
      { type: "measured", days: 6, comment: "Неравномерный износ", tread: 4.2 },
    ],
  });

  specs.push({
    seq: 155,
    manufacturer: "Michelin",
    model: "X Multi Z",
    type: "рулевая",
    season: "всесезон",
    status: "installed",
    vehicleId: truck.id,
    position: "STEER_R",
    tread: 7.8,
    price: 67400,
    condition: "good",
    pressure: 8.4,
    dot: "1423",
    setId: summer.id,
    events: [
      { type: "created", days: 180 },
      { type: "received", days: 180 },
      { type: "installed", days: 120, odo: odo - 118000 },
    ],
  });

  const driveModels = [
    { m: "Michelin", n: "X Multi D", p: 58900 },
    { m: "Continental", n: "HDR2+", p: 54200 },
    { m: "Bridgestone", n: "M729", p: 56100 },
    { m: "Goodyear", n: "KMAX D", p: 52800 },
  ];
  truckPos
    .filter((p) => p.code.startsWith("D"))
    .forEach((p, i) => {
      const brand = driveModels[i % driveModels.length];
      const low = i === 2 || i === 5;
      specs.push({
        seq: 160 + i,
        manufacturer: brand.m,
        model: brand.n,
        type: "ведущая",
        season: "всесезон",
        status: "installed",
        vehicleId: truck.id,
        position: p.code,
        tread: low ? 3.6 : 9 + (i % 4),
        price: brand.p,
        condition: low ? "wear" : "good",
        pressure: 8.3 + (i % 3) * 0.1,
        dot: `22${20 + (i % 5)}`,
        events: [
          { type: "created", days: 200 - i },
          { type: "received", days: 200 - i },
          { type: "installed", days: 90, odo: odo - (80000 + i * 4000) },
        ],
      });
    });

  specs.push({
    seq: 170,
    manufacturer: "Michelin",
    model: "X Multi Z",
    type: "универсальная",
    season: "всесезон",
    status: "installed",
    vehicleId: truck.id,
    position: "SPARE",
    tread: 14.5,
    price: 61200,
    condition: "good",
    events: [{ type: "created", days: 40 }, { type: "received", days: 40 }, { type: "installed", days: 20, comment: "Запаска" }],
  });

  TRAILER_3AXLE_POSITIONS.forEach((p, i) => {
    const low = i === 0 || i === 7;
    specs.push({
      seq: 200 + i,
      manufacturer: i % 2 === 0 ? "Hankook" : "Nokian",
      model: i % 2 === 0 ? "AH31" : "Hakka Truck",
      type: "прицепная",
      season: "всесезон",
      status: "installed",
      vehicleId: trailer.id,
      position: p.code,
      tread: low ? 3.9 : 8 + (i % 5),
      price: 41800,
      condition: low ? "wear" : "good",
      pressure: 8.0,
      dot: `18${21 + (i % 4)}`,
      events: [
        { type: "created", days: 240 - i },
        { type: "received", days: 240 - i },
        { type: "installed", days: 70, odo: trailerOdo - (90000 + i * 2500) },
      ],
    });
  });

  for (let i = 0; i < 5; i++) {
    specs.push({
      seq: 300 + i,
      manufacturer: i < 2 ? "Michelin" : "Kama",
      model: i < 2 ? "X Multi Z" : "NF 201",
      type: i < 2 ? "рулевая" : "универсальная",
      season: i % 2 ? "зима" : "лето",
      status: i === 0 ? "new" : "warehouse",
      tread: 16,
      price: i < 2 ? 67400 : 28900,
      condition: "new",
      setId: i % 2 ? winter.id : undefined,
      events: [{ type: "created", days: 12 - i }, { type: "received", days: 12 - i, comment: "Поступление на склад" }],
    });
  }

  specs.push({
    seq: 310,
    manufacturer: "Continental",
    model: "HDR2+",
    type: "ведущая",
    season: "всесезон",
    status: "reserve",
    tread: 11,
    price: 54200,
    condition: "good",
    events: [{ type: "created", days: 50 }, { type: "received", days: 50 }],
  });

  specs.push({
    seq: 320,
    manufacturer: "Bridgestone",
    model: "M729",
    type: "ведущая",
    season: "всесезон",
    status: "repair",
    tread: 8.4,
    price: 56100,
    condition: "cut",
    repair: true,
    events: [
      { type: "created", days: 90 },
      { type: "received", days: 90 },
      { type: "installed", days: 80, odo: odo - 40000 },
      { type: "removed", days: 8, reason: "repair", comment: "Боковой порез" },
      { type: "repaired", days: 7, cost: 6400, comment: "В ремонте на шиномонтаже" },
    ],
  });

  specs.push({
    seq: 330,
    manufacturer: "Michelin",
    model: "X Multi D",
    type: "ведущая",
    season: "всесезон",
    status: "restored",
    tread: 14,
    price: 58900,
    condition: "good",
    restore: true,
    events: [
      { type: "created", days: 400 },
      { type: "received", days: 400 },
      { type: "installed", days: 380, odo: 20000 },
      { type: "removed", days: 40, reason: "wear" },
      { type: "restored", days: 20, cost: 18500, tread: 14, comment: "Наварка. Учёт продолжается под тем же ID." },
    ],
  });

  specs.push({
    seq: 12,
    manufacturer: "Michelin",
    model: "X Multi Z",
    type: "рулевая",
    season: "всесезон",
    status: "written_off",
    tread: 2.1,
    price: 61200,
    condition: "wear",
    writeOff: "wear",
    events: [
      { type: "created", days: 520, comment: "Поступление на склад" },
      { type: "received", days: 520 },
      { type: "installed", days: 500, odo: 12000, comment: "Установка на DAF" },
      { type: "measured", days: 300, tread: 9 },
      { type: "rotated", days: 220, comment: "Перестановка" },
      { type: "repaired", days: 140, cost: 4200, comment: "Ремонт прокола" },
      { type: "installed", days: 130, odo: 90000, comment: "Повторная установка" },
      { type: "measured", days: 40, tread: 3.2, comment: "Предупреждение о замене" },
      { type: "removed", days: 5, reason: "write_off" },
      { type: "written_off", days: 5, reason: "wear", tread: 2.1, comment: "Полный износ. История сохранена." },
    ],
  });

  specs.push(
    {
      seq: 340,
      manufacturer: "Michelin",
      model: "XZA2 Energy",
      size: "385/65 R22.5",
      type: "рулевая",
      season: "лето",
      status: "warehouse",
      tread: 16,
      price: 71800,
      condition: "new",
      events: [{ type: "created", days: 9 }, { type: "received", days: 9, comment: "Поступление на склад" }],
    },
    {
      seq: 341,
      manufacturer: "Kama",
      model: "NF 202",
      size: "11 R22.5",
      type: "универсальная",
      season: "зима",
      status: "warehouse",
      tread: 16,
      price: 27400,
      condition: "new",
      events: [{ type: "created", days: 4 }, { type: "received", days: 4, comment: "Поступление на склад" }],
    }
  );

  for (const s of specs) {
    const number = `TIRE-${String(s.seq).padStart(6, "0")}`;
    const pos = TRUCK_6X4_POSITIONS.concat(TRAILER_3AXLE_POSITIONS).find((p) => p.code === s.position);
    const installOdo = s.events?.find((e) => e.type === "installed" && e.odo != null)?.odo ?? (s.status === "installed" ? odo - 80000 : null);
    const mileageAccum =
      s.status === "installed" && installOdo != null ? 0 : s.seq === 12 ? 168000 : s.restore ? 142000 : s.repair ? 54000 : 0;
    const tire = await prisma.tire.create({
      data: {
        companyId: ids.companyId,
        number,
        manufacturer: s.manufacturer,
        model: s.model,
        size: s.size || "315/70 R22.5",
        tireType: s.type,
        seasonality: s.season,
        status: s.status,
        condition: s.condition || "good",
        warehouseId: ["warehouse", "new", "reserve", "restored", "repair"].includes(s.status) ? warehouseId : null,
        locationKind: s.status === "repair" ? "repair" : s.status === "written_off" || s.status === "installed" ? null : "warehouse",
        vehicleId: s.status === "installed" ? s.vehicleId || null : null,
        positionCode: s.status === "installed" ? s.position || null : null,
        axleIndex: s.status === "installed" ? pos?.axleIndex ?? null : null,
        innerOuter: s.status === "installed" ? (pos?.dual === "single" ? "single" : pos?.dual) : null,
        isSpare: s.position === "SPARE",
        setId: s.setId || null,
        setName: s.setId === summer.id ? summer.name : s.setId === winter.id ? winter.name : null,
        serialNumber: `SN-${s.seq}9281`,
        constructionType: "радиальная",
        dotCode: s.dot || "1022",
        productionWeek: s.dot ? Number(s.dot.slice(0, 2)) : 10,
        productionYear: s.dot ? 2000 + Number(s.dot.slice(2)) : 2022,
        currentTreadMm: s.tread,
        initialTreadMm: s.initial ?? 16,
        pressureBar: s.pressure ?? (s.status === "installed" ? 8.5 : null),
        temperatureC: s.position === "STEER_L" || s.position === "STEER_R" ? 34.2 : null,
        minPressureBar: 7.2,
        maxPressureBar: 9.5,
        recommendedPressure: 8.5,
        price: money(s.price),
        purchaseSupplier: s.supplier || "ООО «ШинаЮг»",
        purchaseDocument: `УПД-${s.seq}`,
        receivedAt: daysAgo(s.events?.[0]?.days || 60),
        mileageFromStartKm: s.mileageStart ?? 0,
        mileageNormKm: 180000,
        mileageAccumulatedKm: mileageAccum,
        mileageAtInstallKm: s.status === "installed" ? installOdo : null,
        installedAt: s.status === "installed" ? daysAgo(s.installAgoDays || 80) : null,
        minTreadDepthMm: 4,
        restoreCount: s.restore ? 1 : 0,
        mileageAfterRestoreKm: s.restore ? 0 : null,
        qrCode: number,
        glonassMileageKm: s.status === "installed" && installOdo != null ? (s.vehicleId === trailer.id ? trailerOdo - installOdo : odo - installOdo) : mileageAccum,
        lastMileageSyncAt: s.status === "installed" ? new Date() : null,
        writtenOffAt: s.writeOff ? daysAgo(5) : null,
        writeOffReason: s.writeOff || null,
        warehouseZone: s.status === "warehouse" || s.status === "new" ? `А-${(s.seq % 8) + 1}` : null,
      },
    });

    for (const ev of s.events || []) {
      await prisma.tireEvent.create({
        data: {
          companyId: ids.companyId,
          tireId: tire.id,
          type: ev.type,
          occurredAt: daysAgo(ev.days),
          vehicleId: ["installed", "removed", "rotated", "measured"].includes(ev.type) ? s.vehicleId || truck.id : null,
          positionCode: s.position || null,
          odometerKm: ev.odo ?? null,
          treadMm: ev.tread ?? (ev.type === "measured" ? s.tread : null),
          cost: ev.cost != null ? money(ev.cost) : null,
          reason: ev.reason || null,
          comment: ev.comment || null,
          actorUserId: ids.carrierUserId,
          actorName: actor,
          locationKind: ev.type === "received" ? "warehouse" : null,
          warehouseId: ev.type === "received" ? warehouseId : null,
        },
      });
    }

    if (s.condition === "uneven" || (s.events || []).some((e) => e.type === "measured")) {
      await prisma.tireMeasurement.create({
        data: {
          tireId: tire.id,
          measuredAt: daysAgo(6),
          innerMm: s.tread + (s.condition === "uneven" ? 2.1 : 0.2),
          centerMm: s.tread,
          outerMm: s.tread - (s.condition === "uneven" ? 2.4 : 0.1),
          averageMm: s.tread,
          minMm: s.tread - (s.condition === "uneven" ? 2.4 : 0.1),
          unevenWear: s.condition === "uneven",
          actorName: actor,
        },
      });
    }
  }

  const maxSeq = Math.max(...specs.map((s) => s.seq));
  await prisma.company.update({ where: { id: ids.companyId }, data: { tireSeq: Math.max(maxSeq, 341) } });

  const count = await prisma.tire.count({ where: { companyId: ids.companyId } });
  console.log(`${ids.companyName}: посеяно шин ${count}`);
}
