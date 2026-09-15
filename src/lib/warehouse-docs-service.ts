import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { decimalToNumber } from "@/lib/utils";
import { purchaseNeed } from "@/lib/warehouse-options";
import { applyStockMovement, ensureWarehouseReady } from "@/lib/warehouse-service";

function money(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return null;
  return new Prisma.Decimal(Math.round(n * 100) / 100);
}

async function nextNumber(tx: Prisma.TransactionClient, companyId: string, kind: "purchase" | "inventory") {
  const prefix = kind === "purchase" ? "ЗК" : "ИНВ";
  const last =
    kind === "purchase"
      ? await tx.warehousePurchase.findFirst({
          where: { companyId, number: { startsWith: `${prefix}-` } },
          orderBy: { number: "desc" },
          select: { number: true },
        })
      : await tx.warehouseInventory.findFirst({
          where: { companyId, number: { startsWith: `${prefix}-` } },
          orderBy: { number: "desc" },
          select: { number: true },
        });
  const n = last?.number ? Number.parseInt(last.number.replace(/\D/g, ""), 10) || 0 : 0;
  return `${prefix}-${String(n + 1).padStart(5, "0")}`;
}

const purchaseInclude = {
  warehouse: { select: { id: true, name: true } },
  items: {
    include: { sparePart: { select: { id: true, name: true, article: true, unit: true, supplier: true } } },
    orderBy: { sparePart: { name: "asc" as const } },
  },
} satisfies Prisma.WarehousePurchaseInclude;

const inventoryInclude = {
  warehouse: { select: { id: true, name: true } },
  lines: {
    include: { sparePart: { select: { id: true, name: true, article: true, unit: true } } },
    orderBy: { sparePart: { name: "asc" as const } },
  },
} satisfies Prisma.WarehouseInventoryInclude;

function serializePurchase(
  row: Prisma.WarehousePurchaseGetPayload<{ include: typeof purchaseInclude }>
) {
  return {
    ...row,
    items: row.items.map((item) => ({
      ...item,
      unitPrice: item.unitPrice != null ? decimalToNumber(item.unitPrice) : null,
    })),
  };
}

export async function listPurchaseNeeds(companyId: string) {
  await ensureWarehouseReady(companyId);
  const parts = await prisma.sparePart.findMany({
    where: { companyId, isActive: true },
    include: { balances: { include: { warehouse: true } } },
  });
  return parts
    .map((p) => {
      const qty = p.balances.reduce((s, b) => s + b.quantity, 0);
      const reserved = p.balances.reduce((s, b) => s + b.reservedQuantity, 0);
      const available = Math.max(0, qty - reserved);
      const need = purchaseNeed(available, p.minQuantity || 0);
      const primary = [...p.balances].sort((a, b) => b.quantity - a.quantity)[0];
      const unitCost =
        p.averageCost != null
          ? decimalToNumber(p.averageCost)
          : p.purchasePrice != null
            ? decimalToNumber(p.purchasePrice)
            : p.price != null
              ? decimalToNumber(p.price)
              : null;
      return {
        sparePartId: p.id,
        name: p.name,
        article: p.article,
        oem: p.oem,
        unit: p.unit,
        supplier: p.supplier,
        minQuantity: p.minQuantity || 0,
        available,
        orderQty: need.orderQty,
        needsPurchase: need.needsPurchase,
        unitCost,
        warehouseId: primary?.warehouseId || null,
        warehouseName: primary?.warehouse.name || null,
      };
    })
    .filter((r) => r.needsPurchase)
    .sort((a, b) => b.orderQty - a.orderQty);
}

export async function listPurchases(companyId: string) {
  await ensureWarehouseReady(companyId);
  const rows = await prisma.warehousePurchase.findMany({
    where: { companyId },
    include: purchaseInclude,
    orderBy: { orderedAt: "desc" },
    take: 80,
  });
  return rows.map(serializePurchase);
}

export async function getPurchase(companyId: string, id: string) {
  const row = await prisma.warehousePurchase.findFirst({
    where: { id, companyId },
    include: purchaseInclude,
  });
  return row ? serializePurchase(row) : null;
}

