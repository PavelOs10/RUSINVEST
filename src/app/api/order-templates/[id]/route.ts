import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["shipper"]);
    const { id } = await params;
    const existing = await prisma.orderTemplate.findFirst({
      where: { id, companyId: session.companyId },
    });
    if (!existing) return apiError("Шаблон не найден", 404);
    await prisma.orderTemplate.delete({ where: { id } });
    return apiSuccess({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
