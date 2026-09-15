import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { DOCUMENT_TITLES, type InvoiceDocumentPayload } from "@/lib/invoice-document";
import { loadCompanyBankRequisites } from "@/lib/company-bank";
import { buildServiceDescription, formatContainerNumber } from "@/lib/service-description";
import { nextOutgoingDocumentNumber } from "@/lib/services";
import { extractVatAmount, paymentFormVatRate } from "@/lib/carrier-own-order-options";
import { formatOrderRoute, VAT_RATES } from "@/lib/order-options";
import { TAX_REGIME_OPTIONS } from "@/lib/status-semantics";
import { computeTripKit } from "@/lib/trip-document-kit";
import { writePlatformActionLog } from "@/lib/nominal-account";
import { notifyDispatchers, notifyCompanyUsers } from "@/lib/document-access";
import { decimalToNumber } from "@/lib/utils";
import {
  KIT_STATUS_LABELS,
  REJECTION_CODES,
  TRIP_FINANCE_STATUS_LABELS,
  type KitStatus,
  type TripFinanceStatus,
} from "@/lib/carrier-invoice-options";

export class CarrierInvoiceError extends Error {
  constructor(
    message: string,
    public httpStatus = 400
  ) {
    super(message);
    this.name = "CarrierInvoiceError";
  }
}

export {
  KIT_STATUS_LABELS,
  REJECTION_CODES,
  TRIP_FINANCE_STATUS_LABELS,
  invoicePdfFileName,
  contentDisposition,
} from "@/lib/carrier-invoice-options";
export type { KitStatus, TripFinanceStatus } from "@/lib/carrier-invoice-options";

const TRIP_STATUSES = ["unloaded", "returned", "awaiting_documents", "completed"] as const;

const COMPANY_SELECT = {
  id: true,
  companyName: true,
  inn: true,
  kpp: true,
  address: true,
  phone: true,
  email: true,
  contactPerson: true,
  vatMode: true,
  taxRegime: true,
  bankName: true,
  bankBik: true,
  settlementAccount: true,
  correspondentAccount: true,
  allowMergedInvoices: true,
  tripDocumentDeadlineHours: true,
} as const;

export type CarrierInvoiceActor = {
  id: string;
  fullName: string;
  role: string;
  companyId: string;
  canView: boolean;
  canManage: boolean;
  isPlatform: boolean;
};

function taxRegimeLabel(value?: string | null) {
  return TAX_REGIME_OPTIONS.find((o) => o.value === value)?.label || value || "Не указан";
}

function vatRateFromCompany(vatMode?: string | null, paymentForm?: string | null): number | null {
  const fromForm = paymentFormVatRate(paymentForm);
  if (fromForm !== null) return fromForm;
  if (!vatMode || vatMode === "no_vat") return null;
  if (vatMode === "vat_0") return 0;
  const frac = VAT_RATES[vatMode];
  if (!frac) return null;
  return Math.round(frac * 100);
}

async function loadPlatformCompany() {
  return (
    (await prisma.company.findFirst({
      where: { companyType: "platform_operator", companyName: { contains: "РУСИНВЕСТ", mode: "insensitive" } },
      select: COMPANY_SELECT,
    })) ||
    (await prisma.company.findFirst({
      where: { companyType: "platform_operator" },
      select: COMPANY_SELECT,
    }))
  );
}

function tripAmount(trip: { revenue: unknown; order: { ratePrice: unknown } }) {
  const revenue = decimalToNumber(trip.revenue as never);
  if (revenue > 0) return revenue;
  return decimalToNumber(trip.order.ratePrice as never);
}

function isPlatformTrip(order: { orderSource?: string | null; linkedPlatformOrderId?: string | null }) {
  return order.orderSource !== "carrier_own" || Boolean(order.linkedPlatformOrderId);
}

function docsColumn(kit: ReturnType<typeof computeTripKit>) {
  const n = `${kit.ready}/${kit.total || kit.ready}`;
  if (!kit.total) return { text: "Нет обязательных", status: kit.kitStatus };
  if (kit.kitStatus === "confirmed") return { text: `${n} · подтверждены`, status: kit.kitStatus };
  if (kit.kitStatus === "needs_correction") return { text: `${n} · требуется исправление`, status: kit.kitStatus };
  if (kit.kitStatus === "under_review") return { text: `${n} · на проверке`, status: kit.kitStatus };
  if (kit.kitStatus === "not_uploaded") return { text: `${n} · требуется загрузка`, status: kit.kitStatus };
  return { text: `${n} · неполный комплект`, status: kit.kitStatus };
}

function financeDocStatus(doc: { edoStatus?: string | null; workflowStatus?: string | null } | null): { status: string; label: string } {
  if (!doc) return { status: "missing", label: "Нет" };
  const wf = doc.workflowStatus || "";
  if (wf === "accepted") return { status: "accepted", label: "Принят" };
  if (wf === "needs_correction") return { status: "needs_correction", label: "Требует исправления" };
  if (wf === "under_review") return { status: "under_review", label: "На проверке" };
  if (wf === "sent") return { status: "sent", label: "Отправлен" };
  if (wf === "formed") return { status: "formed", label: "Сформирован" };
  if (wf === "cancelled") return { status: "cancelled", label: "Аннулирован" };
  if (wf === "draft") return { status: "draft", label: "Черновик" };
  const edo = doc.edoStatus || "";
  if (edo === "signed") return { status: "accepted", label: "Принят" };
  if (edo === "rejected") return { status: "needs_correction", label: "Требует исправления" };
  if (edo === "delivered") return { status: "under_review", label: "На проверке" };
  if (edo === "sent") return { status: "sent", label: "Отправлен" };
  if (edo === "draft" || !edo) return { status: "formed", label: "Сформирован" };
  return { status: edo, label: KIT_STATUS_LABELS[edo as KitStatus] || edo };
}

