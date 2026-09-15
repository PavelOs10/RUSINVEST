import { Prisma, type PrismaClient } from "@prisma/client";
import prisma from "@/lib/prisma";
import { decimalToNumber, kopecksToRubles } from "@/lib/utils";
import { TRIP_MONEY_SETTLEMENT_METHOD } from "@/lib/trip-money";
import {
  CREDIT_TYPES,
  LEDGER_TYPES,
  ledgerStatusLabel,
  ledgerTypeLabel,
  type LedgerStatus,
  type LedgerType,
} from "@/lib/nominal-account-types";

export {
  CREDIT_TYPES,
  HISTORY_PERIODS,
  LEDGER_STATUSES,
  LEDGER_TYPES,
  LEDGER_TYPE_LABELS,
  LEDGER_TYPE_GROUPS,
  LEDGER_INCOME_TYPES,
  LEDGER_EXPENSE_TYPES,
  LEDGER_SETTLEMENT_TYPES,
  QUICK_TYPE_FILTERS,
  ledgerStatusLabel,
  ledgerTypeLabel,
} from "@/lib/nominal-account-types";
export type { LedgerStatus, LedgerType } from "@/lib/nominal-account-types";

type Db = PrismaClient | Prisma.TransactionClient;

const TRIP_MONEY_TYPE_BY_CATEGORY: Record<string, LedgerType> = {
  gsm: "gsm",
  platon: "platon",
  avtodor: "avtodor",
  spare_parts: "spare_parts",
  tires: "spare_parts",
  repair: "repair",
  maintenance: "repair",
  other: "trip_money",
};