export async function createPurchase(
  session: SessionUser,
  body: {
    warehouseId: string;
    supplier?: string | null;
    comment?: string | null;
    bankTransactionId?: string | null;
    items: Array<{ sparePartId: string; quantity: number; unitPrice?: number | null }>;
  }
) {
  const items = (body.items || []).filter((i) => i.sparePartId && Number(i.quantity) > 0);
  if (!items.length) throw new Error("Добавьте хотя бы одну позицию к заказу");
  if (!body.warehouseId) throw new Error("Укажите склад поступления");

  return prisma.$transaction(async (tx) => {
    await ensureWarehouseReady(session.companyId, tx);
    const warehouse = await tx.warehouseLocation.findFirst({
      where: { id: body.warehouseId, companyId: session.companyId, isActive: true },
    });
    if (!warehouse) throw new Error("Склад не найден");
    if (body.bankTransactionId) {
      const fin = await tx.bankTransaction.findFirst({
        where: { id: body.bankTransactionId, account: { companyId: session.companyId }, isReversal: false },
      });
      if (!fin) throw new Error("Финансовая операция не найдена");
    }
    const parts = await tx.sparePart.findMany({
      where: { id: { in: items.map((i) => i.sparePartId) }, companyId: session.companyId },
    });
    if (parts.length !== items.length) throw new Error("Одна из позиций не найдена");
    const number = await nextNumber(tx, session.companyId, "purchase");
    const created = await tx.warehousePurchase.create({
      data: {
        companyId: session.companyId,
        number,
        status: "ordered",
        warehouseId: warehouse.id,
        supplier: body.supplier?.trim() || null,
        comment: body.comment?.trim() || null,
        actorUserId: session.id,
        actorName: session.fullName,
        bankTransactionId: body.bankTransactionId || null,
        items: {
          create: items.map((i) => ({
            sparePartId: i.sparePartId,
            quantityOrdered: Number(i.quantity),
            unitPrice: money(i.unitPrice ?? null),
          })),
        },
      },
      include: purchaseInclude,
    });
    return serializePurchase(created);
  });
}

export async function cancelPurchase(session: SessionUser, id: string) {
  const existing = await prisma.warehousePurchase.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Закупка не найдена");
  if (existing.status === "received") throw new Error("Оприходованную закупку нельзя отменить");
  const row = await prisma.warehousePurchase.update({
    where: { id },
    data: { status: "cancelled" },
    include: purchaseInclude,
  });
  return serializePurchase(row);
}

export async function receivePurchase(session: SessionUser, id: string) {
  const existing = await prisma.warehousePurchase.findFirst({
    where: { id, companyId: session.companyId },
    include: purchaseInclude,
  });
  if (!existing) throw new Error("Закупка не найдена");
  if (existing.status === "cancelled") throw new Error("Закупка отменена");
  if (existing.status === "received") throw new Error("Закупка уже оприходована");

  await prisma.$transaction(async (tx) => {
    for (const item of existing.items) {
      const qty = item.quantityOrdered - item.quantityReceived;
      if (qty <= 0) continue;
      await applyStockMovement(
        session,
        {
          type: "receipt",
          sparePartId: item.sparePartId,
          quantity: qty,
          toWarehouseId: existing.warehouseId,
          unitPrice: item.unitPrice != null ? decimalToNumber(item.unitPrice) : null,
          basis: `${existing.number}${existing.supplier ? ` · ${existing.supplier}` : ""}`,
          comment: existing.comment,
          purchaseId: existing.id,
          bankTransactionId: existing.bankTransactionId,
        },
        tx
      );
      await tx.warehousePurchaseItem.update({
        where: { id: item.id },
        data: { quantityReceived: item.quantityOrdered },
      });
    }
    await tx.warehousePurchase.update({
      where: { id: existing.id },
      data: { status: "received", receivedAt: new Date() },
    });
  });
  return getPurchase(session.companyId, id);
}

export async function listInventories(companyId: string) {
  await ensureWarehouseReady(companyId);
  const rows = await prisma.warehouseInventory.findMany({
    where: { companyId },
    include: {
      warehouse: { select: { id: true, name: true } },
      _count: { select: { lines: true } },
    },
    orderBy: { startedAt: "desc" },
    take: 50,
  });
  return rows;
}

export async function getInventory(companyId: string, id: string) {
  const row = await prisma.warehouseInventory.findFirst({
    where: { id, companyId },
    include: inventoryInclude,
  });
  return row;
}

