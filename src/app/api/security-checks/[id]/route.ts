import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.securityCheck.findFirst({ where: { id, companyId: session.companyId }, select: { id: true } });
    if (!existing) return apiError("Проверка не найдена", 404);
    await prisma.securityCheck.delete({ where: { id } });
    return apiSuccess({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
