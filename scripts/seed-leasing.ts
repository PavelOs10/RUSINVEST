import { PrismaClient } from "@prisma/client";
import { calculateLeasingPayment, LEASING_CALC } from "../src/lib/leasing";

const prisma = new PrismaClient();

type SeedOffer = {
  sku: string;
  title: string;
  vehicleKind: "truck" | "trailer";
  vehicleSubtype: string;
  brand: string;
  model: string;
  year: number;
  condition: "new" | "used";
  region: string;
  price: number;
  photos: string[];
  sourceType: "manual" | "partner_api";
  externalId?: string;
  availabilityStatus: "in_stock" | "limited";
  quantity: number;
  warrantyNotes?: string;
  specsJson: Record<string, unknown>;
};

const OFFERS: SeedOffer[] = [
  {
    sku: "RI-VOLVO-FH500",
    title: "Volvo FH 500 4x2",
    vehicleKind: "truck",
    vehicleSubtype: "tractor",
    brand: "Volvo",
    model: "FH 500",
    year: 2024,
    condition: "new",
    region: "Москва",
    price: 11_500_000,
    photos: [
      "/media/leasing/volvo-fh-1.jpg",
      "/media/leasing/volvo-fh-2.jpg",
      "/media/leasing/truck-cab.jpg",
    ],
    sourceType: "manual",
    availabilityStatus: "in_stock",
    quantity: 3,
    warrantyNotes: "Заводская гарантия 2 года / 200 000 км. Условия уточняются в карточке предложения.",
    specsJson: {
      kind: "truck",
      mileageKm: 0,
      powerHp: 500,
      wheelFormula: "4x2",
      ecoClass: "Euro 6",
      gearbox: "I-Shift",
      retarder: true,
    },
  },
  {
    sku: "RI-MB-ACTROS-1845",
    title: "Mercedes-Benz Actros 1845",
    vehicleKind: "truck",
    vehicleSubtype: "tractor",
    brand: "Mercedes-Benz",
    model: "Actros 1845",
    year: 2021,
    condition: "used",
    region: "Санкт-Петербург",
    price: 7_850_000,
    photos: [
      "/media/leasing/actros-1.jpg",
      "/media/leasing/actros-2.jpg",
      "/media/leasing/truck-highway.jpg",
    ],
    sourceType: "partner_api",
    externalId: "DEMO-ACTROS-1845",
    availabilityStatus: "in_stock",
    quantity: 1,
    specsJson: {
      kind: "truck",
      mileageKm: 312000,
      powerHp: 450,
      wheelFormula: "4x2",
      ecoClass: "Euro 6",
      gearbox: "PowerShift",
      retarder: true,
    },
  },
  {
    sku: "RI-SCHMITZ-SCS",
    title: "Schmitz Cargobull S.CS",
    vehicleKind: "trailer",
    vehicleSubtype: "curtainsider",
    brand: "Schmitz Cargobull",
    model: "S.CS",
    year: 2024,
    condition: "new",
    region: "Краснодарский край",
    price: 4_350_000,
    photos: [
      "/media/leasing/trailer-curtain-1.jpg",
      "/media/leasing/trailer-curtain-2.jpg",
    ],
    sourceType: "manual",
    availabilityStatus: "in_stock",
    quantity: 4,
    specsJson: {
      kind: "trailer",
      axleCount: 3,
      suspension: "пневмо",
      payloadTons: 27,
      containerFit: [],
      extendable: false,
      extra: ["шторный полуприцеп", "ABS/EBS"],
    },
  },
  {
    sku: "RI-KRONE-BOX40",
    title: "Krone Box Liner 40 ft",
    vehicleKind: "trailer",
    vehicleSubtype: "container_40",
    brand: "Krone",
    model: "Box Liner",
    year: 2023,
    condition: "used",
    region: "Краснодарский край",
    price: 3_150_000,
    photos: [
      "/media/leasing/container-40-1.jpg",
      "/media/leasing/container-40-2.jpg",
    ],
    sourceType: "partner_api",
    externalId: "DEMO-KRONE-BOX40",
    availabilityStatus: "limited",
    quantity: 2,
    specsJson: {
      kind: "trailer",
      axleCount: 3,
      suspension: "пневмо",
      payloadTons: 34,
      containerFit: ["20", "40"],
      extendable: false,
      extra: ["контейнеровоз", "замки под 20 и 40 футов"],
    },
  },
  {
    sku: "RI-KOEGEL-45",
    title: "Kögel Port 45 Plus",
    vehicleKind: "trailer",
    vehicleSubtype: "container_45",
    brand: "Kögel",
    model: "Port 45 Plus",
    year: 2024,
    condition: "new",
    region: "Ростовская область",
    price: 4_820_000,
    photos: [
      "/media/leasing/container-45-1.jpg",
      "/media/leasing/container-40-2.jpg",
    ],
    sourceType: "manual",
    availabilityStatus: "in_stock",
    quantity: 2,
    specsJson: {
      kind: "trailer",
      axleCount: 3,
      suspension: "пневмо",
      payloadTons: 33,
      containerFit: ["20", "40", "45"],
      extendable: true,
      extra: ["раздвижной контейнеровоз 20/40/45"],
    },
  },
];

