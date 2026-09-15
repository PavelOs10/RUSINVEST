import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { decimalToNumber } from "@/lib/utils";
import { parsePhotos } from "@/lib/leasing";
import {
  LEASING_DOC_KIT,
  buildLeasingTimeline,
  formatLeasingAppNumber,
  isLeasingAppStatus,
  isProfileDocFresh,
  leasingAppStatusLabel,
  leasingAppTab,
  matchProfileDocument,
  parseLeasingAppSeq,
  stagesImpliedByStatus,
  type LeasingAppStatus,
  type SerializedLeasingApplication,
  type SerializedLeasingDocument,
  type SerializedLeasingMessage,
  type SerializedLeasingQuote,
} from "@/lib/leasing-apps";
import { saveLeasingAppFile, type StoredLeasingFile } from "@/lib/leasing-app-files";

function n(v: Prisma.Decimal | number | null | undefined): number | null {
  if (v == null) return null;
  return typeof v === "number" ? v : decimalToNumber(v);
}

const includeAll = {
  quotes: { orderBy: { monthlyPayment: "asc" as const } },
  documents: { orderBy: { createdAt: "asc" as const } },
  messages: { orderBy: { createdAt: "asc" as const } },
  events: { orderBy: { occurredAt: "asc" as const } },
} satisfies Prisma.LeasingApplicationInclude;

type AppRow = Prisma.LeasingApplicationGetPayload<{ include: typeof includeAll }>;

export function serializeLeasingApplication(app: AppRow): SerializedLeasingApplication {
  const quotes: SerializedLeasingQuote[] = app.quotes.map((q) => ({
    id: q.id,
    sourceType: q.sourceType,
    partnerId: q.partnerId,
    partnerName: q.partnerName,
    externalId: q.externalId,
    lastSyncedAt: q.lastSyncedAt?.toISOString() ?? null,
    advancePct: n(q.advancePct) ?? 0,
    termMonths: q.termMonths,
    monthlyPayment: n(q.monthlyPayment) ?? 0,
    totalPayments: n(q.totalPayments),
    appreciationPct: n(q.appreciationPct),
    buyoutPayment: n(q.buyoutPayment),
    insuranceAnnual: n(q.insuranceAnnual),
    commissions: n(q.commissions),
    guarantors: q.guarantors,
    approvalDays: q.approvalDays,
    extraConditions: q.extraConditions,
    validUntil: q.validUntil?.toISOString() ?? null,
    isSelected: q.isSelected,
    createdAt: q.createdAt.toISOString(),
  }));

  const documents: SerializedLeasingDocument[] = app.documents.map((d) => ({
    id: d.id,
    docType: d.docType,
    title: d.title,
    status: d.status,
    fileName: d.fileName,
    mimeType: d.mimeType,
    fileSize: d.fileSize,
    origin: d.origin,
    requiredByPartner: d.requiredByPartner,
    requestedNote: d.requestedNote,
    uploadedAt: d.uploadedAt?.toISOString() ?? null,
    hasFile: Boolean(d.filePath),
  }));

  const messages: SerializedLeasingMessage[] = app.messages.map((m) => ({
    id: m.id,
    authorRole: m.authorRole,
    authorName: m.authorName,
    body: m.body,
    fileName: m.fileName,
    hasFile: Boolean(m.filePath),
    createdAt: m.createdAt.toISOString(),
  }));

  const missingDocs = documents
    .filter((d) => d.status === "required")
    .map((d) => ({ id: d.id, title: d.title, requestedNote: d.requestedNote }));

  return {
    id: app.id,
    number: app.number,
    sourceKind: app.sourceKind,
    status: app.status,
    statusLabel: leasingAppStatusLabel(app.status),
    tab: leasingAppTab(app.status),
    leasingOfferId: app.leasingOfferId,
    vehicleTitle: app.vehicleTitle,
    vehicleBrand: app.vehicleBrand,
    vehicleModel: app.vehicleModel,
    vehicleYear: app.vehicleYear,
    vehicleKind: app.vehicleKind,
    vehicleSku: app.vehicleSku,
    vehicleImageUrl: app.vehicleImageUrl,
    vehiclePrice: n(app.vehiclePrice),
    dealerName: app.dealerName,
    hasDealerOffer: Boolean(app.dealerOfferFilePath),
    dealerOfferFileName: app.dealerOfferFileName,
    quantity: app.quantity,
    city: app.city,
    advancePct: n(app.advancePct),
    termMonths: app.termMonths,
    desiredPayment: n(app.desiredPayment),
    contactName: app.contactName,
    contactEmail: app.contactEmail,
    contactPhone: app.contactPhone,
    selectedQuoteId: app.selectedQuoteId,
    notes: app.notes,
    createdAt: app.createdAt.toISOString(),
    updatedAt: app.updatedAt.toISOString(),
    quotesCount: quotes.length,
    docsReady: documents.filter((d) => d.status === "accepted" || d.status === "uploaded" || d.status === "under_review")
      .length,
    docsTotal: documents.length,
    missingDocs,
    timeline: buildLeasingTimeline(
      app.status,
      app.events.map((e) => ({ stage: e.stage, occurredAt: e.occurredAt }))
    ),
    quotes,
    documents,
    messages,
  };
}

