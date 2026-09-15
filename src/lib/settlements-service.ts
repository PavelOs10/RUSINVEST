import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { computeTripKit } from "@/lib/trip-document-kit";
import { formatOrderRoute } from "@/lib/order-options";
import { formatContainerNumber } from "@/lib/service-description";
import { TRIP_MONEY_SETTLEMENT_METHOD } from "@/lib/trip-money";
import { decimalToNumber, rublesToKopecks, kopecksToRubles } from "@/lib/utils";
import { resolveHistoryPeriod } from "@/lib/nominal-account";
import { notifyCompanyUsers, notifyDispatchers } from "@/lib/document-access";
import { recomputeFinancePaymentStatus } from "@/lib/services";
import { KIT_STATUS_LABELS } from "@/lib/carrier-invoice-options";
import {
  SETTLEMENT_STATUS_LABELS,
  OPERATION_TYPE_LABELS,
  SETTLEMENT_CATEGORY_LABELS,
  OPEN_DISCREPANCY_STATUSES,
  FAST_PAYOUT_FEE_METHOD,
  money,
  daysBetween,
  addDays,
  mapTripMoneyCategory,
  categoryHref,
  isRusinvestSettlementTrip,
  SettlementError,
  type SettlementStatus,
  type SettlementQuickFilter,
} from "@/lib/settlements";

export type SettlementActor = {
  id: string;
  fullName: string;
  role: string;
  companyId: string;
  canView: boolean;
  canManage: boolean;
  isPlatform: boolean;
};

export type OffsetLine = {
  category: string;
  label: string;
  amount: number;
  href: string | null;
  sourceLabel: string;
};

export type SettlementRow = {
  tripId: string;
  orderNumber: string;
  container: string;
  route: string;
  completedAt: string | null;
  plannedPayoutAt: string | null;
  plannedPayoutLabel: string;
  overdueDays: number | null;
  transport: number;
  idle: number;
  extras: number;
  accrued: number;
  offsets: number;
  offsetBreakdown: OffsetLine[];
  paid: number;
  remaining: number;
  status: SettlementStatus;
  statusLabel: string;
  fastPayoutEligible: boolean;
  unavailableReason: string | null;
  docs: { text: string; status: string; href: string; missing: string | null };
  invoiceLabel: string | null;
  updLabel: string | null;
  invoiceNumber: string | null;
  updNumber: string | null;
  invoiceStatus: string | null;
  updStatus: string | null;
  lastPaidAt: string | null;
  hasDiscrepancy: boolean;
  nextAction: { label: string; due: string | null; owner: string | null };
  tripHref: string;
  bankOpHref: string | null;
  attention: boolean;
};

export type SettlementOperation = {
  id: string;
  at: string;
  type: string;
  typeLabel: string;
  category: string;
  categoryLabel: string;
  tripId: string | null;
  orderNumber: string | null;
  description: string;
  amount: number;
  balanceAfter: number;
  href: string | null;
  bankOpHref: string | null;
};

export type PayoutQuoteLine = {
  label: string;
  amount: number;
  hint?: string;
};

export type PayoutQuote = {
  tripIds: string[];
  accrued: number;
  fee: number;
  feePercent: number;
  offsets: number;
  offsetLines: OffsetLine[];
  net: number;
  mode: string;
  lines: PayoutQuoteLine[];
};

type LoadedTrip = Prisma.TripGetPayload<{
  include: {
    order: true;
    financeRecord: { include: { payments: true } };
    payments: true;
    tripMoneyPayments: { include: { request: true } };
    documents: true;
    financialKitLinks: { include: { kit: { include: { invoices: true } } } };
    invoices: true;
    fuelRefuels: true;
  };
}>;

const TRIP_INCLUDE = {
  order: true,
  financeRecord: { include: { payments: true } },
  payments: true,
  tripMoneyPayments: { include: { request: true } },
  documents: true,
  financialKitLinks: { include: { kit: { include: { invoices: true } } } },
  invoices: true,
  fuelRefuels: true,
} satisfies Prisma.TripInclude;

function round2(n: unknown) {
  return money(n);
}

function isOffsetPayment(method: string) {
  return method === TRIP_MONEY_SETTLEMENT_METHOD || method === FAST_PAYOUT_FEE_METHOD || method === "offset";
}

function completedAtOf(trip: LoadedTrip) {
  return trip.actualArrivalAt || trip.financeRecord?.createdAt || trip.createdAt;
}

function activeKit(trip: LoadedTrip) {
  const links = [...trip.financialKitLinks].sort((a, b) => {
    const av = a.kit.archivedAt ? 1 : 0;
    const bv = b.kit.archivedAt ? 1 : 0;
    if (av !== bv) return av - bv;
    return b.kit.version - a.kit.version;
  });
  return links.find((l) => l.kit.status !== "cancelled")?.kit || null;
}

function docsInfo(trip: LoadedTrip) {
  const kit = computeTripKit({ order: trip.order, documents: trip.documents, completedAt: trip.actualArrivalAt });
  const href = `/carrier/documents?trip=${trip.id}`;
  const missing = kit.slots.find((s) => s.required && s.status !== "approved")?.label || null;
  return {
    text:
      kit.total === 0
        ? "Нет обязательных"
        : kit.kitStatus === "confirmed"
          ? `${kit.ready}/${kit.total} · подтверждены`
          : kit.kitStatus === "needs_correction"
            ? `${kit.ready}/${kit.total} · требуется ${missing || "исправление"}`
            : `${kit.ready}/${kit.total} · ${kit.kitStatusLabel.toLowerCase()}`,
    status: kit.kitStatus,
    href,
    missing,
    financeReady: kit.financeReady,
    kit,
  };
}

function financeDocLabels(trip: LoadedTrip) {
  const kit = activeKit(trip);
  const invoices = kit?.invoices?.length ? kit.invoices : trip.invoices;
  const invoice = invoices.find((i) => i.documentKind === "invoice") || invoices.find((i) => i.documentKind !== "upd") || null;
  const upd = invoices.find((i) => i.documentKind === "upd") || null;
  const kitLabel = kit ? KIT_STATUS_LABELS[kit.status as keyof typeof KIT_STATUS_LABELS] || kit.status : null;
  const docStatus = (doc: typeof invoice, fallback: string | null) => {
    if (!doc) return null;
    const edo = doc.edoStatus;
    if (edo === "signed" || kit?.status === "accepted") return "принят";
    if (edo === "rejected" || kit?.status === "needs_correction") return "требует исправления";
    if (kit?.status === "under_review" || edo === "delivered") return "на проверке";
    if (kit?.status === "sent" || edo === "sent") return "отправлен";
    return fallback ? fallback.toLowerCase() : "оформлен";
  };
  return {
    invoiceLabel: invoice ? `Счёт — ${docStatus(invoice, kitLabel)}` : null,
    updLabel: upd ? `УПД — ${docStatus(upd, kitLabel)}` : null,
    invoiceNumber: invoice?.invoiceNumber || null,
    updNumber: upd?.updNumber || upd?.invoiceNumber || null,
    invoiceStatus: invoice ? docStatus(invoice, kitLabel) : null,
    updStatus: upd ? docStatus(upd, kitLabel) : null,
    kit,
  };
}

