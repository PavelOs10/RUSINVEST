import { NextRequest } from "next/server";
import { Prisma, type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import { WORK_ORDER_STATUSES } from "@/lib/fleet-module-options";

const include = {
  vehicle: { select: { id: true, truckNumber: true, displayName: true } },
  serviceCompletion: {
    include: {
      parts: { include: { sparePart: { select: { name: true, unit: true } } } },
      files: { select: { id: true, fileName: true, kind: true } },
    },
  },
};

function serialize(o: {
  cost: Prisma.Decimal | null;
  serviceCompletion?: {
    laborCost: Prisma.Decimal | null;
    partsCost: Prisma.Decimal | null;
    parts: Array<{
      quantity: number;
      unitCost: Prisma.Decimal | null;
      totalCost: Prisma.Decimal | null;
      sparePart: { name: string; unit: string };
    }>;
    files: Array<{ id: string; fileName: string; kind: string }>;
    works: string;
    executorName: string | null;
    odometerKm: number | null;
    engineHours: number | null;
    comment: string | null;
  } | null;
  [k: string]: unknown;
}) {
  const completion = o.serviceCompletion;
  const { serviceCompletion: _c, ...rest } = o;
  return {
    ...rest,
    cost: o.cost != null ? decimalToNumber(o.cost) : null,
    serviceCompletion: completion
      ? {
          works: completion.works,
          executorName: completion.executorName,
          odometerKm: completion.odometerKm,
          engineHours: completion.engineHours,
          comment: completion.comment,
          laborCost: completion.laborCost != null ? decimalToNumber(completion.laborCost) : null,
          partsCost: completion.partsCost != null ? decimalToNumber(completion.partsCost) : null,
          parts: completion.parts.map((p) => ({
            quantity: p.quantity,
            name: p.sparePart.name,
            unit: p.sparePart.unit,
            totalCost: p.totalCost != null ? decimalToNumber(p.totalCost) : null,
          })),
          files: completion.files,
        }
      : null,
  };
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const existing = await prisma.workOrder.findFirst({ where: { id, companyId: session.companyId } });
    if (!existing) return apiError("Заказ-наряд не найден", 404);
    const data: Prisma.WorkOrderUpdateInput = {};
    if (body.status !== undefined) {
      if (!WORK_ORDER_STATUSES.some((s) => s.value === body.status)) return apiError("Неизвестный статус");
      data.status = body.status;
      if (body.status === "done") data.workEndedAt = new Date();
    }
    if (body.tasks !== undefined) data.tasks = body.tasks?.trim() || null;
    if (body.responsibleName !== undefined) data.responsibleName = body.responsibleName?.trim() || null;
    if (body.supplierName !== undefined) data.supplierName = body.supplierName?.trim() || null;
    if (body.cost !== undefined) {
      data.cost =
        body.cost === "" || body.cost == null
          ? null
          : new Prisma.Decimal(typeof body.cost === "string" ? parseFloat(body.cost) : Number(body.cost));
    }
    const order = await prisma.workOrder.update({ where: { id }, data, include });
    return apiSuccess({ order: serialize(order) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.workOrder.findFirst({ where: { id, companyId: session.companyId }, select: { id: true } });
    if (!existing) return apiError("Заказ-наряд не найден", 404);
    await prisma.workOrder.delete({ where: { id } });
    return apiSuccess({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
