import { createHash } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import type { Prisma, UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { notifyCompanyUsers, notifyDispatchers } from "@/lib/document-access";
import { getFinancePermission } from "@/lib/nominal-account";
import {
  ADJUSTMENT_PAYMENT_METHODS,
  DOCUMENT_TYPE_LABELS,
  isPeriodToInFuture,
  parsePeriodBounds,
  reconciliationSeriesNumber,
  roundMoney,
} from "@/lib/reconciliation-options";
import { RUSINVEST_EXPEDITOR } from "@/lib/transport-participants";
import { TRIP_MONEY_CATEGORY_LABELS } from "@/lib/trip-money";
import { decimalToNumber, formatDate, kopecksToRubles } from "@/lib/utils";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

const CARRIER_ROLES: UserRole[] = ["carrier_owner"];
const SHIPPER_ROLES: UserRole[] = ["shipper"];
const PLATFORM_ROLES: UserRole[] = ["admin", "dispatcher"];

export type ReconciliationParty = {
  name: string;
  inn: string;
  kpp: string;
  ogrn?: string;
  address: string;
  phone?: string;
  email?: string;
  director?: string;
  bank?: {
    bankName: string;
    bik: string;
    account: string;
    correspondentAccount?: string | null;
  } | null;
};

export type ReconciliationOperation = {
  lineKind: "accrual" | "payment" | "adjustment";
  date: string;
  documentType: string;
  documentNumber: string;
  description: string;
  debit: number;
  credit: number;
  sourceType: string;
  sourceId: string;
  tripId: string | null;
  createdAt: string;
  payload?: Record<string, unknown>;
};

export type ReconciliationLineDto = {
  id?: string;
  sortOrder: number;
  lineKind: string;
  date: string | null;
  documentType: string | null;
  documentNumber: string | null;
  description: string;
  debit: number;
  credit: number;
  balance: number;
  sourceType: string | null;
  sourceId: string | null;
  tripId: string | null;
  href?: string | null;
  payload?: Record<string, unknown> | null;
};

export type UnclosedTrip = {
  id: string;
  orderNumber: string;
  route: string;
  status: string;
  amount: number;
};

export type PreviewTrip = {
  id: string;
  orderNumber: string;
  route: string;
  amount: number;
  closingDocument: string | null;
  href: string;
};

export type ActSummary = {
  openingBalance: number;
  accruedAmount: number;
  paidAmount: number;
  adjustmentAmount: number;
  closingBalance: number;
  turnoverAmount: number;
  tripCount: number;
};

export type DuplicateInfo = {
  id: string;
  number: string | null;
  status: string;
  version: number;
};

export async function requireReconciliationAccess(session: SessionUser, mode: "view" | "manage" = "view") {
  const perms = await getFinancePermission(session.id);
  if (PLATFORM_ROLES.includes(session.role)) {
    return { ...perms, canViewFinance: true, canManageFinance: session.role === "admin" || perms.canManageFinance, isPlatform: true, party: "platform" as const };
  }
  if (SHIPPER_ROLES.includes(session.role)) {
    if (!perms.canViewFinance) throw new Error("FORBIDDEN");
    if (mode === "manage" && !perms.canManageFinance) {
      const err = new Error("Для формирования акта сверки нужны финансовые права");
      (err as Error & { code?: string }).code = "NO_FINANCE_RIGHTS";
      throw err;
    }
    return { ...perms, isPlatform: false, party: "shipper" as const };
  }
  if (!CARRIER_ROLES.includes(session.role)) {
    throw new Error("FORBIDDEN");
  }
  if (!perms.canViewFinance) throw new Error("FORBIDDEN");
  if (mode === "manage" && !perms.canManageFinance) {
    const err = new Error("Для формирования и согласования акта нужны финансовые права");
    (err as Error & { code?: string }).code = "NO_FINANCE_RIGHTS";
    throw err;
  }
  return { ...perms, isPlatform: false, party: "carrier" as const };
}

export async function getPlatformParty(): Promise<ReconciliationParty> {
  const company =
    (await prisma.company.findFirst({
      where: { companyType: "platform_operator", companyName: { contains: "РУСИНВЕСТ", mode: "insensitive" } },
      include: { bankAccounts: { include: { settlementAccounts: true } } },
    })) ||
    (await prisma.company.findFirst({
      where: { companyType: "platform_operator" },
      include: { bankAccounts: { include: { settlementAccounts: true } } },
    }));
  const bank = company?.bankAccounts[0]?.settlementAccounts.find((a) => a.isDefault) || company?.bankAccounts[0]?.settlementAccounts[0];
  return {
    name: company?.companyName || RUSINVEST_EXPEDITOR.name,
    inn: company?.inn || RUSINVEST_EXPEDITOR.inn,
    kpp: company?.kpp || RUSINVEST_EXPEDITOR.kpp,
    ogrn: company?.ogrn || undefined,
    address: company?.address || RUSINVEST_EXPEDITOR.address,
    phone: company?.phone || undefined,
    email: company?.email || undefined,
    director: company?.contactPerson || undefined,
    bank: bank
      ? {
          bankName: bank.bankName,
          bik: bank.bik,
          account: bank.accountNumber,
          correspondentAccount: bank.correspondentAccount,
        }
      : null,
  };
}

export async function getCarrierParty(companyId: string): Promise<ReconciliationParty> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    include: { bankAccounts: { include: { settlementAccounts: true } } },
  });
  if (!company) throw new Error("Компания не найдена");
  const bank = company.bankAccounts[0]?.settlementAccounts.find((a) => a.isDefault) || company.bankAccounts[0]?.settlementAccounts[0];
  return {
    name: company.companyName,
    inn: company.inn || "",
    kpp: company.kpp || "",
    ogrn: company.ogrn || undefined,
    address: company.address || company.city || "",
    phone: company.phone || undefined,
    email: company.email || undefined,
    director: company.contactPerson || undefined,
    bank: bank
      ? {
          bankName: bank.bankName,
          bik: bank.bik,
          account: bank.accountNumber,
          correspondentAccount: bank.correspondentAccount,
        }
      : null,
  };
}