async function main() {
  const partner = await prisma.leasingPartner.upsert({
    where: { slug: "demo-leasing-partner" },
    update: { name: "Демо-партнёр API", autoPublish: true, isActive: true, staleAfterHours: 72, autoHideStale: true },
    create: {
      name: "Демо-партнёр API",
      slug: "demo-leasing-partner",
      autoPublish: true,
      isActive: true,
      staleAfterHours: 72,
      autoHideStale: true,
    },
  });

  for (const item of OFFERS) {
    const quote = calculateLeasingPayment({
      price: item.price,
      advancePct: LEASING_CALC.defaultAdvancePct,
      termMonths: LEASING_CALC.maxTermMonths,
    });
    const data = {
      title: item.title,
      sku: item.sku,
      vehicleKind: item.vehicleKind,
      vehicleSubtype: item.vehicleSubtype,
      brand: item.brand,
      model: item.model,
      year: item.year,
      condition: item.condition,
      region: item.region,
      price: item.price,
      photos: item.photos,
      imageUrl: item.photos[0],
      sourceType: item.sourceType,
      partnerId: item.sourceType === "partner_api" ? partner.id : null,
      externalId: item.externalId ?? null,
      lastSyncedAt: item.sourceType === "partner_api" ? new Date() : null,
      syncStatus: item.sourceType === "partner_api" ? "ok" : null,
      availabilityStatus: item.availabilityStatus,
      quantity: item.quantity,
      warrantyNotes: item.warrantyNotes ?? null,
      specsJson: item.specsJson,
      specs: `${item.year} · ${item.brand} ${item.model}`,
      vatIncluded: true,
      advanceFromPct: LEASING_CALC.defaultAdvancePct,
      termMinMonths: LEASING_CALC.minTermMonths,
      termMaxMonths: LEASING_CALC.maxTermMonths,
      calcRateAnnualPct: LEASING_CALC.annualRatePercent,
      residualValuePct: LEASING_CALC.residualValuePct,
      monthlyPayment: quote?.monthlyPayment ?? null,
      publishStatus: "published" as const,
      isActive: true,
      needsReview: false,
      partnerOffersAvailable: true,
    };

    const existing = await prisma.leasingOffer.findFirst({ where: { sku: item.sku } });
    if (existing) {
      await prisma.leasingOffer.update({ where: { id: existing.id }, data });
      console.log("updated", item.sku);
    } else {
      await prisma.leasingOffer.create({ data });
      console.log("created", item.sku);
    }
  }

  console.log("Leasing catalog seed done.");
  await seedDemoDeals();
}

