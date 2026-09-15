import { Prisma, PrismaClient } from "@prisma/client";

type SeedIds = {
  companyId: string;
  carrierUserId: string;
  carrierUserName: string;
  vehicle1Id: string;
  vehicle2Id: string;
};

function daysAgo(days: number, hour = 10) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 0, 0, 0);
  return d;
}

export async function seedWarehouseModule(prisma: PrismaClient, ids: SeedIds) {
  const existing = await prisma.sparePart.count({ where: { companyId: ids.companyId } });
  if (existing >= 15) {
    const pads = await prisma.sparePart.findFirst({
      where: { companyId: ids.companyId, article: "K046771K50" },
    });
    const filter = await prisma.sparePart.findFirst({
      where: { companyId: ids.companyId, OR: [{ article: "W950/26" }, { name: { contains: "фильтр" } }] },
    });
    const tire = await prisma.sparePart.findFirst({
      where: { companyId: ids.companyId, category: "tires" },
    });
    await seedWarehouseDocuments(prisma, ids);
    return { pads, filter, tire };
  }

  const existingArticles = new Set(
    (
      await prisma.sparePart.findMany({
        where: { companyId: ids.companyId, article: { not: null } },
        select: { article: true },
      })
    )
      .map((p) => p.article)
      .filter(Boolean) as string[]
  );

  const main = await prisma.warehouseLocation.upsert({
    where: { companyId_name: { companyId: ids.companyId, name: "Основной склад" } },
    update: {},
    create: { companyId: ids.companyId, name: "Основной склад", address: "Новороссийск, база автопарка", sortOrder: 0 },
  });
  const nvr = await prisma.warehouseLocation.upsert({
    where: { companyId_name: { companyId: ids.companyId, name: "Новороссийск" } },
    update: {},
    create: { companyId: ids.companyId, name: "Новороссийск", address: "Портовая зона", sortOrder: 1 },
  });
  const krd = await prisma.warehouseLocation.upsert({
    where: { companyId_name: { companyId: ids.companyId, name: "Краснодар" } },
    update: {},
    create: { companyId: ids.companyId, name: "Краснодар", address: "Сервис №1", sortOrder: 2 },
  });

  const orphans = await prisma.sparePart.findMany({
    where: { companyId: ids.companyId, balances: { none: {} } },
  });
  for (const part of orphans) {
    const name = String(part.warehouse || "").trim() || "Основной склад";
    const loc =
      (await prisma.warehouseLocation.findFirst({
        where: { companyId: ids.companyId, name: { equals: name, mode: "insensitive" } },
      })) || main;
    await prisma.sparePartBalance.create({
      data: {
        sparePartId: part.id,
        warehouseId: loc.id,
        quantity: part.quantity || 0,
        reservedQuantity: part.reservedQuantity || 0,
        storageCell: part.storageCell,
      },
    });
  }

  const v1 = await prisma.vehicle.findUnique({ where: { id: ids.vehicle1Id } });
  const v2 = await prisma.vehicle.findUnique({ where: { id: ids.vehicle2Id } });
  const plate1 = v1?.displayName || v1?.truckNumber || "DAF Е277ХН193";
  const plate2 = v2?.displayName || v2?.truckNumber || "Volvo";

  const catalog: Array<{
    name: string;
    article: string;
    oem?: string;
    category: string;
    manufacturer: string;
    price: number;
    min: number;
    supplier: string;
    cell: string;
    stocks: Array<{ wh: string; qty: number }>;
  }> = [
    {
      name: "Тормозные колодки Knorr",
      article: "K046771K50",
      oem: "K046771K50",
      category: "brakes",
      manufacturer: "Knorr-Bremse",
      price: 12500,
      min: 5,
      supplier: "ООО «АвтоПартс»",
      cell: "A-12",
      stocks: [
        { wh: main.id, qty: 10 },
        { wh: nvr.id, qty: 2 },
      ],
    },
    {
      name: "Топливный фильтр Volvo",
      article: "21707133",
      category: "filters",
      manufacturer: "Volvo",
      price: 3400,
      min: 4,
      supplier: "ООО «АвтоПартс»",
      cell: "B-04",
      stocks: [{ wh: main.id, qty: 14 }],
    },
    {
      name: "Масло моторное 10W-40",
      article: "SHELL-10W40-20",
      category: "fluids",
      manufacturer: "Shell",
      price: 8900,
      min: 6,
      supplier: "ООО «Нефтехим»",
      cell: "C-01",
      stocks: [{ wh: main.id, qty: 11 }],
    },
    {
      name: "Фильтр масляный DAF/Volvo",
      article: "W950/26",
      category: "filters",
      manufacturer: "Mann",
      price: 2100,
      min: 6,
      supplier: "ООО «АвтоПартс»",
      cell: "B-02",
      stocks: [{ wh: main.id, qty: 12 }],
    },
    {
      name: "Воздушный фильтр DAF",
      article: "C301330",
      category: "filters",
      manufacturer: "Mann",
      price: 4100,
      min: 3,
      supplier: "ООО «АвтоПартс»",
      cell: "B-08",
      stocks: [{ wh: krd.id, qty: 5 }],
    },
    {
      name: "Ремень генератора",
      article: "6PK1195",
      category: "engine",
      manufacturer: "Gates",
      price: 1850,
      min: 2,
      supplier: "ИП Сергеев",
      cell: "D-03",
      stocks: [{ wh: main.id, qty: 7 }],
    },
    {
      name: "Турбокомпрессор Holset",
      article: "HE500VG",
      category: "engine",
      manufacturer: "Cummins",
      price: 186000,
      min: 1,
      supplier: "ООО «ДизельЦентр»",
      cell: "E-01",
      stocks: [{ wh: main.id, qty: 1 }],
    },
    {
      name: "Амортизатор кабины",
      article: "SACHS-311016",
      category: "suspension",
      manufacturer: "Sachs",
      price: 9800,
      min: 2,
      supplier: "ООО «АвтоПартс»",
      cell: "F-06",
      stocks: [{ wh: nvr.id, qty: 3 }],
    },
    {
      name: "Сайлентблок реактивной штанги",
      article: "LEMF-27123",
      category: "suspension",
      manufacturer: "Lemförder",
      price: 2400,
      min: 4,
      supplier: "ООО «АвтоПартс»",
      cell: "F-11",
      stocks: [{ wh: main.id, qty: 2 }],
    },
    {
      name: "Фара головного света LED",
      article: "HELLA-1EL",
      category: "electrical",
      manufacturer: "Hella",
      price: 21500,
      min: 2,
      supplier: "ООО «ЭлектроТрак»",
      cell: "G-02",
      stocks: [{ wh: main.id, qty: 4 }],
    },
    {
      name: "Аккумулятор 225 А·ч",
      article: "VARTA-N9",
      category: "electrical",
      manufacturer: "Varta",
      price: 24800,
      min: 2,
      supplier: "ООО «ЭлектроТрак»",
      cell: "G-09",
      stocks: [{ wh: krd.id, qty: 2 }],
    },
    {
      name: "Омывающая жидкость −25 °C",
      article: "WASH-25-20",
      category: "fluids",
      manufacturer: "Felix",
      price: 890,
      min: 8,
      supplier: "ООО «Нефтехим»",
      cell: "C-07",
      stocks: [{ wh: main.id, qty: 4 }],
    },
    {
      name: "Крыло переднее правое",
      article: "DAF-BODY-FR",
      category: "body",
      manufacturer: "DAF",
      price: 18700,
      min: 1,
      supplier: "ООО «КузовСервис»",
      cell: "H-01",
      stocks: [{ wh: nvr.id, qty: 1 }],
    },
    {
      name: "Замок сцепки Jost",
      article: "JOST-JSK42",
      category: "trailer",
      manufacturer: "Jost",
      price: 64200,
      min: 1,
      supplier: "ООО «ПрицепТех»",
      cell: "T-02",
      stocks: [{ wh: main.id, qty: 2 }],
    },
    {
      name: "Шина 315/70 R22.5",
      article: "X MULTI Z",
      category: "tires",
      manufacturer: "Michelin",
      price: 42800,
      min: 4,
      supplier: "ООО «ШинаЮг»",
      cell: "Y-01",
      stocks: [
        { wh: main.id, qty: 4 },
        { wh: krd.id, qty: 2 },
      ],
    },
    {
      name: "Диск колёсный 22.5x9.00",
      article: "WHEEL-225-9",
      category: "tires",
      manufacturer: "Hayes Lemmerz",
      price: 11200,
      min: 2,
      supplier: "ООО «ШинаЮг»",
      cell: "Y-04",
      stocks: [{ wh: krd.id, qty: 3 }],
    },
    {
      name: "Антифриз G12 20 л",
      article: "G12-20L",
      category: "fluids",
      manufacturer: "Sintec",
      price: 3200,
      min: 3,
      supplier: "ООО «Нефтехим»",
      cell: "C-03",
      stocks: [{ wh: main.id, qty: 0 }],
    },
    {
      name: "Комплект щёток стеклоочистителя",
      article: "BOSCH-A979S",
      category: "other",
      manufacturer: "Bosch",
      price: 2100,
      min: 4,
      supplier: "ИП Сергеев",
      cell: "K-02",
      stocks: [{ wh: main.id, qty: 1 }],
    },
    {
      name: "Прокладка ГБЦ",
      article: "ELR-375.930",
      category: "engine",
      manufacturer: "Elring",
      price: 7600,
      min: 1,
      supplier: "ООО «ДизельЦентр»",
      cell: "E-08",
      stocks: [{ wh: nvr.id, qty: 2 }],
    },
    {
      name: "Тормозной диск 430 мм",
      article: "KB-DISC-430",
      category: "brakes",
      manufacturer: "Knorr-Bremse",
      price: 18900,
      min: 2,
      supplier: "ООО «АвтоПартс»",
      cell: "A-18",
      stocks: [{ wh: main.id, qty: 3 }],
    },
  ];

  const created: Record<string, string> = {};
  for (const item of catalog) {
    if (existingArticles.has(item.article)) {
      const found = await prisma.sparePart.findFirst({
        where: { companyId: ids.companyId, article: item.article },
      });
      if (found) created[item.article] = found.id;
      continue;
    }
    const totalQty = item.stocks.reduce((s, x) => s + x.qty, 0);
    const part = await prisma.sparePart.create({
      data: {
        companyId: ids.companyId,
        name: item.name,
        article: item.article,
        oem: item.oem || item.article,
        category: item.category,
        manufacturer: item.manufacturer,
        unit: "шт.",
        price: new Prisma.Decimal(item.price),
        purchasePrice: new Prisma.Decimal(item.price),
        averageCost: new Prisma.Decimal(item.price),
        minQuantity: item.min,
        supplier: item.supplier,
        storageCell: item.cell,
        warehouse: item.stocks[0]?.wh === nvr.id ? "Новороссийск" : item.stocks[0]?.wh === krd.id ? "Краснодар" : "Основной склад",
        quantity: totalQty,
        reservedQuantity: 0,
        receivedAt: daysAgo(24),
      },
    });
    created[item.article] = part.id;
    for (const st of item.stocks) {
      await prisma.sparePartBalance.create({
        data: {
          sparePartId: part.id,
          warehouseId: st.wh,
          quantity: st.qty,
          reservedQuantity: 0,
          storageCell: item.cell,
        },
      });
      if (st.qty > 0) {
        await prisma.sparePartMovement.create({
          data: {
            companyId: ids.companyId,
            sparePartId: part.id,
            type: "receipt",
            occurredAt: daysAgo(24, 11),
            quantity: st.qty,
            quantityDelta: st.qty,
            toWarehouseId: st.wh,
            actorUserId: ids.carrierUserId,
            actorName: ids.carrierUserName,
            basis: `Поставщик: ${item.supplier}`,
            comment: "Первичный приход",
            unitPrice: new Prisma.Decimal(item.price),
            totalCost: new Prisma.Decimal(item.price * st.qty),
            quantityAfter: st.qty,
            reservedAfter: 0,
          },
        });
      }
    }
  }

  const padsId = created["K046771K50"];
  const filterId = created["W950/26"];
  const washerId = created["WASH-25-20"];
  const coolantId = created["G12-20L"];
  const wiperId = created["BOSCH-A979S"];
  const silentId = created["LEMF-27123"];

  // Списание 2 колодок → 8 в наличии; затем резерв 2 (доступно 6), как в примере ТЗ
  await prisma.sparePartBalance.update({
    where: { sparePartId_warehouseId: { sparePartId: padsId, warehouseId: main.id } },
    data: { quantity: { decrement: 2 }, reservedQuantity: 2 },
  });
  await prisma.sparePart.update({ where: { id: padsId }, data: { quantity: { decrement: 2 }, reservedQuantity: 2 } });
  await prisma.sparePartMovement.create({
    data: {
      companyId: ids.companyId,
      sparePartId: padsId,
      type: "write_off",
      occurredAt: daysAgo(0, 11),
      quantity: 2,
      quantityDelta: -2,
      fromWarehouseId: main.id,
      actorUserId: ids.carrierUserId,
      actorName: ids.carrierUserName,
      vehicleId: ids.vehicle1Id,
      basis: plate1,
      comment: plate1,
      unitPrice: new Prisma.Decimal(12500),
      totalCost: new Prisma.Decimal(25000),
      quantityAfter: 8,
      reservedAfter: 0,
    },
  });
  await prisma.sparePartMovement.create({
    data: {
      companyId: ids.companyId,
      sparePartId: padsId,
      type: "reserve",
      occurredAt: daysAgo(0, 11),
      quantity: 2,
      quantityDelta: 0,
      reservedDelta: 2,
      fromWarehouseId: main.id,
      actorUserId: ids.carrierUserId,
      actorName: ids.carrierUserName,
      vehicleId: ids.vehicle2Id,
      basis: plate2,
      comment: `2 шт. зарезервированы — ${plate2}`,
      quantityAfter: 8,
      reservedAfter: 2,
    },
  });

  // Списание фильтра
  await prisma.sparePartBalance.update({
    where: { sparePartId_warehouseId: { sparePartId: filterId, warehouseId: main.id } },
    data: { quantity: { decrement: 1 } },
  });
  await prisma.sparePart.update({ where: { id: filterId }, data: { quantity: { decrement: 1 } } });
  await prisma.sparePartMovement.create({
    data: {
      companyId: ids.companyId,
      sparePartId: filterId,
      type: "write_off",
      occurredAt: daysAgo(0, 11),
      quantity: 1,
      quantityDelta: -1,
      fromWarehouseId: main.id,
      actorUserId: ids.carrierUserId,
      actorName: ids.carrierUserName,
      vehicleId: ids.vehicle1Id,
      basis: plate1,
      comment: plate1,
      unitPrice: new Prisma.Decimal(2100),
      totalCost: new Prisma.Decimal(2100),
      quantityAfter: 11,
      reservedAfter: 0,
    },
  });

  // Перемещение колодок 2 шт. Основной → Новороссийск уже учтено как отдельный остаток;
  // добавим явное перемещение масла/другого: воздушный не трогаем, переместим ремень 1 шт.
  const beltId = created["6PK1195"];
  await prisma.sparePartBalance.update({
    where: { sparePartId_warehouseId: { sparePartId: beltId, warehouseId: main.id } },
    data: { quantity: { decrement: 1 } },
  });
  await prisma.sparePartBalance.upsert({
    where: { sparePartId_warehouseId: { sparePartId: beltId, warehouseId: nvr.id } },
    update: { quantity: { increment: 1 } },
    create: { sparePartId: beltId, warehouseId: nvr.id, quantity: 1, reservedQuantity: 0 },
  });
  await prisma.sparePartMovement.create({
    data: {
      companyId: ids.companyId,
      sparePartId: beltId,
      type: "transfer",
      occurredAt: daysAgo(3, 15),
      quantity: 1,
      quantityDelta: 0,
      fromWarehouseId: main.id,
      toWarehouseId: nvr.id,
      actorUserId: ids.carrierUserId,
      actorName: ids.carrierUserName,
      basis: "Перемещение на точку Новороссийск",
      quantityAfter: 6,
      reservedAfter: 0,
    },
  });

  // Возврат щёток +1 (было 1, станет 2) — нет: min 4, 1 is low. Return unused washer? Return 2 of washer to show return.
  await prisma.sparePartBalance.update({
    where: { sparePartId_warehouseId: { sparePartId: washerId, warehouseId: main.id } },
    data: { quantity: { increment: 2 } },
  });
  await prisma.sparePart.update({ where: { id: washerId }, data: { quantity: { increment: 2 } } });
  await prisma.sparePartMovement.create({
    data: {
      companyId: ids.companyId,
      sparePartId: washerId,
      type: "return",
      occurredAt: daysAgo(2, 12),
      quantity: 2,
      quantityDelta: 2,
      toWarehouseId: main.id,
      actorUserId: ids.carrierUserId,
      actorName: ids.carrierUserName,
      vehicleId: ids.vehicle1Id,
      basis: "Возврат неиспользованного",
      comment: plate1,
      quantityAfter: 6,
      reservedAfter: 0,
    },
  });

  // Корректировка сайлентблоков −1 с причиной
  await prisma.sparePartBalance.update({
    where: { sparePartId_warehouseId: { sparePartId: silentId, warehouseId: main.id } },
    data: { quantity: { decrement: 1 } },
  });
  await prisma.sparePart.update({ where: { id: silentId }, data: { quantity: { decrement: 1 } } });
  await prisma.sparePartMovement.create({
    data: {
      companyId: ids.companyId,
      sparePartId: silentId,
      type: "adjustment",
      occurredAt: daysAgo(1, 9),
      quantity: 1,
      quantityDelta: -1,
      fromWarehouseId: main.id,
      actorUserId: ids.carrierUserId,
      actorName: ids.carrierUserName,
      reason: "Расхождение при сверке ячейки F-11",
      comment: "Факт 1 шт. вместо 2",
      quantityAfter: 1,
      reservedAfter: 0,
    },
  });

  void coolantId;
  void wiperId;

  await seedWarehouseDocuments(prisma, ids);

  return {
    pads: await prisma.sparePart.findUnique({ where: { id: padsId } }),
    filter: await prisma.sparePart.findUnique({ where: { id: filterId } }),
    tire: await prisma.sparePart.findUnique({ where: { id: created["X MULTI Z"] } }),
  };
}