export async function nextLeasingAppNumber() {
  const last = await prisma.leasingApplication.findFirst({
    orderBy: { createdAt: "desc" },
    select: { number: true },
  });
  const seq = last ? Math.max(parseLeasingAppSeq(last.number), 0) + 1 : 1;
  return formatLeasingAppNumber(seq);
}

export async function loadLeasingApplication(id: string, companyId?: string | null) {
  const app = await prisma.leasingApplication.findFirst({
    where: companyId ? { id, companyId } : { id },
    include: includeAll,
  });
  return app;
}

export async function listLeasingApplications(input: { companyId?: string | null }) {
  const apps = await prisma.leasingApplication.findMany({
    where: input.companyId ? { companyId: input.companyId } : {},
    include: includeAll,
    orderBy: { createdAt: "desc" },
  });
  return apps.map(serializeLeasingApplication);
}

async function stampEvents(applicationId: string, status: string, at = new Date()) {
  const stages = stagesImpliedByStatus(status);
  for (const stage of stages) {
    await prisma.leasingAppEvent.upsert({
      where: { applicationId_stage: { applicationId, stage } },
      create: { applicationId, stage, occurredAt: at },
      update: {},
    });
  }
}

async function attachDocumentKit(input: {
  applicationId: string;
  companyId: string;
  sourceKind: string;
  consentPersonal: boolean;
  dealerFile?: StoredLeasingFile | null;
}) {
  const existingCompanyDocs = await prisma.document.findMany({
    where: { entityType: "company", entityId: input.companyId },
    orderBy: { uploadedAt: "desc" },
  });

  const usedTypes = new Set<string>();
  const kit = [...LEASING_DOC_KIT];

  for (const slot of kit) {
    let matched = existingCompanyDocs.find((d) => {
      if (!isProfileDocFresh(d.verificationStatus)) return false;
      return matchProfileDocument(d) === slot.docType;
    });
    if (!matched && slot.docType === "ceo_passport") {
      matched = existingCompanyDocs.find(
        (d) => d.documentType === "identity_scan" && isProfileDocFresh(d.verificationStatus)
      );
    }

    if (matched && !usedTypes.has(slot.docType)) {
      usedTypes.add(slot.docType);
      const accepted = matched.verificationStatus === "approved";
      await prisma.leasingAppDocument.create({
        data: {
          applicationId: input.applicationId,
          docType: slot.docType,
          title: slot.title,
          status: accepted ? "accepted" : "under_review",
          origin: "company",
          sourceDocumentId: matched.id,
          fileName: matched.fileName,
          filePath: matched.filePath,
          mimeType: matched.mimeType,
          fileSize: matched.fileSize,
          uploadedAt: matched.uploadedAt,
        },
      });
      continue;
    }

    const pdnAccepted = slot.docType === "pdn_consent" && input.consentPersonal;
    await prisma.leasingAppDocument.create({
      data: {
        applicationId: input.applicationId,
        docType: slot.docType,
        title: slot.title,
        status: pdnAccepted ? "accepted" : "required",
        origin: pdnAccepted ? "uploaded" : "uploaded",
        requestedNote: pdnAccepted ? "Подтверждено при подаче заявки" : null,
      },
    });
  }

  if (input.sourceKind === "own_vehicle") {
    await prisma.leasingAppDocument.create({
      data: {
        applicationId: input.applicationId,
        docType: "dealer_kp",
        title: "Коммерческое предложение дилера",
        status: input.dealerFile ? "uploaded" : "required",
        origin: "uploaded",
        fileName: input.dealerFile?.fileName ?? null,
        filePath: input.dealerFile?.filePath ?? null,
        mimeType: input.dealerFile?.mimeType ?? null,
        fileSize: input.dealerFile?.fileSize ?? null,
        uploadedAt: input.dealerFile ? new Date() : null,
      },
    });
  }
}

