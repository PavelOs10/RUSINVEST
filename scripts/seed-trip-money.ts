/**
 * Настройки модуля «Деньги на рейс» + изолированный демо-перевозчик
 * (не трогает боевые компании). Демо: SEED_TRIP_MONEY_DEMO=1.
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { decimalToNumber } from "../src/lib/utils";
import { DEFAULT_TRIP_MONEY_ELIGIBLE_STATUSES, DEFAULT_TRIP_MONEY_RESERVE_STATUSES } from "../src/lib/trip-money";
import { buildTripMoneyPaymentPdf, saveTripMoneyBuffer } from "../src/lib/trip-money-files";

const prisma = new PrismaClient();

const DEMO_EMAIL = "demo.tripmoney@rusinvestcargo.ru";
const DEMO_PASSWORD = "DemoTripMoney2026!";

async function main() {
  const platform =
    (await prisma.company.findFirst({
      where: { companyType: "platform_operator", companyName: { contains: "РУСИНВЕСТ", mode: "insensitive" } },
      select: { id: true, companyName: true, inn: true },
    })) ||
    (await prisma.company.findFirst({
      where: { companyType: "platform_operator" },
      select: { id: true, companyName: true, inn: true },
    }));
  const existingSettings = await prisma.tripMoneySettings.findUnique({ where: { id: "default" } });
  const payerLooksPlaceholder =
    !existingSettings?.payerLegalName ||
    existingSettings.payerLegalName === "Оператор" ||
    existingSettings.payerInn === "00000000";
  await prisma.tripMoneySettings.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      reserveStatuses: [...DEFAULT_TRIP_MONEY_RESERVE_STATUSES],
      eligibleTripStatuses: [...DEFAULT_TRIP_MONEY_ELIGIBLE_STATUSES],
      allowOverLimitApproval: false,
      payerLegalName: platform?.companyName ?? null,
      payerInn: platform?.inn ?? null,
    },
    update: payerLooksPlaceholder
      ? {
          payerLegalName: platform?.companyName ?? undefined,
          payerInn: platform?.inn ?? undefined,
        }
      : {},
  });

  if (process.env.SEED_TRIP_MONEY_DEMO !== "1") {
    console.log("Настройки сохранены. Демо-данные не созданы (SEED_TRIP_MONEY_DEMO=1).");
    return;
  }

  const admin = await prisma.user.findFirst({ where: { role: "admin" }, select: { id: true } });
  const shipper = await prisma.company.findFirst({
    where: { companyType: "shipper", status: "active" },
    select: { id: true },
  });
  if (!admin || !platform || !shipper) {
    throw new Error("Нужны admin, platform_operator и shipper");
  }
  const adminId = admin.id;
  const platformCompany = platform;

  let carrierUser = await prisma.user.findUnique({
    where: { email: DEMO_EMAIL },
    select: { id: true, companyId: true },
  });
  if (!carrierUser) {
    const company = await prisma.company.create({
      data: {
        companyName: "ООО «Демо Логистика»",
        companyType: "carrier",
        status: "active",
        inn: "2315010000",
        city: "Новороссийск",
        phone: "8-800-234-86-88",
        email: DEMO_EMAIL,
      },
    });
    const trailer = await prisma.vehicle.create({
      data: {
        companyId: company.id,
        truckNumber: "В456ГД123",
        trailerNumber: "В456ГД123",
        vehicleKind: "trailer",
        displayName: "40'HC",
        makeModel: "Schmitz",
        vehicleType: "universal",
        containerTypesSupported: ["ft40"],
        availabilityStatus: "busy",
      },
    });
    await prisma.vehicle.create({
      data: {
        companyId: company.id,
        truckNumber: "Р123АА123",
        vehicleKind: "truck",
        displayName: "Volvo FH 500",
        makeModel: "Volvo FH 500",
        vehicleType: "container_truck",
        assignedTrailerId: trailer.id,
        containerTypesSupported: ["ft20", "ft40"],
        availabilityStatus: "busy",
      },
    });
    await prisma.vehicle.create({
      data: {
        companyId: company.id,
        truckNumber: "К789МН123",
        vehicleKind: "truck",
        displayName: "MAN TGX",
        makeModel: "MAN TGX 18.440",
        vehicleType: "container_truck",
        containerTypesSupported: ["ft40"],
        availabilityStatus: "busy",
      },
    });
    carrierUser = await prisma.user.create({
      data: {
        email: DEMO_EMAIL,
        passwordHash: await bcrypt.hash(DEMO_PASSWORD, 12),
        fullName: "Иванов Иван Иванович",
        phone: "+79001230000",
        role: "carrier_owner",
        companyId: company.id,
        status: "active",
        emailVerified: true,
      },
      select: { id: true, companyId: true },
    });
    console.log(`Создан демо-вход ${DEMO_EMAIL}`);
  }

  const requestCount = await prisma.tripMoneyRequest.count({ where: { companyId: carrierUser.companyId } });
  if (requestCount > 0) {
    console.log("Демо-заявки уже есть.");
    return;
  }

  const vehicles = await prisma.vehicle.findMany({
    where: { companyId: carrierUser.companyId, vehicleKind: "truck" },
  });
  const v1 = vehicles[0];
  const v2 = vehicles[1] || vehicles[0];

  const specs = [
    {
      number: "RI-TM-0001",
      from: "Новороссийск",
      to: "Москва",
      status: "en_route" as const,
      rate: 850000,
      container: "FCIU 2345678",
      vehicleId: v1?.id,
      ready: new Date("2026-05-10"),
    },
    {
      number: "RI-TM-0002",
      from: "Новороссийск",
      to: "Воронеж",
      status: "at_dropoff" as const,
      rate: 420000,
      container: "MSKU 8891203",
      vehicleId: v2?.id,
      ready: new Date("2026-05-18"),
    },
    {
      number: "RI-TM-0003",
      from: "Новороссийск",
      to: "Ростов-на-Дону",
      status: "unloaded" as const,
      rate: 210000,
      container: "TCLU 4510028",
      vehicleId: v1?.id,
      ready: new Date("2026-05-05"),
    },
    {
      number: "RI-TM-0004",
      from: "Новороссийск",
      to: "Краснодар",
      status: "completed" as const,
      rate: 135000,
      container: "FCIU 1100345",
      vehicleId: v2?.id,
      ready: new Date("2026-04-28"),
    },
  ];

  const trips = [];
  for (const spec of specs) {
    const order = await prisma.order.create({
      data: {
        orderNumber: spec.number,
        shipperCompanyId: shipper.id,
        createdByUserId: admin.id,
        cargoName: "Контейнерный груз",
        containerType: "ft40",
        pickupType: "port",
        pickupAddress: "НЛЭ, Новороссийск",
        pickupCity: spec.from,
        dropoffAddress: spec.to,
        dropoffCity: spec.to,
        readyDate: spec.ready,
        ratePrice: spec.rate,
        status: "in_progress",
        orderSource: "platform",
        containerTypeDetailed: "40HC",
        containerNumbers: [spec.container],
      },
    });
    const trip = await prisma.trip.create({
      data: {
        orderId: order.id,
        carrierCompanyId: carrierUser.companyId,
        assignedVehicleId: spec.vehicleId,
        startCity: spec.from,
        endCity: spec.to,
        revenue: spec.rate,
        status: spec.status,
      },
    });
    await prisma.financeRecord.create({
      data: { tripId: trip.id, revenueAmount: spec.rate, paymentStatus: "unpaid" },
    });
    await prisma.tripMoneyLimit.create({
      data: {
        tripId: trip.id,
        companyId: carrierUser.companyId,
        approvedAmount: spec.number === "RI-TM-0001" ? 850000 : Math.round(spec.rate * 0.7),
        createdByUserId: admin.id,
      },
    });
    trips.push(trip);
  }

  const [t1, t2, t3, t4] = trips;
  const year = new Date().getFullYear();
  const mk = (data: Parameters<typeof prisma.tripMoneyRequest.create>[0]["data"]) =>
    prisma.tripMoneyRequest.create({ data });

  const gsm = await mk({
    number: `TM-${year}-0001`,
    tripId: t1.id,
    companyId: carrierUser.companyId,
    vehicleId: t1.assignedVehicleId,
    category: "gsm",
    amount: 125000,
    supplierName: "ПАО «ЛУКОЙЛ»",
    supplierInn: "7706060166",
    paymentPurpose: "Оплата топлива по маршруту Новороссийск — Москва",
    basisFileName: "Счёт №54321-ГСМ.pdf",
    status: "paid",
    createdByUserId: carrierUser.id,
    submittedAt: new Date(),
    reviewedByUserId: admin.id,
    reviewedAt: new Date(),
  });
  const platon = await mk({
    number: `TM-${year}-0002`,
    tripId: t1.id,
    companyId: carrierUser.companyId,
    vehicleId: t1.assignedVehicleId,
    category: "platon",
    amount: 45450,
    supplierName: "РТИТС — Платон",
    supplierInn: "7709860800",
    paymentPurpose: "Проезд по М-4 «Дон»",
    basisFileName: "Счёт Платон-М4.pdf",
    status: "paid",
    createdByUserId: carrierUser.id,
    submittedAt: new Date(),
    reviewedByUserId: admin.id,
    reviewedAt: new Date(),
  });
  await mk({
    number: `TM-${year}-0003`,
    tripId: t1.id,
    companyId: carrierUser.companyId,
    vehicleId: t1.assignedVehicleId,
    category: "repair",
    amount: 65000,
    supplierName: "ООО «Автосервис Юг»",
    paymentPurpose: "Замена тормозных колодок тягача",
    relatedWorks: "Колодки передней оси, работа 2 н/ч",
    basisFileName: "Счёт №8821-ремонт.pdf",
    status: "pending_review",
    createdByUserId: carrierUser.id,
    submittedAt: new Date(),
  });
  const avtodor = await mk({
    number: `TM-${year}-0004`,
    tripId: t2.id,
    companyId: carrierUser.companyId,
    vehicleId: t2.assignedVehicleId,
    category: "avtodor",
    amount: 18200,
    supplierName: "ГК «Автодор»",
    paymentPurpose: "Проезд по платным участкам",
    basisFileName: "Счёт Автодор.pdf",
    status: "paid",
    createdByUserId: carrierUser.id,
    submittedAt: new Date(),
    reviewedByUserId: admin.id,
    reviewedAt: new Date(),
  });
  const parts = await mk({
    number: `TM-${year}-0005`,
    tripId: t3.id,
    companyId: carrierUser.companyId,
    vehicleId: t3.assignedVehicleId,
    category: "spare_parts",
    amount: 48600,
    supplierName: "ООО «ТракПартс»",
    paymentPurpose: "Фильтр масляный и комплект прокладок",
    relatedWorks: "Фильтр LF9009",
    basisFileName: "УПД-7741.pdf",
    status: "paid",
    createdByUserId: carrierUser.id,
    submittedAt: new Date(),
    reviewedByUserId: admin.id,
    reviewedAt: new Date(),
  });
  await mk({
    number: `TM-${year}-0006`,
    tripId: t4.id,
    companyId: carrierUser.companyId,
    vehicleId: t4.assignedVehicleId,
    category: "gsm",
    amount: 22000,
    supplierName: "АО «Газпромнефть»",
    paymentPurpose: "Заправка по маршруту рейса",
    basisFileName: "Счёт-ГПН.pdf",
    status: "to_pay",
    createdByUserId: carrierUser.id,
    submittedAt: new Date(),
    reviewedByUserId: admin.id,
    reviewedAt: new Date(),
  });

  async function pay(requestId: string, tripId: string, amount: number, recipient: string, source: string, purpose: string) {
    const finance = await prisma.financeRecord.findUniqueOrThrow({ where: { tripId } });
    const settlement = await prisma.payment.create({
      data: {
        financeRecordId: finance.id,
        tripId,
        amountKopecks: Math.round(amount * 100),
        method: "trip_money_expense",
        createdByUserId: adminId,
        payerName: platformCompany.companyName,
        comment: `Оплата расхода поставщику ${recipient} (зачёт по рейсу)`,
      },
    });
    await prisma.tripMoneyPayment.create({
      data: {
        requestId,
        tripId,
        companyId: carrierUser!.companyId,
        amount,
        recipientName: recipient,
        purpose,
        paymentSource: source,
        paymentDocName: `Оплата.pdf`,
        payerLegalName: platformCompany.companyName,
        payerInn: platformCompany.inn,
        confirmedByUserId: adminId,
        settlementPaymentId: settlement.id,
      },
    });
  }

  await pay(gsm.id, t1.id, 125000, "ПАО «ЛУКОЙЛ»", "partner_gsm", "Оплата топлива");
  await pay(platon.id, t1.id, 45450, "РТИТС — Платон", "partner_platon", "Проезд по М-4 «Дон»");
  await pay(avtodor.id, t2.id, 18200, "ГК «Автодор»", "partner_avtodor", "Проезд Автодор");
  await pay(parts.id, t3.id, 48600, "ООО «ТракПартс»", "bank_transfer", "Запчасти");

  const paidReqs = await prisma.tripMoneyRequest.findMany({
    where: { companyId: carrierUser.companyId },
    include: { payment: true, trip: { include: { order: true } } },
  });
  for (const req of paidReqs) {
    try {
      const pdf = await buildTripMoneyPaymentPdf({
        number: req.number,
        tripNumber: req.trip.order.orderNumber,
        route: `${req.trip.startCity} → ${req.trip.endCity}`,
        recipientName: req.supplierName,
        recipientInn: req.supplierInn,
        amount: decimalToNumber(req.amount),
        purpose: req.paymentPurpose,
        payerLegalName: platformCompany.companyName,
        payerInn: platformCompany.inn,
        paidAt: req.payment?.paidAt || new Date(),
        categoryLabel: req.category,
      });
      const basis = await saveTripMoneyBuffer({
        bytes: pdf,
        fileName: req.basisFileName || `${req.number}.pdf`,
        mimeType: "application/pdf",
      });
      await prisma.tripMoneyRequest.update({
        where: { id: req.id },
        data: {
          basisFilePath: basis.filePath,
          basisFileName: basis.fileName,
          basisFileSize: basis.fileSize,
          basisMimeType: basis.mimeType,
        },
      });
      if (req.payment) {
        const payDoc = await saveTripMoneyBuffer({
          bytes: pdf,
          fileName: `Оплата-${req.number}.pdf`,
          mimeType: "application/pdf",
        });
        await prisma.tripMoneyPayment.update({
          where: { id: req.payment.id },
          data: {
            paymentDocPath: payDoc.filePath,
            paymentDocName: payDoc.fileName,
            paymentDocSize: payDoc.fileSize,
            paymentDocMime: payDoc.mimeType,
          },
        });
      }
    } catch (err) {
      console.warn("PDF не сформирован для", req.number, err);
    }
  }

  console.log(`Демо готово. Вход: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