async function seedDemoDeals() {
  const admin = await prisma.user.findFirst({ where: { role: "admin" } });
  const carrierUser =
    (await prisma.user.findFirst({
      where: {
        role: "carrier_owner",
        email: { in: ["carrier@trans.ru", "demo.tripmoney@rusinvestcargo.ru"] },
      },
    })) ||
    (await prisma.user.findFirst({
      where: {
        role: "carrier_owner",
        OR: [
          { company: { companyName: { contains: "ТрансКонтейнер" } } },
          { company: { companyName: { contains: "Демо Логистика" } } },
        ],
      },
    }));
  const carrier = carrierUser?.companyId
    ? await prisma.company.findUnique({ where: { id: carrierUser.companyId } })
    : null;
  if (!carrier || !carrierUser || !admin) {
    console.log("Skip leasing applications seed: нет демо-перевозчика/админа.");
    return;
  }

  await prisma.leasingApplication.deleteMany({ where: { companyId: carrier.id } });

  const { mkdir, writeFile } = await import("fs/promises");
  const path = await import("path");
  const uploadDir = path.resolve(process.env.UPLOAD_DIR || "./uploads");
  await mkdir(uploadDir, { recursive: true });
  const profileFiles = [
    { name: "ustav.txt", title: "Устав ООО", type: "other" as const },
    { name: "inn.txt", title: "Свидетельство ИНН", type: "other" as const },
    { name: "rekvizity.txt", title: "Карточка с реквизитами", type: "other" as const },
    { name: "passport.txt", title: "Паспорт руководителя", type: "identity_scan" as const },
  ];
  for (const f of profileFiles) {
    await writeFile(path.join(uploadDir, f.name), `Демо-документ: ${f.title}\n`);
    const exists = await prisma.document.findFirst({
      where: { entityType: "company", entityId: carrier.id, fileName: f.name },
    });
    if (!exists) {
      await prisma.document.create({
        data: {
          entityType: "company",
          entityId: carrier.id,
          documentType: f.type,
          title: f.title,
          fileName: f.name,
          filePath: f.name,
          fileSize: 40,
          mimeType: "text/plain",
          uploadedByUserId: carrierUser.id,
          verificationStatus: "approved",
        },
      });
    }
  }

  const offers = await prisma.leasingOffer.findMany({ where: { sku: { not: null } } });
  const bySku = Object.fromEntries(offers.map((o) => [o.sku!, o]));
  const volvo = bySku["RI-VOLVO-FH500"];
  const actros = bySku["RI-MB-ACTROS-1845"];
  const schmitz = bySku["RI-SCHMITZ-SCS"];
  const krone = bySku["RI-KRONE-BOX40"];

  const d = (iso: string) => new Date(iso);

  async function createApp(input: {
    number: string;
    status: string;
    sourceKind: "catalog" | "own_vehicle";
    offer?: (typeof offers)[number];
    title: string;
    brand: string;
    model: string;
    year: number;
    kind: string;
    price: number;
    image?: string | null;
    sku?: string | null;
    city: string;
    advancePct: number;
    termMonths: number;
    desiredPayment: number;
    dealerName?: string | null;
    createdAt: Date;
    selectedQuoteId?: string | null;
  }) {
    return prisma.leasingApplication.create({
      data: {
        number: input.number,
        companyId: carrier.id,
        sourceKind: input.sourceKind,
        status: input.status,
        leasingOfferId: input.offer?.id ?? null,
        vehicleTitle: input.title,
        vehicleBrand: input.brand,
        vehicleModel: input.model,
        vehicleYear: input.year,
        vehicleKind: input.kind,
        vehicleSku: input.sku ?? input.offer?.sku ?? null,
        vehicleImageUrl: input.image ?? input.offer?.imageUrl ?? null,
        vehiclePrice: input.price,
        city: input.city,
        advancePct: input.advancePct,
        termMonths: input.termMonths,
        desiredPayment: input.desiredPayment,
        dealerName: input.dealerName ?? null,
        contactName: carrierUser.fullName,
        contactPhone: carrierUser.phone,
        contactEmail: carrierUser.email,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      },
    });
  }

  async function docs(
    applicationId: string,
    map: Record<string, { status: string; origin?: string; note?: string; partner?: boolean }>
  ) {
    const kit = [
      { docType: "charter", title: "Устав / учредительные документы" },
      { docType: "inn_certificate", title: "Свидетельство ИНН / лист записи ЕГРЮЛ" },
      { docType: "bank_details", title: "Карточка предприятия и реквизиты" },
      { docType: "financials", title: "Бухгалтерская отчётность" },
      { docType: "ceo_passport", title: "Паспорт руководителя" },
      { docType: "pdn_consent", title: "Согласие на обработку персональных данных" },
    ];
    for (const slot of kit) {
      const over = map[slot.docType] || { status: "accepted", origin: "company" };
      const origin = over.origin || (over.status === "accepted" ? "company" : "uploaded");
      let fileName: string | null = null;
      let filePath: string | null = null;
      let mimeType: string | null = null;
      if (over.status !== "required") {
        const profileName =
          origin === "company"
            ? ({
                charter: "ustav.txt",
                inn_certificate: "inn.txt",
                bank_details: "rekvizity.txt",
                ceo_passport: "passport.txt",
              } as Record<string, string>)[slot.docType]
            : null;
        if (profileName) {
          fileName = profileName;
          filePath = profileName;
          mimeType = "text/plain";
        } else {
          const stored = `leasing-apps/demo-${slot.docType}.txt`;
          await mkdir(path.join(uploadDir, "leasing-apps"), { recursive: true });
          await writeFile(path.join(uploadDir, stored), `Демо-документ: ${slot.title}\n`);
          fileName = `${slot.docType}.txt`;
          filePath = stored;
          mimeType = "text/plain";
        }
      }
      await prisma.leasingAppDocument.create({
        data: {
          applicationId,
          docType: slot.docType,
          title: slot.title,
          status: over.status,
          origin,
          fileName,
          filePath,
          mimeType,
          requestedNote: over.note ?? (origin === "company" ? "Подтянуто из профиля компании" : null),
          uploadedAt: over.status === "required" ? null : d("2026-05-12T10:00:00"),
        },
      });
    }
    if (map.custom) {
      await prisma.leasingAppDocument.create({
        data: {
          applicationId,
          docType: "custom",
          title: map.custom.note || "Дополнительный документ",
          status: map.custom.status,
          origin: "partner_request",
          requiredByPartner: true,
          requestedNote: map.custom.note,
        },
      });
    }
    if (map.dealer_kp) {
      await prisma.leasingAppDocument.create({
        data: {
          applicationId,
          docType: "dealer_kp",
          title: "Коммерческое предложение дилера",
          status: map.dealer_kp.status,
          origin: "uploaded",
          fileName: "КП_Тракмотор_MAN_TGX.pdf",
          filePath: "leasing-apps/demo-kp-man-tgx.txt",
          mimeType: "text/plain",
          uploadedAt: d("2026-08-10T12:00:00"),
        },
      });
    }
  }

  async function events(applicationId: string, stages: { stage: string; at: string }[]) {
    for (const s of stages) {
      await prisma.leasingAppEvent.create({
        data: { applicationId, stage: s.stage, occurredAt: d(s.at) },
      });
    }
  }

  // 1. Активная с несколькими предложениями + сравнение
  const appOffers = await createApp({
    number: "ЛЗ-014",
    status: "offers_received",
    sourceKind: "catalog",
    offer: volvo,
    title: volvo?.title || "Volvo FH 500 4x2",
    brand: "Volvo",
    model: "FH 500",
    year: 2024,
    kind: "truck",
    price: 11_500_000,
    city: "Москва",
    advancePct: 20,
    termMonths: 48,
    desiredPayment: 182_000,
    createdAt: d("2026-05-15T11:20:00"),
  });
  await docs(appOffers.id, {
    charter: { status: "accepted", origin: "company" },
    inn_certificate: { status: "accepted", origin: "company" },
    bank_details: { status: "accepted", origin: "company" },
    financials: { status: "accepted", origin: "company" },
    ceo_passport: { status: "under_review", origin: "uploaded" },
    pdn_consent: { status: "accepted", origin: "uploaded", note: "Подтверждено при подаче заявки" },
  });
  await events(appOffers.id, [
    { stage: "created", at: "2026-05-15T11:20:00" },
    { stage: "docs_checked", at: "2026-05-16T09:10:00" },
    { stage: "sent_to_partners", at: "2026-05-17T14:00:00" },
    { stage: "offers_received", at: "2026-05-20T16:40:00" },
  ]);
  await prisma.leasingQuote.createMany({
    data: [
      {
        applicationId: appOffers.id,
        sourceType: "manual",
        partnerName: "Европлан",
        advancePct: 20,
        termMonths: 48,
        monthlyPayment: 176_400,
        totalPayments: 8_467_200,
        appreciationPct: 8.4,
        buyoutPayment: 115_000,
        insuranceAnnual: 138_000,
        commissions: 0,
        guarantors: "Поручительство собственника",
        approvalDays: 3,
        extraConditions: "Страхование КАСКО в аккредитованной компании. Досрочный выкуп с 12-го месяца.",
        validUntil: d("2026-09-30T21:00:00"),
        createdAt: d("2026-05-20T10:00:00"),
        updatedAt: d("2026-05-20T10:00:00"),
      },
      {
        applicationId: appOffers.id,
        sourceType: "partner_api",
        partnerName: "СберЛизинг",
        externalId: "SBER-VOLVO-500-8821",
        lastSyncedAt: d("2026-05-20T16:30:00"),
        advancePct: 15,
        termMonths: 60,
        monthlyPayment: 162_000,
        totalPayments: 9_720_000,
        appreciationPct: 9.1,
        buyoutPayment: 230_000,
        insuranceAnnual: 145_000,
        commissions: 25_000,
        guarantors: "Без поручителей при авансе от 20%",
        approvalDays: 5,
        extraConditions: "Обязательное КАСКО. Телематика на весь срок. График можно сезонно корректировать.",
        validUntil: d("2026-09-15T21:00:00"),
        createdAt: d("2026-05-20T16:30:00"),
        updatedAt: d("2026-05-20T16:30:00"),
      },
      {
        applicationId: appOffers.id,
        sourceType: "manual",
        partnerName: "ВТБ Лизинг",
        advancePct: 25,
        termMonths: 36,
        monthlyPayment: 214_500,
        totalPayments: 7_722_000,
        appreciationPct: 7.2,
        buyoutPayment: 80_000,
        insuranceAnnual: 132_000,
        commissions: 15_000,
        guarantors: "Залог действующей техники не требуется",
        approvalDays: 2,
        extraConditions: "Ускоренное одобрение для клиентов РУСИНВЕСТ. Штраф за просрочку по договору лизинга.",
        validUntil: d("2026-08-31T21:00:00"),
        createdAt: d("2026-05-20T18:05:00"),
        updatedAt: d("2026-05-20T18:05:00"),
      },
    ],
  });
  await prisma.leasingAppMessage.createMany({
    data: [
      {
        applicationId: appOffers.id,
        authorRole: "manager",
        authorName: "Иван Петров",
        authorUserId: admin.id,
        body: "Добрый день! Заявку направили трём партнёрам. Предложения уже в кабинете — сравните платёж, выкуп и требования по поручителям.",
        createdAt: d("2026-05-20T17:05:00"),
      },
      {
        applicationId: appOffers.id,
        authorRole: "carrier",
        authorName: carrier.companyName,
        authorUserId: carrierUser.id,
        body: "Спасибо, смотрим. Нас больше интересует платёж около 160–180 тыс. и срок 48–60 месяцев.",
        createdAt: d("2026-05-20T18:12:00"),
      },
    ],
  });

  // 2. Нужны документы
  const appDocs = await createApp({
    number: "ЛЗ-015",
    status: "needs_docs",
    sourceKind: "catalog",
    offer: actros,
    title: actros?.title || "Mercedes-Benz Actros 1845",
    brand: "Mercedes-Benz",
    model: "Actros 1845",
    year: 2021,
    kind: "truck",
    price: 7_850_000,
    city: "Санкт-Петербург",
    advancePct: 20,
    termMonths: 36,
    desiredPayment: 168_000,
    createdAt: d("2026-08-18T09:40:00"),
  });
  await docs(appDocs.id, {
    charter: { status: "accepted", origin: "company" },
    inn_certificate: { status: "accepted", origin: "company" },
    bank_details: { status: "accepted", origin: "company" },
    financials: { status: "required", origin: "uploaded", note: "Нужна отчётность за последний год" },
    ceo_passport: { status: "uploaded", origin: "uploaded" },
    pdn_consent: { status: "accepted", origin: "uploaded" },
    custom: { status: "required", note: "Справка о расчётном счёте (запросил партнёр)" },
  });
  await events(appDocs.id, [{ stage: "created", at: "2026-08-18T09:40:00" }]);
  await prisma.leasingAppMessage.create({
    data: {
      applicationId: appDocs.id,
      authorRole: "manager",
      authorName: "Иван Петров",
      authorUserId: admin.id,
      body: "Чтобы направить заявку партнёрам, загрузите бухгалтерскую отчётность и справку о расчётном счёте. Остальные документы компании уже взяли из профиля.",
      createdAt: d("2026-08-18T11:15:00"),
    },
  });

  // 3. Завершённая сделка с полным таймлайном
  const appDone = await createApp({
    number: "ЛЗ-009",
    status: "completed",
    sourceKind: "catalog",
    offer: schmitz,
    title: schmitz?.title || "Schmitz Cargobull S.CS",
    brand: "Schmitz Cargobull",
    model: "S.CS",
    year: 2024,
    kind: "trailer",
    price: 4_350_000,
    city: "Краснодарский край",
    advancePct: 25,
    termMonths: 36,
    desiredPayment: 92_000,
    createdAt: d("2026-03-02T10:00:00"),
  });
  await docs(appDone.id, {
    charter: { status: "accepted", origin: "company" },
    inn_certificate: { status: "accepted", origin: "company" },
    bank_details: { status: "accepted", origin: "company" },
    financials: { status: "accepted", origin: "company" },
    ceo_passport: { status: "accepted", origin: "company" },
    pdn_consent: { status: "accepted", origin: "uploaded" },
  });
  await events(appDone.id, [
    { stage: "created", at: "2026-03-02T10:00:00" },
    { stage: "docs_checked", at: "2026-03-03T12:00:00" },
    { stage: "sent_to_partners", at: "2026-03-04T09:00:00" },
    { stage: "offers_received", at: "2026-03-07T15:00:00" },
    { stage: "offer_selected", at: "2026-03-10T11:20:00" },
    { stage: "contract_signed", at: "2026-03-21T16:00:00" },
    { stage: "vehicle_delivered", at: "2026-04-05T13:30:00" },
  ]);
  const doneQuote = await prisma.leasingQuote.create({
    data: {
      applicationId: appDone.id,
      sourceType: "manual",
      partnerName: "Европлан",
      advancePct: 25,
      termMonths: 36,
      monthlyPayment: 89_700,
      totalPayments: 3_229_200,
      appreciationPct: 6.8,
      buyoutPayment: 43_500,
      insuranceAnnual: 52_000,
      commissions: 0,
      guarantors: "Не требовались",
      approvalDays: 2,
      extraConditions: "Техника передана. Договор исполняется по графику.",
      isSelected: true,
    },
  });
  await prisma.leasingApplication.update({
    where: { id: appDone.id },
    data: { selectedQuoteId: doneQuote.id },
  });

  // 4. Своя техника / КП дилера
  const appOwn = await createApp({
    number: "ЛЗ-016",
    status: "in_review",
    sourceKind: "own_vehicle",
    title: "MAN TGX 18.480",
    brand: "MAN",
    model: "TGX 18.480",
    year: 2023,
    kind: "truck",
    price: 7_800_000,
    image: "/media/leasing/actros-1.jpg",
    city: "Москва",
    advancePct: 20,
    termMonths: 48,
    desiredPayment: 162_000,
    dealerName: "Тракмотор",
    createdAt: d("2026-08-22T14:05:00"),
  });
  const kpDir = path.join(uploadDir, "leasing-apps");
  await mkdir(kpDir, { recursive: true });
  const kpStored = "demo-kp-man-tgx.txt";
  await writeFile(
    path.join(kpDir, kpStored),
    "Коммерческое предложение ООО «Тракмотор» на MAN TGX 18.480. Демо-файл для приёмки ТЗ.\n"
  );
  await prisma.leasingApplication.update({
    where: { id: appOwn.id },
    data: {
      dealerOfferFileName: "КП_Тракмотор_MAN_TGX.pdf",
      dealerOfferFilePath: `leasing-apps/${kpStored}`,
      dealerOfferMime: "text/plain",
    },
  });
  await docs(appOwn.id, {
    charter: { status: "accepted", origin: "company" },
    inn_certificate: { status: "accepted", origin: "company" },
    bank_details: { status: "accepted", origin: "company" },
    financials: { status: "under_review", origin: "uploaded" },
    ceo_passport: { status: "accepted", origin: "company" },
    pdn_consent: { status: "accepted", origin: "uploaded" },
    dealer_kp: { status: "uploaded" },
  });
  await events(appOwn.id, [{ stage: "created", at: "2026-08-22T14:05:00" }]);

  // 5. Отменённая
  const appCancel = await createApp({
    number: "ЛЗ-011",
    status: "cancelled",
    sourceKind: "catalog",
    offer: krone,
    title: krone?.title || "Krone Box Liner 40 ft",
    brand: "Krone",
    model: "Box Liner",
    year: 2023,
    kind: "trailer",
    price: 3_150_000,
    city: "Краснодарский край",
    advancePct: 10,
    termMonths: 24,
    desiredPayment: 98_000,
    createdAt: d("2026-06-01T08:00:00"),
  });
  await docs(appCancel.id, {
    charter: { status: "accepted", origin: "company" },
    inn_certificate: { status: "accepted", origin: "company" },
    bank_details: { status: "required" },
    financials: { status: "required" },
    ceo_passport: { status: "accepted", origin: "company" },
    pdn_consent: { status: "accepted", origin: "uploaded" },
  });
  await events(appCancel.id, [{ stage: "created", at: "2026-06-01T08:00:00" }]);

  console.log("Leasing applications seed: ЛЗ-014, ЛЗ-015, ЛЗ-009, ЛЗ-016, ЛЗ-011");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