function hasMissingRequired(docs: { status: string }[]) {
  return docs.some((d) => d.status === "required");
}

export async function createLeasingApplication(input: {
  companyId: string;
  userId: string;
  userName: string;
  sourceKind: "catalog" | "own_vehicle";
  leasingOfferId?: string | null;
  vehicleTitle: string;
  vehicleBrand?: string | null;
  vehicleModel?: string | null;
  vehicleYear?: number | null;
  vehicleKind?: string | null;
  vehicleSku?: string | null;
  vehicleImageUrl?: string | null;
  vehiclePrice?: number | null;
  dealerName?: string | null;
  dealerFile?: StoredLeasingFile | null;
  quantity?: number;
  city?: string | null;
  advancePct?: number | null;
  termMonths?: number | null;
  desiredPayment?: number | null;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  notes?: string | null;
  consentPersonal: boolean;
  draft?: boolean;
}) {
  const number = await nextLeasingAppNumber();
  const initialStatus: LeasingAppStatus = input.draft ? "draft" : "in_review";

  const app = await prisma.leasingApplication.create({
    data: {
      number,
      companyId: input.companyId,
      sourceKind: input.sourceKind,
      status: initialStatus,
      leasingOfferId: input.leasingOfferId ?? null,
      vehicleTitle: input.vehicleTitle,
      vehicleBrand: input.vehicleBrand ?? null,
      vehicleModel: input.vehicleModel ?? null,
      vehicleYear: input.vehicleYear ?? null,
      vehicleKind: input.vehicleKind ?? null,
      vehicleSku: input.vehicleSku ?? null,
      vehicleImageUrl: input.vehicleImageUrl ?? null,
      vehiclePrice: input.vehiclePrice != null ? new Prisma.Decimal(input.vehiclePrice) : null,
      dealerName: input.dealerName ?? null,
      dealerOfferFileName: input.dealerFile?.fileName ?? null,
      dealerOfferFilePath: input.dealerFile?.filePath ?? null,
      dealerOfferMime: input.dealerFile?.mimeType ?? null,
      quantity: input.quantity && input.quantity > 0 ? input.quantity : 1,
      city: input.city ?? null,
      advancePct: input.advancePct != null ? new Prisma.Decimal(input.advancePct) : null,
      termMonths: input.termMonths ?? null,
      desiredPayment: input.desiredPayment != null ? new Prisma.Decimal(input.desiredPayment) : null,
      contactName: input.contactName ?? null,
      contactEmail: input.contactEmail ?? null,
      contactPhone: input.contactPhone ?? null,
      notes: input.notes ?? null,
    },
    include: includeAll,
  });

  await stampEvents(app.id, "draft", app.createdAt);
  await attachDocumentKit({
    applicationId: app.id,
    companyId: input.companyId,
    sourceKind: input.sourceKind,
    consentPersonal: input.consentPersonal,
    dealerFile: input.dealerFile,
  });

  const withDocs = await prisma.leasingApplication.findUniqueOrThrow({
    where: { id: app.id },
    include: includeAll,
  });

  let status: LeasingAppStatus = initialStatus;
  if (!input.draft && hasMissingRequired(withDocs.documents)) {
    status = "needs_docs";
    await prisma.leasingApplication.update({ where: { id: app.id }, data: { status } });
  }

  const company = await prisma.company.findUnique({
    where: { id: input.companyId },
    select: { companyName: true },
  });
  await prisma.notification.create({
    data: {
      role: "admin",
      type: "leasing_application",
      title: `Новая заявка на лизинг ${number}`,
      body: `${company?.companyName ?? "Перевозчик"} · ${input.vehicleTitle}`,
      link: `/admin/leasing-applications?id=${app.id}`,
      isRead: false,
    },
  });

  const fresh = await prisma.leasingApplication.findUniqueOrThrow({
    where: { id: app.id },
    include: includeAll,
  });
  return serializeLeasingApplication(fresh);
}

