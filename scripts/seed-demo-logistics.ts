/**
 * Полный демо-контент только для ООО «Демо Логистика»
 * (demo.tripmoney@rusinvestcargo.ru). Боевые компании не трогает.
 */
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { Prisma, PrismaClient, type DocumentType, type TripStatus, type VerificationStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { estimateCityDistance } from "../src/lib/distances";
import {
  getOrCreateNominalAccount,
  recordLedgerEvent,
  syncNominalAccountFromModules,
} from "../src/lib/nominal-account";
import { rublesToKopecks } from "../src/lib/utils";

const prisma = new PrismaClient();
const DEMO_EMAIL = "demo.tripmoney@rusinvestcargo.ru";
const DEMO_PASSWORD = "DemoTripMoney2026!";
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || "./uploads");

function daysAgo(days: number, hour = 10) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 20, 0, 0);
  return d;
}

function daysFromNow(days: number, hour = 10) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d;
}

/** Keep demo trip dates inside the current Moscow month so the default «Месяц» filter shows them. */
function daysInCurrentMoscowMonth(preferred: number) {
  const day = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Moscow", day: "numeric" }).format(new Date())
  );
  return Math.max(0, Math.min(preferred, Math.max(0, day - 1)));
}

async function dummyFile(rel: string, title: string) {
  const abs = path.join(UPLOAD_DIR, rel);
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, `Демо-документ ООО «Демо Логистика»: ${title}\n`);
  return rel;
}

async function dummyPdf(rel: string, title: string, lines: string[]) {
  const abs = path.join(UPLOAD_DIR, rel);
  await mkdir(path.dirname(abs), { recursive: true });
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText("RUSINVEST", { x: 50, y: 790, size: 18, font, color: rgb(0.05, 0.25, 0.55) });
  page.drawText(String(title).replace(/[^\x20-\x7E]/g, " ").slice(0, 80), { x: 50, y: 760, size: 14, font });
  lines.forEach((line, i) => {
    page.drawText(String(line).replace(/[^\x20-\x7E]/g, " ").slice(0, 90), { x: 50, y: 720 - i * 18, size: 11, font });
  });
  page.drawText("Demo document. Not a legal form.", { x: 50, y: 80, size: 9, font, color: rgb(0.4, 0.4, 0.4) });
  const bytes = await pdf.save();
  await writeFile(abs, bytes);
  return { rel, size: bytes.length };
}

const SETTLE_DOC_TYPES: DocumentType[] = ["ttn", "transport_note", "empty_return_doc", "power_of_attorney"];