export async function startInventory(
  session: SessionUser,
  body: { warehouseId: string; commission?: string | null; comment?: string | null }
) {
  if (!body.warehouseId) throw new Error("Укажите склад для сверки");
  return prisma.$transaction(async (tx) => {
    await ensureWarehouseReady(session.companyId, tx);
    const warehouse = await tx.warehouseLocation.findFirst({
      where: { id: body.warehouseId, companyId: session.companyId, isActive: true },
    });
    if (!warehouse) throw new Error("Склад не найден");
    const open = await tx.warehouseInventory.findFirst({
      where: { companyId: session.companyId, warehouseId: warehouse.id, status: "draft" },
    });
    if (open) throw new Error(`По складу «${warehouse.name}» уже есть черновик ${open.number}`);
    const balances = await tx.sparePartBalance.findMany({
      where: { warehouseId: warehouse.id, sparePart: { companyId: session.companyId, isActive: true } },
      include: { sparePart: { select: { id: true, name: true } } },
    });
    if (!balances.length) throw new Error("На этом складе нет позиций для сверки");
    const number = await nextNumber(tx, session.companyId, "inventory");
    return tx.warehouseInventory.create({
      data: {
        companyId: session.companyId,
        number,
        warehouseId: warehouse.id,
        commission: body.commission?.trim() || null,
        comment: body.comment?.trim() || null,
        actorUserId: session.id,
        actorName: session.fullName,
        lines: {
          create: balances.map((b) => ({
            sparePartId: b.sparePartId,
            systemQty: b.quantity,
            factQty: b.quantity,
          })),
        },
      },
      include: inventoryInclude,
    });
  });
}

export async function saveInventoryLines(
  session: SessionUser,
  id: string,
  lines: Array<{ id: string; factQty: number; reason?: string | null }>
) {
  const existing = await prisma.warehouseInventory.findFirst({
    where: { id, companyId: session.companyId },
  });
  if (!existing) throw new Error("Инвентаризация не найдена");
  if (existing.status !== "draft") throw new Error("Можно править только черновик");
  await prisma.$transaction(
    lines.map((line) =>
      prisma.warehouseInventoryLine.updateMany({
        where: { id: line.id, inventoryId: id },
        data: {
          factQty: Number(line.factQty),
          reason: line.reason?.trim() || null,
        },
      })
    )
  );
  return getInventory(session.companyId, id);
}

export async function cancelInventory(session: SessionUser, id: string) {
  const existing = await prisma.warehouseInventory.findFirst({ where: { id, companyId: session.companyId } });
  if (!existing) throw new Error("Инвентаризация не найдена");
  if (existing.status === "posted") throw new Error("Проведённую ведомость нельзя отменить");
  return prisma.warehouseInventory.update({
    where: { id },
    data: { status: "cancelled" },
    include: inventoryInclude,
  });
}

export async function postInventory(session: SessionUser, id: string) {
  const existing = await prisma.warehouseInventory.findFirst({
    where: { id, companyId: session.companyId },
    include: inventoryInclude,
  });
  if (!existing) throw new Error("Инвентаризация не найдена");
  if (existing.status !== "draft") throw new Error("Провести можно только черновик");

  const diffs = existing.lines.filter((l) => Math.abs(l.factQty - l.systemQty) > 1e-9);
  const headerReason = existing.comment?.trim() || `Инвентаризация ${existing.number}`;
  for (const line of diffs) {
    const reason = (line.reason || headerReason).trim();
    if (reason.length < 3) {
      throw new Error(`Для расхождения «${line.sparePart.name}» укажите причину`);
    }
  }

  await prisma.$transaction(async (tx) => {
    for (const line of diffs) {
      const delta = line.factQty - line.systemQty;
      await applyStockMovement(
        session,
        {
          type: "adjustment",
          sparePartId: line.sparePartId,
          quantity: delta,
          fromWarehouseId: existing.warehouseId,
          reason: (line.reason || headerReason).trim(),
          basis: existing.number,
          comment: existing.commission ? `Комиссия: ${existing.commission}` : existing.comment,
          inventoryId: existing.id,
        },
        tx
      );
    }
    await tx.warehouseInventory.update({
      where: { id: existing.id },
      data: { status: "posted", postedAt: new Date() },
    });
  });
  return getInventory(session.companyId, id);
}