export async function createFromCatalogOffer(input: {
  companyId: string;
  userId: string;
  userName: string;
  offerId: string;
  advancePct: number;
  termMonths: number;
  desiredPayment?: number | null;
  contactName: string;
  contactEmail?: string | null;
  contactPhone: string;
  consentPersonal: boolean;
  city?: string | null;
}) {
  const offer = await prisma.leasingOffer.findUnique({ where: { id: input.offerId } });
  if (!offer) throw new Error("Предложение каталога не найдено");
  const photos = parsePhotos(offer.photos, offer.imageUrl);
  return createLeasingApplication({
    companyId: input.companyId,
    userId: input.userId,
    userName: input.userName,
    sourceKind: "catalog",
    leasingOfferId: offer.id,
    vehicleTitle: offer.title,
    vehicleBrand: offer.brand,
    vehicleModel: offer.model,
    vehicleYear: offer.year,
    vehicleKind: offer.vehicleKind,
    vehicleSku: offer.sku,
    vehicleImageUrl: photos[0] || offer.imageUrl,
    vehiclePrice: n(offer.price),
    city: input.city || offer.region,
    advancePct: input.advancePct,
    termMonths: input.termMonths,
    desiredPayment: input.desiredPayment ?? n(offer.monthlyPayment),
    contactName: input.contactName,
    contactEmail: input.contactEmail,
    contactPhone: input.contactPhone,
    consentPersonal: input.consentPersonal,
  });
}

export async function setLeasingAppStatus(input: {
  applicationId: string;
  status: LeasingAppStatus;
  actorRole: "admin" | "carrier";
  note?: string | null;
}) {
  if (!isLeasingAppStatus(input.status)) throw new Error("Неизвестный статус");
  const app = await prisma.leasingApplication.update({
    where: { id: input.applicationId },
    data: { status: input.status },
    include: includeAll,
  });
  await stampEvents(app.id, input.status);
  if (input.note) {
    await prisma.leasingAppMessage.create({
      data: {
        applicationId: app.id,
        authorRole: input.actorRole === "admin" ? "admin" : "carrier",
        authorName: input.actorRole === "admin" ? "РУСИНВЕСТ" : "Перевозчик",
        body: input.note,
      },
    });
  }
  const fresh = await prisma.leasingApplication.findUniqueOrThrow({
    where: { id: app.id },
    include: includeAll,
  });
  return serializeLeasingApplication(fresh);
}

export async function addLeasingQuote(input: {
  applicationId: string;
  sourceType?: "manual" | "partner_api";
  partnerId?: string | null;
  partnerName: string;
  externalId?: string | null;
  lastSyncedAt?: Date | null;
  advancePct: number;
  termMonths: number;
  monthlyPayment: number;
  totalPayments?: number | null;
  appreciationPct?: number | null;
  buyoutPayment?: number | null;
  insuranceAnnual?: number | null;
  commissions?: number | null;
  guarantors?: string | null;
  approvalDays?: number | null;
  extraConditions?: string | null;
  validUntil?: Date | null;
}) {
  const quote = await prisma.leasingQuote.create({
    data: {
      applicationId: input.applicationId,
      sourceType: input.sourceType || "manual",
      partnerId: input.partnerId ?? null,
      partnerName: input.partnerName.trim(),
      externalId: input.externalId ?? null,
      lastSyncedAt: input.lastSyncedAt ?? (input.sourceType === "partner_api" ? new Date() : null),
      advancePct: new Prisma.Decimal(input.advancePct),
      termMonths: input.termMonths,
      monthlyPayment: new Prisma.Decimal(input.monthlyPayment),
      totalPayments: input.totalPayments != null ? new Prisma.Decimal(input.totalPayments) : null,
      appreciationPct: input.appreciationPct != null ? new Prisma.Decimal(input.appreciationPct) : null,
      buyoutPayment: input.buyoutPayment != null ? new Prisma.Decimal(input.buyoutPayment) : null,
      insuranceAnnual: input.insuranceAnnual != null ? new Prisma.Decimal(input.insuranceAnnual) : null,
      commissions: input.commissions != null ? new Prisma.Decimal(input.commissions) : null,
      guarantors: input.guarantors ?? null,
      approvalDays: input.approvalDays ?? null,
      extraConditions: input.extraConditions ?? null,
      validUntil: input.validUntil ?? null,
    },
  });

  const app = await prisma.leasingApplication.findUniqueOrThrow({ where: { id: input.applicationId } });
  const nextStatus: LeasingAppStatus =
    app.status === "sent_to_partners" ||
    app.status === "in_review" ||
    app.status === "needs_docs" ||
    app.status === "draft"
      ? "offers_received"
      : (app.status as LeasingAppStatus);
  if (nextStatus !== app.status) {
    await prisma.leasingApplication.update({
      where: { id: app.id },
      data: { status: nextStatus },
    });
  }
  await stampEvents(app.id, nextStatus === "offers_received" ? "offers_received" : app.status);

  await prisma.notification.create({
    data: {
      companyId: app.companyId,
      type: "leasing_quote",
      title: `Новое предложение по заявке ${app.number}`,
      body: `${quote.partnerName}: индивидуальные условия лизинга`,
      link: `/carrier/financing/leasing-apps?id=${app.id}`,
      isRead: false,
    },
  });

  const fresh = await prisma.leasingApplication.findUniqueOrThrow({
    where: { id: app.id },
    include: includeAll,
  });
  return serializeLeasingApplication(fresh);
}

