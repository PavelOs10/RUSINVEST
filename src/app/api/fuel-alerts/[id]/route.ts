import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { FUEL_WRITE_ROLES } from "@/lib/fuel-control-options";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...FUEL_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const alert = await prisma.fuelAlert.findFirst({ where: { id, companyId: session.companyId } });
    if (!alert) return apiError("Событие не найдено", 404);
    const status = String(body.status || "");
    if (!["open", "reviewing", "dismissed", "resolved"].includes(status)) return apiError("Некорректный статус");
    const updated = await prisma.fuelAlert.update({ where: { id }, data: { status } });
    return apiSuccess({ alert: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
