import type { Prisma } from "@prisma/client";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";

type Db = Prisma.TransactionClient | typeof prisma;

export const AUTOMATION_KINDS = {
  financial_admission: "financial_admission",
  order_to_trip: "order_to_trip",
  trip_to_problem: "trip_to_problem",
  docs_to_shipper: "docs_to_shipper",
  docs_to_finance: "docs_to_finance",
  payment_to_limit: "payment_to_limit",
  financing_to_settlements: "financing_to_settlements",
  external_to_prospect: "external_to_prospect",
  leasing_to_catalog: "leasing_to_catalog",
  support_to_object: "support_to_object",
} as const;

export type AutomationKind = (typeof AUTOMATION_KINDS)[keyof typeof AUTOMATION_KINDS];

export const AUTOMATION_KIND_LABELS: Record<AutomationKind, string> = {
  financial_admission: "Финдопуск → рабочая заявка",
  order_to_trip: "Заявка → рейс",
  trip_to_problem: "Рейс → проблема",
  docs_to_shipper: "Документ → заказчик",
  docs_to_finance: "Документы → финзакрытие",
  payment_to_limit: "Оплата → освобождение лимита",
  financing_to_settlements: "Финансирование → расчёты",
  external_to_prospect: "Внешний рейс → потенциальный заказчик",
  leasing_to_catalog: "Источник лизинга → каталог",
  support_to_object: "Поддержка → объект",
};

export function automationEntityHref(type: string, id: string): string | null {
  if (type === "order") return `/dispatcher/orders/${id}`;
  if (type === "trip") return `/dispatcher/trips/${id}`;
  if (type === "trip_problem") return `/dispatcher/problems/${id}`;
  if (type === "invoice") return `/dispatcher/invoices`;
  if (type === "prospect_customer") return `/admin/prospects`;
  if (type === "leasing_offer") return `/admin/leasing-offers`;
  if (type === "callback_request") return `/admin/support?id=${id}`;
  if (type === "financing_application") return `/admin/financing-applications`;
  if (type === "financing_repayment") return `/admin/financing-applications`;
  if (type === "document") return `/dispatcher/documents`;
  if (type === "limit_reservation") return `/admin/shipper-terms`;
  return null;
}

export async function recordAutomation(
  input: {
    kind: AutomationKind | string;
    sourceType: string;
    sourceId: string;
    targetType: string;
    targetId: string;
    summary: string;
    meta?: Prisma.InputJsonValue | null;
  },
  db: Db = prisma
) {
  if (!input.sourceId || !input.targetId) return null;
  try {
    return await db.automationLink.upsert({
      where: {
        kind_sourceType_sourceId_targetType_targetId: {
          kind: input.kind,
          sourceType: input.sourceType,
          sourceId: input.sourceId,
          targetType: input.targetType,
          targetId: input.targetId,
        },
      },
      create: {
        kind: input.kind,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        targetType: input.targetType,
        targetId: input.targetId,
        summary: input.summary.slice(0, 500),
        meta: input.meta ?? undefined,
      },
      update: {
        summary: input.summary.slice(0, 500),
        meta: input.meta ?? undefined,
      },
    });
  } catch (error) {
    console.error("[automations] не удалось записать связь", input.kind, error);
    return null;
  }
}