function deriveKitFromDocs(
  invoiceSt: string,
  updSt: string,
  kitStatus: string | null,
  archivedAt: Date | string | null | undefined,
  financeReady: boolean,
  tripKitStatus: string
): { status: TripFinanceStatus; label: string; tab: string } {
  if (kitStatus === "cancelled") return { status: "cancelled", label: KIT_STATUS_LABELS.cancelled, tab: "archive" };
  if (archivedAt) return { status: "archived", label: TRIP_FINANCE_STATUS_LABELS.archived, tab: "archive" };
  const rank = (s: string) =>
    s === "needs_correction" ? 0 : s === "under_review" ? 1 : s === "sent" ? 2 : s === "draft" || s === "formed" ? 3 : s === "accepted" ? 4 : 5;
  const present = [invoiceSt, updSt].filter((s) => s && s !== "missing");
  const lag = present.sort((a, b) => rank(a) - rank(b))[0] || kitStatus || "";
  if (lag === "needs_correction" || (tripKitStatus === "needs_correction" && kitStatus === "needs_correction")) {
    return { status: "needs_correction", label: KIT_STATUS_LABELS.needs_correction, tab: "fix" };
  }
  if (lag === "under_review") return { status: "under_review", label: KIT_STATUS_LABELS.under_review, tab: "review" };
  if (lag === "sent") return { status: "sent", label: KIT_STATUS_LABELS.sent, tab: "sent" };
  if (lag === "draft") return { status: "draft", label: KIT_STATUS_LABELS.draft, tab: "draft" };
  if (lag === "formed") return { status: "formed", label: KIT_STATUS_LABELS.formed, tab: "draft" };
  if (lag === "accepted") return { status: "accepted", label: KIT_STATUS_LABELS.accepted, tab: "accepted" };
  if (tripKitStatus === "needs_correction") {
    return { status: "docs_needs_correction", label: TRIP_FINANCE_STATUS_LABELS.docs_needs_correction, tab: "fix" };
  }
  if (financeReady) return { status: "ready_to_issue", label: TRIP_FINANCE_STATUS_LABELS.ready_to_issue, tab: "ready" };
  return { status: "waiting_docs", label: TRIP_FINANCE_STATUS_LABELS.waiting_docs, tab: "none" };
}

function invoiceNextAction(input: {
  tab: string;
  status: string;
  hasInvoice: boolean;
  hasUpd: boolean;
  financeReady: boolean;
  invoiceStatus: string;
  updStatus: string;
}): { label: string; dueLabel: string | null } {
  if (input.tab === "ready" || (input.financeReady && !input.hasInvoice && !input.hasUpd)) {
    return { label: "Сформировать счёт и УПД", dueLabel: null };
  }
  if (input.tab === "draft") return { label: "Отправить РУСИНВЕСТ", dueLabel: null };
  if (input.updStatus === "needs_correction") return { label: "Исправить УПД", dueLabel: null };
  if (input.invoiceStatus === "needs_correction") return { label: "Исправить счёт", dueLabel: null };
  if (input.tab === "sent" || input.tab === "review") return { label: "Ожидается проверка", dueLabel: null };
  if (input.tab === "accepted") return { label: "Перейти во Взаиморасчёты", dueLabel: null };
  if (input.hasInvoice && !input.hasUpd) return { label: "Сформировать УПД", dueLabel: null };
  return { label: "Проверить комплект", dueLabel: null };
}

async function writeKitAction(
  kitId: string,
  actor: CarrierInvoiceActor,
  action: string,
  comment?: string | null,
  payload?: Prisma.InputJsonValue
) {
  await prisma.financialDocumentKitAction.create({
    data: {
      kitId,
      actorId: actor.id,
      actorName: actor.fullName || "Система",
      action,
      comment: comment || null,
      payload: payload ?? Prisma.JsonNull,
    },
  });
}

async function audit(actor: CarrierInvoiceActor, action: string, entityId: string, summary: string, payload?: Prisma.InputJsonValue) {
  await writePlatformActionLog(prisma, {
    companyId: actor.isPlatform ? actor.companyId : actor.companyId,
    userId: actor.id,
    action,
    entityType: "financial_document_kit",
    entityId,
    summary,
    payload,
  });
}

function edoStatusForKit(status: KitStatus) {
  if (status === "accepted") return "signed";
  if (status === "needs_correction" || status === "cancelled") return "rejected";
  if (status === "sent" || status === "under_review") return "sent";
  return "draft";
}

function workflowStatusForKit(status: KitStatus) {
  if (status === "accepted") return "accepted";
  if (status === "needs_correction") return "needs_correction";
  if (status === "cancelled") return "cancelled";
  if (status === "under_review") return "under_review";
  if (status === "sent") return "sent";
  if (status === "formed") return "formed";
  return "draft";
}

function invoiceStatusPatch(next: KitStatus) {
  return { edoStatus: edoStatusForKit(next), workflowStatus: workflowStatusForKit(next) };
}

const LIST_INCLUDE = {
  order: {
    include: {
      shipperCompany: { select: { companyName: true } },
    },
  },
  documents: {
    where: { markedForDeletion: false },
    select: {
      documentType: true,
      verificationStatus: true,
      version: true,
      uploadedAt: true,
    },
  },
  invoices: {
    where: { markedForDeletion: false },
    orderBy: { createdAt: "desc" as const },
  },
  financeRecord: { select: { id: true, revenueAmount: true, paymentStatus: true } },
  payments: { select: { id: true, amountKopecks: true, paidAt: true } },
  financialKitLinks: {
    include: {
      kit: {
        include: {
          invoices: { where: { markedForDeletion: false }, orderBy: { createdAt: "asc" as const } },
          trips: true,
        },
      },
    },
  },
} satisfies Prisma.TripInclude;

function latestKit<T extends { createdAt: Date }>(links: Array<{ kit: T }>): T | null {
  const sorted = [...links].sort((a, b) => b.kit.createdAt.getTime() - a.kit.createdAt.getTime());
  return sorted[0]?.kit || null;
}