async function seedSettlements(ctx: {
  companyId: string;
  ownerId: string;
  shipperId: string;
  shipperUserId: string;
  truckId?: string;
  driverId?: string;
}) {
  await prisma.company.update({
    where: { id: ctx.companyId },
    data: { fastPayoutMode: "on_request", fastPayoutFeePercent: new Prisma.Decimal("1.50"), standardPayoutDelayDays: 5 },
  });

  const specs: Array<{
    n: string;
    from: string;
    to: string;
    container: string;
    rate: number;
    idle: number;
    extra: number;
    days: number;
    plannedDays: number;
    docs: "ok" | "missing_ttn" | "original";
    kit: "accepted" | "review" | "fix" | "none";
    pay: number;
    fee: number;
    gsm: number;
    platon: number;
    avtodor: number;
    dispute?: boolean;
  }> = [
    { n: "SETTLE-01", from: "Новороссийск", to: "Москва", container: "MSKU1234567", rate: 200000, idle: 0, extra: 0, days: 2, plannedDays: 2, docs: "ok", kit: "accepted", pay: 0, fee: 0, gsm: 0, platon: 0, avtodor: 0 },
    { n: "SETTLE-02", from: "Новороссийск", to: "Казань", container: "TGHU7654321", rate: 185000, idle: 0, extra: 0, days: 8, plannedDays: -10, docs: "ok", kit: "accepted", pay: 185000, fee: 0, gsm: 0, platon: 0, avtodor: 0 },
    { n: "SETTLE-03", from: "Владивосток", to: "Екатеринбург", container: "CMAU5566778", rate: 85000, idle: 8500, extra: 4800, days: 7, plannedDays: 2, docs: "original", kit: "review", pay: 42500, fee: 0, gsm: 35000, platon: 4200, avtodor: 0 },
    { n: "SETTLE-04", from: "Новороссийск", to: "Воронеж", container: "HLXU3344556", rate: 142000, idle: 0, extra: 0, days: 6, plannedDays: 1, docs: "ok", kit: "accepted", pay: 0, fee: 0, gsm: 28000, platon: 0, avtodor: 0 },
    { n: "SETTLE-05", from: "Санкт-Петербург", to: "Москва", container: "FSCU9988776", rate: 96000, idle: 0, extra: 0, days: 5, plannedDays: 0, docs: "ok", kit: "accepted", pay: 0, fee: 0, gsm: 0, platon: 6100, avtodor: 8900 },
    { n: "SETTLE-06", from: "Новороссийск", to: "Самара", container: "MSCU2211334", rate: 200000, idle: 0, extra: 0, days: 3, plannedDays: -1, docs: "ok", kit: "accepted", pay: 147000, fee: 3000, gsm: 50000, platon: 0, avtodor: 0 },
    { n: "SETTLE-07", from: "Новороссийск", to: "Ростов-на-Дону", container: "TEMU6677889", rate: 72000, idle: 0, extra: 0, days: 4, plannedDays: -2, docs: "ok", kit: "accepted", pay: 0, fee: 0, gsm: 72000, platon: 0, avtodor: 0 },
    { n: "SETTLE-08", from: "Новороссийск", to: "Краснодар", container: "OOLU4455667", rate: 54000, idle: 0, extra: 0, days: 9, plannedDays: -4, docs: "ok", kit: "accepted", pay: 0, fee: 0, gsm: 0, platon: 0, avtodor: 0 },
    { n: "SETTLE-09", from: "Новороссийск", to: "Нижний Новгород", container: "GESU1122334", rate: 168000, idle: 12000, extra: 0, days: 6, plannedDays: 3, docs: "ok", kit: "accepted", pay: 80000, fee: 0, gsm: 0, platon: 0, avtodor: 0, dispute: true },
    { n: "SETTLE-10", from: "Новороссийск", to: "Тула", container: "PONU7788990", rate: 118000, idle: 0, extra: 6500, days: 1, plannedDays: 5, docs: "missing_ttn", kit: "fix", pay: 0, fee: 0, gsm: 0, platon: 0, avtodor: 0 },
  ];

  const dispatcher = await prisma.user.findFirst({ where: { role: "dispatcher" }, select: { id: true } });

  for (const spec of specs) {
    const existing = await prisma.order.findUnique({ where: { orderNumber: spec.n } });
    if (existing) continue;
    const days = daysInCurrentMoscowMonth(spec.days);
    const order = await prisma.order.create({
      data: {
        orderNumber: spec.n,
        shipperCompanyId: ctx.shipperId,
        createdByUserId: ctx.shipperUserId,
        cargoName: "Контейнер 40HC",
        containerType: "ft40",
        containerTypeDetailed: "40HC",
        pickupType: "port",
        pickupAddress: spec.from,
        pickupCity: spec.from,
        dropoffAddress: spec.to,
        dropoffCity: spec.to,
        readyDate: daysAgo(days + 2),
        ratePrice: spec.rate + spec.idle + spec.extra,
        status: "completed",
        orderDirection: "import_route",
        portCode: spec.from === "Владивосток" ? "VVO" : "NLE",
        shippingLine: "MSC",
        vatMode: "vat_22",
        orderSource: "platform",
        containerNumbers: [spec.container],
        cargoWeight: 18000,
        distanceKm: estimateCityDistance(spec.from, spec.to),
      },
    });
    const trip = await prisma.trip.create({
      data: {
        orderId: order.id,
        carrierCompanyId: ctx.companyId,
        assignedVehicleId: ctx.truckId,
        assignedDriverId: ctx.driverId,
        startCity: spec.from,
        endCity: spec.to,
        revenue: spec.rate,
        status: "completed",
        loadedMiles: estimateCityDistance(spec.from, spec.to),
        plannedDepartureAt: daysAgo(days + 1),
        actualDepartureAt: daysAgo(days + 1),
        actualArrivalAt: daysAgo(days),
        costEstimate: Math.round(spec.rate * 0.6),
        marginEstimate: Math.round(spec.rate * 0.4),
      },
    });
    const accrued = spec.rate + spec.idle + spec.extra;
    const offsets = spec.gsm + spec.platon + spec.avtodor + spec.fee;
    const paid = spec.pay;
    const remaining = Math.max(0, accrued - paid - offsets);
    const fr = await prisma.financeRecord.create({
      data: {
        tripId: trip.id,
        revenueAmount: spec.rate,
        idleAccrual: spec.idle || null,
        extraServiceAccrual: spec.extra || null,
        paymentStatus: remaining <= 0 ? "paid" : paid > 0 ? "partial" : spec.plannedDays < 0 ? "overdue" : "unpaid",
        plannedPayoutAt: daysFromNow(spec.plannedDays),
        clientDueDate: daysFromNow(spec.plannedDays),
        clientPaidAt: remaining <= 0 ? daysAgo(1) : null,
      },
    });

    for (const type of SETTLE_DOC_TYPES) {
      if (spec.docs === "missing_ttn" && type === "ttn") continue;
      const file = await dummyPdf(`settle/${spec.n}_${type}.pdf`, type, [spec.n, spec.container]);
      await prisma.document.create({
        data: {
          entityType: "trip",
          entityId: trip.id,
          tripId: trip.id,
          documentType: type,
          fileName: `${spec.n}_${type}.pdf`,
          filePath: file.rel,
          fileSize: file.size,
          mimeType: "application/pdf",
          uploadedByUserId: ctx.ownerId,
          verificationStatus: spec.docs === "missing_ttn" && type !== "ttn" ? "approved" : "approved",
          title: type,
          documentNumber: `${type}-${spec.n}`,
          documentDate: daysAgo(days),
          version: 1,
          originalStatus: spec.docs === "original" && type === "ttn" ? "scan_received" : "original_received",
        },
      });
    }

    if (spec.kit !== "none") {
      const kitStatus = spec.kit === "accepted" ? "accepted" : spec.kit === "review" ? "under_review" : "needs_correction";
      const kit = await prisma.financialDocumentKit.create({
        data: {
          companyId: ctx.companyId,
          status: kitStatus,
          amount: accrued,
          sentAt: daysAgo(Math.max(0, days - 1)),
          acceptedAt: kitStatus === "accepted" ? daysAgo(Math.max(0, days - 2)) : null,
          settlementsAt: kitStatus === "accepted" ? daysAgo(Math.max(0, days - 2)) : null,
          rejectionReason: kitStatus === "needs_correction" ? "Неверная ставка в УПД" : null,
          rejectionCode: kitStatus === "needs_correction" ? "rate" : null,
          createdByUserId: ctx.ownerId,
          createdByName: "Демо",
          documentDate: daysAgo(days),
        },
      });
      await prisma.financialDocumentKitTrip.create({ data: { kitId: kit.id, tripId: trip.id, amount: accrued } });
      await prisma.invoice.create({
        data: {
          invoiceNumber: `СЧ-${spec.n}`,
          companyId: ctx.companyId,
          tripId: trip.id,
          kitId: kit.id,
          amount: accrued,
          paidAmount: paid,
          status: remaining <= 0 ? "paid" : "issued",
          dueDate: daysFromNow(spec.plannedDays),
          documentKind: "invoice",
          edoStatus: kitStatus === "accepted" ? "signed" : kitStatus === "needs_correction" ? "rejected" : "sent",
          containerNumber: spec.container,
          documentDate: daysAgo(days),
        },
      });
      await prisma.invoice.create({
        data: {
          invoiceNumber: `УПД-${spec.n}`,
          companyId: ctx.companyId,
          tripId: trip.id,
          kitId: kit.id,
          amount: accrued,
          documentKind: "upd",
          updNumber: `УПД-${spec.n}`,
          status: "issued",
          dueDate: daysFromNow(spec.plannedDays),
          edoStatus: kitStatus === "accepted" ? "signed" : kitStatus === "needs_correction" ? "rejected" : "sent",
          containerNumber: spec.container,
          documentDate: daysAgo(days),
        },
      });
    }

    async function moneyPay(category: string, amount: number, supplier: string) {
      if (amount <= 0) return;
      const req = await prisma.tripMoneyRequest.create({
        data: {
          number: `TM-${spec.n}-${category}`,
          tripId: trip.id,
          companyId: ctx.companyId,
          vehicleId: ctx.truckId,
          category,
          amount,
          supplierName: supplier,
          paymentPurpose: `Оплата ${category} по рейсу ${spec.n}`,
          status: "paid",
          createdByUserId: ctx.ownerId,
          submittedAt: daysAgo(days + 1),
          reviewedAt: daysAgo(days),
        },
      });
      const settlement = await prisma.payment.create({
        data: {
          financeRecordId: fr.id,
          tripId: trip.id,
          amountKopecks: rublesToKopecks(amount),
          method: "trip_money_expense",
          paidAt: daysAgo(days),
          createdByUserId: ctx.ownerId,
          payerName: "РУСИНВЕСТ",
          comment: `Зачёт ${category} · ${supplier}`,
        },
      });
      await prisma.tripMoneyPayment.create({
        data: {
          requestId: req.id,
          tripId: trip.id,
          vehicleId: ctx.truckId,
          companyId: ctx.companyId,
          amount,
          recipientName: supplier,
          purpose: req.paymentPurpose,
          status: "paid",
          paymentSource: category === "gsm" ? "partner_gsm" : category === "platon" ? "partner_platon" : "partner_avtodor",
          confirmedByUserId: ctx.ownerId,
          settlementPaymentId: settlement.id,
          paidAt: daysAgo(days),
        },
      });
    }
    await moneyPay("gsm", spec.gsm, "ПАО «ЛУКОЙЛ»");
    await moneyPay("platon", spec.platon, "РТИТС Платон");
    await moneyPay("avtodor", spec.avtodor, "ГК «Автодор»");

    if (spec.fee > 0) {
      await prisma.payment.create({
        data: {
          financeRecordId: fr.id,
          tripId: trip.id,
          amountKopecks: rublesToKopecks(spec.fee),
          method: "fast_payout_fee",
          paidAt: daysAgo(1),
          createdByUserId: ctx.ownerId,
          payerName: "РУСИНВЕСТ",
          comment: "Услуга быстрой выплаты",
        },
      });
    }
    if (spec.pay > 0) {
      await prisma.payment.create({
        data: {
          financeRecordId: fr.id,
          tripId: trip.id,
          amountKopecks: rublesToKopecks(spec.pay),
          method: "bank_transfer",
          paidAt: daysAgo(1),
          createdByUserId: ctx.ownerId,
          payerName: "РУСИНВЕСТ",
          documentNumber: `пп-${spec.n}`,
          comment: spec.fee ? "Быстрая выплата на номинальный счёт" : "Выплата по рейсу",
        },
      });
    }
    if (spec.dispute) {
      await prisma.settlementDiscrepancy.create({
        data: {
          companyId: ctx.companyId,
          tripId: trip.id,
          amount: 12500,
          description: "В начислении не учтён согласованный простой 12 500 ₽. Прилагаю акт простоя.",
          status: "checking",
          assignedUserId: dispatcher?.id || ctx.ownerId,
          createdByUserId: ctx.ownerId,
          events: {
            create: [
              { action: "reported", comment: "Не учтён простой", actorId: ctx.ownerId, createdAt: daysAgo(2) },
              { action: "taken", comment: "Принято в работу", actorId: dispatcher?.id || ctx.ownerId, createdAt: daysAgo(1) },
              { action: "checking", comment: "Сверяем с заявкой", actorId: dispatcher?.id || ctx.ownerId, createdAt: daysAgo(0) },
            ],
          },
        },
      });
    }
  }

  if (!(await prisma.financingApplication.findFirst({ where: { companyId: ctx.companyId, kind: "working_capital", notes: "SETTLE-WC" } }))) {
    const app = await prisma.financingApplication.create({
      data: {
        companyId: ctx.companyId,
        kind: "working_capital",
        status: "completed",
        amount: 80000,
        notes: "SETTLE-WC",
        payloadJson: { stage: "funds_disbursed" },
      },
    });
    const t4 = await prisma.trip.findFirst({ where: { order: { orderNumber: "SETTLE-04" } } });
    const t5 = await prisma.trip.findFirst({ where: { order: { orderNumber: "SETTLE-05" } } });
    if (t4) {
      await prisma.settlementAdjustment.create({
        data: {
          companyId: ctx.companyId,
          tripId: t4.id,
          kind: "financing_offset",
          category: "other",
          amount: -40000,
          basis: "Погашение оборотных средств рейсом SETTLE-04",
          sourceModule: "financing",
          sourceId: app.id,
          sourceHref: "/carrier/financing/business",
          createdByUserId: ctx.ownerId,
        },
      });
    }
    if (t5) {
      await prisma.settlementAdjustment.create({
        data: {
          companyId: ctx.companyId,
          tripId: t5.id,
          kind: "financing_offset",
          category: "other",
          amount: -25000,
          basis: "Погашение оборотных средств рейсом SETTLE-05",
          sourceModule: "financing",
          sourceId: app.id,
          sourceHref: "/carrier/financing/business",
          createdByUserId: ctx.ownerId,
        },
      });
    }
  }
}