export async function selectLeasingQuote(applicationId: string, quoteId: string) {
  const quote = await prisma.leasingQuote.findFirst({
    where: { id: quoteId, applicationId },
  });
  if (!quote) throw new Error("Предложение не найдено");

  await prisma.$transaction([
    prisma.leasingQuote.updateMany({
      where: { applicationId },
      data: { isSelected: false },
    }),
    prisma.leasingQuote.update({
      where: { id: quoteId },
      data: { isSelected: true },
    }),
    prisma.leasingApplication.update({
      where: { id: applicationId },
      data: { selectedQuoteId: quoteId, status: "offer_selected" },
    }),
  ]);

  await stampEvents(applicationId, "offer_selected");
  await prisma.leasingAppEvent.upsert({
    where: { applicationId_stage: { applicationId, stage: "offer_selected" } },
    create: {
      applicationId,
      stage: "offer_selected",
      occurredAt: new Date(),
      note: `Выбрано: ${quote.partnerName}`,
    },
    update: { occurredAt: new Date(), note: `Выбрано: ${quote.partnerName}` },
  });

  const app = await prisma.leasingApplication.findUniqueOrThrow({ where: { id: applicationId } });
  await prisma.notification.create({
    data: {
      role: "admin",
      type: "leasing_quote_selected",
      title: `${app.number}: выбрано предложение`,
      body: quote.partnerName,
      link: `/admin/leasing-applications?id=${applicationId}`,
      isRead: false,
    },
  });

  const fresh = await prisma.leasingApplication.findUniqueOrThrow({
    where: { id: applicationId },
    include: includeAll,
  });
  return serializeLeasingApplication(fresh);
}

export async function uploadLeasingAppDocument(input: {
  applicationId: string;
  documentId: string;
  file: File;
}) {
  const doc = await prisma.leasingAppDocument.findFirst({
    where: { id: input.documentId, applicationId: input.applicationId },
  });
  if (!doc) throw new Error("Документ не найден");
  const stored = await saveLeasingAppFile(input.file);
  await prisma.leasingAppDocument.update({
    where: { id: doc.id },
    data: {
      status: "under_review",
      origin: doc.origin === "company" ? "uploaded" : doc.origin,
      fileName: stored.fileName,
      filePath: stored.filePath,
      mimeType: stored.mimeType,
      fileSize: stored.fileSize,
      uploadedAt: new Date(),
    },
  });

  const remaining = await prisma.leasingAppDocument.count({
    where: { applicationId: input.applicationId, status: "required" },
  });
  const app = await prisma.leasingApplication.findUniqueOrThrow({ where: { id: input.applicationId } });
  if (app.status === "needs_docs" && remaining === 0) {
    await prisma.leasingApplication.update({
      where: { id: app.id },
      data: { status: "in_review" },
    });
  }

  const fresh = await prisma.leasingApplication.findUniqueOrThrow({
    where: { id: input.applicationId },
    include: includeAll,
  });
  return serializeLeasingApplication(fresh);
}

export async function requestLeasingAppDocument(input: {
  applicationId: string;
  title: string;
  note?: string | null;
}) {
  await prisma.leasingAppDocument.create({
    data: {
      applicationId: input.applicationId,
      docType: "custom",
      title: input.title.trim(),
      status: "required",
      origin: "partner_request",
      requiredByPartner: true,
      requestedNote: input.note?.trim() || "Запрошен партнёром / менеджером РУСИНВЕСТ",
    },
  });
  const app = await prisma.leasingApplication.findUniqueOrThrow({ where: { id: input.applicationId } });
  if (app.status !== "cancelled" && app.status !== "completed") {
    await prisma.leasingApplication.update({
      where: { id: app.id },
      data: { status: "needs_docs" },
    });
  }
  await prisma.notification.create({
    data: {
      companyId: app.companyId,
      type: "leasing_docs",
      title: `${app.number}: нужен документ`,
      body: input.title.trim(),
      link: `/carrier/financing/leasing-apps?id=${app.id}`,
      isRead: false,
    },
  });
  const fresh = await prisma.leasingApplication.findUniqueOrThrow({
    where: { id: input.applicationId },
    include: includeAll,
  });
  return serializeLeasingApplication(fresh);
}