export async function listCarrierInvoiceRows(
  actor: CarrierInvoiceActor,
  query: {
    tab?: string;
    q?: string;
    periodFrom?: string;
    periodTo?: string;
    status?: string;
    hasInvoice?: string;
    hasUpd?: string;
    docsState?: string;
    invoiceStatus?: string;
    updStatus?: string;
    formedFrom?: string;
    formedTo?: string;
    sentFrom?: string;
    sentTo?: string;
    mergedOnly?: string;
    companyId?: string;
  }
) {
  if (!actor.canView) throw new CarrierInvoiceError("Недостаточно прав для просмотра раздела", 403);

  const companyId = actor.isPlatform ? query.companyId || undefined : actor.companyId;
  const deadlineHours =
    (
      await prisma.company.findUnique({
        where: { id: companyId || actor.companyId },
        select: { tripDocumentDeadlineHours: true, allowMergedInvoices: true, taxRegime: true, vatMode: true },
      })
    )?.tripDocumentDeadlineHours ?? 72;

  const trips = await prisma.trip.findMany({
    where: {
      ...(companyId ? { carrierCompanyId: companyId } : {}),
      status: { in: [...TRIP_STATUSES] },
      OR: [{ order: { orderSource: { not: "carrier_own" } } }, { order: { linkedPlatformOrderId: { not: null } } }],
    },
    include: LIST_INCLUDE,
    orderBy: { createdAt: "desc" },
  });

  const rusinvest = await loadPlatformCompany();
  const company = companyId
    ? await prisma.company.findUnique({
        where: { id: companyId },
        select: {
          companyName: true,
          inn: true,
          kpp: true,
          taxRegime: true,
          vatMode: true,
          allowMergedInvoices: true,
          bankName: true,
          bankBik: true,
          settlementAccount: true,
        },
      })
    : null;
  const contract = companyId
    ? await prisma.platformContract.findFirst({
        where: { companyId, isActive: true },
        select: { allowMergedInvoices: true, number: true },
        orderBy: { createdAt: "desc" },
      })
    : null;

  const rows = trips.map((trip) => {
    const tripKit = computeTripKit({
      order: trip.order,
      documents: trip.documents,
      completedAt: trip.actualArrivalAt,
      deadlineHours,
    });
    const kit = latestKit(trip.financialKitLinks);
    const invoices = kit?.invoices?.length
      ? kit.invoices
      : trip.invoices.filter((inv) => ["invoice", "upd", "act", "factura"].includes(inv.documentKind));
    const invoice = invoices.find((d) => d.documentKind === "invoice") || invoices.find((d) => d.documentKind !== "upd") || null;
    const upd = invoices.find((d) => d.documentKind === "upd") || null;
    const amount = kit ? decimalToNumber(kit.amount) : tripAmount(trip);
    const invoiceStatus = financeDocStatus(invoice);
    const updStatus = financeDocStatus(upd);
    const shown = deriveKitFromDocs(
      invoiceStatus.status,
      updStatus.status,
      kit?.status || (invoices.length ? "formed" : null),
      kit?.archivedAt || null,
      tripKit.financeReady,
      tripKit.kitStatus
    );
    const containers = (trip.order.containerNumbers || []).filter(Boolean);
    const route = formatOrderRoute(trip.order);
    const docs = docsColumn(tripKit);
    const blockReason =
      shown.status === "ready_to_issue"
        ? null
        : !tripKit.financeReady
          ? tripKit.kitStatus === "needs_correction"
            ? "Комплект документов требует исправления"
            : tripKit.kitStatus === "under_review"
              ? "Документы по рейсу ещё на проверке"
              : "Не подтверждён обязательный комплект документов по рейсу"
          : shown.status === "accepted"
            ? "По рейсу уже есть принятый комплект"
            : null;

    return {
      tripId: trip.id,
      orderNumber: trip.order.orderNumber,
      container: containers.join(", "),
      containers,
      route,
      completedAt: trip.actualArrivalAt || trip.plannedArrivalAt,
      amount,
      docs,
      docsHref: `/carrier/documents?trip=${trip.id}`,
      tripHref: `/carrier/trips/${trip.id}`,
      financeReady: tripKit.financeReady,
      kitId: kit?.id || null,
      kitStatus: kit?.status || null,
      kitVersion: kit?.version || null,
      merged: Boolean(kit?.merged),
      mergedTripCount: kit?.trips?.length || 1,
      sentAt: kit?.sentAt || null,
      acceptedAt: kit?.acceptedAt || null,
      documentDate: kit?.documentDate || invoice?.documentDate || invoice?.createdAt || null,
      rejectionReason: kit?.rejectionReason || null,
      rejectionCode: kit?.rejectionCode || null,
      rejectionLabel: kit?.rejectionCode ? REJECTION_CODES[kit.rejectionCode] || kit.rejectionCode : null,
      invoice: invoice
        ? {
            id: invoice.id,
            number: invoice.invoiceNumber,
            date: invoice.documentDate || invoice.createdAt,
            kind: invoice.documentKind,
            status: invoiceStatus.status,
            statusLabel: invoiceStatus.label,
          }
        : null,
      upd: upd
        ? {
            id: upd.id,
            number: upd.updNumber || upd.invoiceNumber,
            date: upd.documentDate || upd.createdAt,
            status: updStatus.status,
            statusLabel: updStatus.label,
          }
        : null,
      status: shown.status,
      statusLabel: shown.label,
      tab: shown.tab,
      hasInvoice: Boolean(invoice),
      hasUpd: Boolean(upd),
      invoiceStatus: invoiceStatus.status,
      updStatus: updStatus.status,
      nextAction: invoiceNextAction({
        tab: shown.tab,
        status: shown.status,
        hasInvoice: Boolean(invoice),
        hasUpd: Boolean(upd),
        financeReady: tripKit.financeReady,
        invoiceStatus: invoiceStatus.status,
        updStatus: updStatus.status,
      }),
      docsState: tripKit.kitStatus,
      paymentLinked: Boolean(trip.payments.length),
      settlementsPosted: Boolean(kit && "settlementsAt" in kit ? Boolean(kit.settlementsAt) : trip.financeRecord),
      blockReason,
    };
  });

  const q = (query.q || "").trim().toLowerCase();
  let filtered = rows;
  if (q) {
    filtered = filtered.filter((r) =>
      [r.orderNumber, r.container, r.route, r.invoice?.number, r.upd?.number]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }
  if (query.periodFrom) {
    const from = new Date(query.periodFrom);
    filtered = filtered.filter((r) => r.completedAt && new Date(r.completedAt) >= from);
  }
  if (query.periodTo) {
    const to = new Date(query.periodTo);
    to.setHours(23, 59, 59, 999);
    filtered = filtered.filter((r) => r.completedAt && new Date(r.completedAt) <= to);
  }
  if (query.status) {
    filtered = filtered.filter((r) => r.status === query.status || r.kitStatus === query.status);
  }
  if (query.hasInvoice === "yes") filtered = filtered.filter((r) => r.hasInvoice);
  if (query.hasInvoice === "no") filtered = filtered.filter((r) => !r.hasInvoice);
  if (query.hasUpd === "yes") filtered = filtered.filter((r) => r.hasUpd);
  if (query.hasUpd === "no") filtered = filtered.filter((r) => !r.hasUpd);
  if (query.docsState) filtered = filtered.filter((r) => r.docsState === query.docsState);
  if (query.invoiceStatus) filtered = filtered.filter((r) => r.invoiceStatus === query.invoiceStatus);
  if (query.updStatus) filtered = filtered.filter((r) => r.updStatus === query.updStatus);
  if (query.mergedOnly === "yes") filtered = filtered.filter((r) => r.merged);
  if (query.mergedOnly === "no") filtered = filtered.filter((r) => !r.merged);
  if (query.formedFrom) {
    const from = new Date(query.formedFrom);
    filtered = filtered.filter((r) => r.documentDate && new Date(r.documentDate) >= from);
  }
  if (query.formedTo) {
    const to = new Date(query.formedTo);
    to.setHours(23, 59, 59, 999);
    filtered = filtered.filter((r) => r.documentDate && new Date(r.documentDate) <= to);
  }
  if (query.sentFrom) {
    const from = new Date(query.sentFrom);
    filtered = filtered.filter((r) => r.sentAt && new Date(r.sentAt) >= from);
  }
  if (query.sentTo) {
    const to = new Date(query.sentTo);
    to.setHours(23, 59, 59, 999);
    filtered = filtered.filter((r) => r.sentAt && new Date(r.sentAt) <= to);
  }

  const kpis = {
    ready: { count: 0, amount: 0 },
    draft: { count: 0, amount: 0 },
    sent: { count: 0, amount: 0 },
    review: { count: 0, amount: 0 },
    fix: { count: 0, amount: 0 },
    accepted: { count: 0, amount: 0 },
    archive: { count: 0, amount: 0 },
  };
  for (const row of filtered) {
    const bucket = row.tab === "ready" ? "ready" : row.tab === "draft" ? "draft" : row.tab === "sent" ? "sent" : row.tab === "review" ? "review" : row.tab === "fix" ? "fix" : row.tab === "accepted" ? "accepted" : row.tab === "archive" ? "archive" : null;
    if (!bucket) continue;
    kpis[bucket].count += 1;
    kpis[bucket].amount += row.amount;
  }

  const tab = query.tab || "ready";
  const visible =
    actor.isPlatform && tab === "sent"
      ? filtered.filter((r) => r.tab === "sent" || r.tab === "review")
      : tab === "all"
        ? filtered
        : filtered.filter((r) => r.tab === tab);

  return {
    rows: visible,
    total: visible.length,
    kpis,
    permissions: {
      canView: actor.canView,
      canManage: actor.canManage && !actor.isPlatform,
      canReview: actor.isPlatform,
    },
    rusinvest: rusinvest
      ? { name: rusinvest.companyName, inn: rusinvest.inn, kpp: rusinvest.kpp, address: rusinvest.address }
      : { name: "ООО «РУСИНВЕСТ»", inn: null, kpp: null, address: null },
    carrier: company
      ? {
          name: company.companyName,
          inn: company.inn,
          kpp: company.kpp,
          taxRegime: company.taxRegime,
          taxRegimeLabel: taxRegimeLabel(company.taxRegime),
          vatMode: company.vatMode,
          hasBank: Boolean(company.bankBik && company.settlementAccount),
        }
      : null,
    allowMerge: Boolean(company?.allowMergedInvoices || contract?.allowMergedInvoices),
  };
}

const TRIP_LOAD_INCLUDE = {
  order: {
    include: {
      routePoints: { select: { extras: true } },
      shipperCompany: { select: { companyName: true, inn: true, kpp: true, address: true, phone: true } },
    },
  },
  carrierCompany: { select: COMPANY_SELECT },
  assignedDriver: { select: { fullName: true } },
  assignedVehicle: {
    select: {
      makeModel: true,
      truckNumber: true,
      displayName: true,
      assignedTrailer: { select: { truckNumber: true, trailerNumber: true } },
    },
  },
  documents: {
    where: { markedForDeletion: false },
    select: { documentType: true, verificationStatus: true, version: true, uploadedAt: true },
  },
  invoices: true,
  financialKitLinks: { include: { kit: true } },
  financeRecord: true,
  payments: { select: { id: true, amountKopecks: true, paidAt: true } },
} satisfies Prisma.TripInclude;

type LoadedTrip = Prisma.TripGetPayload<{ include: typeof TRIP_LOAD_INCLUDE }>;

async function loadTripsForCompany(tripIds: string[], companyId: string) {
  const trips = await prisma.trip.findMany({
    where: { id: { in: tripIds }, carrierCompanyId: companyId },
    include: TRIP_LOAD_INCLUDE,
  });
  if (trips.length !== tripIds.length) throw new CarrierInvoiceError("Один или несколько рейсов не найдены", 404);
  return trips;
}

function assertCanIssue(trip: LoadedTrip, deadlineHours: number, allowNewVersion = false) {
  if (!isPlatformTrip(trip.order)) {
    throw new CarrierInvoiceError("Финансовые документы в этом разделе формируются только по рейсам РУСИНВЕСТ");
  }
  const kit = computeTripKit({
    order: trip.order,
    documents: trip.documents,
    completedAt: trip.actualArrivalAt,
    deadlineHours,
  });
  if (!kit.financeReady) {
    const reason =
      kit.kitStatus === "needs_correction"
        ? "Документы по рейсу требуют исправления"
        : kit.kitStatus === "under_review"
          ? "Документы по рейсу ещё на проверке"
          : "Не подтверждён обязательный комплект документов по рейсу";
    throw new CarrierInvoiceError(`${reason}. Перейдите в «Документы по рейсам».`);
  }
  const amount = tripAmount(trip);
  if (!(amount > 0)) {
    throw new CarrierInvoiceError("По рейсу не указана согласованная сумма перевозки. Сформировать документы нельзя.");
  }
  const active = trip.financialKitLinks
    .map((l) => l.kit)
    .filter((k) => k.status !== "cancelled" && !k.archivedAt);
  const accepted = active.find((k) => k.status === "accepted");
  if (accepted && !allowNewVersion) {
    throw new CarrierInvoiceError("По рейсу уже есть принятый комплект. Новый комплект создаётся только через новую версию.");
  }
  const blocking = active.find((k) => ["draft", "formed", "sent", "under_review"].includes(k.status));
  if (blocking && !allowNewVersion) {
    throw new CarrierInvoiceError("По рейсу уже сформированы финансовые документы");
  }
  return { kit, amount };
}

export async function previewGenerate(actor: CarrierInvoiceActor, tripIds: string[], kinds: string[], merge: boolean) {
  if (!actor.canManage) throw new CarrierInvoiceError("Недостаточно прав для формирования документов", 403);
  const uniqueIds = [...new Set(tripIds)];
  if (!uniqueIds.length) throw new CarrierInvoiceError("Выберите рейсы");
  const company = await prisma.company.findUnique({
    where: { id: actor.companyId },
    select: { ...COMPANY_SELECT },
  });
  if (!company) throw new CarrierInvoiceError("Компания не найдена", 404);
  const rusinvest = await loadPlatformCompany();
  const trips = await loadTripsForCompany(uniqueIds, actor.companyId);
  const deadlineHours = company.tripDocumentDeadlineHours ?? 72;
  const prepared = trips.map((trip) => {
    const { amount } = assertCanIssue(trip, deadlineHours);
    return {
      tripId: trip.id,
      orderNumber: trip.order.orderNumber,
      container: formatContainerNumber(trip.order.containerNumbers) || (trip.order.containerNumbers || []).filter(Boolean).join(", "),
      route: formatOrderRoute(trip.order),
      amount,
      completedAt: trip.actualArrivalAt,
    };
  });
  if (merge && uniqueIds.length > 1) {
    const contract = await prisma.platformContract.findFirst({
      where: { companyId: actor.companyId, isActive: true },
      select: { allowMergedInvoices: true },
    });
    if (!company.allowMergedInvoices && !contract?.allowMergedInvoices) {
      throw new CarrierInvoiceError("Объединение рейсов в один комплект не разрешено договором");
    }
  }
  const total = prepared.reduce((s, r) => s + r.amount, 0);
  const bank = await loadCompanyBankRequisites(actor.companyId);
  return {
    trips: prepared,
    tripCount: prepared.length,
    total,
    kinds: kinds.length ? kinds : ["invoice", "upd"],
    merge: merge && prepared.length > 1,
    taxRegime: taxRegimeLabel(company.taxRegime),
    vatMode: company.vatMode,
    carrier: {
      name: company.companyName,
      inn: company.inn,
      kpp: company.kpp,
      bankName: bank?.bankName || company.bankName,
      account: bank?.account || company.settlementAccount,
      bik: bank?.bik || company.bankBik,
    },
    rusinvest: rusinvest
      ? { name: rusinvest.companyName, inn: rusinvest.inn, kpp: rusinvest.kpp, address: rusinvest.address }
      : { name: "ООО «РУСИНВЕСТ»" },
    warnings: bank?.account && bank?.bik ? [] : ["В профиле компании не заполнены банковские реквизиты — они нужны для счёта."],
  };
}

async function createDocumentsForKit(input: {
  kitId: string;
  companyId: string;
  trips: LoadedTrip[];
  kinds: string[];
  amount: number;
  documentDate: Date;
  version: number;
  rusinvest: NonNullable<Awaited<ReturnType<typeof loadPlatformCompany>>> | {
    companyName: string;
    inn?: string | null;
    kpp?: string | null;
    address?: string | null;
    phone?: string | null;
  };
  performer: LoadedTrip["carrierCompany"];
}) {
  const bank = await loadCompanyBankRequisites(input.companyId);
  const due = new Date(input.documentDate);
  due.setDate(due.getDate() + 14);
  const vatRate = vatRateFromCompany(input.performer?.vatMode, input.trips[0]?.order.paymentForm);
  const vatAmount = extractVatAmount(input.amount, vatRate);
  const created: Array<{ id: string; invoiceNumber: string; documentKind: string }> = [];

  const first = input.trips[0];
  const containerNumber =
    input.trips.length === 1
      ? formatContainerNumber(first.order.containerNumbers)
      : input.trips
          .map((t) => formatContainerNumber(t.order.containerNumbers))
          .filter(Boolean)
          .join(", ");
  let serviceText = "Транспортные услуги";
  try {
    serviceText = buildServiceDescription({
      pickupCity: first.order.pickupCity,
      dropoffCity: first.order.dropoffCity,
      portCode: first.order.portCode,
      customsRegime: first.order.customsRegime,
      customsAddress: first.order.customsAddress,
      orderDirection: first.order.orderDirection,
      driverName: first.assignedDriver?.fullName,
      truckMakeModel: first.assignedVehicle?.makeModel || first.assignedVehicle?.displayName,
      truckNumber: first.assignedVehicle?.truckNumber,
      trailerNumber:
        first.assignedVehicle?.assignedTrailer?.trailerNumber || first.assignedVehicle?.assignedTrailer?.truckNumber,
      containerNumber,
    }).text;
  } catch {
    serviceText = "Транспортные услуги";
  }
  const orderNumbers = input.trips.map((t) => t.order.orderNumber).join(", ");

  for (const kind of input.kinds) {
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const invoiceNumber = await nextOutgoingDocumentNumber(input.companyId, kind);
      const payload: InvoiceDocumentPayload = {
        documentKind: kind,
        title: DOCUMENT_TITLES[kind] || DOCUMENT_TITLES.invoice,
        documentNumber: invoiceNumber,
        documentDate: input.documentDate.toISOString(),
        customerName: input.rusinvest.companyName,
        customerInn: input.rusinvest.inn || "",
        customerKpp: input.rusinvest.kpp || "",
        customerAddress: input.rusinvest.address || "",
        contractBasis: `Договор-заявка № ${orderNumbers}`,
        serviceName: input.trips.length > 1 ? `Транспортные услуги по рейсам ${orderNumbers}` : serviceText,
        route: formatOrderRoute(first.order),
        vehicle: [first.assignedVehicle?.makeModel || first.assignedVehicle?.displayName, first.assignedVehicle?.truckNumber]
          .filter(Boolean)
          .join(", "),
        driver: first.assignedDriver?.fullName || "",
        containerNumber,
        quantity: 1,
        unit: "усл.",
        price: input.amount,
        amount: input.amount,
        vatRate,
        vatAmount,
        total: input.amount,
        dueDate: due.toISOString(),
        bank: bank || undefined,
        paymentRecipient: input.performer?.companyName || "",
        paymentPurpose: `Оплата за транспортные услуги по заявке № ${orderNumbers}`,
        servicePeriod: first.actualArrivalAt ? new Date(first.actualArrivalAt).toISOString().slice(0, 10) : "",
        workContent: serviceText,
      };
      try {
        const invoice = await prisma.invoice.create({
          data: {
            invoiceNumber,
            companyId: input.companyId,
            tripId: first.id,
            kitId: input.kitId,
            amount: input.amount,
            dueDate: due,
            edoDeadline: due,
            updNumber: kind === "upd" ? invoiceNumber : null,
            description: payload.serviceName,
            status: "issued",
            documentKind: kind,
            edoStatus: "draft",
            workflowStatus: "formed",
            counterpartyName: input.rusinvest.companyName,
            customTitle: DOCUMENT_TITLES[kind] || null,
            containerNumber: containerNumber || null,
            payload: payload as Prisma.InputJsonValue,
            documentDate: input.documentDate,
            documentVersion: input.version,
          },
        });
        created.push({ id: invoice.id, invoiceNumber: invoice.invoiceNumber, documentKind: kind });
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        const code = typeof error === "object" && error && "code" in error ? String((error as { code?: string }).code) : "";
        if (code !== "P2002") throw error;
      }
    }
    if (lastError) {
      throw new CarrierInvoiceError("Не удалось присвоить уникальный номер документа. Повторите формирование.");
    }
  }
  return created;
}

