import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { TIRE_READ_ROLES, TIRE_WRITE_ROLES, getTire, updateTire } from "@/lib/tire-service";
import prisma from "@/lib/prisma";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...TIRE_READ_ROLES] as UserRole[]);
    const { id } = await params;
    const tire = await getTire(session, id);
    return apiSuccess({ tire });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...TIRE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const tire = await updateTire(session, id, body);
    return apiSuccess({ tire });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...TIRE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.tire.findFirst({ where: { id, companyId: session.companyId }, select: { id: true, status: true } });
    if (!existing) return apiError("Шина не найдена", 404);
    if (existing.status === "installed") return apiError("Сначала снимите шину с ТС");
    await prisma.tire.delete({ where: { id } });
    return apiSuccess({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