function tripOffsets(trip: LoadedTrip) {
  const lines: Array<{
    category: string;
    amount: number;
    href: string | null;
    sourceLabel: string;
    at: Date;
    id: string;
    description: string;
  }> = [];

  for (const pay of trip.tripMoneyPayments) {
    if (pay.status !== "paid") continue;
    const category = mapTripMoneyCategory(pay.request.category);
    const amount = round2(pay.amount);
    if (amount <= 0) continue;
    lines.push({
      category,
      amount,
      href: `/carrier/financing/express?tripId=${trip.id}&requestId=${pay.requestId}`,
      sourceLabel: `${SETTLEMENT_CATEGORY_LABELS[category]} · ${pay.recipientName}`,
      at: pay.paidAt,
      id: `tm-${pay.id}`,
      description: `Зачёт ${SETTLEMENT_CATEGORY_LABELS[category]} · ${pay.purpose || pay.request.paymentPurpose}`,
    });
  }

  for (const fuel of trip.fuelRefuels) {
    if (!fuel.financedFromTrip || fuel.status === "cancelled") continue;
    if (fuel.tripMoneyPaymentId) continue;
    const amount = round2(fuel.totalAmount);
    if (amount <= 0) continue;
    lines.push({
      category: "gsm",
      amount,
      href: `/carrier/fleet/fuel?tripId=${trip.id}`,
      sourceLabel: `ГСМ · ${fuel.stationName || fuel.providerName || "заправка"}`,
      at: fuel.refueledAt,
      id: `fuel-${fuel.id}`,
      description: `Зачёт ГСМ · ${fuel.stationName || "заправка"}`,
    });
  }

  return lines;
}

function actualPaid(trip: LoadedTrip) {
  const payments = trip.financeRecord?.payments?.length ? trip.financeRecord.payments : trip.payments;
  return round2(
    payments.filter((p) => !isOffsetPayment(p.method)).reduce((sum, p) => sum + kopecksToRubles(p.amountKopecks), 0)
  );
}

function feeWithheld(trip: LoadedTrip) {
  const payments = trip.financeRecord?.payments?.length ? trip.financeRecord.payments : trip.payments;
  return round2(
    payments.filter((p) => p.method === FAST_PAYOUT_FEE_METHOD).reduce((sum, p) => sum + kopecksToRubles(p.amountKopecks), 0)
  );
}

function adjustmentSums(tripId: string, adjustments: Array<{ tripId: string | null; kind: string; category: string; amount: unknown; createdAt: Date; id: string; basis: string; sourceHref: string | null; sourceModule?: string | null }>) {
  const mine = adjustments.filter((a) => a.tripId === tripId);
  let extra = 0;
  let withhold = 0;
  const withholdLines: ReturnType<typeof tripOffsets> = [];
  for (const a of mine) {
    if (a.sourceModule === "settlement_payout") continue;
    const amount = round2(a.amount);
    if (amount > 0) extra += amount;
    else {
      withhold += Math.abs(amount);
      withholdLines.push({
        category: a.category,
        amount: Math.abs(amount),
        href: a.sourceHref,
        sourceLabel: a.basis,
        at: a.createdAt,
        id: `adj-${a.id}`,
        description: a.basis,
      });
    }
  }
  return { extra: round2(extra), withhold: round2(withhold), withholdLines, mine };
}

function unavailableReason(input: {
  docs: ReturnType<typeof docsInfo>;
  kit: ReturnType<typeof financeDocLabels>["kit"];
  blockUntilDocs: boolean;
  remaining: number;
}): string | null {
  if (input.remaining <= 0.009) return null;
  if (input.kit?.status === "needs_correction") {
    return input.kit.rejectionReason
      ? `УПД возвращён на исправление: ${input.kit.rejectionReason}`
      : "УПД возвращён на исправление";
  }
  if (input.docs.kit.kitStatus === "needs_correction") {
    return `Выплата будет доступна после исправления: ${input.docs.missing || "документы по рейсу"}`;
  }
  const ttn = input.docs.kit.slots.find((s) => s.type === "ttn");
  if (input.blockUntilDocs && ttn?.doc?.originalStatus && ttn.doc.originalStatus !== "original_received") {
    return "Выплата будет доступна после оригинала ТТН";
  }
  if (input.blockUntilDocs && !input.docs.financeReady) {
    if (input.docs.missing) return `Выплата будет доступна после: ${input.docs.missing}`;
    return "Выплата будет доступна после подтверждения документов по рейсу";
  }
  return null;
}

function resolveStatus(input: {
  remaining: number;
  paid: number;
  offsets: number;
  docsReady: boolean;
  blockUntilDocs: boolean;
  paying: boolean;
  review: boolean;
  overdue: boolean;
  waitingForPayoutDate: boolean;
}): SettlementStatus {
  if (input.review) return "review";
  if (input.paying) return "paying";
  if (input.remaining <= 0.009) {
    if (input.paid <= 0.009 && input.offsets > 0.009) return "offset";
    return "paid";
  }
  if (input.paid > 0.009) return "partial";
  if (input.overdue) return "overdue";
  if (input.blockUntilDocs && !input.docsReady) return "awaiting_docs";
  if (input.waitingForPayoutDate) return "accrued";
  if (input.docsReady || !input.blockUntilDocs) return "available";
  return "accrued";
}

function plannedPayout(trip: LoadedTrip, delayDays: number, completedAt: Date) {
  if (trip.financeRecord?.plannedPayoutAt) return trip.financeRecord.plannedPayoutAt;
  if (trip.financeRecord?.clientDueDate) return trip.financeRecord.clientDueDate;
  return addDays(completedAt, delayDays);
}

function moscowPeriod(period: string | null | undefined, from?: string | null, to?: string | null) {
  if (!period || period === "all") return { from: null as Date | null, to: null as Date | null };
  if (period === "week") return resolveHistoryPeriod("7d", from, to);
  if (period === "month") return resolveHistoryPeriod("month", from, to);
  if (period === "today") return resolveHistoryPeriod("today", from, to);
  if (period === "custom") return resolveHistoryPeriod("custom", from, to);
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const pad = (n: number) => String(n).padStart(2, "0");
  if (period === "quarter") {
    const qStart = Math.floor((month - 1) / 3) * 3 + 1;
    const qEndMonth = qStart + 2;
    const lastDay = new Date(Date.UTC(year, qEndMonth, 0)).getUTCDate();
    return {
      from: new Date(`${year}-${pad(qStart)}-01T00:00:00.000+03:00`),
      to: new Date(`${year}-${pad(qEndMonth)}-${pad(lastDay)}T23:59:59.999+03:00`),
    };
  }
  if (period === "year") {
    return {
      from: new Date(`${year}-01-01T00:00:00.000+03:00`),
      to: new Date(`${year}-12-31T23:59:59.999+03:00`),
    };
  }
  return { from: null, to: null };
}