export async function listAutomations(params?: { kind?: string; q?: string; take?: number }) {
  const q = params?.q?.trim();
  const kind = params?.kind?.trim();
  return prisma.automationLink.findMany({
    where: {
      ...(kind ? { kind } : {}),
      ...(q
        ? {
            OR: [
              { summary: { contains: q, mode: "insensitive" } },
              { sourceId: { contains: q, mode: "insensitive" } },
              { targetId: { contains: q, mode: "insensitive" } },
              { sourceType: { contains: q, mode: "insensitive" } },
              { targetType: { contains: q, mode: "insensitive" } },
              { kind: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: params?.take ?? 200,
  });
}

export async function automationKindCounts() {
  const rows = await prisma.automationLink.groupBy({
    by: ["kind"],
    _count: { _all: true },
  });
  const counts: Record<string, number> = {};
  for (const kind of Object.values(AUTOMATION_KINDS)) counts[kind] = 0;
  for (const row of rows) counts[row.kind] = row._count._all;
  return counts;
}

/**
 * Идемпотентная дозапись связей по уже существующим объектам.
 * Нужна, чтобы реестр модуля 22 покрывал историю до включения хуков.
 */
export async function backfillAutomations(opts?: { force?: boolean }) {
  if (!opts?.force) {
    const existing = await prisma.automationLink.count();
    if (existing > 20) return automationKindCounts();
  }

  async function insert(rows: Prisma.AutomationLinkCreateManyInput[]) {
    if (!rows.length) return;
    const now = new Date();
    await prisma.automationLink.createMany({
      data: rows.map((row) => ({
        ...row,
        id: row.id || randomUUID(),
        updatedAt: row.updatedAt || now,
      })),
      skipDuplicates: true,
    });
  }

  const admitted = await prisma.order.findMany({
    where: { orderSource: { not: "carrier_own" }, financialAdmission: "admitted" },
    select: { id: true, orderNumber: true, status: true },
    take: 400,
    orderBy: { createdAt: "desc" },
  });
  await insert(
    admitted.map((order) => ({
      kind: AUTOMATION_KINDS.financial_admission,
      sourceType: "order",
      sourceId: order.id,
      targetType: "order",
      targetId: order.id,
      summary: `Заявка ${order.orderNumber} допущена в рабочий поток`.slice(0, 500),
      meta: { status: order.status, backfill: true },
    }))
  );

  const assignments = await prisma.orderAssignment.findMany({
    where: { status: "confirmed", tripId: { not: null } },
    select: {
      id: true,
      orderId: true,
      tripId: true,
      confirmationMethod: true,
      order: { select: { orderNumber: true } },
    },
    take: 400,
    orderBy: { confirmedAt: "desc" },
  });
  await insert(
    assignments.flatMap((row) =>
      row.tripId
        ? [
            {
              kind: AUTOMATION_KINDS.order_to_trip,
              sourceType: "order",
              sourceId: row.orderId,
              targetType: "trip",
              targetId: row.tripId,
              summary: `Заявка ${row.order.orderNumber} → рейс`.slice(0, 500),
              meta: { assignmentId: row.id, method: row.confirmationMethod, backfill: true },
            },
          ]
        : []
    )
  );

  const problems = await prisma.tripProblem.findMany({
    select: { id: true, tripId: true, title: true },
    take: 400,
    orderBy: { createdAt: "desc" },
  });
  await insert(
    problems.map((problem) => ({
      kind: AUTOMATION_KINDS.trip_to_problem,
      sourceType: "trip",
      sourceId: problem.tripId,
      targetType: "trip_problem",
      targetId: problem.id,
      summary: `Проблема «${problem.title}»`.slice(0, 500),
      meta: { backfill: true },
    }))
  );

  const approvedDocs = await prisma.document.findMany({
    where: { verificationStatus: "approved", tripId: { not: null } },
    select: { id: true, tripId: true, documentType: true, fileName: true },
    take: 400,
    orderBy: { reviewedAt: "desc" },
  });
  await insert(
    approvedDocs.flatMap((doc) =>
      doc.tripId
        ? [
            {
              kind: AUTOMATION_KINDS.docs_to_shipper,
              sourceType: "document",
              sourceId: doc.id,
              targetType: "trip",
              targetId: doc.tripId,
              summary: `Документ ${doc.fileName} подтверждён для заказчика`.slice(0, 500),
              meta: { documentType: doc.documentType, backfill: true },
            },
          ]
        : []
    )
  );

  const invoices = await prisma.invoice.findMany({
    where: { tripId: { not: null } },
    select: { id: true, tripId: true, invoiceNumber: true, trip: { select: { order: { select: { orderNumber: true } } } } },
    take: 400,
    orderBy: { createdAt: "desc" },
  });
  await insert(
    invoices.flatMap((invoice) =>
      invoice.tripId
        ? [
            {
              kind: AUTOMATION_KINDS.docs_to_finance,
              sourceType: "trip",
              sourceId: invoice.tripId,
              targetType: "invoice",
              targetId: invoice.id,
              summary: `Счёт ${invoice.invoiceNumber} по заявке ${invoice.trip?.order.orderNumber || ""}`.slice(0, 500),
              meta: { backfill: true },
            },
          ]
        : []
    )
  );

  const consumed = await prisma.limitReservation.findMany({
    where: { status: "consumed" },
    select: { id: true, orderId: true },
    take: 400,
    orderBy: { consumedAt: "desc" },
  });
  await insert(
    consumed.map((row) => ({
      kind: AUTOMATION_KINDS.payment_to_limit,
      sourceType: "order",
      sourceId: row.orderId,
      targetType: "limit_reservation",
      targetId: row.id,
      summary: "Лимит освобождён по оплате",
      meta: { backfill: true },
    }))
  );

  const repayments = await prisma.financingRepayment.findMany({
    select: { id: true, applicationId: true, amount: true },
    take: 400,
    orderBy: { occurredAt: "desc" },
  });
  await insert(
    repayments.map((row) => ({
      kind: AUTOMATION_KINDS.financing_to_settlements,
      sourceType: "financing_application",
      sourceId: row.applicationId,
      targetType: "financing_repayment",
      targetId: row.id,
      summary: `Погашение финансирования ${row.amount}`.slice(0, 500),
      meta: { backfill: true },
    }))
  );

  const disbursed = await prisma.financingApplication.findMany({
    where: { OR: [{ status: "completed" }, { status: "active" }] },
    select: { id: true, companyId: true, status: true, payloadJson: true, amount: true },
    take: 200,
    orderBy: { updatedAt: "desc" },
  });
  await insert(
    disbursed.flatMap((app) => {
      const payload = app.payloadJson as { stage?: string } | null;
      const visible =
        app.status === "completed" || payload?.stage === "funds_disbursed" || payload?.stage === "contract_signed";
      if (!visible) return [];
      return [
        {
          kind: AUTOMATION_KINDS.financing_to_settlements,
          sourceType: "financing_application",
          sourceId: app.id,
          targetType: "company",
          targetId: app.companyId,
          summary: `Финансирование отражено в расчётах (${app.amount})`.slice(0, 500),
          meta: { status: app.status, stage: payload?.stage || null, backfill: true },
        },
      ];
    })
  );

  const ownOrders = await prisma.order.findMany({
    where: {
      orderSource: "carrier_own",
      OR: [{ externalCustomerInn: { not: null } }, { carrierCustomer: { inn: { not: "" } } }],
    },
    select: {
      id: true,
      orderSource: true,
      externalCustomerInn: true,
      externalCustomerName: true,
      carrierCustomer: { select: { inn: true, name: true, city: true, kpp: true } },
    },
    take: 200,
    orderBy: { createdAt: "desc" },
  });
  const { signalProspectFromExternalOrder } = await import("@/lib/prospect-customers");
  for (let i = 0; i < ownOrders.length; i += 20) {
    await Promise.all(ownOrders.slice(i, i + 20).map((order) => signalProspectFromExternalOrder(order, { created: false })));
  }

  const offers = await prisma.leasingOffer.findMany({
    select: { id: true, title: true, sourceType: true, partnerId: true, externalId: true },
    take: 400,
    orderBy: { createdAt: "desc" },
  });
  await insert(
    offers.map((offer) => ({
      kind: AUTOMATION_KINDS.leasing_to_catalog,
      sourceType: offer.sourceType || "manual",
      sourceId: offer.partnerId || offer.externalId || offer.id,
      targetType: "leasing_offer",
      targetId: offer.id,
      summary: `Предложение «${offer.title}» в едином каталоге`.slice(0, 500),
      meta: { sourceType: offer.sourceType, backfill: true },
    }))
  );

  const tickets = await prisma.callbackRequest.findMany({
    where: { relatedEntityType: { not: null }, relatedEntityId: { not: null } },
    select: { id: true, relatedEntityType: true, relatedEntityId: true, category: true },
    take: 400,
    orderBy: { createdAt: "desc" },
  });
  await insert(
    tickets.flatMap((ticket) =>
      ticket.relatedEntityType && ticket.relatedEntityId
        ? [
            {
              kind: AUTOMATION_KINDS.support_to_object,
              sourceType: "callback_request",
              sourceId: ticket.id,
              targetType: ticket.relatedEntityType,
              targetId: ticket.relatedEntityId,
              summary: `Обращение связано с ${ticket.relatedEntityType}`.slice(0, 500),
              meta: { category: ticket.category, backfill: true },
            },
          ]
        : []
    )
  );

  return automationKindCounts();
}