function roundMoney(n: number) {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function asType(value: string): LedgerType {
  return (LEDGER_TYPES.some((t) => t.value === value) ? value : "other") as LedgerType;
}

function signedAmount(type: LedgerType, amount: number) {
  const abs = Math.abs(amount);
  if (!abs) return 0;
  return CREDIT_TYPES.has(type) ? abs : -abs;
}

function kindForType(type: LedgerType) {
  if (type === "topup") return "topup";
  if (type === "withdrawal") return "payout";
  if (type === "commission") return "fee";
  if (CREDIT_TYPES.has(type)) return "topup";
  return "payout";
}

export async function writePlatformActionLog(
  db: Db,
  input: {
    companyId: string;
    userId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    summary: string;
    payload?: Prisma.InputJsonValue;
  }
) {
  await db.platformActionLog.create({
    data: {
      companyId: input.companyId,
      userId: input.userId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      summary: input.summary,
      payload: input.payload ?? Prisma.JsonNull,
    },
  });
}

export async function getOrCreateNominalAccount(companyId: string, db: Db = prisma) {
  let account = await db.bankAccount.findUnique({
    where: { companyId },
    include: { settlementAccounts: { orderBy: { createdAt: "asc" } } },
  });
  if (!account) {
    account = await db.bankAccount.create({
      data: {
        companyId,
        title: "Номинальный счет",
        workingCapitalLimit: 0,
      },
      include: { settlementAccounts: true },
    });
  }
  return account;
}

async function nextOperationNumber(accountId: string, db: Db) {
  const last = await db.bankTransaction.findFirst({
    where: { accountId, operationNumber: { startsWith: "NS-" } },
    orderBy: { createdAt: "desc" },
    select: { operationNumber: true },
  });
  const year = new Date().getFullYear();
  const match = last?.operationNumber.match(/NS-\d{4}-(\d+)/);
  const next = match ? Number(match[1]) + 1 : 1;
  return `NS-${year}-${String(next).padStart(5, "0")}`;
}

export type LedgerEventInput = {
  companyId: string;
  type: LedgerType;
  amount: number;
  occurredAt?: Date;
  counterparty?: string | null;
  tripId?: string | null;
  tripNumber?: string | null;
  vehicleLabel?: string | null;
  purpose: string;
  status?: LedgerStatus;
  errorReason?: string | null;
  source: string;
  sourceId: string;
  sourceUrl?: string | null;
  documentPath?: string | null;
  documentName?: string | null;
  isReversal?: boolean;
  reversesId?: string | null;
  /** Если true — amount уже со знаком и не нормализуется по типу. */
  amountSigned?: boolean;
};

export async function recordLedgerEvent(input: LedgerEventInput, db: Db = prisma) {
  const account = await getOrCreateNominalAccount(input.companyId, db);
  const type = asType(input.type);
  const amount = roundMoney(input.amountSigned ? input.amount : signedAmount(type, input.amount));
  const status: LedgerStatus = input.status ?? "executed";
  const title = input.purpose || ledgerTypeLabel(type);

  const existing = await db.bankTransaction.findUnique({
    where: {
      accountId_source_sourceId: {
        accountId: account.id,
        source: input.source,
        sourceId: input.sourceId,
      },
    },
  });

  if (existing) {
    const same =
      existing.type === type &&
      roundMoney(decimalToNumber(existing.amount)) === amount &&
      existing.status === status &&
      (existing.purpose || "") === (input.purpose || "") &&
      (existing.errorReason || null) === (input.errorReason ?? null);
    if (same) return existing;

    const updated = await db.bankTransaction.update({
      where: { id: existing.id },
      data: {
        type,
        kind: kindForType(type),
        title,
        subtitle: input.counterparty ?? existing.subtitle,
        amount,
        occurredAt: input.occurredAt ?? existing.occurredAt,
        counterparty: input.counterparty ?? existing.counterparty,
        tripId: input.tripId ?? existing.tripId,
        tripNumber: input.tripNumber ?? existing.tripNumber,
        vehicleLabel: input.vehicleLabel ?? existing.vehicleLabel,
        purpose: input.purpose,
        status,
        errorReason: input.errorReason ?? null,
        sourceUrl: input.sourceUrl ?? existing.sourceUrl,
        documentPath: input.documentPath ?? existing.documentPath,
        documentName: input.documentName ?? existing.documentName,
      },
    });
    await recomputeAccountBalances(account.id, db);
    return updated;
  }

  const currentBalance = decimalToNumber(account.balance);
  const applies = status === "executed";
  const balanceBefore = currentBalance;
  const balanceAfter = applies ? roundMoney(currentBalance + amount) : currentBalance;
  const operationNumber = await nextOperationNumber(account.id, db);

  const created = await db.bankTransaction.create({
    data: {
      accountId: account.id,
      operationNumber,
      type,
      kind: kindForType(type),
      title,
      subtitle: input.counterparty ?? null,
      amount,
      occurredAt: input.occurredAt ?? new Date(),
      counterparty: input.counterparty ?? null,
      tripId: input.tripId ?? null,
      tripNumber: input.tripNumber ?? null,
      vehicleLabel: input.vehicleLabel ?? null,
      purpose: input.purpose,
      status,
      errorReason: input.errorReason ?? null,
      source: input.source,
      sourceId: input.sourceId,
      sourceUrl: input.sourceUrl ?? null,
      balanceBefore,
      balanceAfter,
      documentPath: input.documentPath ?? null,
      documentName: input.documentName ?? null,
      isReversal: input.isReversal ?? false,
      reversesId: input.reversesId ?? null,
    },
  });

  await recomputeAccountBalances(account.id, db);
  return created;
}

export async function reverseLedgerEvent(
  input: {
    companyId: string;
    source: string;
    sourceId: string;
    reason?: string | null;
    occurredAt?: Date;
  },
  db: Db = prisma
) {
  const account = await getOrCreateNominalAccount(input.companyId, db);
  const original = await db.bankTransaction.findUnique({
    where: {
      accountId_source_sourceId: {
        accountId: account.id,
        source: input.source,
        sourceId: input.sourceId,
      },
    },
  });
  if (!original) return null;
  if (original.isReversal) return original;

  const reversalSource = `${input.source}:reversal`;
  return recordLedgerEvent(
    {
      companyId: input.companyId,
      type: asType(original.type),
      amount: -decimalToNumber(original.amount),
      occurredAt: input.occurredAt,
      counterparty: original.counterparty,
      tripId: original.tripId,
      tripNumber: original.tripNumber,
      vehicleLabel: original.vehicleLabel,
      purpose: `Корректировка: ${original.purpose || original.title}${input.reason ? ` (${input.reason})` : ""}`,
      status: "executed",
      source: reversalSource,
      sourceId: input.sourceId,
      sourceUrl: original.sourceUrl,
      isReversal: true,
      reversesId: original.id,
      amountSigned: true,
    },
    db
  );
}

export async function recomputeAccountBalances(accountId: string, db: Db = prisma) {
  const account = await db.bankAccount.findUnique({
    where: { id: accountId },
    select: { id: true, companyId: true, workingCapitalLimit: true, preapprovedAmount: true },
  });
  if (!account) return;

  const txs = await db.bankTransaction.findMany({
    where: { accountId },
    select: { amount: true, type: true, status: true },
    orderBy: { occurredAt: "asc" },
  });

  let balance = 0;
  let processingHold = 0;
  let financingDisbursed = 0;
  let financingRepaid = 0;

  for (const tx of txs) {
    const amount = decimalToNumber(tx.amount);
    if (tx.status === "executed") {
      balance += amount;
      if (tx.type === "working_capital") financingDisbursed += Math.max(0, amount);
      if (tx.type === "repayment") financingRepaid += Math.abs(amount);
    } else if (tx.status === "processing" && amount < 0) {
      processingHold += Math.abs(amount);
    }
  }

  const pendingTripMoney = await db.tripMoneyRequest.aggregate({
    where: {
      companyId: account.companyId,
      status: { in: ["pending_review", "needs_data", "to_pay"] },
    },
    _sum: { amount: true },
  });
  const tripMoneyReserved = decimalToNumber(pendingTripMoney._sum.amount);

  const reserved = roundMoney(processingHold + tripMoneyReserved);
  const financingDebt = roundMoney(Math.max(0, financingDisbursed - financingRepaid));
  // Остаток ОС = выдача минус погашения; иначе «использовано» не уменьшается после возврата.
  const used = financingDebt;
  const limit = roundMoney(
    Math.max(decimalToNumber(account.workingCapitalLimit), decimalToNumber(account.preapprovedAmount), used)
  );
  const available = roundMoney(Math.max(0, balance - reserved));

  await db.bankAccount.update({
    where: { id: accountId },
    data: {
      balance: new Prisma.Decimal(roundMoney(balance)),
      availableForTransfer: new Prisma.Decimal(available),
      reservedAmount: new Prisma.Decimal(reserved),
      financingDebt: new Prisma.Decimal(financingDebt),
      workingCapitalUsed: new Prisma.Decimal(used),
      workingCapitalLimit: new Prisma.Decimal(limit),
    },
  });

  let running = 0;
  const ordered = await db.bankTransaction.findMany({
    where: { accountId },
    orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
    select: { id: true, amount: true, status: true, balanceBefore: true, balanceAfter: true },
  });
  for (const tx of ordered) {
    const amount = decimalToNumber(tx.amount);
    const before = running;
    if (tx.status === "executed") running = roundMoney(running + amount);
    const after = tx.status === "executed" ? running : before;
    if (decimalToNumber(tx.balanceBefore) !== before || decimalToNumber(tx.balanceAfter) !== after) {
      await db.bankTransaction.update({
        where: { id: tx.id },
        data: { balanceBefore: before, balanceAfter: after },
      });
    }
  }
}

function vehicleLabelOf(vehicle: { truckNumber: string; makeModel: string | null } | null | undefined) {
  if (!vehicle) return null;
  return [vehicle.makeModel, vehicle.truckNumber].filter(Boolean).join(" · ") || vehicle.truckNumber;
}

export async function syncNominalAccountFromModules(companyId: string) {
  await getOrCreateNominalAccount(companyId);

  const trips = await prisma.trip.findMany({
    where: { carrierCompanyId: companyId },
    select: {
      id: true,
      startCity: true,
      endCity: true,
      order: { select: { orderNumber: true, cargoName: true, shipperCompany: { select: { companyName: true } } } },
      assignedVehicle: { select: { truckNumber: true, makeModel: true } },
      payments: {
        select: {
          id: true,
          amountKopecks: true,
          method: true,
          paidAt: true,
          payerName: true,
          comment: true,
          filePath: true,
          fileName: true,
        },
      },
    },
  });

  for (const trip of trips) {
    const tripNumber = trip.order.orderNumber;
    const vehicleLabel = vehicleLabelOf(trip.assignedVehicle);
    const route = [trip.startCity, trip.endCity].filter(Boolean).join(" — ");
    for (const payment of trip.payments) {
      if (payment.method === TRIP_MONEY_SETTLEMENT_METHOD) continue;
      await recordLedgerEvent({
        companyId,
        type: "trip_income",
        amount: kopecksToRubles(payment.amountKopecks),
        occurredAt: payment.paidAt,
        counterparty: payment.payerName || trip.order.shipperCompany?.companyName || "Заказчик",
        tripId: trip.id,
        tripNumber,
        vehicleLabel,
        purpose: payment.comment || (route ? `Перевозка ${route}` : `Оплата рейса ${tripNumber}`),
        status: "executed",
        source: "payment",
        sourceId: payment.id,
        sourceUrl: `/carrier/trips/${trip.id}`,
        documentPath: payment.filePath,
        documentName: payment.fileName,
      });
    }
  }

  const existingPaymentIds = new Set(
    trips.flatMap((t) => t.payments.filter((p) => p.method !== TRIP_MONEY_SETTLEMENT_METHOD).map((p) => p.id))
  );
  const staleIncome = await prisma.bankTransaction.findMany({
    where: { account: { companyId }, source: "payment", isReversal: false },
    select: { sourceId: true },
  });
  for (const row of staleIncome) {
    if (!existingPaymentIds.has(row.sourceId)) {
      await reverseLedgerEvent({ companyId, source: "payment", sourceId: row.sourceId, reason: "Платёж отменён" });
    }
  }

  const tripMoneyPayments = await prisma.tripMoneyPayment.findMany({
    where: { companyId },
    include: {
      request: { select: { category: true, number: true, paymentPurpose: true } },
      trip: {
        select: {
          id: true,
          order: { select: { orderNumber: true } },
          assignedVehicle: { select: { truckNumber: true, makeModel: true } },
        },
      },
    },
  });

  for (const payment of tripMoneyPayments) {
    const type = TRIP_MONEY_TYPE_BY_CATEGORY[payment.request.category] ?? "trip_money";
    const vehicleLabel = vehicleLabelOf(payment.trip.assignedVehicle);
    const payload = {
      companyId,
      type,
      amount: decimalToNumber(payment.amount),
      occurredAt: payment.paidAt,
      counterparty: payment.recipientName,
      tripId: payment.tripId,
      tripNumber: payment.trip.order.orderNumber,
      vehicleLabel,
      purpose: payment.purpose || payment.request.paymentPurpose,
      source: "trip_money" as const,
      sourceId: payment.id,
      sourceUrl: `/carrier/financing/express?tripId=${payment.tripId}&requestId=${payment.requestId}`,
      documentPath: payment.paymentDocPath,
      documentName: payment.paymentDocName,
    };
    if (payment.status === "paid") {
      await recordLedgerEvent({ ...payload, status: "executed" });
    } else if (payment.status === "refunded" || payment.status === "cancelled") {
      await recordLedgerEvent({ ...payload, status: "executed" });
      await reverseLedgerEvent({
        companyId,
        source: "trip_money",
        sourceId: payment.id,
        reason: payment.refundReason || "Возврат / отмена оплаты расхода",
        occurredAt: payment.refundedAt ?? undefined,
      });
    }
  }

  const apps = await prisma.financingApplication.findMany({
    where: { companyId, kind: { in: ["working_capital", "credit_line"] } },
  });
  for (const app of apps) {
    const amount = decimalToNumber(app.amount);
    if (!amount) continue;
    const payload = app.payloadJson as { stage?: string } | null;
    const disbursed =
      app.status === "completed" ||
      payload?.stage === "funds_disbursed" ||
      payload?.stage === "contract_signed";
    if (disbursed) {
      await recordLedgerEvent({
        companyId,
        type: "working_capital",
        amount,
        occurredAt: app.updatedAt,
        counterparty: "РУСИНВЕСТ",
        purpose: "Оборотные средства — предоставление финансирования",
        status: "executed",
        source: "financing",
        sourceId: app.id,
        sourceUrl: "/carrier/financing/working-capital",
      });
    } else if (app.status === "rejected" || app.status === "cancelled") {
      await reverseLedgerEvent({
        companyId,
        source: "financing",
        sourceId: app.id,
        reason: app.adminComment || "Заявка отменена",
      });
    }
  }

  const account = await prisma.bankAccount.findUnique({ where: { companyId } });
  if (account) await recomputeAccountBalances(account.id);
}

export type LedgerFilters = {
  q?: string;
  types?: string[];
  status?: string;
  trip?: string;
  vehicle?: string;
  counterparty?: string;
  from?: Date | null;
  to?: Date | null;
  tripIds?: string[];
  historyPeriod?: string | null;
};

export function buildLedgerWhere(accountId: string, filters: LedgerFilters): Prisma.BankTransactionWhereInput {
  const where: Prisma.BankTransactionWhereInput = { accountId };
  const and: Prisma.BankTransactionWhereInput[] = [];

  if (filters.types?.length) {
    and.push({ type: { in: filters.types } });
  }
  if (filters.status) {
    and.push({ status: filters.status });
  }
  if (filters.from) {
    and.push({ occurredAt: { gte: filters.from } });
  }
  if (filters.to) {
    and.push({ occurredAt: { lte: filters.to } });
  }
  if (filters.trip?.trim()) {
    and.push({
      OR: [
        { tripNumber: { contains: filters.trip.trim(), mode: "insensitive" } },
        { tripId: { contains: filters.trip.trim(), mode: "insensitive" } },
      ],
    });
  }
  if (filters.vehicle?.trim()) {
    and.push({ vehicleLabel: { contains: filters.vehicle.trim(), mode: "insensitive" } });
  }
  if (filters.counterparty?.trim()) {
    and.push({ counterparty: { contains: filters.counterparty.trim(), mode: "insensitive" } });
  }
  if (filters.q?.trim()) {
    const q = filters.q.trim();
    const amount = Number(q.replace(/\s/g, "").replace(",", "."));
    const or: Prisma.BankTransactionWhereInput[] = [
      { tripNumber: { contains: q, mode: "insensitive" } },
      { vehicleLabel: { contains: q, mode: "insensitive" } },
      { counterparty: { contains: q, mode: "insensitive" } },
      { purpose: { contains: q, mode: "insensitive" } },
      { title: { contains: q, mode: "insensitive" } },
      { subtitle: { contains: q, mode: "insensitive" } },
      { operationNumber: { contains: q, mode: "insensitive" } },
    ];
    if (filters.tripIds?.length) {
      or.push({ tripId: { in: filters.tripIds } });
    }
    if (Number.isFinite(amount) && amount !== 0) {
      or.push({ amount: { equals: new Prisma.Decimal(Math.abs(amount)) } });
      or.push({ amount: { equals: new Prisma.Decimal(-Math.abs(amount)) } });
    }
    and.push({ OR: or });
  }

  if (and.length) where.AND = and;
  return where;
}

export function serializeTransaction(tx: {
  id: string;
  operationNumber: string;
  type: string;
  kind: string;
  title: string;
  subtitle: string | null;
  amount: Prisma.Decimal | number;
  occurredAt: Date;
  counterparty: string | null;
  tripId: string | null;
  tripNumber: string | null;
  vehicleLabel: string | null;
  purpose: string;
  status: string;
  errorReason: string | null;
  source: string;
  sourceId: string;
  sourceUrl: string | null;
  balanceBefore: Prisma.Decimal | number;
  balanceAfter: Prisma.Decimal | number;
  documentPath: string | null;
  documentName: string | null;
  isReversal: boolean;
  createdAt: Date;
}) {
  const amount = decimalToNumber(tx.amount);
  return {
    id: tx.id,
    operationNumber: tx.operationNumber,
    type: tx.type,
    typeLabel: ledgerTypeLabel(tx.type),
    kind: tx.kind,
    title: tx.title,
    subtitle: tx.subtitle,
    amount,
    occurredAt: tx.occurredAt.toISOString(),
    counterparty: tx.counterparty,
    tripId: tx.tripId,
    tripNumber: tx.tripNumber,
    vehicleLabel: tx.vehicleLabel,
    purpose: tx.purpose || tx.title,
    status: tx.status,
    statusLabel: ledgerStatusLabel(tx.status, tx.type),
    errorReason: tx.errorReason,
    source: tx.source,
    sourceId: tx.sourceId,
    sourceUrl: tx.sourceUrl,
    balanceBefore: decimalToNumber(tx.balanceBefore),
    balanceAfter: decimalToNumber(tx.balanceAfter),
    hasDocument: Boolean(tx.documentPath),
    documentName: tx.documentName,
    isReversal: tx.isReversal,
    createdAt: tx.createdAt.toISOString(),
  };
}

export function monthRange(now = new Date()) {
  const from = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  return { from, to };
}

function moscowYmd(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: n("year"), month: n("month"), day: n("day") };
}