function contractAbbr(name: string) {
  const cleaned = name
    .replace(/[«»"']/g, " ")
    .replace(/\b(ооо|оао|зао|пао|ао|ип|нко)\b/gi, " ")
    .replace(/[^0-9A-Za-zА-Яа-яЁё]+/g, " ")
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  const letters = parts
    .map((p) => p[0])
    .join("")
    .toUpperCase()
    .replace(/[^A-ZА-ЯЁ]/g, "")
    .slice(0, 4);
  return letters || "ПРВ";
}

export async function listContracts(companyId: string) {
  await ensureDefaultContract(companyId);
  return prisma.platformContract.findMany({
    where: { companyId, isActive: true },
    orderBy: [{ signedAt: "desc" }, { createdAt: "desc" }],
  });
}

export async function ensureDefaultContract(companyId: string) {
  const existing = await prisma.platformContract.findMany({
    where: { companyId, isActive: true },
    orderBy: { createdAt: "asc" },
  });
  if (existing.length) return existing[0];
  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { companyName: true, createdAt: true, approvedAt: true } });
  const year = new Date().getFullYear();
  const abbr = contractAbbr(company?.companyName || "Перевозчик");
  const signedAt = company?.approvedAt || company?.createdAt || new Date();
  try {
    return await prisma.platformContract.create({
      data: {
        companyId,
        number: `РИ-${abbr}-${year}/01`,
        title: "Договор транспортной экспедиции",
        signedAt,
        validFrom: signedAt,
        isActive: true,
      },
    });
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String((error as { code: string }).code) : "";
    if (code === "P2002") {
      const created = await prisma.platformContract.findFirst({
        where: { companyId, isActive: true },
        orderBy: { createdAt: "asc" },
      });
      if (created) return created;
    }
    throw error;
  }
}