export async function generateKits(
  actor: CarrierInvoiceActor,
  tripIds: string[],
  kindsInput: string[],
  merge: boolean,
  asDraft: boolean
) {
  if (!actor.canManage) throw new CarrierInvoiceError("Недостаточно прав для формирования документов", 403);
  const uniqueIds = [...new Set(tripIds)];
  if (!uniqueIds.length) throw new CarrierInvoiceError("Выберите рейсы");
  const kinds = (kindsInput.length ? kindsInput : ["invoice", "upd"]).filter((k) => k === "invoice" || k === "upd");
  if (!kinds.length) throw new CarrierInvoiceError("Укажите вид документа: счёт и/или УПД");

  const company = await prisma.company.findUnique({ where: { id: actor.companyId }, select: COMPANY_SELECT });
  if (!company) throw new CarrierInvoiceError("Компания не найдена", 404);
  const rusinvest = (await loadPlatformCompany()) || { companyName: "ООО «РУСИНВЕСТ»", inn: null, kpp: null, address: null, phone: null };
  const trips = await loadTripsForCompany(uniqueIds, actor.companyId);
  const deadlineHours = company.tripDocumentDeadlineHours ?? 72;
  const prepared = trips.map((trip) => ({ trip, ...assertCanIssue(trip, deadlineHours) }));

  const groups = merge && uniqueIds.length > 1 ? [prepared] : prepared.map((p) => [p]);
  if (merge && uniqueIds.length > 1) {
    const contract = await prisma.platformContract.findFirst({
      where: { companyId: actor.companyId, isActive: true },
      select: { allowMergedInvoices: true },
    });
    if (!company.allowMergedInvoices && !contract?.allowMergedInvoices) {
      throw new CarrierInvoiceError("Объединение рейсов в один комплект не разрешено договором");
    }
  }

  const createdKits = [];
  for (const group of groups) {
    const amount = group.reduce((s, g) => s + g.amount, 0);
    const documentDate = new Date();
    const kit = await prisma.financialDocumentKit.create({
      data: {
        companyId: actor.companyId,
        status: asDraft ? "draft" : "formed",
        version: 1,
        amount,
        merged: group.length > 1,
        createdByUserId: actor.id,
        createdByName: actor.fullName,
        documentDate,
        trips: {
          create: group.map((g) => ({ tripId: g.trip.id, amount: g.amount })),
        },
      },
    });
    const invoices = await createDocumentsForKit({
      kitId: kit.id,
      companyId: actor.companyId,
      trips: group.map((g) => g.trip),
      kinds,
      amount,
      documentDate,
      version: 1,
      rusinvest,
      performer: group[0].trip.carrierCompany,
    });
    await writeKitAction(kit.id, actor, asDraft ? "drafted" : "formed", null, {
      tripIds: group.map((g) => g.trip.id),
      kinds,
      amount,
    });
    await audit(
      actor,
      asDraft ? "finance_kit_draft" : "finance_kit_formed",
      kit.id,
      `${asDraft ? "Черновик" : "Сформирован"} комплект ${invoices.map((i) => i.invoiceNumber).join(", ")} на ${amount} ₽`
    );
    createdKits.push({ kitId: kit.id, invoices, amount, tripIds: group.map((g) => g.trip.id) });
  }

  return { kits: createdKits };
}

