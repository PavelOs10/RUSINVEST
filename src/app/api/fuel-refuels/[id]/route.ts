import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  FUEL_READ_ROLES,
  FUEL_WRITE_ROLES,
  getFuelOperation,
  setOperationMarkedForDeletion,
  updateFuelOperation,
} from "@/lib/fuel-control-service";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...FUEL_READ_ROLES] as UserRole[]);
    const { id } = await params;
    const operation = await getFuelOperation(session, id);
    if (!operation) return apiError("Операция не найдена", 404);
    return apiSuccess({ operation, refuel: operation });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...FUEL_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const mark =
      typeof body.markedForDeletion === "boolean"
        ? body.markedForDeletion
        : body.action === "mark_for_deletion"
          ? true
          : body.action === "unmark_for_deletion"
            ? false
            : null;
    if (mark !== null) {
      const operation = await setOperationMarkedForDeletion(session, id, mark);
      if (mark && (body.reason || body.comment || body.deleteComment)) {
        const flags =
          operation && typeof operation === "object" && "flags" in operation && operation.flags && typeof operation.flags === "object"
            ? { ...(operation.flags as Record<string, unknown>) }
            : {};
        flags.deleteReason = body.reason || flags.deleteReason;
        flags.deleteComment = body.comment || body.deleteComment || flags.deleteComment;
        flags.deletedAt = new Date().toISOString();
        flags.deletedById = session.id;
        flags.deletedByName = session.fullName;
        await prisma.fuelRefuel.update({
          where: { id },
          data: { flags: flags as import("@prisma/client").Prisma.InputJsonValue },
        });
      }
      const { logTrashAction } = await import("@/lib/trash-service");
      await logTrashAction({
        companyId: session.companyId,
        userId: session.id,
        action: mark ? "trash_mark" : "trash_restore",
        entityType: "fuel_refuel",
        entityId: id,
        summary: mark
          ? `${session.fullName} пометил заправку на удаление`
          : `${session.fullName} восстановил заправку`,
        payload: { reason: body.reason || null, comment: body.comment || body.deleteComment || null },
      });
      return apiSuccess({ operation, refuel: operation });
    }
    const operation = await updateFuelOperation(session, id, body);
    return apiSuccess({ operation, refuel: operation });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...FUEL_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.fuelRefuel.findFirst({
      where: { id, companyId: session.companyId },
      select: { id: true, tripId: true, vehicleExpenseId: true },
    });
    if (!existing) return apiError("Заправка не найдена", 404);
    if (existing.vehicleExpenseId) {
      await prisma.vehicleExpense.deleteMany({ where: { id: existing.vehicleExpenseId } });
    }
    await prisma.fuelRefuel.update({
      where: { id },
      data: { status: "cancelled", validationStatus: "ok" },
    });
    if (existing.tripId) {
      const { syncTripFuelFinance } = await import("@/lib/fuel-control-service");
      await syncTripFuelFinance(existing.tripId);
    }
    return apiSuccess({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
