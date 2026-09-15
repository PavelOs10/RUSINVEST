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

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const vehicleId = searchParams.get("vehicleId");
    const where: Prisma.WorkOrderWhereInput = { companyId: session.companyId };
    if (status) where.status = status;
    if (vehicleId) where.vehicleId = vehicleId;
    if (from || to) {
      const createdAt: { gte?: Date; lte?: Date } = {};
      if (from) createdAt.gte = new Date(from);
      if (to) {
        const end = new Date(to);
        end.setHours(23, 59, 59, 999);
        createdAt.lte = end;
      }
      where.createdAt = createdAt;
    }
    const orders = await prisma.workOrder.findMany({
      where,
      include,
      orderBy: [{ orderNumber: "desc" }],
    });
    return apiSuccess({ orders: orders.map(serialize) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const body = await request.json();
    if (!body.vehicleId) return apiError("Выберите ТС");
    const v = await prisma.vehicle.findFirst({ where: { id: body.vehicleId, companyId: session.companyId } });
    if (!v) return apiError("ТС не найдено");
    const last = await prisma.workOrder.findFirst({
      where: { companyId: session.companyId },
      orderBy: { orderNumber: "desc" },
      select: { orderNumber: true },
    });
    const orderNumber = (last?.orderNumber ?? 0) + 1;
    const status = WORK_ORDER_STATUSES.some((s) => s.value === body.status) ? body.status : "start";
    const costRaw = body.cost;
    const cost =
      costRaw === "" || costRaw == null
        ? null
        : new Prisma.Decimal(typeof costRaw === "string" ? parseFloat(costRaw) : Number(costRaw));
    const order = await prisma.workOrder.create({
      data: {
        companyId: session.companyId,
        vehicleId: body.vehicleId,
        orderNumber,
        status,
        tasks: body.tasks?.trim() || null,
        cost,
        createdByName: body.createdByName?.trim() || null,
        responsibleName: body.responsibleName?.trim() || null,
        supplierName: body.supplierName?.trim() || null,
        labels: body.labels?.trim() || null,
        workStartedAt: body.workStartedAt ? new Date(body.workStartedAt) : null,
        workEndedAt: body.workEndedAt ? new Date(body.workEndedAt) : null,
      },
      include,
    });
    return apiSuccess({ order: serialize(order) }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