async function main() {
  const owner =
    (await prisma.user.findUnique({
      where: { email: DEMO_EMAIL },
      include: { company: true },
    })) ||
    (await prisma.user.findUnique({
      where: { email: "carrier@trans.ru" },
      include: { company: true },
    }));
  if (!owner?.company || !/демо|трансконтейнер/i.test(owner.company.companyName)) {
    throw new Error("Демо-компания не найдена — посев отменён.");
  }
  const companyId = owner.companyId;
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  await prisma.company.update({
    where: { id: companyId },
    data: {
      contactPerson: owner.fullName,
      phone: owner.phone,
      email: DEMO_EMAIL,
      city: "Новороссийск",
      address: "353900, Краснодарский край, г. Новороссийск, Восточный обход, 12",
      vatMode: "vat_22",
      rating: 4.8,
      manager: "Соболев Дмитрий Игоревич",
      managerContact: "8-800-234-86-88",
      approvedAt: owner.company.approvedAt || daysAgo(120),
    },
  });

  let shipper = await prisma.company.findFirst({
    where: { companyName: { contains: "Демо Заказчик" } },
  });
  if (!shipper) {
    shipper = await prisma.company.create({
      data: {
        companyName: "ООО «Демо Заказчик»",
        companyType: "shipper",
        status: "active",
        inn: "7701000001",
        city: "Москва",
        phone: "8-800-234-86-88",
        email: "demo.shipper@rusinvestcargo.ru",
        vatMode: "vat_22",
        contactPerson: "Орлова Мария",
      },
    });
  }
  let shipperUser = await prisma.user.findFirst({
    where: { companyId: shipper.id },
  });
  if (!shipperUser) {
    shipperUser = await prisma.user.create({
      data: {
        email: "demo.shipper@rusinvestcargo.ru",
        passwordHash,
        fullName: "Орлова Мария",
        phone: "+79003004000",
        role: "shipper",
        companyId: shipper.id,
        status: "active",
        emailVerified: true,
      },
    });
  }

  const driverSpecs = [
    {
      lastName: "Козлов",
      firstName: "Дмитрий",
      middleName: "Сергеевич",
      phone: "+79001231001",
      email: "demo.driver1@rusinvestcargo.ru",
      city: "Новороссийск",
      license: "23 14 551122",
      inn: "231501000001",
      withLogin: true,
    },
    {
      lastName: "Новиков",
      firstName: "Андрей",
      middleName: "Петрович",
      phone: "+79001231002",
      email: "demo.driver2@rusinvestcargo.ru",
      city: "Краснодар",
      license: "23 18 667733",
      inn: "231501000002",
      withLogin: true,
    },
    {
      lastName: "Смирнов",
      firstName: "Олег",
      middleName: "Викторович",
      phone: "+79001231003",
      email: null,
      city: "Ростов-на-Дону",
      license: "61 09 112233",
      inn: "231501000003",
      withLogin: false,
    },
    {
      lastName: "Павлов",
      firstName: "Игорь",
      middleName: "Николаевич",
      phone: "+79001231004",
      email: null,
      city: "Воронеж",
      license: "36 22 445566",
      inn: "231501000004",
      withLogin: false,
    },
  ] as const;

  const drivers = [];
  for (const spec of driverSpecs) {
    const fullName = `${spec.lastName} ${spec.firstName} ${spec.middleName}`;
    let driver = await prisma.driver.findFirst({ where: { companyId, phone: spec.phone } });
    if (!driver) {
      driver = await prisma.driver.create({
        data: {
          companyId,
          lastName: spec.lastName,
          firstName: spec.firstName,
          middleName: spec.middleName,
          fullName,
          phone: spec.phone,
          birthDate: new Date("1986-04-18"),
          inn: spec.inn,
          citizenship: "Россия",
          snils: "112-233-445 00",
          licenseNumber: spec.license,
          licenseCategories: ["C", "CE", "D"],
          drivingExperienceYears: 12,
          rating: 4.7,
          status: "active",
          currentLocation: spec.city,
          phones: { create: [{ phone: spec.phone, label: "основной" }] },
          identityDocuments: {
            create: [
              {
                documentType: "passport_rf",
                series: "0314",
                number: spec.inn.slice(-6),
                issuedBy: "ГУ МВД по Краснодарскому краю",
                issueDate: new Date("2014-06-01"),
                isPrimary: true,
              },
              {
                documentType: "driver_license",
                series: spec.license.slice(0, 5),
                number: spec.license.slice(-6),
                issueDate: new Date("2018-03-12"),
                expiryDate: new Date("2028-03-12"),
                issuedBy: "ГИБДД",
              },
            ],
          },
        },
      });
    }
    if (spec.withLogin && spec.email) {
      const existingUser = await prisma.user.findUnique({ where: { email: spec.email } });
      if (!existingUser) {
        await prisma.user.create({
          data: {
            email: spec.email,
            passwordHash,
            fullName,
            phone: spec.phone,
            role: "driver_light",
            companyId,
            status: "active",
            emailVerified: true,
            canManageFinance: false,
            canViewFinance: false,
          },
        });
      }
    }
    drivers.push(driver);
  }

  const trailerSpecs = [
    { truckNumber: "АА1234 23", displayName: "Schmitz 40'HC", make: "Schmitz", model: "SCS" },
    { truckNumber: "ВВ5678 23", displayName: "Krone 40'HC", make: "Krone", model: "SD" },
    { truckNumber: "СС9012 61", displayName: "Wielton платформа", make: "Wielton", model: "NS3" },
  ];
  const trailers = [];
  for (const spec of trailerSpecs) {
    let row = await prisma.vehicle.findFirst({
      where: { companyId, truckNumber: spec.truckNumber },
    });
    if (!row) {
      row = await prisma.vehicle.create({
        data: {
          companyId,
          truckNumber: spec.truckNumber,
          trailerNumber: spec.truckNumber,
          vehicleKind: "trailer",
          displayName: spec.displayName,
          make: spec.make,
          model: spec.model,
          makeModel: `${spec.make} ${spec.model}`,
          manufactureYear: 2021,
          bodyType: "semi_trailer",
          ownershipType: "own",
          fleetStatus: "active",
          vehicleType: "universal",
          containerTypesSupported: ["ft40"],
          availabilityStatus: "free",
        },
      });
    }
    trailers.push(row);
  }

  const trucks = await prisma.vehicle.findMany({
    where: { companyId, vehicleKind: "truck" },
    orderBy: { truckNumber: "asc" },
  });
  const usedTrailerIds = new Set(trucks.map((t) => t.assignedTrailerId).filter((id): id is string => Boolean(id)));
  for (let i = 0; i < Math.min(drivers.length, trucks.length); i++) {
    await prisma.vehicle.updateMany({ where: { driverId: drivers[i].id, NOT: { id: trucks[i].id } }, data: { driverId: null } });
    await prisma.driver.updateMany({
      where: { assignedVehicleId: trucks[i].id, NOT: { id: drivers[i].id } },
      data: { assignedVehicleId: null },
    });
    let trailerId = trucks[i].assignedTrailerId;
    if (!trailerId) {
      const free = trailers.find((tr) => !usedTrailerIds.has(tr.id));
      if (free) {
        trailerId = free.id;
        usedTrailerIds.add(free.id);
      }
    }
    await prisma.vehicle.update({
      where: { id: trucks[i].id },
      data: {
        driverId: drivers[i].id,
        assignedTrailerId: trailerId,
        availabilityStatus: i < 3 ? "busy" : "free",
        currentCity: drivers[i].currentLocation,
      },
    });
    await prisma.driver.update({
      where: { id: drivers[i].id },
      data: { assignedVehicleId: trucks[i].id, status: i < 2 ? "on_trip" : "active" },
    });
  }

  const customers = [
    {
      inn: "7707083893",
      name: "ПАО «Сбербанк» (демо-контрагент)",
      city: "Москва",
      contact: "Кузнецова Анна",
      phone: "+74950000001",
    },
    {
      inn: "2315012345",
      name: "ООО «ЮгТерминал»",
      city: "Новороссийск",
      contact: "Григорьев Павел",
      phone: "+78617220011",
    },
  ];
  const savedCustomers = [];
  for (const c of customers) {
    const row = await prisma.carrierCustomer.upsert({
      where: { companyId_inn: { companyId, inn: c.inn } },
      update: { name: c.name, city: c.city },
      create: {
        companyId,
        inn: c.inn,
        name: c.name,
        city: c.city,
        address: c.city,
        contacts: { create: [{ fullName: c.contact, phone: c.phone, isPrimary: true }] },
      },
    });
    savedCustomers.push(row);
  }

  const marketplace = [
    { n: "DEMO-MKT-0001", from: "Новороссийск", to: "Москва", cargo: "Бытовая техника", rate: 310000, dir: "import_route" as const, port: "NLE" },
    { n: "DEMO-MKT-0002", from: "Новороссийск", to: "Воронеж", cargo: "Автозапчасти", rate: 185000, dir: "import_route" as const, port: "NUTEP" },
    { n: "DEMO-MKT-0003", from: "Новороссийск", to: "Казань", cargo: "Химия (не опасная)", rate: 265000, dir: "import_route" as const, port: "NMTP" },
    { n: "DEMO-MKT-0004", from: "Москва", to: "Новороссийск", cargo: "Порожний контейнер / экспорт", rate: 145000, dir: "export_backhaul" as const, port: "NLE" },
    { n: "DEMO-MKT-0005", from: "Ростов-на-Дону", to: "Новороссийск", cargo: "Зерно в мешках", rate: 98000, dir: "export_backhaul" as const, port: "NUTEP" },
    { n: "DEMO-MKT-0006", from: "Новороссийск", to: "Санкт-Петербург", cargo: "Электроника", rate: 420000, dir: "import_route" as const, port: "NLE" },
    { n: "DEMO-MKT-0007", from: "Новороссийск", to: "Краснодар", cargo: "Продукты питания", rate: 62000, dir: "import_route" as const, port: "NMTP" },
    { n: "DEMO-MKT-0008", from: "Новороссийск", to: "Самара", cargo: "Стройматериалы", rate: 240000, dir: "import_route" as const, port: "NLE" },
  ];
  for (const o of marketplace) {
    const exists = await prisma.order.findUnique({ where: { orderNumber: o.n } });
    if (exists) continue;
    await prisma.order.create({
      data: {
        orderNumber: o.n,
        shipperCompanyId: shipper.id,
        createdByUserId: shipperUser.id,
        cargoName: o.cargo,
        cargoType: "генеральный груз",
        containerType: "ft40",
        containerTypeDetailed: "40HC",
        pickupType: "port",
        pickupAddress: `Терминал ${o.port}`,
        pickupCity: o.from,
        dropoffAddress: "Склад получателя",
        dropoffCity: o.to,
        readyDate: daysFromNow(2),
        deliveryDate: daysFromNow(5),
        ratePrice: o.rate,
        status: "published",
        orderDirection: o.dir,
        portCode: o.port,
        shippingLine: "Maersk",
        vatMode: "vat_22",
        packaging: "Контейнер",
        paymentTerms: "14 дней после доставки",
        distanceKm: estimateCityDistance(o.from, o.to),
        cargoWeight: 18000,
        customsRegime: "GTD",
        orderSource: "platform",
      },
    });
  }

  const extraTrips: Array<{
    n: string;
    from: string;
    to: string;
    cargo: string;
    rate: number;
    status: TripStatus;
    orderStatus: "in_progress" | "completed" | "docs_pending";
    days: number;
  }> = [
    { n: "DEMO-TR-0001", from: "Новороссийск", to: "Москва", cargo: "Контейнер 40HC", rate: 295000, status: "en_route", orderStatus: "in_progress", days: 1 },
    { n: "DEMO-TR-0002", from: "Новороссийск", to: "Воронеж", cargo: "Автокомпоненты", rate: 168000, status: "at_pickup", orderStatus: "in_progress", days: 0 },
    { n: "DEMO-TR-0003", from: "Новороссийск", to: "Ростов-на-Дону", cargo: "ТНП", rate: 88000, status: "unloaded", orderStatus: "in_progress", days: 3 },
    { n: "DEMO-TR-0004", from: "Новороссийск", to: "Краснодар", cargo: "Продукты", rate: 54000, status: "awaiting_documents", orderStatus: "docs_pending", days: 4 },
    { n: "DEMO-TR-0005", from: "Новороссийск", to: "Саратов", cargo: "Оборудование", rate: 210000, status: "completed", orderStatus: "completed", days: 12 },
    { n: "DEMO-TR-0006", from: "Москва", to: "Новороссийск", cargo: "Экспорт / порожний", rate: 132000, status: "assigned", orderStatus: "in_progress", days: -1 },
  ];

  const createdTrips = [];
  for (let i = 0; i < extraTrips.length; i++) {
    const spec = extraTrips[i];
    const existingOrder = await prisma.order.findUnique({ where: { orderNumber: spec.n } });
    if (existingOrder) {
      const t = await prisma.trip.findFirst({ where: { orderId: existingOrder.id } });
      if (t) createdTrips.push(t);
      continue;
    }
    const truck = trucks[i % trucks.length];
    const driver = drivers[i % drivers.length];
    const order = await prisma.order.create({
      data: {
        orderNumber: spec.n,
        shipperCompanyId: shipper.id,
        createdByUserId: shipperUser.id,
        cargoName: spec.cargo,
        containerType: "ft40",
        containerTypeDetailed: "40HC",
        pickupType: "port",
        pickupAddress: "НЛЭ, Новороссийск",
        pickupCity: spec.from,
        dropoffAddress: spec.to,
        dropoffCity: spec.to,
        readyDate: daysAgo(spec.days + 1),
        ratePrice: spec.rate,
        status: spec.orderStatus,
        orderDirection: spec.from === "Новороссийск" ? "import_route" : "export_backhaul",
        portCode: "NLE",
        shippingLine: "MSC",
        vatMode: "vat_22",
        orderSource: "platform",
        containerNumbers: [`MSKU ${1000000 + i}`],
        cargoWeight: 16500,
        distanceKm: estimateCityDistance(spec.from, spec.to),
      },
    });
    const trip = await prisma.trip.create({
      data: {
        orderId: order.id,
        carrierCompanyId: companyId,
        assignedVehicleId: truck.id,
        assignedDriverId: driver.id,
        startCity: spec.from,
        endCity: spec.to,
        revenue: spec.rate,
        status: spec.status,
        loadedMiles: estimateCityDistance(spec.from, spec.to),
        plannedDepartureAt: daysAgo(spec.days),
        actualDepartureAt: spec.status === "assigned" ? null : daysAgo(spec.days),
        costEstimate: Math.round(spec.rate * 0.62),
        marginEstimate: Math.round(spec.rate * 0.38),
      },
    });
    await prisma.financeRecord.create({
      data: {
        tripId: trip.id,
        revenueAmount: spec.rate,
        fuelCostEstimate: Math.round(spec.rate * 0.22),
        platonCost: Math.round(spec.rate * 0.04),
        driverPayment: 18000,
        paymentStatus: spec.status === "completed" ? "paid" : spec.status === "awaiting_documents" ? "unpaid" : "partial",
        clientDueDate: daysFromNow(14 - spec.days),
        clientPaidAt: spec.status === "completed" ? daysAgo(2) : null,
      },
    });
    await prisma.tripEvent.createMany({
      data: [
        { tripId: trip.id, eventType: "accepted", createdByUserId: owner.id, source: "carrier", eventTime: daysAgo(spec.days + 1) },
        ...(spec.status !== "assigned"
          ? [{ tripId: trip.id, eventType: "departed" as const, createdByUserId: owner.id, source: "driver" as const, eventTime: daysAgo(spec.days) }]
          : []),
      ],
    });
    createdTrips.push(trip);
  }

  const ownSpecs = [
    { n: "DEMO-OWN-0001", from: "Новороссийск", to: "Краснодар", rate: 72000, status: "en_route" as TripStatus, customer: savedCustomers[1] },
    { n: "DEMO-OWN-0002", from: "Новороссийск", to: "Ставрополь", rate: 96000, status: "completed" as TripStatus, customer: savedCustomers[0] },
    { n: "DEMO-OWN-0003", from: "Краснодар", to: "Новороссийск", rate: 58000, status: "at_dropoff" as TripStatus, customer: savedCustomers[1] },
  ];
  for (let i = 0; i < ownSpecs.length; i++) {
    const spec = ownSpecs[i];
    if (await prisma.order.findUnique({ where: { orderNumber: spec.n } })) continue;
    const truck = trucks[(i + 2) % trucks.length];
    const driver = drivers[(i + 1) % drivers.length];
    const trailer = trailers[i % trailers.length];
    const order = await prisma.order.create({
      data: {
        orderNumber: spec.n,
        carrierInternalNumber: `СВ-${String(i + 1).padStart(4, "0")}`,
        shipperCompanyId: companyId,
        createdByUserId: owner.id,
        orderSource: "carrier_own",
        ownerCarrierCompanyId: companyId,
        carrierCustomerId: spec.customer.id,
        externalCustomerName: spec.customer.name,
        externalCustomerInn: spec.customer.inn,
        cargoName: "Контейнерный груз (вне площадки)",
        containerType: "ft40",
        pickupType: "warehouse",
        pickupAddress: spec.from,
        pickupCity: spec.from,
        dropoffAddress: spec.to,
        dropoffCity: spec.to,
        readyDate: daysAgo(i + 2),
        ratePrice: spec.rate,
        status: spec.status === "completed" ? "completed" : "in_progress",
        vatMode: "vat_22",
        paymentForm: "безнал",
        paymentConditions: "7 банковских дней",
      },
    });
    const trip = await prisma.trip.create({
      data: {
        orderId: order.id,
        carrierCompanyId: companyId,
        assignedVehicleId: truck.id,
        assignedDriverId: driver.id,
        startCity: spec.from,
        endCity: spec.to,
        revenue: spec.rate,
        status: spec.status,
        loadedMiles: estimateCityDistance(spec.from, spec.to),
      },
    });
    await prisma.financeRecord.create({
      data: {
        tripId: trip.id,
        revenueAmount: spec.rate,
        paymentStatus: spec.status === "completed" ? "paid" : "unpaid",
        clientDueDate: daysFromNow(7),
      },
    });
    createdTrips.push(trip);
    if (trailer && !truck.assignedTrailerId) {
      await prisma.vehicle.update({ where: { id: truck.id }, data: { assignedTrailerId: trailer.id } }).catch(() => undefined);
    }
  }

  const allTrips = await prisma.trip.findMany({
    where: { carrierCompanyId: companyId },
    include: { order: true, assignedVehicle: true, financeRecord: true },
    orderBy: { createdAt: "asc" },
  });
  for (const trip of allTrips) {
    if (!trip.assignedDriverId && drivers[0]) {
      await prisma.trip.update({ where: { id: trip.id }, data: { assignedDriverId: drivers[0].id } });
    }
    if (!trip.financeRecord) {
      await prisma.financeRecord.create({
        data: {
          tripId: trip.id,
          revenueAmount: trip.revenue || trip.order.ratePrice,
          paymentStatus: "unpaid",
        },
      });
    }
  }

  const requiredKit = ["ttn", "empty_return_doc", "cmr", "bill_of_lading", "other"];
  const docTrips = allTrips.filter((t) => ["completed", "awaiting_documents", "unloaded", "at_dropoff"].includes(t.status) || t.order.orderSource === "carrier_own");
  for (const [index, trip] of docTrips.slice(0, 10).entries()) {
    await prisma.order.update({
      where: { id: trip.orderId },
      data: {
        requiredDocumentTypes: requiredKit.filter((t) => t !== "cmr" || index % 3 !== 0),
        optionalDocumentTypes: index % 3 === 0 ? ["cmr"] : ["vgm"],
        containerNumbers: trip.order.containerNumbers?.length ? trip.order.containerNumbers : [`MSCU${String(192400 + index).padStart(7, "0")}`],
      },
    });
    const existingDocs = await prisma.document.findMany({ where: { tripId: trip.id } });
    const dummyExisting =
      existingDocs.length === 0 ||
      existingDocs.every(
        (d) => d.mimeType !== "application/pdf" || d.fileSize < 400 || d.fileName.toLowerCase().endsWith(".txt")
      );
    if (!dummyExisting) continue;
    if (existingDocs.length) {
      await prisma.document.deleteMany({ where: { id: { in: existingDocs.map((d) => d.id) } } });
    }

    const scenario = index % 6;
    const types: DocumentType[] = ["ttn", "empty_return_doc", "cmr", "bill_of_lading", "other"];
    const uploadCount = scenario === 0 ? 5 : scenario === 1 ? 0 : scenario === 2 ? 2 : scenario === 3 ? 5 : scenario === 4 ? 5 : 5;
    for (let i = 0; i < uploadCount; i++) {
      const type = types[i];
      const file = await dummyPdf(
        `demo-logistics/${trip.order.orderNumber}-${type}-v1.pdf`,
        `${type.toUpperCase()} ${trip.order.orderNumber}`,
        [`Trip ${trip.order.orderNumber}`, `Container ${(trip.order.containerNumbers || [])[0] || ""}`, `Type ${type}`]
      );
      let verificationStatus: VerificationStatus = "approved";
      let reviewComment: string | null = null;
      let version = 1;
      let originalStatus = "scan_received";
      if (scenario === 3) verificationStatus = "under_review";
      if (scenario === 4 && type === "ttn") {
        verificationStatus = "rejected";
        reviewComment = "Нечитаемое фото — загрузите повторно";
      }
      if (scenario === 4 && type !== "ttn") {
        verificationStatus = "approved";
      }
      if (scenario === 5) {
        originalStatus = "original_sent";
        verificationStatus = "approved";
      }
      await prisma.document.create({
        data: {
          entityType: "trip",
          entityId: trip.id,
          tripId: trip.id,
          documentType: type,
          fileName: `${trip.order.orderNumber}_${type.toUpperCase()}_v1.pdf`,
          filePath: file.rel,
          fileSize: file.size,
          mimeType: "application/pdf",
          uploadedByUserId: owner.id,
          verificationStatus,
          reviewComment,
          title: type,
          documentNumber: `${type.toUpperCase()}-${trip.order.orderNumber}`,
          documentDate: daysAgo(2),
          version,
          originalStatus,
          courierService: originalStatus === "original_sent" ? "CDEK" : null,
          trackingNumber: originalStatus === "original_sent" ? `CDEK${100000 + index}` : null,
          originalSentAt: originalStatus === "original_sent" ? daysAgo(1) : null,
        },
      });
    }
  }

  let invSeq = await prisma.invoice.count({ where: { invoiceNumber: { startsWith: "DEMO-INV-" } } });
  for (const trip of allTrips.slice(0, 8)) {
    const exists = await prisma.invoice.findFirst({ where: { tripId: trip.id } });
    if (exists) continue;
    invSeq += 1;
    const amount = Number(trip.revenue || trip.order.ratePrice || 0);
    const paid = trip.status === "completed" ? amount : amount > 0 && trip.status !== "assigned" ? Math.round(amount * 0.4) : 0;
    await prisma.invoice.create({
      data: {
        invoiceNumber: `DEMO-INV-${String(invSeq).padStart(4, "0")}`,
        companyId,
        tripId: trip.id,
        amount,
        paidAmount: paid,
        status: paid >= amount && amount > 0 ? "paid" : paid > 0 ? "issued" : "issued",
        dueDate: daysFromNow(10),
        documentKind: "upd",
        edoStatus: paid >= amount ? "signed" : "sent",
        counterpartyName: trip.order.externalCustomerName || shipper.companyName,
        description: `Перевозка ${trip.order.orderNumber}`,
        updNumber: `УПД-${invSeq}`,
        paidAt: paid >= amount ? daysAgo(1) : null,
      },
    });
    const fr = await prisma.financeRecord.findUnique({ where: { tripId: trip.id } });
    if (fr && paid > 0) {
      const already = await prisma.payment.count({ where: { tripId: trip.id } });
      if (!already) {
        await prisma.payment.create({
          data: {
            financeRecordId: fr.id,
            tripId: trip.id,
            amountKopecks: rublesToKopecks(paid),
            method: "bank_transfer",
            paidAt: daysAgo(1),
            createdByUserId: owner.id,
            payerName: trip.order.externalCustomerName || shipper.companyName,
            documentNumber: `пп-${invSeq}`,
            comment: "Демо-оплата",
          },
        });
      }
    }
  }

  if ((await prisma.fuelRefuel.count({ where: { companyId } })) < 4) {
    for (let i = 0; i < Math.min(6, trucks.length); i++) {
      await prisma.fuelRefuel.create({
        data: {
          companyId,
          vehicleId: trucks[i].id,
          stationName: i % 2 ? "ЛУКОЙЛ АЗС-104" : "Роснефть Юг",
          fuelType: "ДТ",
          volumeLiters: 280 + i * 15,
          pricePerLiter: new Prisma.Decimal(64.5),
          totalAmount: new Prisma.Decimal((280 + i * 15) * 64.5),
          odometerKm: (trucks[i].odometerKm || 150000) + i * 400,
          mileageDeltaKm: 380 + i * 20,
          validationStatus: i === 5 ? "suspicious" : "ok",
          comment: i === 5 ? "Пробег меньше нормы — проверить" : null,
          refueledAt: daysAgo(i + 1),
        },
      });
    }
  }

  if ((await prisma.tire.count({ where: { companyId } })) < 6) {
    const tireRows = [
      { number: "Ш-1001", status: "installed", vehicleId: trucks[0]?.id, setName: "Ось 1" },
      { number: "Ш-1002", status: "installed", vehicleId: trucks[0]?.id, setName: "Ось 1" },
      { number: "Ш-1003", status: "installed", vehicleId: trucks[1]?.id || trucks[0]?.id, setName: "Ведущая" },
      { number: "Ш-2001", status: "warehouse", vehicleId: null, setName: "Запас" },
      { number: "Ш-2002", status: "repair", vehicleId: null, setName: null },
      { number: "Ш-3001", status: "written_off", vehicleId: null, setName: null },
    ];
    for (const t of tireRows) {
      const exists = await prisma.tire.findFirst({ where: { companyId, number: t.number } });
      if (exists) continue;
      await prisma.tire.create({
        data: {
          companyId,
          number: t.number,
          model: "FH:01",
          manufacturer: "Michelin",
          size: "315/80 R22.5",
          tireType: "ведущая",
          seasonality: "всесезон",
          status: t.status,
          condition: t.status === "written_off" ? "износ" : "хорошее",
          warehouse: t.status === "warehouse" ? "Основной склад" : null,
          price: new Prisma.Decimal(28500),
          receivedAt: daysAgo(90),
          mileageFromStartKm: t.status === "installed" ? 42000 : 0,
          mileageNormKm: 180000,
          minTreadDepthMm: 4,
          recommendedPressure: 8.5,
          isSpare: t.status === "warehouse",
          setName: t.setName,
          vehicleId: t.vehicleId,
          glonassMileageKm: t.status === "installed" ? 41800 : null,
        },
      });
    }
  }

  const fineSpecs = [
    {
      fineNumber: "18810177250830001234",
      article: "12.9 ч.2 — превышение скорости",
      violationDate: daysAgo(18),
      location: "М-4 «Дон», 312 км",
      amount: new Prisma.Decimal(5000),
      discountAmount: new Prisma.Decimal(2500),
      dueDate: daysFromNow(12),
      status: "unpaid",
      vehicleId: trucks[0]?.id,
      driverId: drivers[0]?.id,
    },
    {
      fineNumber: "18810177250830004567",
      article: "12.6 — ремень",
      violationDate: daysAgo(40),
      location: "Новороссийск",
      amount: new Prisma.Decimal(1500),
      dueDate: daysAgo(10),
      status: "paid",
      paidAt: daysAgo(8),
      vehicleId: trucks[1]?.id || trucks[0]?.id,
      driverId: drivers[1]?.id,
    },
    {
      fineNumber: "18810177250830007890",
      article: "12.15 — выезд на встречку",
      violationDate: daysAgo(6),
      location: "Краснодарский край",
      amount: new Prisma.Decimal(5000),
      dueDate: daysFromNow(20),
      status: "appealed",
      vehicleId: trucks[2]?.id || trucks[0]?.id,
      driverId: drivers[2]?.id,
    },
  ];
  for (const f of fineSpecs) {
    const exists = await prisma.fine.findFirst({ where: { companyId, fineNumber: f.fineNumber } });
    if (exists) continue;
    await prisma.fine.create({
      data: {
        companyId,
        vehicleId: f.vehicleId,
        driverId: f.driverId,
        fineNumber: f.fineNumber,
        article: f.article,
        violationDate: f.violationDate,
        location: f.location,
        amount: f.amount,
        discountAmount: "discountAmount" in f ? f.discountAmount : undefined,
        dueDate: f.dueDate,
        status: f.status,
        paidAt: "paidAt" in f ? f.paidAt : undefined,
        source: "ГИБДД",
      },
    });
  }

  if ((await prisma.portPass.count({ where: { companyId } })) < 3) {
    await prisma.portPass.createMany({
      data: [
        {
          companyId,
          passType: "port",
          objectType: "vehicle",
          vehicleId: trucks[0]?.id,
          objectLabel: trucks[0]?.truckNumber || "ТС",
          validFrom: daysAgo(10),
          validTo: daysFromNow(20),
          amount: new Prisma.Decimal(3500),
          paymentStatus: "paid",
          status: "done",
        },
        {
          companyId,
          passType: "port",
          objectType: "driver",
          driverId: drivers[0]?.id,
          objectLabel: drivers[0]?.fullName || "Водитель",
          validFrom: daysAgo(5),
          validTo: daysFromNow(25),
          amount: new Prisma.Decimal(1200),
          paymentStatus: "paid",
          status: "done",
        },
        {
          companyId,
          passType: "mkad",
          objectType: "vehicle",
          vehicleId: trucks[1]?.id || trucks[0]?.id,
          objectLabel: trucks[1]?.truckNumber || trucks[0]?.truckNumber || "ТС",
          validFrom: daysAgo(1),
          validTo: daysFromNow(6),
          amount: new Prisma.Decimal(4800),
          paymentStatus: "unpaid",
          status: "in_progress",
        },
      ],
    });
  }

  if ((await prisma.accident.count({ where: { companyId } })) < 2) {
    await prisma.accident.createMany({
      data: [
        {
          companyId,
          vehicleId: trucks[2]?.id || trucks[0]?.id,
          driverId: drivers[2]?.id || drivers[0]?.id,
          eventType: "accident",
          caseNumber: "INC-DEMO-000001",
          occurredAt: daysAgo(25),
          address: "М-4 «Дон», 198 км",
          description: "Касание при перестроении, без пострадавших. Оформлен европротокол.",
          contactName: drivers[2]?.fullName || owner.fullName,
          contactPhone: drivers[2]?.phone || owner.phone,
          status: "repair",
          insuranceCaseNumber: "ОСАГО-2026-4412",
          participantsCount: 2,
        },
        {
          companyId,
          vehicleId: trucks[0]?.id,
          eventType: "loading_damage",
          caseNumber: "INC-DEMO-000002",
          occurredAt: daysAgo(9),
          address: "НЛЭ, Новороссийск",
          description: "Повреждение борта при погрузке контейнера.",
          status: "reviewing",
          participantsCount: 1,
        },
      ],
    });
  }

  if ((await prisma.driverInspection.count({ where: { companyId } })) < 5) {
    await prisma.driverInspection.createMany({
      data: [
        {
          companyId,
          vehicleId: trucks[1]?.id,
          driverId: drivers[1]?.id,
          performedByName: drivers[1]?.fullName,
          title: "Предрейсовый осмотр",
          status: "closed",
          faultsCount: 0,
          problemsCount: 0,
          checklistJson: [
            { id: "lights", label: "Свет", ok: true },
            { id: "tires", label: "Шины", ok: true },
            { id: "brakes", label: "Тормоза", ok: true },
          ],
          performedAt: daysAgo(1, 7),
        },
        {
          companyId,
          vehicleId: trucks[2]?.id,
          driverId: drivers[2]?.id,
          performedByName: drivers[2]?.fullName,
          title: "Послерейсовый осмотр",
          status: "closed",
          faultsCount: 0,
          notes: "Замечаний нет",
          performedAt: daysAgo(2, 19),
        },
        {
          companyId,
          vehicleId: trucks[3]?.id || trucks[0]?.id,
          driverId: drivers[3]?.id || drivers[0]?.id,
          performedByName: drivers[3]?.fullName || drivers[0]?.fullName,
          title: "Предрейсовый осмотр",
          status: "action_required",
          faultsCount: 1,
          notes: "Подтёк масла — на контроль",
          performedAt: daysAgo(0, 6),
        },
      ],
    });
  }

  if ((await prisma.securityCheck.count({ where: { companyId } })) < 3) {
    await prisma.securityCheck.createMany({
      data: [
        {
          companyId,
          driverId: drivers[0]?.id,
          subjectName: drivers[0]?.fullName || "Козлов Д.С.",
          subjectInn: drivers[0]?.inn,
          status: "clear",
          source: "otk",
          checkedByName: owner.fullName,
          resultJson: { verdict: "clear", comment: "Замечаний нет" },
        },
        {
          companyId,
          driverId: drivers[1]?.id,
          subjectName: drivers[1]?.fullName || "Новиков А.П.",
          status: "clear",
          source: "otk",
          checkedByName: owner.fullName,
        },
        {
          companyId,
          driverId: drivers[2]?.id,
          subjectName: drivers[2]?.fullName || "Смирнов О.В.",
          status: "risk",
          source: "otk",
          checkedByName: owner.fullName,
          resultJson: { verdict: "risk", comment: "Есть неоплаченный штраф — на контроль" },
        },
      ],
    });
  }

  if ((await prisma.financingApplication.count({ where: { companyId } })) < 3) {
    await prisma.financingApplication.createMany({
      data: [
        {
          companyId,
          kind: "working_capital",
          status: "in_review",
          contactName: owner.fullName,
          contactEmail: DEMO_EMAIL,
          contactPhone: owner.phone,
          amount: new Prisma.Decimal(2500000),
          termMonths: 6,
          city: "Новороссийск",
          notes: "Оборотные средства под контракты площадки",
        },
        {
          companyId,
          kind: "taxes",
          status: "approved",
          contactName: owner.fullName,
          contactEmail: DEMO_EMAIL,
          amount: new Prisma.Decimal(480000),
          termMonths: 3,
          city: "Новороссийск",
          adminComment: "Одобрено, лимит открыт",
        },
        {
          companyId,
          kind: "fleet_development",
          status: "terms_received",
          contactName: owner.fullName,
          amount: new Prisma.Decimal(8500000),
          termMonths: 36,
          vehicleBrand: "Volvo",
          vehicleModel: "FH 500",
          city: "Новороссийск",
        },
      ],
    });
  }

  const account = await getOrCreateNominalAccount(companyId);
  await prisma.bankAccount.update({
    where: { id: account.id },
    data: {
      notifyEmail: DEMO_EMAIL,
      workingCapitalLimit: 2500000,
      preapprovedAmount: 1800000,
      dailyWithdrawalLimit: 500000,
      singleOperationLimit: 300000,
    },
  });
  if (!(await prisma.bankSettlementAccount.findFirst({ where: { bankAccountId: account.id } }))) {
    await prisma.bankSettlementAccount.create({
      data: {
        bankAccountId: account.id,
        label: "Расчётный счёт в банке «Юг»",
        companyName: "ООО «Демо Логистика»",
        bankName: "АО «Альфа-Банк»",
        bik: "044525593",
        accountNumber: "40702810900000001234",
        correspondentAccount: "30101810200000000593",
        inn: "2315010000",
        isDefault: true,
      },
    });
  }

  await recordLedgerEvent({
    companyId,
    type: "topup",
    amount: 1500000,
    occurredAt: daysAgo(20),
    purpose: "Стартовое пополнение номинального счёта",
    source: "demo-seed",
    sourceId: "demo-topup-1",
    counterparty: "ООО «Демо Логистика»",
  });
  await recordLedgerEvent({
    companyId,
    type: "working_capital",
    amount: 800000,
    occurredAt: daysAgo(12),
    purpose: "Транш оборотных средств",
    source: "demo-seed",
    sourceId: "demo-wc-1",
    counterparty: "РУСИНВЕСТ",
  });
  await recordLedgerEvent({
    companyId,
    type: "gsm",
    amount: 125000,
    occurredAt: daysAgo(6),
    purpose: "Оплата ГСМ (демо)",
    source: "demo-seed",
    sourceId: "demo-gsm-1",
    counterparty: "ПАО «ЛУКОЙЛ»",
    vehicleLabel: trucks[0]?.truckNumber,
  });
  await recordLedgerEvent({
    companyId,
    type: "commission",
    amount: 4500,
    occurredAt: daysAgo(5),
    purpose: "Комиссия за обслуживание счёта",
    source: "demo-seed",
    sourceId: "demo-fee-1",
  });
  await recordLedgerEvent({
    companyId,
    type: "withdrawal",
    amount: 200000,
    occurredAt: daysAgo(3),
    purpose: "Вывод на расчётный счёт",
    source: "demo-seed",
    sourceId: "demo-wd-1",
    counterparty: "АО «Альфа-Банк»",
  });

  await seedSettlements({
    companyId,
    ownerId: owner.id,
    shipperId: shipper.id,
    shipperUserId: shipperUser.id,
    truckId: trucks[0]?.id,
    driverId: drivers[0]?.id,
  });

  await syncNominalAccountFromModules(companyId);

  if (!(await prisma.reconciliationRequest.findFirst({ where: { companyId } }))) {
    await prisma.reconciliationRequest.create({
      data: {
        companyId,
        periodFrom: daysAgo(30),
        periodTo: new Date(),
        status: "generated",
        summaryJson: {
          trips: allTrips.length,
          invoiced: allTrips.length,
          paid: allTrips.filter((t) => t.status === "completed").length,
          comment: "Демо-акт сверки за 30 дней",
        },
      },
    });
  }

  const notifExists = await prisma.notification.findFirst({
    where: { userId: owner.id, type: "demo_welcome" },
  });
  if (!notifExists) {
    await prisma.notification.createMany({
      data: [
        {
          userId: owner.id,
          companyId,
          type: "demo_welcome",
          title: "Демо-кабинет готов",
          body: "В разделах заполнены рейсы, автопарк, документы и финансы — можно проходить меню целиком.",
          link: "/carrier/home",
        },
        {
          userId: owner.id,
          companyId,
          type: "order_published",
          title: "На площадке новые заявки",
          body: "Откройте «Поиск груза» — опубликованы контейнерные направления из Новороссийска.",
          link: "/carrier",
        },
        {
          userId: owner.id,
          companyId,
          type: "fine",
          title: "Неоплаченный штраф",
          body: "Есть штраф со скидкой — раздел «Штрафы».",
          link: "/carrier/fleet/fines",
        },
      ],
    });
  }

  const counts = {
    drivers: await prisma.driver.count({ where: { companyId } }),
    users: await prisma.user.count({ where: { companyId } }),
    vehicles: await prisma.vehicle.count({ where: { companyId } }),
    trips: await prisma.trip.count({ where: { carrierCompanyId: companyId } }),
    marketplace: await prisma.order.count({ where: { orderNumber: { startsWith: "DEMO-MKT-" } } }),
    own: await prisma.order.count({ where: { ownerCarrierCompanyId: companyId } }),
    invoices: await prisma.invoice.count({ where: { companyId } }),
    fuel: await prisma.fuelRefuel.count({ where: { companyId } }),
    tires: await prisma.tire.count({ where: { companyId } }),
    fines: await prisma.fine.count({ where: { companyId } }),
    bank: await prisma.bankTransaction.count({ where: { account: { companyId } } }),
  };
  console.log("Демо Логистика заполнена:", counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