async function loadKit(kitId: string) {
  const kit = await prisma.financialDocumentKit.findUnique({
    where: { id: kitId },
    include: {
      invoices: { where: { markedForDeletion: false }, orderBy: { createdAt: "asc" } },
      trips: { include: { trip: { include: { order: { select: { orderNumber: true } }, financeRecord: true, payments: true } } } },
      actions: { orderBy: { createdAt: "asc" }, include: { actor: { select: { fullName: true } } } },
      versions: { select: { id: true, version: true, status: true } },
      supersedes: { select: { id: true, version: true, status: true } },
    },
  });
  if (!kit) throw new CarrierInvoiceError("Комплект не найден", 404);
  return kit;
}

function assertKitCompany(kit: { companyId: string }, actor: CarrierInvoiceActor) {
  if (actor.isPlatform) return;
  if (kit.companyId !== actor.companyId) throw new CarrierInvoiceError("Доступ запрещён", 403);
}

export async function sendKit(actor: CarrierInvoiceActor, kitId: string) {
  if (!actor.canManage) throw new CarrierInvoiceError("Недостаточно прав для отправки", 403);
  const kit = await loadKit(kitId);
  assertKitCompany(kit, actor);
  if (!["draft", "formed", "needs_correction"].includes(kit.status)) {
    throw new CarrierInvoiceError("Отправить можно черновик, сформированный или исправленный комплект");
  }
  const next: KitStatus = "sent";
  const resent = kit.status === "needs_correction" || kit.version > 1;
  await prisma.$transaction([
    prisma.financialDocumentKit.update({
      where: { id: kit.id },
      data: {
        status: next,
        sentAt: new Date(),
        rejectionReason: null,
        rejectionCode: null,
      },
    }),
    prisma.invoice.updateMany({
      where: { kitId: kit.id },
      data: invoiceStatusPatch(next),
    }),
  ]);
  await writeKitAction(kit.id, actor, resent ? "resent" : "sent");
  await audit(actor, resent ? "finance_kit_resent" : "finance_kit_sent", kit.id, `Комплект отправлен в РУСИНВЕСТ`);
  const numbers = kit.invoices.map((i) => i.invoiceNumber).join(", ");
  await notifyDispatchers(
    "Счёт и УПД на проверке",
    `${actor.fullName} отправил комплект ${numbers}.`,
    "/dispatcher/invoices"
  );
  return { ok: true, status: next };
}

