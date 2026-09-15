import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import { createSparePartCard, ensureWarehouseReady } from "@/lib/warehouse-service";

function serialize(p: {
  price: { toNumber?: () => number } | number | null;
  purchasePrice?: { toNumber?: () => number } | number | null;
  averageCost?: { toNumber?: () => number } | number | null;
  quantity: number;
  reservedQuantity: number;
  [k: string]: unknown;
}) {
  const price = p.price != null ? decimalToNumber(p.price as never) : null;
  return {
    ...p,
    price,
    purchasePrice: p.purchasePrice != null ? decimalToNumber(p.purchasePrice as never) : price,
    averageCost: p.averageCost != null ? decimalToNumber(p.averageCost as never) : price,
    available: Math.max(0, (p.quantity || 0) - (p.reservedQuantity || 0)),
  };
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    await ensureWarehouseReady(session.companyId);
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim();
    const warehouse = searchParams.get("warehouse")?.trim();
    const stock = searchParams.get("stock");
    const active = searchParams.get("active");
    const where: import("@prisma/client").Prisma.SparePartWhereInput = { companyId: session.companyId };
    if (active !== "0") where.isActive = true;
    if (warehouse) where.warehouse = { contains: warehouse, mode: "insensitive" };
    if (stock === "in_stock") where.quantity = { gt: 0 };
    if (stock === "out") where.quantity = { lte: 0 };
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { article: { contains: q, mode: "insensitive" } },
        { oem: { contains: q, mode: "insensitive" } },
        { manufacturer: { contains: q, mode: "insensitive" } },
        { category: { contains: q, mode: "insensitive" } },
      ];
    }
    const parts = await prisma.sparePart.findMany({
      where,
      orderBy: { name: "asc" },
      include: { balances: { include: { warehouse: { select: { id: true, name: true } } } } },
    });
    return apiSuccess({
      parts: parts.map((p) => ({
        ...serialize(p),
        warehouses: p.balances.map((b) => ({
          id: b.warehouseId,
          name: b.warehouse.name,
          quantity: b.quantity,
          reservedQuantity: b.reservedQuantity,
          available: Math.max(0, b.quantity - b.reservedQuantity),
        })),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const body = await request.json();
    const name = String(body.name || "").trim();
    if (!name) return apiError("Укажите название запчасти");
    const part = await createSparePartCard(session, {
      name,
      article: body.article,
      oem: body.oem,
      category: body.category,
      manufacturer: body.manufacturer,
      warehouseName: body.warehouse,
      warehouseId: body.warehouseId,
      storageCell: body.storageCell,
      initialQty: body.quantity != null ? Number(body.quantity) : 0,
      purchasePrice: body.price != null && body.price !== "" ? Number(body.price) : null,
      supplier: body.supplier,
      minQuantity: body.minQuantity != null ? Number(body.minQuantity) : 0,
      comment: body.description || body.comment,
      unit: body.unit,
      barcode: body.barcode,
      plannedMileageKm: body.plannedMileageKm,
    });
    return apiSuccess({ part: serialize(part) }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
