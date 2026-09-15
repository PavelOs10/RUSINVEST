import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { decimalToNumber } from "@/lib/utils";
import {
  normalizeWarehouseCategory,
  purchaseNeed,
  stockAvailability,
  type StockMovementType,
} from "@/lib/warehouse-options";

type Db = Prisma.TransactionClient | typeof prisma;

export const DEFAULT_WAREHOUSE_NAME = "Основной склад";

/**
 * Утверждённый метод средней стоимости — средневзвешенная (WAC).
 * newAvg = (qtyBefore * avgBefore + receiptQty * receiptPrice) / (qtyBefore + receiptQty)
 * Списание, резерв, перемещение и возврат без цены среднюю не пересчитывают.
 * Интерфейс формулу не выбирает.
 */
export function nextWeightedAverageCost(qtyBefore: number, avgBefore: number, receiptQty: number, receiptPrice: number) {
  const q0 = Math.max(0, qtyBefore);
  const q1 = receiptQty;
  if (q1 <= 0) return avgBefore;
  if (q0 <= 0) return receiptPrice;
  return (q0 * avgBefore + q1 * receiptPrice) / (q0 + q1);
}

function money(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return null;
  return new Prisma.Decimal(Math.round(n * 100) / 100);
}

function asQty(v: unknown) {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error("Укажите количество больше нуля");
  return n;
}

async function getPart(tx: Db, companyId: string, sparePartId: string) {
  const part = await tx.sparePart.findFirst({ where: { id: sparePartId, companyId } });
  if (!part) throw new Error("Позиция не найдена");
  return part;
}

async function getWarehouse(tx: Db, companyId: string, warehouseId: string) {
  const wh = await tx.warehouseLocation.findFirst({ where: { id: warehouseId, companyId, isActive: true } });
  if (!wh) throw new Error("Склад не найден");
  return wh;
}

export async function getOrCreateBalance(tx: Db, sparePartId: string, warehouseId: string, storageCell?: string | null) {
  const existing = await tx.sparePartBalance.findUnique({
    where: { sparePartId_warehouseId: { sparePartId, warehouseId } },
  });
  if (existing) {
    if (storageCell && !existing.storageCell) {
      return tx.sparePartBalance.update({
        where: { id: existing.id },
        data: { storageCell },
      });
    }
    return existing;
  }
  return tx.sparePartBalance.create({
    data: { sparePartId, warehouseId, quantity: 0, reservedQuantity: 0, storageCell: storageCell || null },
  });
}

export async function syncPartAggregates(tx: Db, sparePartId: string) {
  const [agg] = await tx.sparePartBalance.groupBy({
    by: ["sparePartId"],
    where: { sparePartId },
    _sum: { quantity: true, reservedQuantity: true },
  });
  const quantity = agg?._sum.quantity || 0;
  const reservedQuantity = agg?._sum.reservedQuantity || 0;
  const primary = await tx.sparePartBalance.findFirst({
    where: { sparePartId, quantity: { gt: 0 } },
    include: { warehouse: { select: { name: true } } },
    orderBy: { quantity: "desc" },
  });
  await tx.sparePart.update({
    where: { id: sparePartId },
    data: {
      quantity,
      reservedQuantity,
      warehouse: primary?.warehouse.name || undefined,
    },
  });
  return { quantity, reservedQuantity };
}