export async function returnKit(
  actor: CarrierInvoiceActor,
  kitId: string,
  reason: string,
  code?: string
) {
  if (!actor.isPlatform) throw new CarrierInvoiceError("Вернуть на исправление может только РУСИНВЕСТ", 403);
  const kit = await loadKit(kitId);
  if (!["sent", "under_review"].includes(kit.status)) {
    throw new CarrierInvoiceError("На исправление можно вернуть только отправленный комплект");
  }
  const comment = reason.trim();
  if (!comment) throw new CarrierInvoiceError("Укажите причину возврата");
  const rejectionCode = code && REJECTION_CODES[code] ? code : "other";
  await prisma.$transaction([
    prisma.financialDocumentKit.update({
      where: { id: kit.id },
      data: { status: "needs_correction", rejectionReason: comment, rejectionCode },
    }),
    prisma.invoice.updateMany({
      where: { kitId: kit.id },
      data: { edoStatus: "rejected", workflowStatus: "needs_correction" },
    }),
  ]);
  await writeKitAction(kit.id, actor, "returned", comment, { rejectionCode });
  await audit(actor, "finance_kit_returned", kit.id, `Возврат на исправление: ${comment}`);
  await notifyCompanyUsers(
    kit.companyId,
    "Счёт и УПД требуют исправления",
    `${REJECTION_CODES[rejectionCode] || "Причина"}: ${comment}`,
    "/carrier/documents?type=upd"
  );
  return { ok: true };
}