function isoDate(value: Date | string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function dateOnly(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function inRange(date: Date, start: Date, end: Date) {
  return date >= start && date < end;
}

function paymentLabel(method: string, category?: string | null) {
  if (method === "trip_money_expense") {
    const cat = category ? TRIP_MONEY_CATEGORY_LABELS[category] || category : "зачёт расхода";
    return `Зачёт: ${cat}`;
  }
  if (method === "offset") return "Зачёт взаимных требований";
  if (method === "adjustment") return "Корректировка взаиморасчётов";
  return "Оплата РУСИНВЕСТ";
}

async function loadFinancialTrips(companyId: string) {
  return prisma.trip.findMany({
    where: {
      carrierCompanyId: companyId,
      order: { orderSource: "platform" },
      OR: [{ financeRecord: { isNot: null } }, { payments: { some: {} } }, { invoices: { some: { companyId } } }],
    },
    include: {
      order: {
        select: {
          orderNumber: true,
          pickupCity: true,
          dropoffCity: true,
          ratePrice: true,
          requiredDocumentTypes: true,
        },
      },
      financeRecord: true,
      invoices: true,
      payments: {
        include: {
          tripMoneyPayment: { select: { paymentDocNumber: true, request: { select: { category: true } } } },
        },
        orderBy: { paidAt: "asc" },
      },
      documents: { select: { documentType: true, verificationStatus: true } },
    },
  });
}

function collectOperations(trips: Awaited<ReturnType<typeof loadFinancialTrips>>, companyId: string): ReconciliationOperation[] {
  const ops: ReconciliationOperation[] = [];
  for (const trip of trips) {
    const route = `${trip.order.pickupCity} → ${trip.order.dropoffCity}`;
    const revenue = trip.financeRecord ? decimalToNumber(trip.financeRecord.revenueAmount) : 0;
    const carrierDocs = trip.invoices.filter(
      (inv) => inv.companyId === companyId && inv.status !== "cancelled" && ["upd", "act", "invoice", "factura"].includes(inv.documentKind)
    );
    const closing = carrierDocs.sort((a, b) => {
      const rank = (k: string) => (k === "upd" ? 0 : k === "act" ? 1 : 2);
      return rank(a.documentKind) - rank(b.documentKind);
    })[0];
    if (trip.financeRecord && revenue) {
      const date = closing?.createdAt || trip.financeRecord.createdAt || trip.actualArrivalAt || trip.createdAt;
      const docType = closing?.documentKind === "upd" ? "upd" : closing?.documentKind === "act" ? "act" : closing ? closing.documentKind : "accrual";
      const documentNumber = closing?.updNumber || closing?.invoiceNumber || trip.order.orderNumber;
      ops.push({
        lineKind: "accrual",
        date: isoDate(date),
        documentType: docType,
        documentNumber,
        description: `Перевозка по рейсу ${trip.order.orderNumber}, ${route}`,
        debit: roundMoney(revenue),
        credit: 0,
        sourceType: closing ? "invoice" : "trip",
        sourceId: closing?.id || trip.id,
        tripId: trip.id,
        createdAt: (closing?.createdAt || trip.financeRecord.createdAt).toISOString(),
        payload: { orderNumber: trip.order.orderNumber, route },
      });
    }
    for (const payment of trip.payments) {
      const amount = roundMoney(kopecksToRubles(payment.amountKopecks));
      if (!amount) continue;
      const isAdj = ADJUSTMENT_PAYMENT_METHODS.has(payment.method);
      const category = payment.tripMoneyPayment?.request?.category || null;
      const docNo = payment.documentNumber || payment.tripMoneyPayment?.paymentDocNumber || payment.id.slice(0, 8).toUpperCase();
      ops.push({
        lineKind: isAdj ? "adjustment" : "payment",
        date: isoDate(payment.paidAt),
        documentType: isAdj ? (payment.method === "offset" ? "offset" : "adjustment") : "payment",
        documentNumber: docNo,
        description: `${paymentLabel(payment.method, category)} по рейсу ${trip.order.orderNumber}`,
        debit: 0,
        credit: amount,
        sourceType: "payment",
        sourceId: payment.id,
        tripId: trip.id,
        createdAt: payment.createdAt.toISOString(),
        payload: { method: payment.method, orderNumber: trip.order.orderNumber, route },
      });
    }
  }
  ops.sort((a, b) => (a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)));
  return ops;
}

async function loadShipperInvoices(companyId: string) {
  return prisma.invoice.findMany({
    where: {
      companyId,
      markedForDeletion: false,
      status: { not: "cancelled" },
    },
    include: {
      trip: {
        select: {
          id: true,
          order: { select: { orderNumber: true, pickupCity: true, dropoffCity: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
}

function collectShipperOperations(invoices: Awaited<ReturnType<typeof loadShipperInvoices>>): ReconciliationOperation[] {
  const ops: ReconciliationOperation[] = [];
  for (const inv of invoices) {
    const orderNumber = inv.trip?.order.orderNumber || inv.invoiceNumber;
    const route = inv.trip ? `${inv.trip.order.pickupCity} → ${inv.trip.order.dropoffCity}` : "";
    const amount = roundMoney(decimalToNumber(inv.amount));
    if (amount) {
      ops.push({
        lineKind: "accrual",
        date: isoDate(inv.documentDate || inv.createdAt),
        documentType: inv.documentKind === "upd" ? "upd" : "invoice",
        documentNumber: inv.updNumber || inv.invoiceNumber,
        description: `Счёт ${inv.invoiceNumber}${orderNumber ? `, заявка ${orderNumber}` : ""}${route ? `, ${route}` : ""}`,
        debit: amount,
        credit: 0,
        sourceType: "invoice",
        sourceId: inv.id,
        tripId: inv.tripId,
        createdAt: inv.createdAt.toISOString(),
        payload: { orderNumber, route },
      });
    }
    const paid = roundMoney(decimalToNumber(inv.paidAmount));
    if (paid && inv.paidAt) {
      ops.push({
        lineKind: "payment",
        date: isoDate(inv.paidAt),
        documentType: "payment",
        documentNumber: inv.invoiceNumber,
        description: `Оплата счёта ${inv.invoiceNumber}${orderNumber ? ` по заявке ${orderNumber}` : ""}`,
        debit: 0,
        credit: paid,
        sourceType: "invoice_payment",
        sourceId: `${inv.id}:paid`,
        tripId: inv.tripId,
        createdAt: (inv.paidAt || inv.createdAt).toISOString(),
        payload: { orderNumber, route },
      });
    }
  }
  ops.sort((a, b) => (a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)));
  return ops;
}

async function loadOperationsForCompany(companyId: string) {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { companyType: true },
  });
  if (company?.companyType === "shipper" || company?.companyType === "mixed") {
    const invoices = await loadShipperInvoices(companyId);
    return { party: "shipper" as const, ops: collectShipperOperations(invoices), trips: [] as Awaited<ReturnType<typeof loadFinancialTrips>> };
  }
  const trips = await loadFinancialTrips(companyId);
  return { party: "carrier" as const, ops: collectOperations(trips, companyId), trips };
}

function fingerprintOf(ops: ReconciliationOperation[], opening: number) {
  const payload = [
    `open:${roundMoney(opening).toFixed(2)}`,
    ...ops.map((o) => `${o.lineKind}:${o.sourceId}:${o.date}:${o.debit.toFixed(2)}:${o.credit.toFixed(2)}`),
  ].join("|");
  return createHash("sha256").update(payload).digest("hex");
}

function buildLines(opening: number, periodOps: ReconciliationOperation[]): { lines: ReconciliationLineDto[]; summary: ActSummary } {
  const lines: ReconciliationLineDto[] = [];
  let balance = roundMoney(opening);
  let accrued = 0;
  let paid = 0;
  let adjustments = 0;
  const tripIds = new Set<string>();
  lines.push({
    sortOrder: 0,
    lineKind: "opening",
    date: null,
    documentType: "opening",
    documentNumber: null,
    description: "Сальдо на начало периода",
    debit: 0,
    credit: 0,
    balance,
    sourceType: null,
    sourceId: null,
    tripId: null,
  });
  periodOps.forEach((op, idx) => {
    accrued += op.lineKind === "accrual" ? op.debit : 0;
    if (op.lineKind === "payment") paid += op.credit;
    if (op.lineKind === "adjustment") adjustments += op.credit;
    balance = roundMoney(balance + op.debit - op.credit);
    if (op.tripId) tripIds.add(op.tripId);
    lines.push({
      sortOrder: idx + 1,
      lineKind: op.lineKind,
      date: op.date,
      documentType: op.documentType,
      documentNumber: op.documentNumber,
      description: op.description,
      debit: op.debit,
      credit: op.credit,
      balance,
      sourceType: op.sourceType,
      sourceId: op.sourceId,
      tripId: op.tripId,
      href: op.tripId ? `/carrier/trips/${op.tripId}` : op.sourceType === "payment" ? "/carrier/finance" : null,
      payload: op.payload || null,
    });
  });
  lines.push({
    sortOrder: lines.length,
    lineKind: "closing",
    date: null,
    documentType: "closing",
    documentNumber: null,
    description: "Сальдо на конец периода",
    debit: roundMoney(accrued),
    credit: roundMoney(paid + adjustments),
    balance,
    sourceType: null,
    sourceId: null,
    tripId: null,
  });
  const summary: ActSummary = {
    openingBalance: roundMoney(opening),
    accruedAmount: roundMoney(accrued),
    paidAmount: roundMoney(paid),
    adjustmentAmount: roundMoney(-adjustments),
    closingBalance: roundMoney(balance),
    turnoverAmount: roundMoney(accrued + paid + adjustments),
    tripCount: tripIds.size,
  };
  return { lines, summary };
}

function unclosedFromTrips(
  trips: Awaited<ReturnType<typeof loadFinancialTrips>>,
  start: Date,
  end: Date
): UnclosedTrip[] {
  const openStatuses = new Set(["unloaded", "returned", "awaiting_documents", "at_dropoff"]);
  const result: UnclosedTrip[] = [];
  for (const trip of trips) {
    const date = trip.actualArrivalAt || trip.financeRecord?.createdAt || trip.createdAt;
    if (!inRange(date, start, end)) continue;
    const hasUpd = trip.invoices.some((i) => ["upd", "act"].includes(i.documentKind) && i.status !== "cancelled");
    const required = trip.order.requiredDocumentTypes || [];
    const present = new Set(
      trip.documents
        .filter((d) => ["uploaded", "under_review", "approved"].includes(d.verificationStatus))
        .map((d) => String(d.documentType))
    );
    const docsOk = !required.length || required.every((t) => present.has(String(t)));
    const notClosed = openStatuses.has(trip.status) || trip.status === "awaiting_documents" || (trip.status === "completed" && !hasUpd && !docsOk);
    if (!notClosed) continue;
    result.push({
      id: trip.id,
      orderNumber: trip.order.orderNumber,
      route: `${trip.order.pickupCity} → ${trip.order.dropoffCity}`,
      status: trip.status,
      amount: trip.financeRecord ? decimalToNumber(trip.financeRecord.revenueAmount) : decimalToNumber(trip.order.ratePrice),
    });
  }
  return result;
}

function previewTripsFromOps(ops: ReconciliationOperation[], trips: Awaited<ReturnType<typeof loadFinancialTrips>>): PreviewTrip[] {
  const byId = new Map(trips.map((t) => [t.id, t]));
  const seen = new Set<string>();
  const rows: PreviewTrip[] = [];
  for (const op of ops) {
    if (!op.tripId || seen.has(op.tripId) || op.lineKind !== "accrual") continue;
    seen.add(op.tripId);
    const trip = byId.get(op.tripId);
    if (!trip) continue;
    const closing = trip.invoices.find((i) => ["upd", "act"].includes(i.documentKind) && i.status !== "cancelled");
    rows.push({
      id: trip.id,
      orderNumber: trip.order.orderNumber,
      route: `${trip.order.pickupCity} → ${trip.order.dropoffCity}`,
      amount: op.debit,
      closingDocument: closing ? `${DOCUMENT_TYPE_LABELS[closing.documentKind] || closing.documentKind} ${closing.updNumber || closing.invoiceNumber}` : null,
      href: `/carrier/trips/${trip.id}`,
    });
  }
  return rows;
}

async function findLatestAct(companyId: string, periodFrom: Date, periodTo: Date, contractId: string | null) {
  return prisma.reconciliationRequest.findFirst({
    where: {
      companyId,
      periodFrom,
      periodTo,
      contractId,
      status: { not: "cancelled" },
    },
    orderBy: [{ version: "desc" }, { createdAt: "desc" }],
  });
}

export async function buildPreview(input: {
  companyId: string;
  periodFrom: string;
  periodTo: string;
  contractId?: string | null;
}) {
  const { start, end } = parsePeriodBounds(input.periodFrom, input.periodTo);
  if (start >= end) throw new Error("Дата начала позже даты окончания");
  const [carrier, platform, contracts, loaded] = await Promise.all([
    getCarrierParty(input.companyId),
    getPlatformParty(),
    listContracts(input.companyId),
    loadOperationsForCompany(input.companyId),
  ]);
  const trips = loaded.trips;
  const allOps = loaded.ops;
  const contract =
    input.contractId && input.contractId !== "all"
      ? contracts.find((c) => c.id === input.contractId) || null
      : contracts.length === 1
        ? contracts[0]
        : null;
  const openingOps = allOps.filter((o) => new Date(`${o.date}T00:00:00+03:00`) < start);
  const periodOps = allOps.filter((o) => {
    const d = new Date(`${o.date}T00:00:00+03:00`);
    return d >= start && d < end;
  });
  const opening = openingOps.reduce((s, o) => roundMoney(s + o.debit - o.credit), 0);
  const { lines, summary } = buildLines(opening, periodOps);
  const fingerprint = fingerprintOf(periodOps, opening);
  const periodDate = dateOnly(input.periodFrom);
  const periodToDate = dateOnly(input.periodTo);
  const previous = await findLatestAct(input.companyId, periodDate, periodToDate, contract?.id ?? null);
  const unclosedTrips = unclosedFromTrips(trips, start, end);
  const backdated = Boolean(
    previous &&
      allOps.some((o) => {
        const created = new Date(o.createdAt);
        const opDate = new Date(`${o.date}T00:00:00+03:00`);
        return created > previous.createdAt && opDate >= start && opDate < end;
      })
  );
  return {
    live: true as const,
    periodFrom: input.periodFrom,
    periodTo: input.periodTo,
    contract: contract
      ? { id: contract.id, number: contract.number, title: contract.title, signedAt: contract.signedAt ? isoDate(contract.signedAt) : null }
      : null,
    contracts: contracts.map((c) => ({
      id: c.id,
      number: c.number,
      title: c.title,
      signedAt: c.signedAt ? isoDate(c.signedAt) : null,
    })),
    parties: { platform, carrier },
    summary,
    lines,
    trips: previewTripsFromOps(periodOps, trips),
    fingerprint,
    previousAct: previous
      ? {
          id: previous.id,
          number: previous.number,
          status: previous.status,
          version: previous.version,
          createdAt: previous.createdAt.toISOString(),
          fingerprint: previous.fingerprint,
          sameData: previous.fingerprint === fingerprint,
        }
      : null,
    warnings: {
      unclosedTrips,
      backdated,
    },
  };
}

async function nextActNumber(year: number) {
  const prefix = `AS-${year}-`;
  const rows = await prisma.reconciliationRequest.findMany({
    where: { number: { startsWith: prefix } },
    select: { number: true },
  });
  let max = 0;
  for (const row of rows) {
    const match = row.number?.match(/^AS-\d{4}-(\d{6})(?:-v\d+)?$/);
    if (!match) continue;
    const n = Number(match[1]);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(6, "0")}`;
}

export async function createAct(input: {
  session: SessionUser;
  companyId: string;
  periodFrom: string;
  periodTo: string;
  contractId?: string | null;
  forceNewVersion?: boolean;
}) {
  if (isPeriodToInFuture(input.periodTo)) {
    throw new Error("Нельзя сформировать официальный акт с датой окончания в будущем");
  }
  if (input.periodFrom > input.periodTo) {
    throw new Error("Дата начала позже даты окончания");
  }
  const preview = await buildPreview({
    companyId: input.companyId,
    periodFrom: input.periodFrom,
    periodTo: input.periodTo,
    contractId: input.contractId,
  });
  if (preview.previousAct?.sameData && !input.forceNewVersion) {
    const err = Object.assign(new Error("Акт уже сформирован"), {
      code: "DUPLICATE",
      existing: preview.previousAct as DuplicateInfo,
    });
    throw err;
  }
  const year = Number(input.periodFrom.slice(0, 4));
  const periodFrom = dateOnly(input.periodFrom);
  const periodTo = dateOnly(input.periodTo);
  const version = preview.previousAct ? preview.previousAct.version + 1 : 1;
  const parentActId = preview.previousAct?.id ?? null;
  const series = preview.previousAct?.number
    ? reconciliationSeriesNumber(preview.previousAct.number)
    : await nextActNumber(year);
  let number = version <= 1 ? series : `${series}-v${version}`;
  const summaryJson = {
    companyName: preview.parties.carrier.name,
    companyInn: preview.parties.carrier.inn,
    companyKpp: preview.parties.carrier.kpp,
    companyAddress: preview.parties.carrier.address,
    platformName: preview.parties.platform.name,
    platformInn: preview.parties.platform.inn,
    platformKpp: preview.parties.platform.kpp,
    platformAddress: preview.parties.platform.address,
    contractNumber: preview.contract?.number || null,
    contractDate: preview.contract?.signedAt || null,
    periodFrom: input.periodFrom,
    periodTo: input.periodTo,
    generatedAt: new Date().toISOString(),
    warnings: preview.warnings,
    parties: preview.parties,
  };

  const act = await prisma.$transaction(async (tx) => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const created = await tx.reconciliationRequest.create({
          data: {
            companyId: input.companyId,
            contractId: preview.contract?.id ?? null,
            number,
            version,
            parentActId,
            periodFrom,
            periodTo,
            status: "generated",
            fingerprint: preview.fingerprint,
            openingBalance: preview.summary.openingBalance,
            accruedAmount: preview.summary.accruedAmount,
            paidAmount: preview.summary.paidAmount,
            adjustmentAmount: preview.summary.adjustmentAmount,
            closingBalance: preview.summary.closingBalance,
            turnoverAmount: preview.summary.turnoverAmount,
            tripCount: preview.summary.tripCount,
            generatedById: input.session.id,
            summaryJson: summaryJson as Prisma.InputJsonValue,
            lines: {
              create: preview.lines.map((line) => ({
                sortOrder: line.sortOrder,
                lineKind: line.lineKind,
                date: line.date ? dateOnly(line.date) : null,
                documentType: line.documentType,
                documentNumber: line.documentNumber,
                description: line.description,
                debit: line.debit,
                credit: line.credit,
                balance: line.balance,
                sourceType: line.sourceType,
                sourceId: line.sourceId,
                tripId: line.tripId,
                payloadJson: (line.payload || undefined) as Prisma.InputJsonValue | undefined,
              })),
            },
            events: {
              create: {
                type: parentActId ? "reformulated" : "generated",
                actorName: input.session.fullName,
                actorRole: input.session.role,
                actorId: input.session.id,
                payloadJson: { version, parentActId } as Prisma.InputJsonValue,
              },
            },
          },
        });
        return created;
      } catch (error) {
        const code = typeof error === "object" && error && "code" in error ? String((error as { code: string }).code) : "";
        if (code !== "P2002") throw error;
        if (version > 1) throw error;
        number = await nextActNumber(year);
      }
    }
    throw new Error("Не удалось выдать номер акта");
  });

  await notifyCompanyUsers(
    input.companyId,
    "Акт сверки сформирован",
    `Сформирован акт ${act.number} за период ${formatDate(periodFrom)} — ${formatDate(periodTo)}.`,
    "/carrier/documents?type=reconciliation"
  );
  if (parentActId) {
    await notifyDispatchers(
      "Акт сверки переформирован",
      `${preview.parties.carrier.name}: новая версия ${act.number}.`,
      "/dispatcher/reconciliation"
    );
  }
  const loaded = await loadAct(act.id);
  if (!loaded) throw new Error("Акт не найден после формирования");
  return serializeAct(loaded);
}

export async function loadAct(id: string) {
  return prisma.reconciliationRequest.findUnique({
    where: { id },
    include: {
      company: { select: { id: true, companyName: true, inn: true, kpp: true, email: true } },
      contract: true,
      generatedBy: { select: { fullName: true } },
      agreedBy: { select: { fullName: true } },
      lines: { orderBy: { sortOrder: "asc" } },
      discrepancies: {
        include: {
          reportedBy: { select: { fullName: true } },
          takenBy: { select: { fullName: true } },
        },
        orderBy: { createdAt: "desc" },
      },
      events: { orderBy: { createdAt: "asc" } },
    },
  });
}

type LoadedAct = NonNullable<Awaited<ReturnType<typeof loadAct>>>;

export function serializeAct(act: LoadedAct) {
  const summaryJson = (act.summaryJson || {}) as Record<string, unknown>;
  const storedParties = summaryJson.parties as { platform: ReconciliationParty; carrier: ReconciliationParty } | undefined;
  const parties =
    storedParties ||
    ({
      platform: {
        name: String(summaryJson.platformName || "ООО «РУСИНВЕСТ-ЛОГИСТИК»"),
        inn: String(summaryJson.platformInn || ""),
        kpp: String(summaryJson.platformKpp || ""),
        address: String(summaryJson.platformAddress || ""),
      },
      carrier: {
        name: String(summaryJson.companyName || act.company.companyName),
        inn: String(summaryJson.companyInn || act.company.inn || ""),
        kpp: String(summaryJson.companyKpp || act.company.kpp || ""),
        address: String(summaryJson.companyAddress || ""),
      },
    } as { platform: ReconciliationParty; carrier: ReconciliationParty });
  return {
    id: act.id,
    number: act.number,
    version: act.version,
    parentActId: act.parentActId,
    status: act.status,
    periodFrom: isoDate(act.periodFrom),
    periodTo: isoDate(act.periodTo),
    companyId: act.companyId,
    companyName: act.company.companyName,
    contract: act.contract
      ? { id: act.contract.id, number: act.contract.number, title: act.contract.title, signedAt: act.contract.signedAt ? isoDate(act.contract.signedAt) : null }
      : null,
    summary: {
      openingBalance: decimalToNumber(act.openingBalance),
      accruedAmount: decimalToNumber(act.accruedAmount),
      paidAmount: decimalToNumber(act.paidAmount),
      adjustmentAmount: decimalToNumber(act.adjustmentAmount),
      closingBalance: decimalToNumber(act.closingBalance),
      turnoverAmount: decimalToNumber(act.turnoverAmount),
      tripCount: act.tripCount,
    },
    fingerprint: act.fingerprint,
    generatedAt: act.createdAt.toISOString(),
    generatedByName: act.generatedBy?.fullName || "Система",
    sentAt: act.sentAt?.toISOString() || null,
    sentTo: act.sentTo,
    sentChannel: typeof ((act.events.find((e) => e.type === "sent")?.payloadJson || {}) as Record<string, unknown>).channel === "string"
      ? String(((act.events.find((e) => e.type === "sent")?.payloadJson || {}) as Record<string, unknown>).channel)
      : null,
    agreedAt: act.agreedAt?.toISOString() || null,
    agreedByName: act.agreedBy?.fullName || null,
    statusChangedAt: (act.events[act.events.length - 1]?.createdAt || act.updatedAt).toISOString(),
    parties,
    lines: act.lines.map((line) => ({
      id: line.id,
      sortOrder: line.sortOrder,
      lineKind: line.lineKind,
      date: line.date ? isoDate(line.date) : null,
      documentType: line.documentType,
      documentNumber: line.documentNumber,
      description: line.description,
      debit: decimalToNumber(line.debit),
      credit: decimalToNumber(line.credit),
      balance: decimalToNumber(line.balance),
      sourceType: line.sourceType,
      sourceId: line.sourceId,
      tripId: line.tripId,
      href: line.tripId
        ? `/carrier/trips/${line.tripId}`
        : line.sourceType === "payment"
          ? "/carrier/finance"
          : line.sourceType === "invoice"
            ? "/carrier/documents?type=upd"
            : null,
      payload: (line.payloadJson as Record<string, unknown> | null) || null,
    })),
    trips: act.lines
      .filter((l) => l.lineKind === "accrual" && l.tripId)
      .reduce<PreviewTrip[]>((acc, line) => {
        if (acc.some((t) => t.id === line.tripId)) return acc;
        const payload = (line.payloadJson || {}) as { orderNumber?: string; route?: string };
        acc.push({
          id: line.tripId as string,
          orderNumber: payload.orderNumber || line.documentNumber || "",
          route: payload.route || line.description,
          amount: decimalToNumber(line.debit),
          closingDocument: line.documentType && line.documentNumber ? `${DOCUMENT_TYPE_LABELS[line.documentType] || line.documentType} ${line.documentNumber}` : null,
          href: `/carrier/trips/${line.tripId}`,
        });
        return acc;
      }, []),
    discrepancies: act.discrepancies.map((d) => ({
      id: d.id,
      status: d.status,
      amount: decimalToNumber(d.amount),
      comment: d.comment,
      fileName: d.fileName,
      hasFile: Boolean(d.filePath),
      reportedByName: d.reportedBy.fullName,
      takenByName: d.takenBy?.fullName || null,
      takenAt: d.takenAt?.toISOString() || null,
      resolvedAt: d.resolvedAt?.toISOString() || null,
      resolutionNote: d.resolutionNote,
      createdAt: d.createdAt.toISOString(),
    })),
    events: act.events.map((e) => {
      const payload = (e.payloadJson || {}) as Record<string, unknown>;
      const isPlatform = e.actorRole === "admin" || e.actorRole === "dispatcher";
      return {
        id: e.id,
        type: e.type,
        actorName: e.actorName,
        actorRole: e.actorRole,
        actorOrg: isPlatform ? "РУСИНВЕСТ" : act.company.companyName,
        discrepancyId: e.discrepancyId,
        createdAt: e.createdAt.toISOString(),
        payload,
        version: typeof payload.version === "number" ? payload.version : act.version,
        comment: typeof payload.comment === "string" ? payload.comment : null,
      };
    }),
    warnings: (summaryJson.warnings as { unclosedTrips?: UnclosedTrip[]; backdated?: boolean } | undefined) || { unclosedTrips: [], backdated: false },
  };
}

export async function listActs(input: { companyId?: string; status?: string }) {
  const where: Prisma.ReconciliationRequestWhereInput = {};
  if (input.companyId) where.companyId = input.companyId;
  if (input.status && input.status !== "all") {
    if (input.status === "pending_approval") where.status = { in: ["sent", "pending_approval"] };
    else where.status = input.status;
  }
  const acts = await prisma.reconciliationRequest.findMany({
    where,
    include: {
      company: { select: { companyName: true } },
      contract: { select: { number: true } },
      discrepancies: { select: { id: true, status: true }, take: 1, orderBy: { createdAt: "desc" } },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
  return acts.map((act) => ({
    id: act.id,
    number: act.number,
    version: act.version,
    parentActId: act.parentActId,
    status: act.status,
    periodFrom: isoDate(act.periodFrom),
    periodTo: isoDate(act.periodTo),
    companyName: act.company.companyName,
    contractNumber: act.contract?.number || null,
    openingBalance: decimalToNumber(act.openingBalance),
    turnoverAmount: decimalToNumber(act.turnoverAmount),
    closingBalance: decimalToNumber(act.closingBalance),
    tripCount: act.tripCount,
    createdAt: act.createdAt.toISOString(),
    hasOpenDiscrepancy: act.discrepancies.some((d) => d.status === "reported" || d.status === "in_progress"),
  }));
}

export async function listContext(companyId: string) {
  const [organizations, contracts, carrier, platform, lastPayment, lastFinance] = await Promise.all([
    prisma.company.findMany({
      where: { id: companyId },
      select: { id: true, companyName: true, inn: true, email: true },
    }),
    listContracts(companyId),
    getCarrierParty(companyId),
    getPlatformParty(),
    prisma.payment.findFirst({
      where: { trip: { carrierCompanyId: companyId } },
      orderBy: { paidAt: "desc" },
      select: { paidAt: true, createdAt: true },
    }),
    prisma.financeRecord.findFirst({
      where: { trip: { carrierCompanyId: companyId } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);
  const stamps = [lastPayment?.paidAt, lastPayment?.createdAt, lastFinance?.createdAt].filter(Boolean) as Date[];
  const lastFinanceUpdatedAt = stamps.length ? new Date(Math.max(...stamps.map((d) => d.getTime()))).toISOString() : null;
  return {
    organizations,
    contracts: contracts.map((c) => ({
      id: c.id,
      number: c.number,
      title: c.title,
      signedAt: c.signedAt ? isoDate(c.signedAt) : null,
    })),
    parties: { carrier, platform },
    lastFinanceUpdatedAt,
  };
}

export async function markSent(actId: string, session: SessionUser, recipient: string, channel = "email") {
  const act = await prisma.reconciliationRequest.update({
    where: { id: actId },
    data: {
      status: "sent",
      sentAt: new Date(),
      sentTo: recipient,
      events: {
        create: {
          type: "sent",
          actorName: session.fullName,
          actorRole: session.role,
          actorId: session.id,
          payloadJson: { recipient, channel } as Prisma.InputJsonValue,
        },
      },
    },
  });
  await notifyCompanyUsers(act.companyId, "Акт сверки отправлен", `Акт ${act.number} отправлен: ${recipient}${channel ? ` (${channel})` : ""}.`, "/carrier/documents?type=reconciliation");
  await notifyDispatchers("Акт сверки отправлен", `${act.number} от ${recipient}.`, "/dispatcher/reconciliation");
  return serializeAct(await loadAct(actId) as LoadedAct);
}

export async function markAgreed(actId: string, session: SessionUser) {
  const current = await prisma.reconciliationRequest.findUnique({ where: { id: actId } });
  if (!current) throw new Error("Акт не найден");
  if (current.status === "discrepancy") throw new Error("Сначала закройте расхождения");
  if (current.status === "agreed" || current.status === "signed") {
    throw new Error("Акт уже согласован");
  }
  const isPlatform = PLATFORM_ROLES.includes(session.role);

  if (current.status === "sent") {
    const act = await prisma.reconciliationRequest.update({
      where: { id: actId },
      data: {
        status: "pending_approval",
        events: {
          create: {
            type: "carrier_confirmed",
            actorName: session.fullName,
            actorRole: session.role,
            actorId: session.id,
            payloadJson: { version: current.version } as Prisma.InputJsonValue,
          },
        },
      },
    });
    await notifyCompanyUsers(act.companyId, "Акт подтверждён перевозчиком", `Акт ${act.number} подтверждён. Ожидается согласование РУСИНВЕСТ.`, "/carrier/documents?type=reconciliation");
    await notifyDispatchers("Акт сверки подтверждён перевозчиком", `Акт ${act.number} ожидает согласования РУСИНВЕСТ.`, "/dispatcher/reconciliation");
    return serializeAct(await loadAct(actId) as LoadedAct);
  }

  if (current.status === "pending_approval") {
    if (!isPlatform) {
      throw new Error("Акт уже подтверждён перевозчиком. Согласование выполняет РУСИНВЕСТ");
    }
    const act = await prisma.reconciliationRequest.update({
      where: { id: actId },
      data: {
        status: "agreed",
        agreedAt: new Date(),
        agreedById: session.id,
        events: {
          create: {
            type: "agreed",
            actorName: session.fullName,
            actorRole: session.role,
            actorId: session.id,
            payloadJson: { version: current.version } as Prisma.InputJsonValue,
          },
        },
      },
    });
    await notifyCompanyUsers(act.companyId, "Акт сверки согласован", `Акт ${act.number} согласован РУСИНВЕСТ.`, "/carrier/documents?type=reconciliation");
    await notifyDispatchers("Акт сверки согласован", `Акт ${act.number} согласован.`, "/dispatcher/reconciliation");
    return serializeAct(await loadAct(actId) as LoadedAct);
  }

  throw new Error("Сначала отправьте акт, затем подтвердите его со стороны перевозчика");
}

export async function reportDiscrepancy(input: {
  actId: string;
  session: SessionUser;
  amount: number;
  comment: string;
  file?: { buffer: Buffer; fileName: string; mimeType: string; size: number } | null;
}) {
  if (!input.comment.trim()) throw new Error("Укажите комментарий к расхождению");
  if (!Number.isFinite(input.amount)) throw new Error("Укажите сумму расхождения");
  let filePath: string | null = null;
  let fileName: string | null = null;
  if (input.file) {
    const dir = path.join(UPLOAD_DIR, "reconciliation");
    await mkdir(dir, { recursive: true });
    const stored = `${input.actId}-${Date.now()}-${input.file.fileName.replace(/[^\w.\-а-яА-ЯёЁ]+/g, "_")}`;
    await writeFile(path.join(dir, stored), input.file.buffer);
    filePath = path.join("reconciliation", stored);
    fileName = input.file.fileName;
  }
  await prisma.$transaction(async (tx) => {
    const disc = await tx.reconciliationDiscrepancy.create({
      data: {
        actId: input.actId,
        amount: roundMoney(input.amount),
        comment: input.comment.trim(),
        fileName,
        filePath,
        fileSize: input.file?.size ?? null,
        mimeType: input.file?.mimeType ?? null,
        reportedById: input.session.id,
        status: "reported",
      },
    });
    await tx.reconciliationRequest.update({
      where: { id: input.actId },
      data: { status: "discrepancy" },
    });
    await tx.reconciliationActEvent.create({
      data: {
        actId: input.actId,
        discrepancyId: disc.id,
        type: "discrepancy_reported",
        actorName: input.session.fullName,
        actorRole: input.session.role,
        actorId: input.session.id,
        payloadJson: { amount: roundMoney(input.amount), comment: input.comment.trim(), fileName } as Prisma.InputJsonValue,
      },
    });
  });
  const loaded = await loadAct(input.actId);
  if (loaded) {
    await notifyDispatchers(
      "Расхождение по акту сверки",
      `${loaded.company.companyName}: акт ${loaded.number}. Требуется действие бухгалтера.`,
      "/dispatcher/reconciliation"
    );
    await notifyCompanyUsers(
      loaded.companyId,
      "Сообщение о расхождении принято",
      `По акту ${loaded.number} зафиксировано расхождение.`,
      "/carrier/documents?type=reconciliation"
    );
  }
  return serializeAct(loaded as LoadedAct);
}

export async function takeDiscrepancy(input: { actId: string; discrepancyId: string; session: SessionUser }) {
  await prisma.reconciliationDiscrepancy.update({
    where: { id: input.discrepancyId },
    data: { status: "in_progress", takenById: input.session.id, takenAt: new Date() },
  });
  await prisma.reconciliationActEvent.create({
    data: {
      actId: input.actId,
      discrepancyId: input.discrepancyId,
      type: "taken_in_work",
      actorName: input.session.fullName,
      actorRole: input.session.role,
      actorId: input.session.id,
    },
  });
  const loaded = await loadAct(input.actId);
  if (loaded) {
    await notifyCompanyUsers(
      loaded.companyId,
      "Расхождение взято в работу",
      `Бухгалтер РУСИНВЕСТ взял в работу расхождение по акту ${loaded.number}.`,
      "/carrier/documents?type=reconciliation"
    );
  }
  return serializeAct(loaded as LoadedAct);
}

export async function resolveDiscrepancy(input: { actId: string; discrepancyId: string; session: SessionUser; note?: string; reject?: boolean }) {
  await prisma.reconciliationDiscrepancy.update({
    where: { id: input.discrepancyId },
    data: {
      status: input.reject ? "rejected" : "resolved",
      resolvedAt: new Date(),
      resolutionNote: input.note?.trim() || null,
    },
  });
  await prisma.reconciliationActEvent.create({
    data: {
      actId: input.actId,
      discrepancyId: input.discrepancyId,
      type: input.reject ? "cancelled" : "resolved",
      actorName: input.session.fullName,
      actorRole: input.session.role,
      actorId: input.session.id,
      payloadJson: { note: input.note || null } as Prisma.InputJsonValue,
    },
  });
  const loaded = await loadAct(input.actId);
  if (loaded) {
    await notifyCompanyUsers(
      loaded.companyId,
      input.reject ? "Расхождение отклонено" : "Расхождение обработано",
      `По акту ${loaded.number} ${input.reject ? "расхождение отклонено" : "данные исправлены. Сформируйте новую версию акта"}.`,
      "/carrier/documents?type=reconciliation"
    );
  }
  return serializeAct(loaded as LoadedAct);
}

/** Заготовка на будущее: ежемесячное автоформирование акта за предыдущий месяц. */
export async function generatePreviousMonthActsForCarriers() {
  return { skipped: true, reason: "Автоформирование будет включено отдельным регламентом." };
}

export async function assertActAccess(session: SessionUser, act: { companyId: string }) {
  if (PLATFORM_ROLES.includes(session.role)) return;
  if (act.companyId !== session.companyId) throw new Error("FORBIDDEN");
}
