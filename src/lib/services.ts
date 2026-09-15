import prisma from "./prisma";
import { FinanceRecord, Order, Trip } from "@prisma/client";
import { decimalToNumber } from "./utils";
import { invoiceDueDateForShipper, onTripPaymentStatusChanged } from "./credit-limit-service";
import { notifyShipperInvoice } from "@/lib/notify-shipper";

import { estimateCityDistance } from "./distances";
import { getOrderDistanceKm } from "./order-options";

export function scoreBackhaul(params: {
  distanceKm: number;
  waitingHours: number;
  revenue: number;
  extraCost: number;
  margin: number;
}) {
  const distanceScore = Math.max(0, 100 - params.distanceKm * 0.15);
  const timeScore = Math.max(0, 100 - params.waitingHours * 8);
  const marginScore = Math.min(100, params.margin / 1000);
  return Math.round(distanceScore * 0.35 + timeScore * 0.25 + marginScore * 0.4);
}

export async function generateOrderNumber() {
  const orders = await prisma.order.findMany({
    where: { orderNumber: { startsWith: "РЛ-" } },
    select: { orderNumber: true },
  });
  const maxNum = orders.reduce((max, o) => {
    const n = parseInt(o.orderNumber.replace(/^РЛ-/, ""), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  return `РЛ-${maxNum + 1}`;
}

export async function generateCarrierOwnOrderNumber() {
  const orders = await prisma.order.findMany({
    where: { orderNumber: { startsWith: "СВ-" } },
    select: { orderNumber: true },
  });
  const maxNum = orders.reduce((max, o) => {
    const n = parseInt(o.orderNumber.replace(/^СВ-/, ""), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  return `СВ-${maxNum + 1}`;
}

/** Внутренний номер заявки перевозчика вида RI-000194 (в рамках компании). */
export async function generateCarrierInternalNumber(companyId: string, companyName: string) {
  const { companyNameToPrefix, formatCarrierInternalNumber } = await import("./carrier-own-order-options");
  const prefix = companyNameToPrefix(companyName || "СВ");
  const updated = await prisma.company.update({
    where: { id: companyId },
    data: { ownOrderCounter: { increment: 1 } },
    select: { ownOrderCounter: true },
  });
  return formatCarrierInternalNumber(prefix, updated.ownOrderCounter);
}

export async function generateInvoiceNumber() {
  const year = new Date().getFullYear();
  const count = await prisma.invoice.count();
  return `INV-${year}-${String(count + 1).padStart(5, "0")}`;
}

const DOC_NUMBER_PREFIX: Record<string, string> = {
  invoice: "СЧ",
  act: "АКТ",
  upd: "УПД",
  factura: "СФ",
  attorney: "ДОВ",
  carrier_invoice: "СЧП",
};

/** Последовательный уникальный номер исходящего документа: СЧ-000001. */
export async function nextOutgoingDocumentNumber(companyId: string, kind: string) {
  const prefix = DOC_NUMBER_PREFIX[kind] || "ДОК";
  const rows = await prisma.invoice.findMany({
    where: { invoiceNumber: { startsWith: `${prefix}-` } },
    select: { invoiceNumber: true },
  });
  let max = 0;
  for (const row of rows) {
    const m = row.invoiceNumber.match(/(\d+)\s*$/);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  for (let n = max + 1; n < max + 1000; n++) {
    const candidate = `${prefix}-${String(n).padStart(6, "0")}`;
    const exists = await prisma.invoice.findUnique({
      where: { invoiceNumber: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
  }
  return `${prefix}-${String(Date.now()).slice(-8)}`;
}

export async function generateBackhaulSuggestions(baseTripId: string) {
  const baseTrip = await prisma.trip.findUnique({
    where: { id: baseTripId },
    include: { order: true },
  });
  if (!baseTrip || !["unloaded", "returned", "completed"].includes(baseTrip.status)) {
    return [];
  }

  const candidates = await prisma.order.findMany({
    where: {
      status: { in: ["verified", "published"] },
      orderSource: "platform",
      pickupCity: baseTrip.endCity,
      id: { not: baseTrip.orderId },
    },
    take: 10,
  });

  const suggestions = [];
  for (const candidate of candidates) {
    const distanceKm = estimateCityDistance(baseTrip.endCity, candidate.pickupCity);
    const waitingHours = 4;
    const revenue = decimalToNumber(candidate.ratePrice);
    const extraCost = distanceKm * 35 + waitingHours * 500;
    const margin = revenue - extraCost;
    const score = scoreBackhaul({ distanceKm, waitingHours, revenue, extraCost, margin });

    if (score < 30) continue;

    const suggestion = await prisma.backhaulSuggestion.create({
      data: {
        baseTripId,
        candidateOrderId: candidate.id,
        suggestedPickupCity: candidate.pickupCity,
        suggestedDropoffCity: candidate.dropoffCity,
        distanceFromLastDropoffKm: distanceKm,
        waitingTimeHours: waitingHours,
        estimatedExtraCost: extraCost,
        estimatedRevenue: revenue,
        estimatedMargin: margin,
        score,
        recommendationReason: `Обратка из ${baseTrip.endCity}: расстояние ${distanceKm} км, маржа ~${Math.round(margin)} ₽`,
      },
      include: { candidateOrder: true },
    });
    suggestions.push(suggestion);
  }

  return suggestions.sort((a, b) => b.score - a.score);
}

// ── Margin / profit helpers ────────────────────────────────────────────────
// Canonical rule for the whole app: маржа = выручка − сумма расходов.
// Every value is passed through decimalToNumber so Prisma Decimal / null / undefined
// never leak into arithmetic. Missing revenue and missing costs are treated as 0 so
// we never fabricate "deeply negative" profit (the bug from пункт 7.6 / 9.1).

/** Only the cost-bearing fields of a FinanceRecord. */
type FinanceCostFields = Pick<
  FinanceRecord,
  "fuelCostEstimate" | "driverPayment" | "tollCostEstimate" | "extraCosts" | "downtimeCost" | "repairCost"
>;

/** Sum of all cost components of a finance record (missing costs count as 0). */
export function sumTripCosts(fr: Partial<FinanceCostFields> | null | undefined): number {
  if (!fr) return 0;
  const total =
    decimalToNumber(fr.fuelCostEstimate) +
    decimalToNumber(fr.driverPayment) +
    decimalToNumber(fr.tollCostEstimate) +
    decimalToNumber(fr.extraCosts) +
    decimalToNumber(fr.downtimeCost) +
    decimalToNumber(fr.repairCost);
  return Math.max(0, total);
}

type TripFinancialsInput = {
  revenue?: Trip["revenue"] | number | null;
  order?: { ratePrice?: Order["ratePrice"] | number | null } | null;
  financeRecord?: (Partial<FinanceCostFields> & { revenueAmount?: FinanceRecord["revenueAmount"] | number | null }) | null;
};

/** True if at least one cost field was actually entered (not just missing → 0). */
export function hasCostData(fr: Partial<FinanceCostFields> | null | undefined): boolean {
  if (!fr) return false;
  return [
    fr.fuelCostEstimate,
    fr.driverPayment,
    fr.tollCostEstimate,
    fr.extraCosts,
    fr.downtimeCost,
    fr.repairCost,
  ].some((v) => v != null);
}

/**
 * Single source of truth for per-trip выручка / расходы / маржа.
 * Revenue falls back finance → trip → order rate, clamped at 0.
 * If there is no revenue we report a flat zero record instead of inventing
 * a large negative margin out of estimated costs.
 * costsEntered distinguishes «маржа 0 ₽» from «расчёт затрат не завершён».
 */
export function tripFinancials(trip: TripFinancialsInput): {
  revenue: number;
  costs: number;
  margin: number;
  costsEntered: boolean;
} {
  const fr = trip.financeRecord;
  const revenue = Math.max(
    0,
    decimalToNumber(fr?.revenueAmount ?? trip.revenue ?? trip.order?.ratePrice ?? 0)
  );
  const costsEntered = hasCostData(fr);
  if (revenue <= 0) return { revenue: 0, costs: 0, margin: 0, costsEntered };
  const costs = sumTripCosts(fr);
  return { revenue, costs, margin: revenue - costs, costsEntered };
}

async function roadCostsFromEngine(params: {
  fromCity?: string | null;
  toCity?: string | null;
  km: number;
  departureAt?: Date | null;
}) {
  const km = Math.max(0, params.km);
  const points = [
    { city: params.fromCity || "", pointType: "loading" },
    { city: params.toCity || "", pointType: "unloading" },
  ];
  try {
    const { calculateCostsFromDistance } = await import("@/lib/route-cost/engine");
    const result = await calculateCostsFromDistance({
      points,
      fastKm: km,
      departureAt: params.departureAt,
    });
    const alt = result.alternatives.FAST;
    return {
      fuel: alt.fuel.amountRub,
      platon: alt.platon.amountRub,
      avtodor: alt.avtodor.amountRub,
    };
  } catch {
    return { fuel: null as number | null, platon: null as number | null, avtodor: null as number | null };
  }
}

export async function computeFinanceFromTrip(trip: Trip & { order?: Order }) {
  const revenue = Math.max(0, decimalToNumber(trip.revenue ?? trip.order?.ratePrice ?? 0));

  // No revenue → no reliable cost basis. Return zeros so profit never goes
  // deeply negative just because a rate has not been entered yet.
  if (revenue <= 0) {
    return {
      revenueAmount: 0,
      driverPayment: 0,
      fuelCostEstimate: 0,
      tollCostEstimate: 0,
      platonCost: null as number | null,
      avtodorCost: null as number | null,
      extraCosts: 0,
      downtimeCost: 0,
      marginFact: 0,
    };
  }

  const loadedMiles = Math.max(0, trip.loadedMiles ?? estimateCityDistance(trip.startCity, trip.endCity) ?? 0);
  const emptyBefore = Math.max(0, trip.emptyMilesBefore ?? 0);
  const emptyAfter = Math.max(0, trip.emptyMilesAfter ?? 0);
  const km = loadedMiles + emptyBefore + emptyAfter;

  const roads = await roadCostsFromEngine({
    fromCity: trip.startCity || trip.order?.pickupCity,
    toCity: trip.endCity || trip.order?.dropoffCity,
    km,
    departureAt: trip.plannedDepartureAt,
  });

  const fuelCost = roads.fuel ?? 0;
  const platonCost = roads.platon;
  const avtodorCost = roads.avtodor;
  const tollCost = (platonCost || 0) + (avtodorCost || 0);
  const driverPayment = revenue * 0.35;
  const extraCosts = 1500;
  const downtimeCost = (trip.issueFlag ? 1 : 0) * 3000;
  const marginFact = revenue - fuelCost - driverPayment - tollCost - extraCosts - downtimeCost;

  return {
    revenueAmount: revenue,
    driverPayment,
    fuelCostEstimate: fuelCost,
    tollCostEstimate: tollCost,
    platonCost,
    avtodorCost,
    extraCosts,
    downtimeCost,
    marginFact,
  };
}

/**
 * Оценка расходов до принятия перевозки (Топливо / Платон / Автодор).
 */
export async function estimateOrderAcceptCosts(order: {
  ratePrice?: unknown;
  distanceKm?: number | null;
  pickupCity?: string | null;
  dropoffCity?: string | null;
  portCode?: string | null;
  orderDirection?: string | null;
}): Promise<{
  revenue: number;
  fuel: number;
  driver: number;
  toll: number;
  platon: number | null;
  avtodor: number | null;
  extra: number;
  downtime: number;
  costs: number;
  margin: number;
  isFact: boolean;
}> {
  const revenue = Math.max(0, decimalToNumber(order.ratePrice ?? 0));
  const distanceKm = getOrderDistanceKm(order) || 0;
  const roads = await roadCostsFromEngine({
    fromCity: order.pickupCity,
    toCity: order.dropoffCity,
    km: distanceKm,
  });
  const fuel = roads.fuel ?? 0;
  const platon = roads.platon;
  const avtodor = roads.avtodor;
  const toll = (platon || 0) + (avtodor || 0);
  const driver = revenue * 0.35;
  const extra = revenue > 0 ? 1500 : 0;
  const downtime = 0;
  const costs = fuel + toll + driver + extra + downtime;
  return {
    revenue,
    fuel,
    driver,
    toll,
    platon,
    avtodor,
    extra,
    downtime,
    costs,
    margin: revenue - costs,
    isFact: false,
  };
}

/**
 * Разбивка экономики рейса для перевозчика: топливо, дороги, водитель, простой/прочее,
 * итог расходов и прибыль. Если есть фактическая финкарточка с расходами — берём факт,
 * иначе считаем ориентировочную оценку по пробегу и ставке (computeFinanceFromTrip).
 */
export async function tripFinanceBreakdown(
  trip: Trip & {
    order?: Order | null;
    financeRecord?:
      | (Partial<FinanceCostFields> & {
          revenueAmount?: FinanceRecord["revenueAmount"] | number | null;
          platonCost?: FinanceRecord["platonCost"] | number | null;
          avtodorCost?: FinanceRecord["avtodorCost"] | number | null;
        })
      | null;
  }
): Promise<{
  revenue: number;
  fuel: number;
  driver: number;
  toll: number;
  platon?: number | null;
  avtodor?: number | null;
  extra: number;
  downtime: number;
  costs: number;
  margin: number;
  isFact: boolean;
}> {
  const fr = trip.financeRecord;
  const hasFact = Boolean(fr) && sumTripCosts(fr) > 0;
  if (hasFact && fr) {
    const revenue = Math.max(
      0,
      decimalToNumber(fr.revenueAmount ?? trip.revenue ?? trip.order?.ratePrice ?? 0)
    );
    const fuel = decimalToNumber(fr.fuelCostEstimate);
    const driver = decimalToNumber(fr.driverPayment);
    const toll = decimalToNumber(fr.tollCostEstimate);
    const extra = decimalToNumber(fr.extraCosts) + decimalToNumber(fr.repairCost);
    const downtime = decimalToNumber(fr.downtimeCost);
    const costs = fuel + driver + toll + extra + downtime;
    const platon = fr.platonCost == null ? null : decimalToNumber(fr.platonCost);
    const avtodor = fr.avtodorCost == null ? null : decimalToNumber(fr.avtodorCost);
    return { revenue, fuel, driver, toll, platon, avtodor, extra, downtime, costs, margin: revenue - costs, isFact: true };
  }

  const est = await computeFinanceFromTrip(trip as Trip & { order?: Order });
  const costs =
    est.fuelCostEstimate + est.driverPayment + est.tollCostEstimate + est.extraCosts + est.downtimeCost;
  return {
    revenue: est.revenueAmount,
    fuel: est.fuelCostEstimate,
    driver: est.driverPayment,
    toll: est.tollCostEstimate,
    platon: est.platonCost,
    avtodor: est.avtodorCost,
    extra: est.extraCosts,
    downtime: est.downtimeCost,
    costs,
    margin: est.revenueAmount - costs,
    isFact: false,
  };
}

export const REQUIRED_TRIP_DOCS = ["transport_note", "empty_return_doc", "power_of_attorney"] as const;

export async function checkTripDocumentsComplete(tripId: string) {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    select: {
      order: {
        select: {
          orderSource: true,
          linkedPlatformOrderId: true,
          requiredDocumentTypes: true,
          optionalDocumentTypes: true,
          orderDirection: true,
          pickupType: true,
          returnContainerRequired: true,
          specialRequirements: true,
          customsRegime: true,
        },
      },
    },
  });
  if (!trip) return false;
  const { requiredDocsForOrder } = await import("@/lib/document-access");
  const required = requiredDocsForOrder(trip.order);
  if (!required.length) return true;
  const docs = await prisma.document.findMany({
    where: { tripId, verificationStatus: "approved", markedForDeletion: false },
  });
  const types = new Set<string>(docs.map((d) => d.documentType));
  return required.every((t) => types.has(t));
}

/**
 * Завершает рейс после того, как закрывающие документы загружены (или для
 * carrier_own заявок, где документы не требуются): создаёт/обновляет
 * FinanceRecord, выставляет счёт (для площадочных заявок) и переводит
 * заявку в docs_pending/closed. Общая логика для /api/trips/[id] (ручной
 * переход) и /api/documents (авто-переход при полном комплекте документов).
 */
export async function finalizeTripCompletion(tripId: string) {
  const trip = await prisma.trip.findUnique({ where: { id: tripId }, include: { order: true } });
  if (!trip) return null;

  const alreadyCompleted = trip.status === "completed";
  const docsComplete = trip.order.orderSource === "carrier_own" ? true : await checkTripDocumentsComplete(tripId);
  const orderStatus = docsComplete ? "closed" : "docs_pending";

  const existingInvoice = await prisma.invoice.findFirst({ where: { tripId } });
  const existingFinance = await prisma.financeRecord.findUnique({ where: { tripId }, select: { id: true } });
  const alreadyClosed =
    alreadyCompleted &&
    Boolean(existingFinance) &&
    (trip.order.orderSource === "carrier_own" || Boolean(existingInvoice));

  const updated = alreadyCompleted
    ? trip
    : await prisma.trip.update({
        where: { id: tripId },
        data: { status: "completed", actualArrivalAt: trip.actualArrivalAt ?? new Date() },
      });
  if (!alreadyCompleted) {
    await prisma.order.update({ where: { id: trip.orderId }, data: { status: orderStatus } });
  }

  const finance = await computeFinanceFromTrip({ ...updated, order: trip.order });
  const dueDate =
    trip.order.orderSource === "platform"
      ? await invoiceDueDateForShipper(trip.order.shipperCompanyId)
      : null;
  await prisma.financeRecord.upsert({
    where: { tripId },
    create: { tripId, ...finance, ...(dueDate ? { clientDueDate: dueDate } : {}) },
    update: alreadyClosed ? {} : finance,
  });

  let financeTarget: { type: "invoice" | "finance_record"; id: string } | null = null;
  if (trip.order.orderSource !== "carrier_own") {
    if (!existingInvoice) {
      const invoiceNumber = await generateInvoiceNumber();
      const invoice = await prisma.invoice.create({
        data: {
          invoiceNumber,
          companyId: trip.order.shipperCompanyId,
          tripId,
          amount: finance.revenueAmount,
          dueDate: dueDate || (await invoiceDueDateForShipper(trip.order.shipperCompanyId)),
          description: `Оплата рейса ${trip.order.orderNumber}`,
          edoStatus: "draft",
          workflowStatus: "formed",
        },
      });
      financeTarget = { type: "invoice", id: invoice.id };
      await notifyShipperInvoice({
        shipperCompanyId: trip.order.shipperCompanyId,
        orderId: trip.orderId,
        orderNumber: trip.order.orderNumber,
        invoiceNumber,
      });
    } else {
      financeTarget = { type: "invoice", id: existingInvoice.id };
    }
  }
  if (!financeTarget) {
    const financeRow = await prisma.financeRecord.findUnique({ where: { tripId }, select: { id: true } });
    if (financeRow) financeTarget = { type: "finance_record", id: financeRow.id };
  }
  if (financeTarget) {
    const { recordAutomation, AUTOMATION_KINDS } = await import("@/lib/automations");
    await recordAutomation({
      kind: AUTOMATION_KINDS.docs_to_finance,
      sourceType: "trip",
      sourceId: tripId,
      targetType: financeTarget.type,
      targetId: financeTarget.id,
      summary: `Финансовое закрытие заявки ${trip.order.orderNumber} один раз`,
    });
  }

  if (alreadyClosed) return updated;

  try {
    await prisma.notification.create({
      data: {
        companyId: trip.order.shipperCompanyId,
        type: "trip_completed",
        title: "Рейс завершён",
        body: `Заявка ${trip.order.orderNumber} завершена, документы приняты`,
        link: `/shipper/orders/${trip.orderId}`,
      },
    });
  } catch {
    /* не критично */
  }

  return updated;
}

/**
 * Пересчитывает долг и статус оплаты по рейсу на основе истории Payment (п.3 ТЗ).
 * Долг = ставка (FinanceRecord.revenueAmount) − сумма всех платежей. Также
 * синхронизирует Invoice.paidAmount/status для площадочных заявок, чтобы
 * старые (invoice-based) и новые (payment-based) экраны показывали одно и то же.
 */
export async function recomputeFinancePaymentStatus(tripId: string) {
  const financeRecord = await prisma.financeRecord.findUnique({
    where: { tripId },
    include: { payments: true },
  });
  if (!financeRecord) return null;

  const paidRubles = financeRecord.payments.reduce(
    (sum, p) => sum + p.amountKopecks / 100,
    0
  );
  const revenue = decimalToNumber(financeRecord.revenueAmount);
  const debt = Math.max(0, revenue - paidRubles);

  let paymentStatus: "unpaid" | "partial" | "paid" | "overdue" =
    debt <= 0.01 ? "paid" : paidRubles > 0 ? "partial" : "unpaid";
  if (debt > 0.01 && financeRecord.clientDueDate && new Date(financeRecord.clientDueDate) < new Date()) {
    paymentStatus = "overdue";
  }

  const updated = await prisma.financeRecord.update({
    where: { tripId },
    data: {
      paymentStatus,
      clientPaidAt: paymentStatus === "paid" ? financeRecord.clientPaidAt || new Date() : null,
    },
  });

  const invoice = await prisma.invoice.findFirst({ where: { tripId } });
  if (invoice) {
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        paidAmount: Math.min(paidRubles, decimalToNumber(invoice.amount)),
        status: paymentStatus === "paid" ? "paid" : invoice.status === "overdue" ? "overdue" : "issued",
        paidAt: paymentStatus === "paid" ? new Date() : null,
      },
    });
  }

  await onTripPaymentStatusChanged(tripId, paymentStatus);
  return { financeRecord: updated, paidRubles, debt };
}