export async function seedWarehouseDocuments(prisma: PrismaClient, ids: SeedIds) {
  const purchaseExists = await prisma.warehousePurchase.findFirst({ where: { companyId: ids.companyId } });
  const main = await prisma.warehouseLocation.findFirst({
    where: { companyId: ids.companyId },
    orderBy: { sortOrder: "asc" },
  });
  if (!main) return;

  if (!purchaseExists) {
    const needPart = await prisma.sparePart.findFirst({
      where: { companyId: ids.companyId, isActive: true, minQuantity: { gt: 0 } },
      orderBy: { minQuantity: "desc" },
    });
    if (needPart) {
      const avail = Math.max(0, (needPart.quantity || 0) - (needPart.reservedQuantity || 0));
      const orderQty = Math.max(1, (needPart.minQuantity || 0) - avail);
      await prisma.warehousePurchase.create({
        data: {
          companyId: ids.companyId,
          number: "ЗК-00001",
          status: "ordered",
          warehouseId: main.id,
          supplier: needPart.supplier || "ООО «Автотехснаб»",
          comment: "Демо-закупка по минимальному остатку",
          actorUserId: ids.carrierUserId,
          actorName: ids.carrierUserName,
          items: {
            create: {
              sparePartId: needPart.id,
              quantityOrdered: orderQty,
              unitPrice: needPart.purchasePrice ?? needPart.price,
            },
          },
        },
      });
    }
  }

  const invExists = await prisma.warehouseInventory.findFirst({ where: { companyId: ids.companyId } });
  if (invExists) return;
  const balances = await prisma.sparePartBalance.findMany({
    where: { warehouseId: main.id, sparePart: { companyId: ids.companyId, isActive: true } },
    take: 40,
  });
  if (!balances.length) return;
  await prisma.warehouseInventory.create({
    data: {
      companyId: ids.companyId,
      number: "ИНВ-00001",
      status: "draft",
      warehouseId: main.id,
      commission: `${ids.carrierUserName}, кладовщик`,
      comment: "Плановая сверка основного склада",
      actorUserId: ids.carrierUserId,
      actorName: ids.carrierUserName,
      lines: {
        create: balances.map((b) => ({
          sparePartId: b.sparePartId,
          systemQty: b.quantity,
          factQty: b.quantity,
        })),
      },
    },
  });
}