async function loadBundle(companyId: string) {
  const [company, trips, adjustments, discrepancies, payouts, financing] = await Promise.all([
    prisma.company.findUnique({
      where: { id: companyId },
      select: {
        id: true,
        companyName: true,
        blockPaymentUntilDocsConfirmed: true,
        fastPayoutMode: true,
        fastPayoutFeePercent: true,
        standardPayoutDelayDays: true,
      },
    }),
    prisma.trip.findMany({
      where: {
        carrierCompanyId: companyId,
        status: { in: ["unloaded", "returned", "awaiting_documents", "completed"] },
      },
      include: TRIP_INCLUDE,
      orderBy: { createdAt: "desc" },
    }),
    prisma.settlementAdjustment.findMany({ where: { companyId }, orderBy: { createdAt: "asc" } }),
    prisma.settlementDiscrepancy.findMany({
      where: { companyId },
      include: {
        events: { orderBy: { createdAt: "asc" }, include: { actor: { select: { fullName: true } } } },
        assignedTo: { select: { id: true, fullName: true } },
        createdBy: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.settlementPayoutRequest.findMany({
      where: { companyId },
      include: { items: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.financingApplication.findMany({
      where: { companyId, kind: { in: ["working_capital", "credit_line"] } },
    }),
  ]);
  if (!company) throw new SettlementError("Компания не найдена", 404);
  return { company, trips: trips as LoadedTrip[], adjustments, discrepancies, payouts, financing };
}

function buildRow(
  trip: LoadedTrip,
  company: Awaited<ReturnType<typeof loadBundle>>["company"],
  adjustments: Awaited<ReturnType<typeof loadBundle>>["adjustments"],
  discrepancies: Awaited<ReturnType<typeof loadBundle>>["discrepancies"],
  payouts: Awaited<ReturnType<typeof loadBundle>>["payouts"]
): SettlementRow | null {
  if (!isRusinvestSettlementTrip(trip.order)) return null;
  const transport = round2(trip.financeRecord?.revenueAmount ?? trip.revenue ?? trip.order.ratePrice);
  const idle = round2(trip.financeRecord?.idleAccrual);
  const extrasBase = round2(trip.financeRecord?.extraServiceAccrual);
  const adj = adjustmentSums(trip.id, adjustments);
  const extras = round2(extrasBase + adj.extra);
  const accrued = round2(transport + idle + extras);
  const offsetLinesRaw = [...tripOffsets(trip), ...adj.withholdLines];
  const feeAlready = feeWithheld(trip);
  const offsetAmount = round2(offsetLinesRaw.reduce((s, l) => s + l.amount, 0) + feeAlready);
  const paid = actualPaid(trip);
  let remaining = round2(accrued - paid - offsetAmount);
  if (remaining < 0) remaining = 0;

  const docs = docsInfo(trip);
  const fin = financeDocLabels(trip);
  const openDispute = discrepancies.find((d) => d.tripId === trip.id && OPEN_DISCREPANCY_STATUSES.has(d.status));
  const paying = payouts.some(
    (p) => (p.status === "requested" || p.status === "processing") && p.items.some((i) => i.tripId === trip.id)
  );
  const completedAt = completedAtOf(trip);
  const planned = plannedPayout(trip, company.standardPayoutDelayDays, completedAt);
  const overdueDays = remaining > 0.009 && planned.getTime() < Date.now() ? daysBetween(planned) : null;
  const reason = unavailableReason({
    docs,
    kit: fin.kit,
    blockUntilDocs: company.blockPaymentUntilDocsConfirmed,
    remaining,
  });
  const docsReady = docs.financeReady && fin.kit?.status !== "needs_correction";
  const status = resolveStatus({
    remaining,
    paid,
    offsets: offsetAmount,
    docsReady,
    blockUntilDocs: company.blockPaymentUntilDocsConfirmed,
    paying,
    review: Boolean(openDispute),
    overdue: overdueDays != null && overdueDays > 0,
    waitingForPayoutDate: planned.getTime() > Date.now(),
  });
  const eligible =
    remaining > 0.009 &&
    !openDispute &&
    !paying &&
    status !== "awaiting_docs" &&
    status !== "review" &&
    !reason;

  const grouped = new Map<string, OffsetLine>();
  for (const line of offsetLinesRaw) {
    const prev = grouped.get(line.category) || {
      category: line.category,
      label: SETTLEMENT_CATEGORY_LABELS[line.category] || line.category,
      amount: 0,
      href: line.href || categoryHref(line.category, trip.id),
      sourceLabel: line.sourceLabel,
    };
    prev.amount = round2(prev.amount + line.amount);
    grouped.set(line.category, prev);
  }
  if (feeAlready > 0) {
    grouped.set("fast_payout_fee", {
      category: "fast_payout_fee",
      label: SETTLEMENT_CATEGORY_LABELS.fast_payout_fee,
      amount: feeAlready,
      href: null,
      sourceLabel: "Услуга быстрой выплаты",
    });
  }

  const lastPayment = (trip.financeRecord?.payments || trip.payments)
    .filter((p) => !isOffsetPayment(p.method))
    .sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime())[0];

  let nextLabel = "Проверить взаиморасчёт";
  let nextDue: string | null = planned.toISOString();
  if (eligible) {
    nextLabel = "Получить деньги сейчас";
    nextDue = null;
  } else if (status === "awaiting_docs") {
    nextLabel = docs.missing ? `Загрузить ${docs.missing}` : "Загрузить документы по рейсу";
    nextDue = null;
  } else if (reason) {
    nextLabel = reason;
  } else if (status === "paying") {
    nextLabel = "На выплате";
  } else if (status === "review") {
    nextLabel = "РУСИНВЕСТ проверяет расхождение";
  } else if (status === "paid" || status === "offset") {
    nextLabel = "Расчёт закрыт";
    nextDue = null;
  } else if (status === "partial") {
    nextLabel = "Получить остаток";
  } else if (status === "available" || status === "overdue") {
    nextLabel = planned.getTime() <= Date.now() ? "Ожидается выплата" : "Ожидаемая выплата";
  } else if (status === "accrued") {
    nextLabel = "Ожидаемая выплата";
  }

  return {
    tripId: trip.id,
    orderNumber: trip.order.orderNumber,
    container: formatContainerNumber(trip.order.containerNumbers) || "—",
    route: formatOrderRoute(trip.order),
    completedAt: completedAt.toISOString(),
    plannedPayoutAt: planned.toISOString(),
    plannedPayoutLabel: remaining <= 0.009 ? "Закрыто" : planned.getTime() <= Date.now() ? "Доступно сейчас" : planned.toISOString(),
    overdueDays,
    transport,
    idle,
    extras,
    accrued,
    offsets: offsetAmount,
    offsetBreakdown: [...grouped.values()],
    paid,
    remaining,
    status,
    statusLabel: SETTLEMENT_STATUS_LABELS[status],
    fastPayoutEligible: eligible,
    unavailableReason: reason,
    docs: { text: docs.text, status: docs.status, href: docs.href, missing: docs.missing },
    invoiceLabel: fin.invoiceLabel,
    updLabel: fin.updLabel,
    invoiceNumber: fin.invoiceNumber,
    updNumber: fin.updNumber,
    invoiceStatus: fin.invoiceStatus,
    updStatus: fin.updStatus,
    lastPaidAt: lastPayment?.paidAt.toISOString() || null,
    hasDiscrepancy: Boolean(discrepancies.find((d) => d.tripId === trip.id)),
    nextAction: {
      label: nextLabel,
      due: remaining > 0.009 && nextDue ? nextDue : null,
      owner: openDispute?.assignedTo?.fullName || null,
    },
    tripHref: `/carrier/trips/${trip.id}`,
    bankOpHref: lastPayment ? `/carrier/bank?source=payment&sourceId=${lastPayment.id}` : null,
    attention: Boolean(openDispute || overdueDays || status === "awaiting_docs" || fin.kit?.status === "needs_correction"),
  };
}

function buildOperations(
  trips: LoadedTrip[],
  rows: SettlementRow[],
  adjustments: Awaited<ReturnType<typeof loadBundle>>["adjustments"],
  financing: Awaited<ReturnType<typeof loadBundle>>["financing"]
) {
  const rowByTrip = new Map(rows.map((r) => [r.tripId, r]));
  const raw: Omit<SettlementOperation, "balanceAfter">[] = [];

  for (const trip of trips) {
    const row = rowByTrip.get(trip.id);
    if (!row) continue;
    const completedAt = completedAtOf(trip);
    if (row.transport) {
      raw.push({
        id: `acc-${trip.id}`,
        at: completedAt.toISOString(),
        type: "accrual",
        typeLabel: OPERATION_TYPE_LABELS.accrual,
        category: "transport",
        categoryLabel: SETTLEMENT_CATEGORY_LABELS.transport,
        tripId: trip.id,
        orderNumber: row.orderNumber,
        description: `Начисление за перевозку ${row.orderNumber}`,
        amount: row.transport,
        href: `/carrier/trips/${trip.id}`,
        bankOpHref: null,
      });
    }
    if (row.idle) {
      raw.push({
        id: `idle-${trip.id}`,
        at: completedAt.toISOString(),
        type: "accrual",
        typeLabel: OPERATION_TYPE_LABELS.accrual,
        category: "idle",
        categoryLabel: SETTLEMENT_CATEGORY_LABELS.idle,
        tripId: trip.id,
        orderNumber: row.orderNumber,
        description: `Простой по рейсу ${row.orderNumber}`,
        amount: row.idle,
        href: `/carrier/trips/${trip.id}`,
        bankOpHref: null,
      });
    }
    const extrasAccrual = round2(trip.financeRecord?.extraServiceAccrual);
    if (extrasAccrual) {
      raw.push({
        id: `extra-${trip.id}`,
        at: completedAt.toISOString(),
        type: "extra",
        typeLabel: OPERATION_TYPE_LABELS.extra,
        category: "extra",
        categoryLabel: SETTLEMENT_CATEGORY_LABELS.extra,
        tripId: trip.id,
        orderNumber: row.orderNumber,
        description: `Дополнительные услуги ${row.orderNumber}`,
        amount: extrasAccrual,
        href: `/carrier/trips/${trip.id}`,
        bankOpHref: null,
      });
    }
    for (const line of tripOffsets(trip)) {
      raw.push({
        id: line.id,
        at: line.at.toISOString(),
        type: "offset",
        typeLabel: OPERATION_TYPE_LABELS.offset,
        category: line.category,
        categoryLabel: SETTLEMENT_CATEGORY_LABELS[line.category] || line.category,
        tripId: trip.id,
        orderNumber: row.orderNumber,
        description: line.description,
        amount: -line.amount,
        href: line.href,
        bankOpHref: null,
      });
    }
    const payments = trip.financeRecord?.payments?.length ? trip.financeRecord.payments : trip.payments;
    for (const p of payments) {
      if (isOffsetPayment(p.method) && p.method !== FAST_PAYOUT_FEE_METHOD) continue;
      const amount = kopecksToRubles(p.amountKopecks);
      const isFee = p.method === FAST_PAYOUT_FEE_METHOD;
      raw.push({
        id: `pay-${p.id}`,
        at: p.paidAt.toISOString(),
        type: isFee ? "withholding" : "payment",
        typeLabel: isFee ? OPERATION_TYPE_LABELS.withholding : OPERATION_TYPE_LABELS.payment,
        category: isFee ? "fast_payout_fee" : "other",
        categoryLabel: isFee ? SETTLEMENT_CATEGORY_LABELS.fast_payout_fee : "Выплата",
        tripId: trip.id,
        orderNumber: row.orderNumber,
        description: p.comment || (isFee ? "Услуга быстрой выплаты" : `Выплата по рейсу ${row.orderNumber}`),
        amount: isFee ? -amount : -amount,
        href: `/carrier/trips/${trip.id}`,
        bankOpHref: isFee ? null : `/carrier/bank?source=payment&sourceId=${p.id}`,
      });
    }
  }

  for (const a of adjustments) {
    if (a.sourceModule === "financing" || a.sourceModule === "settlement_payout") continue;
    const row = a.tripId ? rowByTrip.get(a.tripId) : null;
    const amount = round2(a.amount);
    raw.push({
      id: `adj-${a.id}`,
      at: a.createdAt.toISOString(),
      type: a.kind === "extra" ? "extra" : a.kind === "refund" ? "refund" : a.kind === "withholding" ? "withholding" : "adjustment",
      typeLabel: OPERATION_TYPE_LABELS[a.kind] || OPERATION_TYPE_LABELS.adjustment,
      category: a.category,
      categoryLabel: SETTLEMENT_CATEGORY_LABELS[a.category] || a.category,
      tripId: a.tripId,
      orderNumber: row?.orderNumber || null,
      description: a.basis,
      amount,
      href: a.sourceHref,
      bankOpHref: null,
    });
  }

  for (const app of financing) {
    const amount = round2(app.amount);
    if (!amount) continue;
    const payload = app.payloadJson as { stage?: string } | null;
    const disbursed =
      app.status === "completed" || payload?.stage === "funds_disbursed" || payload?.stage === "contract_signed";
    if (!disbursed) continue;
    const repaid = adjustments
      .filter((a) => a.sourceModule === "financing" && a.sourceId === app.id)
      .reduce((s, a) => s + Math.abs(round2(a.amount)), 0);
    raw.push({
      id: `fin-${app.id}`,
      at: app.updatedAt.toISOString(),
      type: "financing",
      typeLabel: OPERATION_TYPE_LABELS.financing,
      category: "other",
      categoryLabel: "Оборотные средства",
      tripId: null,
      orderNumber: null,
      description: `Финансирование ${round2(amount).toLocaleString("ru-RU")} ₽ · погашено ${round2(repaid).toLocaleString("ru-RU")} ₽ · остаток ${round2(Math.max(0, amount - repaid)).toLocaleString("ru-RU")} ₽`,
      amount: -amount,
      href: "/carrier/financing/business",
      bankOpHref: `/carrier/bank?source=financing&sourceId=${app.id}`,
    });
  }

  raw.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  let balance = 0;
  return raw.map((op) => {
    balance = round2(balance + op.amount);
    return { ...op, balanceAfter: balance };
  });
}

function wcOutstanding(financing: Awaited<ReturnType<typeof loadBundle>>["financing"], adjustments: Awaited<ReturnType<typeof loadBundle>>["adjustments"]) {
  let disbursed = 0;
  let repaid = 0;
  for (const app of financing) {
    const amount = round2(app.amount);
    if (!amount) continue;
    const payload = app.payloadJson as { stage?: string } | null;
    const ok =
      app.status === "completed" || payload?.stage === "funds_disbursed" || payload?.stage === "contract_signed";
    if (!ok) continue;
    disbursed += amount;
    repaid += adjustments
      .filter((a) => a.sourceModule === "financing" && a.sourceId === app.id)
      .reduce((s, a) => s + Math.abs(round2(a.amount)), 0);
  }
  return { disbursed: round2(disbursed), repaid: round2(repaid), leftover: round2(Math.max(0, disbursed - repaid)) };
}

function csvValues(value?: string) {
  return (value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function yn(value?: string) {
  if (value === "yes" || value === "true") return true;
  if (value === "no" || value === "false") return false;
  return null;
}

function inDayRange(iso: string | null | undefined, from?: string, to?: string) {
  if (!from && !to) return true;
  if (!iso) return false;
  const t = new Date(iso).getTime();
  if (from) {
    const start = new Date(from);
    start.setHours(0, 0, 0, 0);
    if (t < start.getTime()) return false;
  }
  if (to) {
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    if (t > end.getTime()) return false;
  }
  return true;
}

function matchesSearch(row: SettlementRow, q: string) {
  if (!q) return true;
  const normalize = (s: string) => s.toLowerCase().replace(/[\s\u00a0₽руб.]/gi, "");
  const needle = normalize(q);
  const hay = [
    row.orderNumber,
    row.container,
    row.route,
    row.statusLabel,
    String(row.accrued),
    String(Math.round(row.accrued)),
    String(row.remaining),
    String(Math.round(row.remaining)),
    String(row.paid),
    row.invoiceNumber,
    row.updNumber,
  ]
    .filter(Boolean)
    .map((v) => normalize(String(v)))
    .join(" ");
  return hay.includes(needle);
}

export type SettlementListQuery = {
  q?: string;
  period?: string;
  periodFrom?: string;
  periodTo?: string;
  filter?: string;
  tripId?: string;
  status?: string;
  container?: string;
  route?: string;
  hasInvoice?: string;
  hasUpd?: string;
  amountFrom?: string;
  amountTo?: string;
  completedFrom?: string;
  completedTo?: string;
  paidFrom?: string;
  paidTo?: string;
  hasFinancing?: string;
  offsetType?: string;
  overdue?: string;
  fastPayout?: string;
  attention?: string;
  discrepancy?: string;
  docsStatus?: string;
  invoiceStatus?: string;
  updStatus?: string;
};

function matchesExtra(row: SettlementRow, query: SettlementListQuery) {
  if (query.status && row.status !== query.status) return false;
  const containers = csvValues(query.container);
  if (containers.length && !containers.some((c) => row.container.toLowerCase().includes(c.toLowerCase()))) return false;
  const routes = csvValues(query.route);
  if (routes.length && !routes.some((r) => row.route.toLowerCase().includes(r.toLowerCase()))) return false;
  const hasInv = yn(query.hasInvoice);
  if (hasInv === true && !row.invoiceNumber) return false;
  if (hasInv === false && row.invoiceNumber) return false;
  const hasUpd = yn(query.hasUpd);
  if (hasUpd === true && !row.updNumber) return false;
  if (hasUpd === false && row.updNumber) return false;
  if (query.amountFrom && Number.isFinite(Number(query.amountFrom)) && row.accrued < Number(query.amountFrom)) return false;
  if (query.amountTo && Number.isFinite(Number(query.amountTo)) && row.accrued > Number(query.amountTo)) return false;
  if ((query.completedFrom || query.completedTo) && !inDayRange(row.completedAt, query.completedFrom, query.completedTo)) return false;
  if ((query.paidFrom || query.paidTo) && !inDayRange(row.lastPaidAt, query.paidFrom, query.paidTo)) return false;
  const fin = yn(query.hasFinancing);
  if (fin === true && row.offsets <= 0.009) return false;
  if (fin === false && row.offsets > 0.009) return false;
  const types = csvValues(query.offsetType);
  if (types.length && !types.some((t) => row.offsetBreakdown.some((o) => o.category === t))) return false;
  const od = yn(query.overdue);
  if (od === true && !(row.overdueDays && row.overdueDays > 0)) return false;
  if (od === false && row.overdueDays && row.overdueDays > 0) return false;
  const fp = yn(query.fastPayout);
  if (fp === true && !row.fastPayoutEligible) return false;
  if (fp === false && row.fastPayoutEligible) return false;
  const att = yn(query.attention);
  if (att === true && !row.attention) return false;
  if (att === false && row.attention) return false;
  const disc = yn(query.discrepancy);
  if (disc === true && !row.hasDiscrepancy) return false;
  if (disc === false && row.hasDiscrepancy) return false;
  if (query.docsStatus && row.docs.status !== query.docsStatus) return false;
  if (query.invoiceStatus && row.invoiceStatus !== query.invoiceStatus) return false;
  if (query.updStatus && row.updStatus !== query.updStatus) return false;
  return true;
}

function matchesQuick(row: SettlementRow, filter: SettlementQuickFilter) {
  if (filter === "all") return true;
  if (filter === "available") return row.status === "available" || row.status === "overdue";
  if (filter === "paying") return row.status === "paying";
  if (filter === "partial") return row.status === "partial";
  if (filter === "paid") return row.status === "paid";
  if (filter === "offsets") return row.offsets > 0.009 || row.status === "offset";
  if (filter === "attention") return row.attention;
  return true;
}

function uniqueLimited(values: Array<string | null | undefined>, limit = 8) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const s = (v || "").trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}

export function settlementQueryFromParams(sp: { get(name: string): string | null }): SettlementListQuery {
  const pick = (name: string) => sp.get(name) || undefined;
  return {
    q: pick("q"),
    period: pick("period") || "month",
    periodFrom: pick("periodFrom"),
    periodTo: pick("periodTo"),
    filter: pick("filter") || "all",
    tripId: pick("tripId"),
    status: pick("status"),
    container: pick("container"),
    route: pick("route"),
    hasInvoice: pick("hasInvoice"),
    hasUpd: pick("hasUpd"),
    amountFrom: pick("amountFrom"),
    amountTo: pick("amountTo"),
    completedFrom: pick("completedFrom"),
    completedTo: pick("completedTo"),
    paidFrom: pick("paidFrom"),
    paidTo: pick("paidTo"),
    hasFinancing: pick("hasFinancing"),
    offsetType: pick("offsetType"),
    overdue: pick("overdue"),
    fastPayout: pick("fastPayout"),
    attention: pick("attention"),
    discrepancy: pick("discrepancy"),
    docsStatus: pick("docsStatus"),
    invoiceStatus: pick("invoiceStatus"),
    updStatus: pick("updStatus"),
  };
}

export async function listSettlements(actor: SettlementActor, query: SettlementListQuery) {
  const companyId = actor.isPlatform && query.tripId
    ? (await prisma.trip.findUnique({ where: { id: query.tripId }, select: { carrierCompanyId: true } }))?.carrierCompanyId
    : actor.companyId;
  if (!companyId) throw new SettlementError("Компания не найдена", 404);
  if (!actor.isPlatform && companyId !== actor.companyId) throw new SettlementError("Нет доступа", 403);

  const bundle = await loadBundle(companyId);
  const allRows = bundle.trips
    .map((t) => buildRow(t, bundle.company, bundle.adjustments, bundle.discrepancies, bundle.payouts))
    .filter((r): r is SettlementRow => Boolean(r));

  const range = moscowPeriod(query.period, query.periodFrom, query.periodTo);
  const now = Date.now();
  const isCurrentPeriod = !range.to || range.to.getTime() >= now;
  const extraQuery = query;
  const scopedNow = allRows.filter((r) => matchesExtra(r, extraQuery));
  const inPeriod = scopedNow.filter((r) => {
    if (!range.from && !range.to) return true;
    const at = r.completedAt ? new Date(r.completedAt).getTime() : 0;
    if (range.from && at < range.from.getTime()) return false;
    if (range.to && at > range.to.getTime()) return false;
    return true;
  });

  const q = (query.q || "").trim();
  const filter = (query.filter || "all") as SettlementQuickFilter;
  const searched = inPeriod.filter((r) => matchesSearch(r, q));
  const rows = searched.filter((r) => matchesQuick(r, filter));
  const nowMatching = scopedNow.filter((r) => matchesSearch(r, q));

  const operations = buildOperations(bundle.trips, allRows, bundle.adjustments, bundle.financing);
  const opsBefore = range.from ? operations.filter((op) => new Date(op.at).getTime() < range.from!.getTime()) : [];
  const opsInPeriod = operations.filter((op) => {
    if (!range.from && !range.to) return true;
    const at = new Date(op.at).getTime();
    if (range.from && at < range.from.getTime()) return false;
    if (range.to && at > range.to.getTime()) return false;
    return true;
  });
  const openingBalance = opsBefore.length ? opsBefore[opsBefore.length - 1].balanceAfter : 0;
  const sumType = (types: string[]) =>
    round2(opsInPeriod.filter((op) => types.includes(op.type)).reduce((s, op) => s + op.amount, 0));
  const accruedFlow = sumType(["accrual", "extra"]);
  const paidFlow = round2(-sumType(["payment"]));
  const offsetFlow = round2(-sumType(["offset", "withholding"]));
  const financingFlow = round2(-sumType(["financing"]));
  const adjustmentFlow = sumType(["adjustment", "refund"]);
  const closingFromOps = opsInPeriod.length
    ? opsInPeriod[opsInPeriod.length - 1].balanceAfter
    : openingBalance;
  const lastOpsBalance = operations.length ? operations[operations.length - 1].balanceAfter : 0;

  const wc = wcOutstanding(bundle.financing, bundle.adjustments);
  const accrued = round2(searched.reduce((s, r) => s + r.accrued, 0));
  const paid = round2(searched.reduce((s, r) => s + r.paid, 0));
  const gsm = round2(searched.reduce((s, r) => s + (r.offsetBreakdown.find((o) => o.category === "gsm")?.amount || 0), 0));
  const platon = round2(searched.reduce((s, r) => s + (r.offsetBreakdown.find((o) => o.category === "platon")?.amount || 0), 0));
  const avtodor = round2(searched.reduce((s, r) => s + (r.offsetBreakdown.find((o) => o.category === "avtodor")?.amount || 0), 0));
  const tripOffsetsTotal = round2(searched.reduce((s, r) => s + r.offsets, 0));
  const otherOffsets = round2(Math.max(0, tripOffsetsTotal - gsm - platon - avtodor));
  const offsets = tripOffsetsTotal;
  const liveRemaining = round2(nowMatching.reduce((s, r) => s + r.remaining, 0));
  const liveBalance = round2(liveRemaining - wc.leftover);
  const balance = isCurrentPeriod ? liveBalance : closingFromOps;
  const available = round2(
    nowMatching
      .filter((r) => r.status === "available" || r.status === "overdue" || r.status === "partial")
      .reduce((s, r) => s + r.remaining, 0)
  );
  const availableToday = round2(nowMatching.filter((r) => r.fastPayoutEligible).reduce((s, r) => s + r.remaining, 0));

  const formulaOpening = isCurrentPeriod ? round2(liveBalance - accrued + paid + offsets) : openingBalance;
  const formulaClosing = isCurrentPeriod ? liveBalance : closingFromOps;

  const counts: Record<string, number> = {
    all: searched.length,
    available: searched.filter((r) => r.status === "available" || r.status === "overdue").length,
    paying: searched.filter((r) => r.status === "paying").length,
    partial: searched.filter((r) => r.status === "partial").length,
    paid: searched.filter((r) => r.status === "paid").length,
    offsets: searched.filter((r) => r.offsets > 0.009 || r.status === "offset").length,
    attention: searched.filter((r) => r.attention).length,
  };

  const needle = q.toLowerCase();
  const suggestPool = inPeriod.filter((r) => {
    if (!needle) return false;
    return matchesSearch(r, q);
  });

  return {
    company: {
      name: bundle.company.companyName,
      fastPayoutMode: bundle.company.fastPayoutMode,
      fastPayoutFeePercent: decimalToNumber(bundle.company.fastPayoutFeePercent),
    },
    summary: {
      accrued,
      available,
      availableToday,
      paid,
      offsets,
      gsm,
      platon,
      avtodor,
      otherOffsets,
      balance,
      openingBalance: formulaOpening,
      closingBalance: formulaClosing,
      adjustments: adjustmentFlow,
      financingIssued: financingFlow,
      accruedFlow,
      paidFlow,
      offsetFlow,
      wc,
      isCurrentPeriod,
      balanceAsOf: (isCurrentPeriod ? new Date() : range.to || new Date()).toISOString(),
      updatedAt: new Date().toISOString(),
    },
    attentionCounts: {
      overdue: nowMatching.filter((r) => (r.overdueDays || 0) > 0).length,
      awaitingDocs: nowMatching.filter((r) => r.status === "awaiting_docs").length,
      discrepancy: nowMatching.filter((r) => r.hasDiscrepancy).length,
      payoutError: 0,
    },
    counts,
    facets: {
      containers: uniqueLimited(
        inPeriod.map((r) => (r.container === "—" ? "" : r.container)),
        40
      ),
      routes: uniqueLimited(inPeriod.map((r) => r.route), 40),
    },
    suggestions: {
      trips: uniqueLimited(suggestPool.map((r) => r.orderNumber)).map((orderNumber) => {
        const row = suggestPool.find((r) => r.orderNumber === orderNumber)!;
        return { tripId: row.tripId, orderNumber, route: row.route };
      }),
      containers: uniqueLimited(suggestPool.map((r) => (r.container === "—" ? "" : r.container))),
      routes: uniqueLimited(suggestPool.map((r) => r.route)),
      invoices: uniqueLimited(suggestPool.map((r) => r.invoiceNumber)),
      upd: uniqueLimited(suggestPool.map((r) => r.updNumber)),
    },
    rows,
    operations: opsInPeriod,
    ledgerBalance: lastOpsBalance,
    financingGroups: bundle.financing
      .map((app) => {
        const amount = round2(app.amount);
        const payload = app.payloadJson as { stage?: string } | null;
        const disbursed =
          app.status === "completed" || payload?.stage === "funds_disbursed" || payload?.stage === "contract_signed";
        if (!disbursed || !amount) return null;
        const repayLines = bundle.adjustments.filter((a) => a.sourceModule === "financing" && a.sourceId === app.id);
        const repaid = round2(repayLines.reduce((s, a) => s + Math.abs(round2(a.amount)), 0));
        return {
          id: app.id,
          title: "Оборотные средства",
          received: amount,
          repaid,
          leftover: round2(Math.max(0, amount - repaid)),
          href: "/carrier/financing/business",
          trips: repayLines.map((a) => ({
            tripId: a.tripId,
            orderNumber: bundle.trips.find((t) => t.id === a.tripId)?.order.orderNumber || null,
            amount: Math.abs(round2(a.amount)),
          })),
        };
      })
      .filter(Boolean),
  };
}

export async function getSettlementDetail(actor: SettlementActor, tripId: string) {
  const trip = await prisma.trip.findUnique({ where: { id: tripId }, include: TRIP_INCLUDE });
  if (!trip) throw new SettlementError("Рейс не найден", 404);
  if (!actor.isPlatform && trip.carrierCompanyId !== actor.companyId) throw new SettlementError("Нет доступа", 403);
  if (!trip.carrierCompanyId) throw new SettlementError("Рейс без перевозчика", 400);
  const loaded = await loadBundle(trip.carrierCompanyId);
  const row = buildRow(trip as LoadedTrip, loaded.company, loaded.adjustments, loaded.discrepancies, loaded.payouts);
  if (!row) throw new SettlementError("Рейс не участвует во взаиморасчётах с РУСИНВЕСТ", 400);
  const operations = buildOperations([trip as LoadedTrip], [row], loaded.adjustments, loaded.financing);
  const quote = quotePayout(loaded, [tripId]);
  const payments = (trip.financeRecord?.payments || trip.payments)
    .filter((p) => !isOffsetPayment(p.method))
    .sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime())
    .map((p) => ({
      id: p.id,
      at: p.paidAt.toISOString(),
      amount: kopecksToRubles(p.amountKopecks),
      documentNumber: p.documentNumber,
      comment: p.comment,
      method: p.method,
      bankOpHref: p.method === FAST_PAYOUT_FEE_METHOD ? null : `/carrier/bank?source=payment&sourceId=${p.id}`,
    }));
  const discrepancy = loaded.discrepancies.find((d) => d.tripId === tripId) || null;
  return {
    row,
    quote,
    payments,
    operations,
    discrepancy: discrepancy
      ? {
          id: discrepancy.id,
          status: discrepancy.status,
          amount: round2(discrepancy.amount),
          description: discrepancy.description,
          fileName: discrepancy.fileName,
          assignedTo: discrepancy.assignedTo?.fullName || null,
          events: discrepancy.events.map((e) => ({
            id: e.id,
            action: e.action,
            comment: e.comment,
            actor: e.actor.fullName,
            at: e.createdAt.toISOString(),
          })),
        }
      : null,
  };
}

function quotePayout(bundle: Awaited<ReturnType<typeof loadBundle>>, tripIds: string[]): PayoutQuote {
  const feePercent = decimalToNumber(bundle.company.fastPayoutFeePercent);
  const rows = tripIds
    .map((id) => {
      const trip = bundle.trips.find((t) => t.id === id);
      if (!trip) return null;
      return buildRow(trip, bundle.company, bundle.adjustments, bundle.discrepancies, bundle.payouts);
    })
    .filter((r): r is SettlementRow => Boolean(r));

  const eligible = rows.filter((r) => r.fastPayoutEligible);
  const accrued = round2(eligible.reduce((s, r) => s + r.accrued, 0));
  const offsets = round2(eligible.reduce((s, r) => s + r.offsets, 0));
  const remaining = round2(eligible.reduce((s, r) => s + r.remaining, 0));
  const fee = round2(Math.min(remaining, (accrued * feePercent) / 100));
  const net = round2(Math.max(0, remaining - fee));
  const offsetMap = new Map<string, OffsetLine>();
  for (const r of eligible) {
    for (const line of r.offsetBreakdown) {
      const prev = offsetMap.get(line.category) || { ...line, amount: 0 };
      prev.amount = round2(prev.amount + line.amount);
      offsetMap.set(line.category, prev);
    }
  }
  return {
    tripIds: eligible.map((r) => r.tripId),
    accrued,
    fee,
    feePercent,
    offsets,
    offsetLines: [...offsetMap.values()],
    net,
    mode: bundle.company.fastPayoutMode,
    lines: [
      { label: "Стоимость перевозки", amount: accrued },
      ...[...offsetMap.values()].map((l) => ({ label: l.label, amount: -l.amount })),
      { label: `Услуга быстрой выплаты (${feePercent}%)`, amount: -fee },
      { label: "Вы получите сегодня", amount: net },
    ],
  };
}

export async function previewPayout(actor: SettlementActor, tripIds: string[]) {
  if (!tripIds.length) throw new SettlementError("Выберите рейсы для выплаты");
  const trip = await prisma.trip.findUnique({ where: { id: tripIds[0] }, select: { carrierCompanyId: true } });
  const companyId = actor.isPlatform ? trip?.carrierCompanyId : actor.companyId;
  if (!companyId) throw new SettlementError("Компания не найдена", 404);
  const bundle = await loadBundle(companyId);
  const quote = quotePayout(bundle, tripIds);
  if (!quote.tripIds.length) throw new SettlementError("Нет рейсов, доступных к быстрой выплате");
  return quote;
}

export async function executePayout(actor: SettlementActor, tripIds: string[], mode?: string) {
  if (!actor.canManage && !actor.isPlatform) throw new SettlementError("Недостаточно прав", 403);
  const quote = await previewPayout(actor, tripIds);
  if (quote.net <= 0) throw new SettlementError("К выплате нет суммы после зачётов и комиссии");
  const first = await prisma.trip.findUnique({ where: { id: quote.tripIds[0] }, select: { carrierCompanyId: true } });
  if (!first?.carrierCompanyId) throw new SettlementError("Компания не найдена", 404);
  const bundle = await loadBundle(first.carrierCompanyId);
  const payoutMode = mode || bundle.company.fastPayoutMode || "on_request";

  const request = await prisma.$transaction(async (tx) => {
    const created = await tx.settlementPayoutRequest.create({
      data: {
        companyId: first.carrierCompanyId!,
        status: "processing",
        mode: payoutMode,
        accruedAmount: quote.accrued,
        feeAmount: quote.fee,
        offsetsAmount: quote.offsets,
        netAmount: quote.net,
        createdByUserId: actor.id,
      },
    });

    const feeShare = quote.accrued > 0 ? quote.fee / quote.accrued : 0;
    for (const tripId of quote.tripIds) {
      const trip = bundle.trips.find((t) => t.id === tripId);
      if (!trip?.financeRecord) continue;
      const row = buildRow(trip, bundle.company, bundle.adjustments, bundle.discrepancies, bundle.payouts);
      if (!row || !row.fastPayoutEligible) continue;
      const fee = round2(Math.min(row.remaining, row.accrued * feeShare));
      const net = round2(Math.max(0, row.remaining - fee));
      if (fee > 0) {
        await tx.payment.create({
          data: {
            financeRecordId: trip.financeRecord.id,
            tripId,
            amountKopecks: rublesToKopecks(fee),
            method: FAST_PAYOUT_FEE_METHOD,
            paidAt: new Date(),
            createdByUserId: actor.id,
            payerName: "РУСИНВЕСТ",
            comment: "Услуга быстрой выплаты",
          },
        });
      }
      let paymentId: string | null = null;
      if (net > 0) {
        const payment = await tx.payment.create({
          data: {
            financeRecordId: trip.financeRecord.id,
            tripId,
            amountKopecks: rublesToKopecks(net),
            method: "bank_transfer",
            paidAt: new Date(),
            createdByUserId: actor.id,
            payerName: "РУСИНВЕСТ",
            comment: "Быстрая выплата на номинальный счёт",
            documentNumber: `FP-${created.id.slice(0, 8)}-${trip.order.orderNumber}`,
          },
        });
        paymentId = payment.id;
      }
      await tx.settlementPayoutItem.create({
        data: {
          requestId: created.id,
          tripId,
          accrued: row.accrued,
          fee,
          offsets: row.offsets,
          net,
          paymentId,
        },
      });
    }

    return tx.settlementPayoutRequest.update({
      where: { id: created.id },
      data: { status: "paid", paidAt: new Date() },
      include: { items: true },
    });
  });

  for (const item of request.items) {
    await recomputeFinancePaymentStatus(item.tripId);
  }
  const { syncNominalAccountFromModules } = await import("@/lib/nominal-account");
  await syncNominalAccountFromModules(first.carrierCompanyId);
  await notifyCompanyUsers(
    first.carrierCompanyId,
    "Быстрая выплата проведена",
    `На номинальный счёт зачислено ${quote.net.toLocaleString("ru-RU")} ₽.`,
    "/carrier/finance"
  );
  return { requestId: request.id, quote, paidAt: request.paidAt };
}

export async function maybeAutoFastPayout(companyId: string, actor: SettlementActor, tripIds: string[]) {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { fastPayoutMode: true },
  });
  if (company?.fastPayoutMode !== "automatic") return null;
  try {
    return await executePayout(actor, tripIds, "automatic");
  } catch {
    return null;
  }
}

export async function reportDiscrepancy(
  actor: SettlementActor,
  input: { tripId: string; amount: number; description: string; file?: { path: string; name: string; size: number; mime: string } }
) {
  const trip = await prisma.trip.findUnique({
    where: { id: input.tripId },
    select: { id: true, carrierCompanyId: true, order: { select: { orderNumber: true } } },
  });
  if (!trip) throw new SettlementError("Рейс не найден", 404);
  if (!actor.isPlatform && trip.carrierCompanyId !== actor.companyId) throw new SettlementError("Нет доступа", 403);
  if (!trip.carrierCompanyId) throw new SettlementError("Рейс без перевозчика", 400);
  const desc = input.description.trim();
  if (desc.length < 8) throw new SettlementError("Опишите расхождение");
  if (!Number.isFinite(input.amount) || input.amount === 0) throw new SettlementError("Укажите спорную сумму");

  const existing = await prisma.settlementDiscrepancy.findFirst({
    where: { tripId: trip.id, status: { in: [...OPEN_DISCREPANCY_STATUSES] } },
  });
  if (existing) throw new SettlementError("По этому рейсу уже открыто разбирательство");

  const assignee = await prisma.user.findFirst({
    where: { role: "dispatcher" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  const row = await prisma.settlementDiscrepancy.create({
    data: {
      companyId: trip.carrierCompanyId,
      tripId: trip.id,
      amount: input.amount,
      description: desc,
      filePath: input.file?.path,
      fileName: input.file?.name,
      fileSize: input.file?.size,
      mimeType: input.file?.mime,
      assignedUserId: assignee?.id || null,
      createdByUserId: actor.id,
      events: {
        create: { action: "reported", comment: desc, actorId: actor.id },
      },
    },
  });
  await notifyDispatchers(
    "Расхождение во взаиморасчётах",
    `${trip.order.orderNumber}: ${input.amount.toLocaleString("ru-RU")} ₽`,
    "/dispatcher"
  );
  return row;
}

export async function updateDiscrepancy(
  actor: SettlementActor,
  id: string,
  input: { action: "taken" | "checking" | "adjusted" | "rejected" | "closed"; comment?: string; amount?: number }
) {
  if (!actor.isPlatform && !actor.canManage) throw new SettlementError("Недостаточно прав", 403);
  const row = await prisma.settlementDiscrepancy.findUnique({ where: { id } });
  if (!row) throw new SettlementError("Расхождение не найдено", 404);
  const nextStatus: Record<string, string> = {
    taken: "in_progress",
    checking: "checking",
    adjusted: "adjusted",
    rejected: "rejected",
    closed: "closed",
  };
  const status = nextStatus[input.action];
  if (!status) throw new SettlementError("Неизвестное действие");

  if (input.action === "adjusted") {
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount === 0) throw new SettlementError("Укажите сумму корректировки");
    await prisma.settlementAdjustment.create({
      data: {
        companyId: row.companyId,
        tripId: row.tripId,
        kind: "adjustment",
        category: "other",
        amount,
        basis: input.comment?.trim() || "Корректировка по расхождению",
        createdByUserId: actor.id,
        sourceModule: "discrepancy",
        sourceId: row.id,
      },
    });
  }

  const updated = await prisma.settlementDiscrepancy.update({
    where: { id },
    data: {
      status,
      assignedUserId: input.action === "taken" || input.action === "checking" ? actor.id : row.assignedUserId,
      closedAt: status === "closed" || status === "rejected" || status === "adjusted" ? new Date() : row.closedAt,
      events: {
        create: { action: input.action, comment: input.comment?.trim() || null, actorId: actor.id },
      },
    },
  });
  await notifyCompanyUsers(
    row.companyId,
    "Разбирательство по взаиморасчётам",
    `Статус: ${status}`,
    "/carrier/finance"
  );
  return updated;
}

export async function createManualAdjustment(
  actor: SettlementActor,
  input: { tripId?: string; amount: number; basis: string; comment?: string; category?: string; kind?: string }
) {
  if (!actor.isPlatform) throw new SettlementError("Ручную корректировку вносит только РУСИНВЕСТ", 403);
  const basis = input.basis.trim();
  if (!basis) throw new SettlementError("Укажите основание корректировки");
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount === 0) throw new SettlementError("Укажите сумму");
  let companyId = actor.companyId;
  if (input.tripId) {
    const trip = await prisma.trip.findUnique({ where: { id: input.tripId }, select: { carrierCompanyId: true } });
    if (!trip?.carrierCompanyId) throw new SettlementError("Рейс не найден", 404);
    companyId = trip.carrierCompanyId;
  }
  return prisma.settlementAdjustment.create({
    data: {
      companyId,
      tripId: input.tripId || null,
      kind: input.kind || "adjustment",
      category: input.category || "other",
      amount,
      basis,
      comment: input.comment?.trim() || null,
      createdByUserId: actor.id,
    },
  });
}
