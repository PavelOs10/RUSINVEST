import { NextRequest } from "next/server";
import { Prisma, type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import { deleteOrArchivePart } from "@/lib/warehouse-service";

function serialize(p: { price: Prisma.Decimal | null; quantity: number; reservedQuantity: number; [k: string]: unknown }) {
  return {
    ...p,
    price: p.price != null ? decimalToNumber(p.price) : null,
    available: Math.max(0, (p.quantity || 0) - (p.reservedQuantity || 0)),
  };
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const existing = await prisma.sparePart.findFirst({ where: { id, companyId: session.companyId } });
    if (!existing) return apiError("Запчасть не найдена", 404);
    const data: Prisma.SparePartUpdateInput = {};
    if (body.name !== undefined) data.name = String(body.name).trim();
    if (body.description !== undefined) data.description = body.description?.trim() || null;
    if (body.manufacturer !== undefined) data.manufacturer = body.manufacturer?.trim() || null;
    if (body.category !== undefined) data.category = body.category?.trim() || null;
    if (body.unit !== undefined) data.unit = body.unit?.trim() || "шт.";
    if (body.quantity !== undefined) {
      return apiError("Количество нельзя изменить вручную — используйте складскую операцию");
    }
    if (body.warehouse !== undefined) data.warehouse = body.warehouse?.trim() || null;
    if (body.article !== undefined) data.article = body.article?.trim() || null;
    if (body.price !== undefined) {
      data.price =
        body.price === "" || body.price == null
          ? null
          : new Prisma.Decimal(typeof body.price === "string" ? parseFloat(body.price) : Number(body.price));
    }
    if (body.isActive !== undefined) data.isActive = !!body.isActive;
    const part = await prisma.sparePart.update({ where: { id }, data });
    return apiSuccess({ part: serialize(part) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.sparePart.findFirst({ where: { id, companyId: session.companyId }, select: { id: true } });
    if (!existing) return apiError("Запчасть не найдена", 404);
    const result = await deleteOrArchivePart(session, id);
    return apiSuccess({ ok: true, ...result });
  } catch (error) {
    return handleApiError(error);
  }
}
