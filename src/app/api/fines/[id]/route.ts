import { NextRequest } from "next/server";
import { Prisma, type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import { FINE_STATUSES } from "@/lib/fine-options";

const fineInclude = {
  vehicle: { select: { id: true, truckNumber: true, displayName: true } },
  driver: { select: { id: true, fullName: true } },
} satisfies Prisma.FineInclude;

type FineWithRelations = Prisma.FineGetPayload<{ include: typeof fineInclude }>;

function serializeFine(fine: FineWithRelations) {
  return {
    id: fine.id,
    fineNumber: fine.fineNumber,
    article: fine.article,
    violationDate: fine.violationDate,
    location: fine.location,
    amount: decimalToNumber(fine.amount),
    discountAmount: fine.discountAmount != null ? decimalToNumber(fine.discountAmount) : null,
    dueDate: fine.dueDate,
    status: fine.status,
    paidAt: fine.paidAt,
    source: fine.source,
    createdAt: fine.createdAt,
    vehicleId: fine.vehicleId,
    driverId: fine.driverId,
    vehicle: fine.vehicle,
    driver: fine.driver,
  };
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const { id } = await params;
    const body = await request.json();

    const existing = await prisma.fine.findFirst({
      where: { id, companyId: session.companyId },
    });
    if (!existing) return apiError("Штраф не найден", 404);

    const data: Prisma.FineUpdateInput = {};

    if (body.status !== undefined) {
      if (!FINE_STATUSES.includes(body.status)) return apiError("Неизвестный статус");
      data.status = body.status;
      if (body.status === "paid") {
        data.paidAt = body.paidAt ? new Date(body.paidAt) : existing.paidAt ?? new Date();
      } else if (body.status === "cancelled") {
        data.paidAt = existing.paidAt;
      } else {
        data.paidAt = null;
      }
    }

    if (body.paidAt !== undefined && body.status === undefined) {
      data.paidAt = body.paidAt ? new Date(body.paidAt) : null;
    }

    if (body.article !== undefined) data.article = body.article?.trim() || null;
    if (body.location !== undefined) data.location = body.location?.trim() || null;
    if (body.violationDate !== undefined) {
      data.violationDate = body.violationDate ? new Date(body.violationDate) : null;
    }
    if (body.dueDate !== undefined) {
      data.dueDate = body.dueDate ? new Date(body.dueDate) : null;
    }
    if (body.amount !== undefined) {
      const amount = typeof body.amount === "string" ? parseFloat(body.amount) : Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) return apiError("Некорректная сумма");
      data.amount = new Prisma.Decimal(amount);
    }

    const updated = await prisma.fine.update({
      where: { id },
      data,
      include: fineInclude,
    });

    return apiSuccess(serializeFine(updated));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const { id } = await params;

    const existing = await prisma.fine.findFirst({
      where: { id, companyId: session.companyId },
      select: { id: true },
    });
    if (!existing) return apiError("Штраф не найден", 404);

    await prisma.fine.delete({ where: { id } });
    return apiSuccess({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
