import { Prisma, PrismaClient } from "@prisma/client";

type SeedIds = {
  companyId: string;
  companyName: string;
  carrierUserId: string;
  carrierUserName: string;
};

function daysFromNow(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(12, 0, 0, 0);
  return d;
}

function daysAgo(days: number) {
  return daysFromNow(-days);
}

async function nextPassNumber(prisma: PrismaClient) {
  const last = await prisma.portPass.findFirst({
    where: { passNumber: { startsWith: "PASS-" } },
    orderBy: { passNumber: "desc" },
    select: { passNumber: true },
  });
  const n = last?.passNumber?.match(/PASS-(\d+)/)?.[1];
  return `PASS-${String((n ? Number(n) : 0) + 1).padStart(6, "0")}`;
}

export async function seedPortPassesModule(prisma: PrismaClient, ids: SeedIds) {
  const existing = await prisma.portPass.count({ where: { companyId: ids.companyId } });
  if (existing >= 8) {
    console.log(`${ids.companyName}: пропуска уже есть (${existing}), не затираем`);
    return;
  }

  const truck = await prisma.vehicle.findFirst({
    where: { companyId: ids.companyId, vehicleKind: { not: "trailer" } },
    include: { assignedTrailer: true, driver: true },
  });
  const trailer = await prisma.vehicle.findFirst({
    where: { companyId: ids.companyId, vehicleKind: "trailer" },
  });
  const driver = await prisma.driver.findFirst({ where: { companyId: ids.companyId } });
  if (!truck || !driver) {
    console.log(`${ids.companyName}: нет ТС или водителя для посева пропусков`);
    return;
  }

  const author = ids.carrierUserName;
  const specs: Array<{
    type: string;
    object: string;
    status: string;
    payment: string;
    amount: number | null;
    paid: number;
    from: Date;
    to: Date;
    event: string;
    cancel?: string;
  }> = [
    { type: "port", object: "nutep", status: "in_progress", payment: "paid", amount: 5000, paid: 5000, from: daysAgo(2), to: daysFromNow(28), event: "Передано в оформление" },
    { type: "port", object: "nle", status: "needs_docs", payment: "unpaid", amount: 4500, paid: 0, from: daysAgo(1), to: daysFromNow(6), event: "Запрошены документы" },
    { type: "mkad", object: "mkad", status: "done", payment: "paid", amount: 8500, paid: 8500, from: daysAgo(40), to: daysFromNow(10), event: "Пропуск готов" },
    { type: "port", object: "novorossiysk", status: "done", payment: "paid", amount: 5000, paid: 5000, from: daysAgo(200), to: daysAgo(20), event: "Пропуск готов" },
    { type: "mkad", object: "ttk", status: "cancelled", payment: "refunded", amount: 6500, paid: 0, from: daysAgo(10), to: daysFromNow(20), event: "Аннулировано: рейс отменён", cancel: "Рейс отменён" },
    { type: "port", object: "spb_bronka", status: "rejected", payment: "unpaid", amount: null, paid: 0, from: daysAgo(5), to: daysFromNow(25), event: "Отклонено: неполный пакет", cancel: undefined },
    { type: "port", object: "ust_luga", status: "draft", payment: "unpaid", amount: 4800, paid: 0, from: daysAgo(0), to: daysFromNow(30), event: "Черновик сохранён" },
    { type: "mkad", object: "sk", status: "in_progress", payment: "unpaid", amount: 4200, paid: 0, from: daysAgo(3), to: daysFromNow(12), event: "Заявка создана" },
  ];

  for (const spec of specs) {
    const passNumber = await nextPassNumber(prisma);
    await prisma.portPass.create({
      data: {
        companyId: ids.companyId,
        passNumber,
        passType: spec.type,
        portObject: spec.object,
        objectType: "truck_trailer",
        driverId: driver.id,
        vehicleId: truck.id,
        trailerId: trailer?.id || truck.assignedTrailerId,
        objectLabel: spec.object,
        validFrom: spec.from,
        validTo: spec.to,
        amount: spec.amount != null ? new Prisma.Decimal(spec.amount) : null,
        amountPaid: spec.paid ? new Prisma.Decimal(spec.paid) : null,
        paymentStatus: spec.payment,
        status: spec.status,
        cancelReason: spec.status === "cancelled" ? spec.cancel || "Аннулировано" : null,
        rejectReason: spec.status === "rejected" ? "Неполный пакет документов" : null,
        refundScenario: spec.status === "cancelled" ? "full" : null,
        issuedAt: spec.status === "done" ? spec.from : null,
        statusLog: {
          create: [
            { status: "in_progress", event: "Заявка создана", createdBy: author, createdAt: spec.from },
            { status: spec.status, event: spec.event, createdBy: author },
          ],
        },
        comments: {
          create: {
            authorName: spec.status === "needs_docs" || spec.status === "rejected" ? "Менеджер Оксана" : author,
            authorRole: spec.status === "needs_docs" || spec.status === "rejected" ? "Менеджер РУСИНВЕСТ" : "Перевозчик",
            text:
              spec.status === "needs_docs"
                ? "Не хватает актуального СТС прицепа. Загрузите скан, пожалуйста."
                : "Заявка оформлена через платформу.",
          },
        },
        ...(spec.paid
          ? {
              payments: {
                create: {
                  amount: new Prisma.Decimal(spec.paid),
                  method: "rusinvest_account",
                  operationRef: `NS-2026-${passNumber.slice(-5)}`,
                  note: "Оплата со счёта РУСИНВЕСТ",
                },
              },
            }
          : {}),
      },
    });
  }
  console.log(`${ids.companyName}: создано ${specs.length} демо-заявок на пропуска`);
}