export async function ensureCompanyWarehouses(companyId: string, tx: Db = prisma) {
  const existing = await tx.warehouseLocation.findMany({
    where: { companyId },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  if (existing.length > 0) return existing;
  const created = await tx.warehouseLocation.create({
    data: { companyId, name: DEFAULT_WAREHOUSE_NAME, sortOrder: 0 },
  });
  return [created];
}

/** Переносит агрегированный остаток старых записей на баланс конкретного склада. */
export async function backfillPartBalances(companyId: string, tx: Db = prisma) {
  const warehouses = await ensureCompanyWarehouses(companyId, tx);
  const parts = await tx.sparePart.findMany({
    where: { companyId, balances: { none: {} } },
  });
  for (const part of parts) {
    const name = String(part.warehouse || "").trim() || DEFAULT_WAREHOUSE_NAME;
    let wh = warehouses.find((w) => w.name.toLowerCase() === name.toLowerCase());
    if (!wh) {
      wh = await tx.warehouseLocation.upsert({
        where: { companyId_name: { companyId, name } },
        update: {},
        create: { companyId, name, sortOrder: warehouses.length },
      });
      warehouses.push(wh);
    }
    await tx.sparePartBalance.create({
      data: {
        sparePartId: part.id,
        warehouseId: wh.id,
        quantity: part.quantity || 0,
        reservedQuantity: part.reservedQuantity || 0,
        storageCell: part.storageCell,
      },
    });
  }
}

export async function ensureWarehouseReady(companyId: string, tx: Db = prisma) {
  await ensureCompanyWarehouses(companyId, tx);
  await backfillPartBalances(companyId, tx);
}

export type MovementInput = {
  type: StockMovementType;
  sparePartId: string;
  quantity: number;
  fromWarehouseId?: string | null;
  toWarehouseId?: string | null;
  occurredAt?: Date | string | null;
  basis?: string | null;
  comment?: string | null;
  reason?: string | null;
  unitPrice?: number | null;
  problemId?: string | null;
  vehicleId?: string | null;
  tripId?: string | null;
  workOrderId?: string | null;
  reminderId?: string | null;
  completionId?: string | null;
  accidentId?: string | null;
  documentName?: string | null;
  documentPath?: string | null;
  storageCell?: string | null;
  /** Ответственный (ТЗ п.33); если пусто — текущий пользователь. */
  actorName?: string | null;
  purchaseId?: string | null;
  inventoryId?: string | null;
  bankTransactionId?: string | null;
};

async function writeMovement(
  tx: Prisma.TransactionClient,
  session: SessionUser,
  input: MovementInput & {
    quantityDelta: number;
    reservedDelta: number;
    quantityAfter: number;
    reservedAfter: number;
    unitPrice?: number | null;
    totalCost?: number | null;
  }
) {
  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();
  if (Number.isNaN(occurredAt.getTime())) throw new Error("Некорректная дата операции");
  return tx.sparePartMovement.create({
    data: {
      companyId: session.companyId,
      sparePartId: input.sparePartId,
      type: input.type,
      occurredAt,
      quantity: input.quantity,
      quantityDelta: input.quantityDelta,
      reservedDelta: input.reservedDelta,
      fromWarehouseId: input.fromWarehouseId || null,
      toWarehouseId: input.toWarehouseId || null,
      actorUserId: session.id,
      actorName: input.actorName?.trim() || session.fullName,
      basis: input.basis?.trim() || null,
      comment: input.comment?.trim() || null,
      reason: input.reason?.trim() || null,
      unitPrice: money(input.unitPrice),
      totalCost: money(input.totalCost),
      problemId: input.problemId || null,
      vehicleId: input.vehicleId || null,
      tripId: input.tripId || null,
      workOrderId: input.workOrderId || null,
      reminderId: input.reminderId || null,
      completionId: input.completionId || null,
      accidentId: input.accidentId || null,
      documentName: input.documentName || null,
      documentPath: input.documentPath || null,
      purchaseId: input.purchaseId || null,
      inventoryId: input.inventoryId || null,
      bankTransactionId: input.bankTransactionId || null,
      quantityAfter: input.quantityAfter,
      reservedAfter: input.reservedAfter,
    },
  });
}

async function applyReceipt(tx: Prisma.TransactionClient, session: SessionUser, input: MovementInput) {
  const qty = asQty(input.quantity);
  const warehouseId = input.toWarehouseId || input.fromWarehouseId;
  if (!warehouseId) throw new Error("Укажите склад поступления");
  await getWarehouse(tx, session.companyId, warehouseId);
  const part = await getPart(tx, session.companyId, input.sparePartId);
  const bal = await getOrCreateBalance(tx, part.id, warehouseId, input.storageCell);
  const price = input.unitPrice != null && Number.isFinite(Number(input.unitPrice)) ? Number(input.unitPrice) : null;
  const qtyBefore = part.quantity || 0;
  const avgBefore = part.averageCost != null ? decimalToNumber(part.averageCost) : part.price != null ? decimalToNumber(part.price) : 0;
  const nextAvg = price != null ? nextWeightedAverageCost(qtyBefore, avgBefore, qty, price) : avgBefore;
  const next = await tx.sparePartBalance.update({
    where: { id: bal.id },
    data: { quantity: { increment: qty }, storageCell: input.storageCell || bal.storageCell },
  });
  await tx.sparePart.update({
    where: { id: part.id },
    data: {
      purchasePrice: price != null ? money(price) : undefined,
      price: price != null ? money(price) : undefined,
      averageCost: money(nextAvg),
      receivedAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
      supplier: input.basis && !part.supplier ? input.basis : undefined,
    },
  });
  await syncPartAggregates(tx, part.id);
  return writeMovement(tx, session, {
    ...input,
    type: "receipt",
    toWarehouseId: warehouseId,
    fromWarehouseId: null,
    quantity: qty,
    quantityDelta: qty,
    reservedDelta: 0,
    quantityAfter: next.quantity,
    reservedAfter: next.reservedQuantity,
    unitPrice: price,
    totalCost: price != null ? price * qty : nextAvg * qty,
  });
}

async function applyWriteOff(tx: Prisma.TransactionClient, session: SessionUser, input: MovementInput) {
  const qty = asQty(input.quantity);
  const warehouseId = input.fromWarehouseId;
  if (!warehouseId) throw new Error("Укажите склад списания");
  await getWarehouse(tx, session.companyId, warehouseId);
  const part = await getPart(tx, session.companyId, input.sparePartId);
  const bal = await getOrCreateBalance(tx, part.id, warehouseId);
  if (bal.quantity + 1e-9 < qty) throw new Error(`Недостаточно остатка на складе «${(await getWarehouse(tx, session.companyId, warehouseId)).name}»`);
  const unreserved = Math.max(0, bal.quantity - bal.reservedQuantity);
  const fromReserve = Math.max(0, qty - unreserved);
  const next = await tx.sparePartBalance.update({
    where: { id: bal.id },
    data: {
      quantity: { decrement: qty },
      reservedQuantity: { decrement: fromReserve },
    },
  });
  const avg = part.averageCost != null ? decimalToNumber(part.averageCost) : part.price != null ? decimalToNumber(part.price) : 0;
  await syncPartAggregates(tx, part.id);
  return writeMovement(tx, session, {
    ...input,
    type: "write_off",
    fromWarehouseId: warehouseId,
    toWarehouseId: null,
    quantity: qty,
    quantityDelta: -qty,
    reservedDelta: -fromReserve,
    quantityAfter: next.quantity,
    reservedAfter: next.reservedQuantity,
    unitPrice: avg,
    totalCost: avg * qty,
  });
}

async function applyTransfer(tx: Prisma.TransactionClient, session: SessionUser, input: MovementInput) {
  const qty = asQty(input.quantity);
  if (!input.fromWarehouseId || !input.toWarehouseId) throw new Error("Укажите склад-источник и склад-получатель");
  if (input.fromWarehouseId === input.toWarehouseId) throw new Error("Склады источника и получателя должны отличаться");
  await getWarehouse(tx, session.companyId, input.fromWarehouseId);
  await getWarehouse(tx, session.companyId, input.toWarehouseId);
  const part = await getPart(tx, session.companyId, input.sparePartId);
  const from = await getOrCreateBalance(tx, part.id, input.fromWarehouseId);
  const available = from.quantity - from.reservedQuantity;
  if (available + 1e-9 < qty) throw new Error("Нельзя переместить зарезервированный остаток — доступно меньше указанного количества");
  const to = await getOrCreateBalance(tx, part.id, input.toWarehouseId, input.storageCell);
  const fromNext = await tx.sparePartBalance.update({
    where: { id: from.id },
    data: { quantity: { decrement: qty } },
  });
  await tx.sparePartBalance.update({
    where: { id: to.id },
    data: { quantity: { increment: qty }, storageCell: input.storageCell || to.storageCell },
  });
  await syncPartAggregates(tx, part.id);
  const avg = part.averageCost != null ? decimalToNumber(part.averageCost) : part.price != null ? decimalToNumber(part.price) : 0;
  return writeMovement(tx, session, {
    ...input,
    type: "transfer",
    quantity: qty,
    quantityDelta: 0,
    reservedDelta: 0,
    quantityAfter: fromNext.quantity,
    reservedAfter: fromNext.reservedQuantity,
    unitPrice: avg,
    totalCost: avg * qty,
  });
}

async function applyReserve(tx: Prisma.TransactionClient, session: SessionUser, input: MovementInput) {
  const qty = asQty(input.quantity);
  const warehouseId = input.fromWarehouseId || input.toWarehouseId;
  if (!warehouseId) throw new Error("Укажите склад резерва");
  await getWarehouse(tx, session.companyId, warehouseId);
  const part = await getPart(tx, session.companyId, input.sparePartId);
  const bal = await getOrCreateBalance(tx, part.id, warehouseId);
  const available = bal.quantity - bal.reservedQuantity;
  if (available + 1e-9 < qty) throw new Error(`Недостаточно свободного остатка: доступно ${Math.max(0, available)}`);
  const next = await tx.sparePartBalance.update({
    where: { id: bal.id },
    data: { reservedQuantity: { increment: qty } },
  });
  await syncPartAggregates(tx, part.id);
  return writeMovement(tx, session, {
    ...input,
    type: "reserve",
    fromWarehouseId: warehouseId,
    toWarehouseId: null,
    quantity: qty,
    quantityDelta: 0,
    reservedDelta: qty,
    quantityAfter: next.quantity,
    reservedAfter: next.reservedQuantity,
  });
}

async function applyUnreserve(tx: Prisma.TransactionClient, session: SessionUser, input: MovementInput) {
  const qty = asQty(input.quantity);
  const warehouseId = input.fromWarehouseId || input.toWarehouseId;
  if (!warehouseId) throw new Error("Укажите склад резерва");
  const bal = await getOrCreateBalance(tx, input.sparePartId, warehouseId);
  const drop = Math.min(qty, bal.reservedQuantity);
  if (drop <= 0) throw new Error("Нет активного резерва для снятия");
  const next = await tx.sparePartBalance.update({
    where: { id: bal.id },
    data: { reservedQuantity: { decrement: drop } },
  });
  await syncPartAggregates(tx, input.sparePartId);
  return writeMovement(tx, session, {
    ...input,
    type: "unreserve",
    fromWarehouseId: warehouseId,
    quantity: drop,
    quantityDelta: 0,
    reservedDelta: -drop,
    quantityAfter: next.quantity,
    reservedAfter: next.reservedQuantity,
  });
}

async function applyReturn(tx: Prisma.TransactionClient, session: SessionUser, input: MovementInput) {
  const qty = asQty(input.quantity);
  const warehouseId = input.toWarehouseId || input.fromWarehouseId;
  if (!warehouseId) throw new Error("Укажите склад возврата");
  await getWarehouse(tx, session.companyId, warehouseId);
  const part = await getPart(tx, session.companyId, input.sparePartId);
  const bal = await getOrCreateBalance(tx, part.id, warehouseId, input.storageCell);
  const next = await tx.sparePartBalance.update({
    where: { id: bal.id },
    data: { quantity: { increment: qty } },
  });
  await syncPartAggregates(tx, part.id);
  const avg = part.averageCost != null ? decimalToNumber(part.averageCost) : part.price != null ? decimalToNumber(part.price) : 0;
  return writeMovement(tx, session, {
    ...input,
    type: "return",
    toWarehouseId: warehouseId,
    fromWarehouseId: input.fromWarehouseId || null,
    quantity: qty,
    quantityDelta: qty,
    reservedDelta: 0,
    quantityAfter: next.quantity,
    reservedAfter: next.reservedQuantity,
    unitPrice: avg,
    totalCost: avg * qty,
  });
}

async function applyAdjustment(tx: Prisma.TransactionClient, session: SessionUser, input: MovementInput) {
  const reason = String(input.reason || "").trim();
  if (reason.length < 3) throw new Error("Для корректировки укажите причину");
  const warehouseId = input.fromWarehouseId || input.toWarehouseId;
  if (!warehouseId) throw new Error("Укажите склад корректировки");
  await getWarehouse(tx, session.companyId, warehouseId);
  const part = await getPart(tx, session.companyId, input.sparePartId);
  const bal = await getOrCreateBalance(tx, part.id, warehouseId);
  const signed = Number(input.quantity);
  if (!Number.isFinite(signed) || signed === 0) throw new Error("Укажите ненулевое изменение количества");
  const nextQty = bal.quantity + signed;
  if (nextQty < 0) throw new Error("Корректировка уводит остаток в минус");
  if (nextQty < bal.reservedQuantity) throw new Error("Фактический остаток не может быть меньше резерва");
  const next = await tx.sparePartBalance.update({
    where: { id: bal.id },
    data: { quantity: nextQty },
  });
  await syncPartAggregates(tx, part.id);
  const avg = part.averageCost != null ? decimalToNumber(part.averageCost) : part.price != null ? decimalToNumber(part.price) : 0;
  return writeMovement(tx, session, {
    ...input,
    type: "adjustment",
    fromWarehouseId: warehouseId,
    toWarehouseId: signed > 0 ? warehouseId : null,
    quantity: Math.abs(signed),
    quantityDelta: signed,
    reservedDelta: 0,
    quantityAfter: next.quantity,
    reservedAfter: next.reservedQuantity,
    reason,
    unitPrice: avg,
    totalCost: avg * Math.abs(signed),
  });
}

export async function applyStockMovement(session: SessionUser, input: MovementInput, tx?: Prisma.TransactionClient) {
  const run = async (db: Prisma.TransactionClient) => {
    await ensureWarehouseReady(session.companyId, db);
    if (input.bankTransactionId) {
      const fin = await db.bankTransaction.findFirst({
        where: { id: input.bankTransactionId, account: { companyId: session.companyId }, isReversal: false },
        select: { id: true, operationNumber: true, title: true },
      });
      if (!fin) throw new Error("Финансовая операция не найдена — склад не создаёт дубль, укажите существующий документ");
      if (!input.basis?.trim()) {
        input.basis = `Фин. документ ${fin.operationNumber}`;
      }
    }
    switch (input.type) {
      case "receipt":
        return applyReceipt(db, session, input);
      case "write_off":
        return applyWriteOff(db, session, input);
      case "transfer":
        return applyTransfer(db, session, input);
      case "reserve":
        return applyReserve(db, session, input);
      case "unreserve":
        return applyUnreserve(db, session, input);
      case "return":
        return applyReturn(db, session, input);
      case "adjustment":
        return applyAdjustment(db, session, input);
      default:
        throw new Error("Неизвестный тип операции");
    }
  };
  if (tx) return run(tx);
  return prisma.$transaction((db) => run(db));
}

export async function pickWarehouseForPart(tx: Db, companyId: string, sparePartId: string, preferredId?: string | null) {
  if (preferredId) {
    const preferred = await tx.sparePartBalance.findFirst({
      where: { sparePartId, warehouseId: preferredId, warehouse: { companyId } },
    });
    if (preferred && preferred.quantity - preferred.reservedQuantity > 0) return preferred;
  }
  const rows = await tx.sparePartBalance.findMany({
    where: { sparePartId, warehouse: { companyId, isActive: true } },
    orderBy: { quantity: "desc" },
  });
  const withAvail = rows.find((r) => r.quantity - r.reservedQuantity > 0);
  return withAvail || rows[0] || null;
}

export type CreatePartInput = {
  name: string;
  article?: string | null;
  oem?: string | null;
  category?: string | null;
  manufacturer?: string | null;
  warehouseId?: string | null;
  warehouseName?: string | null;
  storageCell?: string | null;
  initialQty?: number | null;
  purchasePrice?: number | null;
  supplier?: string | null;
  receivedAt?: string | Date | null;
  minQuantity?: number | null;
  comment?: string | null;
  unit?: string | null;
  barcode?: string | null;
  plannedMileageKm?: number | null;
};

export async function createSparePartCard(session: SessionUser, body: CreatePartInput) {
  const name = String(body.name || "").trim();
  if (!name) throw new Error("Укажите наименование");
  const category = normalizeWarehouseCategory(body.category);
  const manufacturer = String(body.manufacturer || "").trim();
  if (!manufacturer) throw new Error("Укажите производителя");
  if (!body.category) throw new Error("Укажите категорию");

  return prisma.$transaction(async (tx) => {
    await ensureWarehouseReady(session.companyId, tx);
    let warehouseId = body.warehouseId || null;
    if (!warehouseId) {
      const nameWh = String(body.warehouseName || "").trim() || DEFAULT_WAREHOUSE_NAME;
      const wh = await tx.warehouseLocation.upsert({
        where: { companyId_name: { companyId: session.companyId, name: nameWh } },
        update: { isActive: true },
        create: { companyId: session.companyId, name: nameWh, sortOrder: 10 },
      });
      warehouseId = wh.id;
    } else {
      await getWarehouse(tx, session.companyId, warehouseId);
    }
    const article = String(body.article || "").trim() || null;
    const oem = String(body.oem || article || "").trim() || null;
    const price = body.purchasePrice != null && body.purchasePrice !== ("" as unknown) ? Number(body.purchasePrice) : null;
    const part = await tx.sparePart.create({
      data: {
        companyId: session.companyId,
        name,
        article,
        oem,
        category,
        manufacturer,
        unit: String(body.unit || "шт.").trim() || "шт.",
        price: price != null && Number.isFinite(price) ? money(price) : null,
        purchasePrice: price != null && Number.isFinite(price) ? money(price) : null,
        averageCost: price != null && Number.isFinite(price) ? money(price) : null,
        minQuantity: Number(body.minQuantity) > 0 ? Number(body.minQuantity) : 0,
        storageCell: String(body.storageCell || "").trim() || null,
        supplier: String(body.supplier || "").trim() || null,
        comment: String(body.comment || "").trim() || null,
        barcode: String(body.barcode || "").trim() || null,
        plannedMileageKm: body.plannedMileageKm != null && body.plannedMileageKm !== ("" as unknown) ? Number(body.plannedMileageKm) : null,
        warehouse: (await tx.warehouseLocation.findUnique({ where: { id: warehouseId } }))?.name || DEFAULT_WAREHOUSE_NAME,
        receivedAt: body.receivedAt ? new Date(body.receivedAt) : null,
      },
    });
    const initial = Number(body.initialQty) || 0;
    if (initial > 0) {
      await applyReceipt(tx, session, {
        type: "receipt",
        sparePartId: part.id,
        quantity: initial,
        toWarehouseId: warehouseId,
        unitPrice: price,
        basis: body.supplier ? `Поставщик: ${body.supplier}` : "Первичный приход",
        comment: "Первичный приход при создании карточки",
        occurredAt: body.receivedAt ? new Date(body.receivedAt) : new Date(),
        storageCell: body.storageCell,
      });
    } else {
      await getOrCreateBalance(tx, part.id, warehouseId, body.storageCell);
      await syncPartAggregates(tx, part.id);
    }
    return tx.sparePart.findUniqueOrThrow({ where: { id: part.id }, include: { balances: { include: { warehouse: true } } } });
  });
}

export type WarehouseListQuery = {
  q?: string;
  category?: string;
  manufacturer?: string;
  warehouseId?: string;
  stock?: string;
  needsPurchase?: boolean;
  archived?: boolean;
  page?: number;
  pageSize?: number;
};

function serializePart(p: {
  price: Prisma.Decimal | null;
  purchasePrice: Prisma.Decimal | null;
  averageCost: Prisma.Decimal | null;
  quantity: number;
  reservedQuantity: number;
  minQuantity: number;
  [k: string]: unknown;
}) {
  const price = p.price != null ? decimalToNumber(p.price) : null;
  const purchasePrice = p.purchasePrice != null ? decimalToNumber(p.purchasePrice) : price;
  const averageCost = p.averageCost != null ? decimalToNumber(p.averageCost) : purchasePrice;
  const available = Math.max(0, (p.quantity || 0) - (p.reservedQuantity || 0));
  const need = purchaseNeed(available, p.minQuantity || 0);
  return {
    ...p,
    price,
    purchasePrice,
    averageCost,
    available,
    availability: stockAvailability(available, p.minQuantity || 0),
    needsPurchase: need.needsPurchase,
    orderQty: need.orderQty,
    unitCost: averageCost ?? purchasePrice ?? price,
  };
}

export async function listWarehouseRows(companyId: string, query: WarehouseListQuery) {
  await ensureWarehouseReady(companyId);
  const page = Math.max(1, query.page || 1);
  const pageSize = Math.min(100, Math.max(10, query.pageSize || 25));
  const q = query.q?.trim();
  const wherePart: Prisma.SparePartWhereInput = { companyId, isActive: query.archived ? false : true };
  if (query.category) wherePart.category = normalizeWarehouseCategory(query.category);
  if (query.manufacturer) wherePart.manufacturer = { equals: query.manufacturer, mode: "insensitive" };
  if (q) {
    wherePart.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { article: { contains: q, mode: "insensitive" } },
      { oem: { contains: q, mode: "insensitive" } },
      { barcode: { contains: q, mode: "insensitive" } },
    ];
  }

  const whereBal: Prisma.SparePartBalanceWhereInput = {
    sparePart: wherePart,
  };
  if (query.warehouseId) whereBal.warehouseId = query.warehouseId;

  const balances = await prisma.sparePartBalance.findMany({
    where: whereBal,
    include: {
      warehouse: true,
      sparePart: true,
    },
    orderBy: [{ sparePart: { name: "asc" } }, { warehouse: { sortOrder: "asc" } }],
  });

  const totalsByPart = new Map<string, { qty: number; reserved: number }>();
  for (const b of balances) {
    const cur = totalsByPart.get(b.sparePartId) || { qty: 0, reserved: 0 };
    cur.qty += b.quantity;
    cur.reserved += b.reservedQuantity;
    totalsByPart.set(b.sparePartId, cur);
  }

  let rows = balances.map((b) => {
    const part = serializePart(b.sparePart);
    const available = Math.max(0, b.quantity - b.reservedQuantity);
    const total = totalsByPart.get(b.sparePartId) || { qty: b.quantity, reserved: b.reservedQuantity };
    const totalAvailable = Math.max(0, total.qty - total.reserved);
    const need = purchaseNeed(totalAvailable, b.sparePart.minQuantity || 0);
    const availability = stockAvailability(available, b.sparePart.minQuantity || 0);
    return {
      id: b.id,
      sparePartId: b.sparePartId,
      warehouseId: b.warehouseId,
      warehouseName: b.warehouse.name,
      storageCell: b.storageCell || b.sparePart.storageCell,
      quantity: b.quantity,
      reservedQuantity: b.reservedQuantity,
      available,
      availability,
      needsPurchase: need.needsPurchase,
      orderQty: need.orderQty,
      totalQuantity: total.qty,
      totalReserved: total.reserved,
      totalAvailable,
      part,
    };
  });

  if (query.stock === "in_stock") rows = rows.filter((r) => r.available > 0);
  if (query.stock === "out") rows = rows.filter((r) => r.available <= 0);
  if (query.stock === "low") rows = rows.filter((r) => r.availability === "low");
  if (query.needsPurchase) rows = rows.filter((r) => r.needsPurchase);

  const partIds = new Set(rows.map((r) => r.sparePartId));
  const stockValue = rows.reduce((s, r) => s + r.quantity * (r.part.unitCost || 0), 0);
  const kpiSource = await prisma.sparePart.findMany({
    where: { companyId, isActive: true },
    include: { balances: true },
  });
  const kpiRows = kpiSource.map((p) => {
    const qty = p.balances.reduce((s, b) => s + b.quantity, 0);
    const reserved = p.balances.reduce((s, b) => s + b.reservedQuantity, 0);
    const available = Math.max(0, qty - reserved);
    return { available, min: p.minQuantity || 0, qty, cost: (p.averageCost ? decimalToNumber(p.averageCost) : p.price ? decimalToNumber(p.price) : 0) * qty };
  });

  const kpi = {
    positions: kpiSource.length,
    stockValue: kpiRows.reduce((s, r) => s + r.cost, 0),
    low: kpiRows.filter((r) => r.available > 0 && r.min > 0 && r.available < r.min).length,
    missing: kpiRows.filter((r) => r.available <= 0).length,
  };

  const total = rows.length;
  const paged = rows.slice((page - 1) * pageSize, page * pageSize);

  const [warehouses, manufacturers] = await Promise.all([
    prisma.warehouseLocation.findMany({
      where: { companyId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.sparePart.findMany({
      where: { companyId, isActive: true, manufacturer: { not: null } },
      distinct: ["manufacturer"],
      select: { manufacturer: true },
      orderBy: { manufacturer: "asc" },
    }),
  ]);

  return {
    rows: paged,
    total,
    page,
    pageSize,
    kpi,
    filteredPositions: partIds.size,
    filteredStockValue: stockValue,
    warehouses,
    manufacturers: manufacturers.map((m) => m.manufacturer).filter(Boolean) as string[],
  };
}

export async function getPartCard(companyId: string, sparePartId: string, warehouseId?: string | null) {
  await ensureWarehouseReady(companyId);
  const part = await prisma.sparePart.findFirst({
    where: { id: sparePartId, companyId },
    include: {
      balances: { include: { warehouse: true }, orderBy: { warehouse: { sortOrder: "asc" } } },
      movements: {
        orderBy: { occurredAt: "desc" },
        take: 80,
        include: {
          fromWarehouse: { select: { id: true, name: true } },
          toWarehouse: { select: { id: true, name: true } },
          vehicle: { select: { id: true, truckNumber: true, displayName: true } },
          problem: { select: { id: true, number: true, title: true } },
        },
      },
      _count: {
        select: {
          movements: true,
          problemParts: true,
          purchaseItems: true,
          inventoryLines: true,
          reminderMaterials: true,
          completionParts: true,
        },
      },
    },
  });
  if (!part) return null;
  const serialized = serializePart(part);
  const focus = warehouseId ? part.balances.find((b) => b.warehouseId === warehouseId) : part.balances[0];
  return {
    ...serialized,
    balances: part.balances.map((b) => ({
      ...b,
      available: Math.max(0, b.quantity - b.reservedQuantity),
      warehouse: b.warehouse,
    })),
    focusWarehouseId: focus?.warehouseId || null,
    hasMovements: part._count.movements > 0,
    canDelete:
      part._count.movements === 0 &&
      (part.reservedQuantity || 0) <= 0 &&
      part.balances.every((b) => (b.reservedQuantity || 0) <= 0) &&
      part._count.problemParts === 0 &&
      part._count.purchaseItems === 0 &&
      part._count.inventoryLines === 0 &&
      part._count.reminderMaterials === 0 &&
      part._count.completionParts === 0,
    movements: part.movements.map((m) => ({
      ...m,
      unitPrice: m.unitPrice != null ? decimalToNumber(m.unitPrice) : null,
      totalCost: m.totalCost != null ? decimalToNumber(m.totalCost) : null,
    })),
  };
}

export async function listMovements(
  companyId: string,
  query: {
    type?: string;
    warehouseId?: string;
    sparePartId?: string;
    vehicleId?: string;
    actor?: string;
    from?: string;
    to?: string;
    page?: number;
    pageSize?: number;
  }
) {
  await ensureWarehouseReady(companyId);
  const page = Math.max(1, query.page || 1);
  const pageSize = Math.min(100, Math.max(10, query.pageSize || 25));
  const where: Prisma.SparePartMovementWhereInput = { companyId };
  if (query.type) where.type = query.type;
  if (query.sparePartId) where.sparePartId = query.sparePartId;
  if (query.vehicleId) where.vehicleId = query.vehicleId;
  if (query.actor) where.actorName = { contains: query.actor, mode: "insensitive" };
  if (query.warehouseId) {
    where.OR = [{ fromWarehouseId: query.warehouseId }, { toWarehouseId: query.warehouseId }];
  }
  if (query.from || query.to) {
    const occurredAt: { gte?: Date; lte?: Date } = {};
    if (query.from) occurredAt.gte = new Date(query.from);
    if (query.to) {
      const end = new Date(query.to);
      end.setHours(23, 59, 59, 999);
      occurredAt.lte = end;
    }
    where.occurredAt = occurredAt;
  }
  const [items, total] = await Promise.all([
    prisma.sparePartMovement.findMany({
      where,
      orderBy: { occurredAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        sparePart: { select: { id: true, name: true, article: true, oem: true, unit: true } },
        fromWarehouse: { select: { id: true, name: true } },
        toWarehouse: { select: { id: true, name: true } },
        vehicle: { select: { id: true, truckNumber: true, displayName: true } },
        problem: { select: { id: true, number: true, title: true } },
      },
    }),
    prisma.sparePartMovement.count({ where }),
  ]);
  return {
    items: items.map((m) => ({
      ...m,
      unitPrice: m.unitPrice != null ? decimalToNumber(m.unitPrice) : null,
      totalCost: m.totalCost != null ? decimalToNumber(m.totalCost) : null,
    })),
    total,
    page,
    pageSize,
  };
}

export async function updatePartCard(
  session: SessionUser,
  id: string,
  body: Record<string, unknown>
) {
  const existing = await prisma.sparePart.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Позиция не найдена");
  if (body.quantity !== undefined || body.reservedQuantity !== undefined) {
    throw new Error("Количество нельзя изменить вручную — используйте складскую операцию");
  }
  const data: Prisma.SparePartUpdateInput = {};
  if (body.name !== undefined) data.name = String(body.name).trim();
  if (body.article !== undefined) data.article = String(body.article || "").trim() || null;
  if (body.oem !== undefined) data.oem = String(body.oem || "").trim() || null;
  if (body.category !== undefined) data.category = normalizeWarehouseCategory(String(body.category));
  if (body.manufacturer !== undefined) data.manufacturer = String(body.manufacturer || "").trim() || null;
  if (body.unit !== undefined) data.unit = String(body.unit || "шт.").trim() || "шт.";
  if (body.storageCell !== undefined) data.storageCell = String(body.storageCell || "").trim() || null;
  if (body.supplier !== undefined) data.supplier = String(body.supplier || "").trim() || null;
  if (body.comment !== undefined) data.comment = String(body.comment || "").trim() || null;
  if (body.minQuantity !== undefined) data.minQuantity = Number(body.minQuantity) || 0;
  if (body.barcode !== undefined) data.barcode = String(body.barcode || "").trim() || null;
  if (body.description !== undefined) data.description = String(body.description || "").trim() || null;
  if (body.isActive !== undefined) data.isActive = !!body.isActive;
  if (body.purchasePrice !== undefined) {
    const n = body.purchasePrice === "" || body.purchasePrice == null ? null : Number(body.purchasePrice);
    data.purchasePrice = n == null || !Number.isFinite(n) ? null : money(n);
    data.price = n == null || !Number.isFinite(n) ? null : money(n);
  }
  const part = await prisma.sparePart.update({ where: { id }, data });
  return serializePart(part);
}

export async function deleteOrArchivePart(session: SessionUser, id: string) {
  const existing = await prisma.sparePart.findFirst({
    where: { id, companyId: session.companyId },
    include: {
      _count: {
        select: {
          movements: true,
          problemParts: true,
          purchaseItems: true,
          inventoryLines: true,
          reminderMaterials: true,
          completionParts: true,
        },
      },
      balances: true,
    },
  });
  if (!existing) throw new Error("Позиция не найдена");
  const reserved =
    (existing.reservedQuantity || 0) > 0 || existing.balances.some((b) => (b.reservedQuantity || 0) > 0);
  const hasLinked =
    existing._count.movements > 0 ||
    reserved ||
    existing._count.problemParts > 0 ||
    existing._count.purchaseItems > 0 ||
    existing._count.inventoryLines > 0 ||
    existing._count.reminderMaterials > 0 ||
    existing._count.completionParts > 0;
  if (hasLinked) {
    await prisma.sparePart.update({ where: { id }, data: { isActive: false } });
    return { archived: true, deleted: false };
  }
  await prisma.sparePartBalance.deleteMany({ where: { sparePartId: id } });
  await prisma.sparePart.delete({ where: { id } });
  return { archived: false, deleted: true };
}

export async function createWarehouseLocation(session: SessionUser, name: string, address?: string | null) {
  const n = name.trim();
  if (!n) throw new Error("Укажите название склада");
  const last = await prisma.warehouseLocation.findFirst({
    where: { companyId: session.companyId },
    orderBy: { sortOrder: "desc" },
  });
  return prisma.warehouseLocation.create({
    data: {
      companyId: session.companyId,
      name: n,
      address: address?.trim() || null,
      sortOrder: (last?.sortOrder || 0) + 1,
    },
  });
}

export async function listWarehouseMeta(companyId: string) {
  await ensureWarehouseReady(companyId);
  const [warehouses, vehicles, problems, parts, financeDocs] = await Promise.all([
    prisma.warehouseLocation.findMany({
      where: { companyId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.vehicle.findMany({
      where: { companyId },
      select: { id: true, truckNumber: true, displayName: true, makeModel: true, vehicleKind: true },
      orderBy: { displayName: "asc" },
    }),
    prisma.fleetProblem.findMany({
      where: { companyId, status: { in: ["open", "in_progress", "resolved"] } },
      select: {
        id: true,
        number: true,
        title: true,
        vehicleId: true,
        vehicle: { select: { truckNumber: true, displayName: true } },
      },
      orderBy: { discoveredAt: "desc" },
      take: 80,
    }),
    prisma.sparePart.findMany({
      where: { companyId, isActive: true },
      select: { id: true, name: true, article: true },
      orderBy: { name: "asc" },
      take: 400,
    }),
    prisma.bankTransaction.findMany({
      where: {
        account: { companyId },
        type: { in: ["spare_parts", "repair", "other"] },
        status: "executed",
        isReversal: false,
      },
      orderBy: { occurredAt: "desc" },
      take: 40,
      select: {
        id: true,
        operationNumber: true,
        type: true,
        title: true,
        amount: true,
        occurredAt: true,
        counterparty: true,
      },
    }),
  ]);
  return {
    warehouses,
    vehicles,
    problems,
    parts,
    financeDocs: financeDocs.map((d) => ({
      ...d,
      amount: decimalToNumber(d.amount),
    })),
  };
}