export async function reviewLeasingAppDocument(input: {
  applicationId: string;
  documentId: string;
  status: "accepted" | "required" | "under_review";
  note?: string | null;
}) {
  const doc = await prisma.leasingAppDocument.findFirst({
    where: { id: input.documentId, applicationId: input.applicationId },
  });
  if (!doc) throw new Error("Документ не найден");
  await prisma.leasingAppDocument.update({
    where: { id: doc.id },
    data: {
      status: input.status,
      requestedNote: input.note ?? doc.requestedNote,
    },
  });
  if (input.status === "accepted") {
    const remaining = await prisma.leasingAppDocument.count({
      where: { applicationId: input.applicationId, status: { in: ["required", "under_review", "uploaded"] } },
    });
    if (remaining === 0) {
      await stampEvents(input.applicationId, "sent_to_partners");
      const app = await prisma.leasingApplication.findUniqueOrThrow({ where: { id: input.applicationId } });
      if (["draft", "in_review", "needs_docs"].includes(app.status)) {
        await prisma.leasingApplication.update({
          where: { id: app.id },
          data: { status: "sent_to_partners" },
        });
      }
    }
  }
  const fresh = await prisma.leasingApplication.findUniqueOrThrow({
    where: { id: input.applicationId },
    include: includeAll,
  });
  return serializeLeasingApplication(fresh);
}

export async function addLeasingAppMessage(input: {
  applicationId: string;
  authorRole: "manager" | "admin" | "carrier";
  authorName: string;
  authorUserId?: string | null;
  body: string;
  file?: StoredLeasingFile | null;
}) {
  const text = input.body.trim();
  if (!text && !input.file) throw new Error("Введите сообщение или приложите файл");
  await prisma.leasingAppMessage.create({
    data: {
      applicationId: input.applicationId,
      authorRole: input.authorRole,
      authorName: input.authorName,
      authorUserId: input.authorUserId ?? null,
      body: text || (input.file ? `Файл: ${input.file.fileName}` : ""),
      fileName: input.file?.fileName ?? null,
      filePath: input.file?.filePath ?? null,
      mimeType: input.file?.mimeType ?? null,
    },
  });
  const app = await prisma.leasingApplication.findUniqueOrThrow({ where: { id: input.applicationId } });
  if (input.authorRole === "carrier") {
    await prisma.notification.create({
      data: {
        role: "admin",
        type: "leasing_message",
        title: `${app.number}: сообщение по лизингу`,
        body: text.slice(0, 140),
        link: `/admin/leasing-applications?id=${app.id}`,
        isRead: false,
      },
    });
  } else {
    await prisma.notification.create({
      data: {
        companyId: app.companyId,
        type: "leasing_message",
        title: `${app.number}: сообщение менеджера`,
        body: text.slice(0, 140),
        link: `/carrier/financing/leasing-apps?id=${app.id}`,
        isRead: false,
      },
    });
  }
  const fresh = await prisma.leasingApplication.findUniqueOrThrow({
    where: { id: input.applicationId },
    include: includeAll,
  });
  return serializeLeasingApplication(fresh);
}

export async function findLeasingFile(
  applicationId: string,
  kind: "document" | "message" | "dealer",
  fileId?: string | null
) {
  const app = await prisma.leasingApplication.findUnique({
    where: { id: applicationId },
    include: { documents: true, messages: true },
  });
  if (!app) return null;
  if (kind === "dealer") {
    if (!app.dealerOfferFilePath) return null;
    return {
      filePath: app.dealerOfferFilePath,
      fileName: app.dealerOfferFileName || "kp",
      mimeType: app.dealerOfferMime,
      companyId: app.companyId,
    };
  }
  if (kind === "document") {
    const doc = app.documents.find((d) => d.id === fileId);
    if (!doc?.filePath) return null;
    return {
      filePath: doc.filePath,
      fileName: doc.fileName || "document",
      mimeType: doc.mimeType,
      companyId: app.companyId,
    };
  }
  const msg = app.messages.find((m) => m.id === fileId);
  if (!msg?.filePath) return null;
  return { filePath: msg.filePath, fileName: msg.fileName || "file", mimeType: msg.mimeType, companyId: app.companyId };
}