function atMoscow(year: number, month: number, day: number, end = false) {
  const time = end ? "23:59:59.999" : "00:00:00.000";
  return new Date(
    `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${time}+03:00`
  );
}

function addCalendarDays(year: number, month: number, day: number, delta: number) {
  const dt = new Date(Date.UTC(year, month - 1, day + delta));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

export function parseLedgerDate(value: string | null | undefined, endOfDay = false) {
  if (!value) return null;
  const d = new Date(endOfDay && !value.includes("T") ? `${value}T23:59:59` : value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Интервал истории номинального счёта (календарь — Europe/Moscow). */
export function resolveHistoryPeriod(
  historyPeriod: string | null | undefined,
  fromParam?: string | null,
  toParam?: string | null,
  now = new Date()
): { from: Date | null; to: Date | null } {
  if (!historyPeriod) return { from: null, to: null };
  if (historyPeriod === "custom") {
    return { from: parseLedgerDate(fromParam), to: parseLedgerDate(toParam, true) };
  }

  const { year, month, day } = moscowYmd(now);

  if (historyPeriod === "today") {
    return { from: atMoscow(year, month, day), to: atMoscow(year, month, day, true) };
  }
  if (historyPeriod === "yesterday") {
    const y = addCalendarDays(year, month, day, -1);
    return { from: atMoscow(y.year, y.month, y.day), to: atMoscow(y.year, y.month, y.day, true) };
  }
  if (historyPeriod === "7d") {
    const from = addCalendarDays(year, month, day, -6);
    return { from: atMoscow(from.year, from.month, from.day), to: atMoscow(year, month, day, true) };
  }
  if (historyPeriod === "30d") {
    const from = addCalendarDays(year, month, day, -29);
    return { from: atMoscow(from.year, from.month, from.day), to: atMoscow(year, month, day, true) };
  }
  if (historyPeriod === "90d") {
    const from = addCalendarDays(year, month, day, -89);
    return { from: atMoscow(from.year, from.month, from.day), to: atMoscow(year, month, day, true) };
  }
  if (historyPeriod === "month") {
    const last = addCalendarDays(year, month + 1, 1, -1);
    return { from: atMoscow(year, month, 1), to: atMoscow(last.year, last.month, last.day, true) };
  }
  if (historyPeriod === "last_month") {
    const last = addCalendarDays(year, month, 1, -1);
    return { from: atMoscow(last.year, last.month, 1), to: atMoscow(last.year, last.month, last.day, true) };
  }
  if (historyPeriod === "year") {
    return { from: atMoscow(year, 1, 1), to: atMoscow(year, 12, 31, true) };
  }
  return { from: null, to: null };
}

export async function tripIdsMatchingSearch(companyId: string, q: string | undefined) {
  const query = q?.trim();
  if (!query) return [];
  const trips = await prisma.trip.findMany({
    where: {
      carrierCompanyId: companyId,
      OR: [
        { order: { orderNumber: { contains: query, mode: "insensitive" } } },
        { order: { carrierInternalNumber: { contains: query, mode: "insensitive" } } },
      ],
    },
    select: { id: true },
    take: 300,
  });
  return trips.map((t) => t.id);
}

export function filtersFromSearchParams(sp: URLSearchParams): LedgerFilters & { take: number; skip: number } {
  const types = (sp.get("types") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const historyPeriod = sp.get("historyPeriod") || "";
  const { from, to } = resolveHistoryPeriod(historyPeriod, sp.get("from"), sp.get("to"));
  const take = Math.min(100, Math.max(1, Number(sp.get("take") || 20)));
  const skip = Math.max(0, Number(sp.get("skip") || 0));
  return {
    q: sp.get("q") || undefined,
    types: types.length ? types : undefined,
    status: sp.get("status") || undefined,
    trip: sp.get("trip") || undefined,
    vehicle: sp.get("vehicle") || undefined,
    counterparty: sp.get("counterparty") || undefined,
    from,
    to,
    historyPeriod: historyPeriod || null,
    take,
    skip,
  };
}

export async function computeTurnover(accountId: string, from: Date, to: Date) {
  const txs = await prisma.bankTransaction.findMany({
    where: { accountId, status: "executed", occurredAt: { gte: from, lte: to } },
    select: { amount: true },
  });
  let inflow = 0;
  let outflow = 0;
  for (const tx of txs) {
    const amount = decimalToNumber(tx.amount);
    if (amount > 0) inflow += amount;
    else outflow += Math.abs(amount);
  }
  return {
    inflow: roundMoney(inflow),
    outflow: roundMoney(outflow),
    net: roundMoney(inflow - outflow),
    from: from.toISOString(),
    to: to.toISOString(),
  };
}

export async function getFinancePermission(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { canViewFinance: true, canManageFinance: true, role: true },
  });
  if (!user) return { canViewFinance: false, canManageFinance: false };
  if (user.role === "admin") return { canViewFinance: true, canManageFinance: true };
  return {
    canViewFinance: user.canViewFinance !== false,
    canManageFinance: user.canManageFinance !== false,
  };
}

export async function createWithdrawal(input: {
  companyId: string;
  userId: string;
  amount: number;
  settlementAccountId?: string | null;
}) {
  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Сумма вывода должна быть больше нуля");
  }

  const perms = await getFinancePermission(input.userId);
  if (!perms.canManageFinance) throw new Error("FORBIDDEN");

  const account = await getOrCreateNominalAccount(input.companyId);
  await recomputeAccountBalances(account.id);
  const fresh = await prisma.bankAccount.findUniqueOrThrow({ where: { id: account.id } });
  const available = decimalToNumber(fresh.availableForTransfer);
  if (amount > available) {
    throw new Error("Сумма вывода не может превышать «Доступно к выводу»");
  }
  if (fresh.singleOperationLimit != null && amount > decimalToNumber(fresh.singleOperationLimit)) {
    throw new Error("Сумма превышает лимит одной операции");
  }
  if (fresh.dailyWithdrawalLimit != null) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const today = await prisma.bankTransaction.aggregate({
      where: {
        accountId: fresh.id,
        type: "withdrawal",
        status: { in: ["processing", "executed"] },
        occurredAt: { gte: start },
      },
      _sum: { amount: true },
    });
    const already = Math.abs(decimalToNumber(today._sum.amount));
    if (already + amount > decimalToNumber(fresh.dailyWithdrawalLimit)) {
      throw new Error("Превышен дневной лимит вывода");
    }
  }

  const settlement =
    (input.settlementAccountId
      ? account.settlementAccounts.find((s) => s.id === input.settlementAccountId)
      : account.settlementAccounts.find((s) => s.isDefault)) || account.settlementAccounts[0];
  if (!settlement) {
    throw new Error("Не указан расчётный счёт для вывода");
  }

  const sourceId = `wd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const tx = await recordLedgerEvent({
    companyId: input.companyId,
    type: "withdrawal",
    amount,
    occurredAt: new Date(),
    counterparty: settlement.companyName,
    purpose: `Вывод на расчётный счёт ${settlement.accountNumber}`,
    status: "processing",
    source: "withdrawal",
    sourceId,
  });

  await writePlatformActionLog(prisma, {
    companyId: input.companyId,
    userId: input.userId,
    action: "withdrawal_created",
    entityType: "bank_transaction",
    entityId: tx.id,
    summary: `Создан вывод ${amount.toLocaleString("ru-RU")} ₽ на счёт ${settlement.accountNumber}`,
    payload: { amount, settlementAccountId: settlement.id, operationNumber: tx.operationNumber },
  });

  if (fresh.notifyOnWithdrawals) {
    await prisma.notification.create({
      data: {
        companyId: input.companyId,
        type: "nominal_account",
        title: "Вывод средств принят в обработку",
        body: `${amount.toLocaleString("ru-RU")} ₽ · ${tx.operationNumber}`,
        link: "/carrier/bank",
      },
    });
  }

  return tx;
}