export async function acceptKit(actor: CarrierInvoiceActor, kitId: string) {
  if (!actor.isPlatform) throw new CarrierInvoiceError("Принять комплект может только РУСИНВЕСТ", 403);
  const kit = await loadKit(kitId);
  if (!["sent", "under_review"].includes(kit.status)) {
    throw new CarrierInvoiceError("Принять можно только комплект на проверке");
  }
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.financialDocumentKit.update({
      where: { id: kit.id },
      data: { status: "accepted", acceptedAt: now, settlementsAt: now, rejectionReason: null, rejectionCode: null },
    });
    await tx.invoice.updateMany({
      where: { kitId: kit.id },
      data: { edoStatus: "signed", workflowStatus: "accepted" },
    });
    for (const link of kit.trips) {
      const amount = decimalToNumber(link.amount) || decimalToNumber(kit.amount);
      const existing = link.trip.financeRecord;
      if (!existing) {
        await tx.financeRecord.create({
          data: {
            tripId: link.tripId,
            revenueAmount: amount,
            paymentStatus: link.trip.payments.length ? "partial" : "unpaid",
          },
        });
      }
    }
  });
  await writeKitAction(kit.id, actor, "accepted");
  await audit(actor, "finance_kit_accepted", kit.id, "Комплект принят, данные переданы во взаиморасчёты");
  await notifyCompanyUsers(
    kit.companyId,
    "Счёт и УПД приняты",
    "Комплект принят РУСИНВЕСТ и отражён во взаиморасчётах.",
    "/carrier/finance"
  );
  const tripIds = kit.trips.map((t) => t.tripId);
  const { maybeAutoFastPayout } = await import("@/lib/settlements-service");
  await maybeAutoFastPayout(kit.companyId, {
    id: actor.id,
    fullName: actor.fullName,
    role: actor.role,
    companyId: kit.companyId,
    canView: true,
    canManage: true,
    isPlatform: true,
  }, tripIds);
  return { ok: true };
}

export async function cancelKit(actor: CarrierInvoiceActor, kitId: string, reason?: string) {
  if (!actor.canManage && !actor.isPlatform) throw new CarrierInvoiceError("Недостаточно прав", 403);
  const kit = await loadKit(kitId);
  assertKitCompany(kit, actor);
  if (kit.status === "accepted") {
    throw new CarrierInvoiceError("Принятый комплект нельзя аннулировать без корректировки");
  }
  await prisma.$transaction([
    prisma.financialDocumentKit.update({
      where: { id: kit.id },
      data: { status: "cancelled", archivedAt: new Date(), rejectionReason: reason || kit.rejectionReason },
    }),
    prisma.invoice.updateMany({
      where: { kitId: kit.id },
      data: { status: "cancelled", edoStatus: "rejected", workflowStatus: "cancelled" },
    }),
  ]);
  await writeKitAction(kit.id, actor, "cancelled", reason || null);
  await audit(actor, "finance_kit_cancelled", kit.id, `Комплект аннулирован${reason ? `: ${reason}` : ""}`);
  return { ok: true };
}

export async function fixKit(actor: CarrierInvoiceActor, kitId: string, kindsInput?: string[]) {
  if (!actor.canManage) throw new CarrierInvoiceError("Недостаточно прав", 403);
  const prev = await loadKit(kitId);
  assertKitCompany(prev, actor);
  if (prev.status !== "needs_correction") {
    throw new CarrierInvoiceError("Новая версия создаётся только по комплекту, возвращённому на исправление");
  }
  const tripIds = prev.trips.map((t) => t.tripId);
  const trips = await loadTripsForCompany(tripIds, actor.companyId);
  const company = await prisma.company.findUnique({ where: { id: actor.companyId }, select: COMPANY_SELECT });
  const deadlineHours = company?.tripDocumentDeadlineHours ?? 72;
  const prepared = trips.map((trip) => ({ trip, ...assertCanIssue(trip, deadlineHours, true) }));
  const amount = prepared.reduce((s, g) => s + g.amount, 0);
  const rusinvest = (await loadPlatformCompany()) || { companyName: "ООО «РУСИНВЕСТ»", inn: null, kpp: null, address: null, phone: null };
  const kinds =
    (kindsInput?.length ? kindsInput : prev.invoices.map((i) => i.documentKind)).filter((k) => k === "invoice" || k === "upd") ||
    ["invoice", "upd"];
  const uniqueKinds = [...new Set(kinds.length ? kinds : ["invoice", "upd"])];
  const documentDate = new Date();
  const version = prev.version + 1;

  const kit = await prisma.financialDocumentKit.create({
    data: {
      companyId: actor.companyId,
      status: "formed",
      version,
      supersedesId: prev.id,
      amount,
      merged: prev.merged,
      createdByUserId: actor.id,
      createdByName: actor.fullName,
      documentDate,
      trips: { create: prepared.map((g) => ({ tripId: g.trip.id, amount: g.amount })) },
    },
  });
  try {
    const invoices = await createDocumentsForKit({
      kitId: kit.id,
      companyId: actor.companyId,
      trips: prepared.map((g) => g.trip),
      kinds: uniqueKinds,
      amount,
      documentDate,
      version,
      rusinvest,
      performer: prepared[0].trip.carrierCompany,
    });
    await prisma.financialDocumentKit.update({
      where: { id: prev.id },
      data: { status: "cancelled", archivedAt: new Date() },
    });
    await writeKitAction(kit.id, actor, "formed", `Версия ${version} вместо версии ${prev.version}`, {
      supersedesId: prev.id,
    });
    await audit(actor, "finance_kit_new_version", kit.id, `Создана версия ${version} комплекта`);
    return { kitId: kit.id, version, invoices };
  } catch (error) {
    await prisma.invoice.deleteMany({ where: { kitId: kit.id } });
    await prisma.financialDocumentKit.delete({ where: { id: kit.id } });
    throw error;
  }
}

export async function changeKitDate(actor: CarrierInvoiceActor, kitId: string, dateIso: string, reason: string) {
  if (!actor.canManage) throw new CarrierInvoiceError("Недостаточно прав", 403);
  const kit = await loadKit(kitId);
  assertKitCompany(kit, actor);
  if (!["draft", "formed", "needs_correction"].includes(kit.status)) {
    throw new CarrierInvoiceError("Дату можно изменить только у черновика, сформированного или возвращённого комплекта");
  }
  const documentDate = new Date(dateIso);
  if (Number.isNaN(documentDate.getTime())) throw new CarrierInvoiceError("Некорректная дата");
  const comment = reason.trim();
  if (!comment) throw new CarrierInvoiceError("Укажите причину изменения даты");
  const prev = kit.documentDate;
  await prisma.$transaction([
    prisma.financialDocumentKit.update({ where: { id: kit.id }, data: { documentDate } }),
    prisma.invoice.updateMany({ where: { kitId: kit.id }, data: { documentDate } }),
  ]);
  await writeKitAction(kit.id, actor, "date_changed", comment, {
    from: prev.toISOString(),
    to: documentDate.toISOString(),
  });
  await audit(actor, "finance_kit_date_changed", kit.id, `Дата изменена: ${comment}`);
  return { ok: true };
}

export async function archiveKit(actor: CarrierInvoiceActor, kitId: string) {
  if (!actor.canManage && !actor.isPlatform) throw new CarrierInvoiceError("Недостаточно прав", 403);
  const kit = await loadKit(kitId);
  assertKitCompany(kit, actor);
  if (!["accepted", "cancelled"].includes(kit.status)) {
    throw new CarrierInvoiceError("В архив можно перенести принятый или аннулированный комплект");
  }
  await prisma.financialDocumentKit.update({
    where: { id: kit.id },
    data: { archivedAt: new Date() },
  });
  await writeKitAction(kit.id, actor, "archived");
  return { ok: true };
}

export async function getKitDetail(actor: CarrierInvoiceActor, kitId: string) {
  if (!actor.canView) throw new CarrierInvoiceError("Недостаточно прав", 403);
  const kit = await loadKit(kitId);
  assertKitCompany(kit, actor);
  if (actor.isPlatform && kit.status === "sent") {
    await prisma.financialDocumentKit.update({ where: { id: kit.id }, data: { status: "under_review" } });
    await prisma.invoice.updateMany({ where: { kitId: kit.id }, data: { edoStatus: "sent", workflowStatus: "sent" } });
    kit.status = "under_review";
  }
  const versionWhere: Prisma.FinancialDocumentKitWhereInput = {
    OR: [{ id: kit.id }, { supersedesId: kit.id }],
  };
  if (kit.supersedesId) {
    versionWhere.OR = [...(versionWhere.OR || []), { id: kit.supersedesId }, { supersedesId: kit.supersedesId }];
  }
  const versionChain = await prisma.financialDocumentKit.findMany({
    where: versionWhere,
    select: { id: true, version: true, status: true, createdAt: true, sentAt: true, acceptedAt: true },
    orderBy: { version: "asc" },
  });
  return {
    id: kit.id,
    status: kit.status,
    statusLabel: KIT_STATUS_LABELS[kit.status as KitStatus] || kit.status,
    version: kit.version,
    amount: decimalToNumber(kit.amount),
    merged: kit.merged,
    sentAt: kit.sentAt,
    acceptedAt: kit.acceptedAt,
    documentDate: kit.documentDate,
    rejectionReason: kit.rejectionReason,
    rejectionCode: kit.rejectionCode,
    rejectionLabel: kit.rejectionCode ? REJECTION_CODES[kit.rejectionCode] : null,
    invoices: kit.invoices.map((inv) => ({
      id: inv.id,
      number: inv.documentKind === "upd" ? inv.updNumber || inv.invoiceNumber : inv.invoiceNumber,
      kind: inv.documentKind,
      date: inv.documentDate || inv.createdAt,
    })),
    trips: kit.trips.map((t) => ({
      tripId: t.tripId,
      orderNumber: t.trip.order.orderNumber,
      amount: decimalToNumber(t.amount),
    })),
    actions: kit.actions.map((a) => ({
      id: a.id,
      action: a.action,
      actorName: a.actorName,
      comment: a.comment,
      createdAt: a.createdAt,
    })),
    versions: versionChain.map((v) => ({
      id: v.id,
      version: v.version,
      status: v.status,
      statusLabel: KIT_STATUS_LABELS[v.status as KitStatus] || v.status,
      createdAt: v.createdAt,
    })),
  };
}

export async function listKitInvoiceIds(actor: CarrierInvoiceActor, kitIds: string[], tripIds: string[]) {
  const listed = await listCarrierInvoiceRows(actor, { tab: "all" });
  const wantedKits = new Set(kitIds);
  const wantedTrips = new Set(tripIds);
  const invoiceIds: string[] = [];
  const fileMeta: Array<{ id: string; orderNumber: string; kind: string; number: string }> = [];
  for (const row of listed.rows) {
    if (wantedKits.size && row.kitId && !wantedKits.has(row.kitId)) continue;
    if (wantedTrips.size && !wantedTrips.has(row.tripId)) continue;
    if (!wantedKits.size && !wantedTrips.size) continue;
    if (row.invoice) {
      invoiceIds.push(row.invoice.id);
      fileMeta.push({ id: row.invoice.id, orderNumber: row.orderNumber, kind: row.invoice.kind, number: row.invoice.number });
    }
    if (row.upd) {
      invoiceIds.push(row.upd.id);
      fileMeta.push({ id: row.upd.id, orderNumber: row.orderNumber, kind: "upd", number: row.upd.number });
    }
  }
  return { invoiceIds: [...new Set(invoiceIds)], fileMeta };
}

/** Используется PDF-роутом, чтобы не дублировать сборку печатной формы. */
export function applyRusinvestCustomer(
  payload: InvoiceDocumentPayload | null | undefined,
  rusinvestName: string
): InvoiceDocumentPayload | undefined {
  if (!payload) return payload || undefined;
  if (payload.customerName && payload.customerName !== rusinvestName) {
    return { ...payload, customerName: payload.customerName };
  }
  return payload;
}
