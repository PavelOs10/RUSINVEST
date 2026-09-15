import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { INSPECTION_ADMIN_ROLES } from "@/lib/inspection-options";
import { copyTemplate, InspectionVersionConflict, saveTemplate } from "@/lib/inspection-service";

function inspectionCatch(error: unknown) {
  if (error instanceof InspectionVersionConflict) return apiError(error.message, 409, { code: "VERSION_CONFLICT" });
  return handleApiError(error);
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...INSPECTION_ADMIN_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    if (body.kind === "copy") {
      const template = await copyTemplate(session, id);
      return apiSuccess({ template }, 201);
    }
    const template = await saveTemplate(session, body, id);
    return apiSuccess({ template });
  } catch (error) {
    return inspectionCatch(error);
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...INSPECTION_ADMIN_ROLES] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.inspectionTemplate.findFirst({ where: { id, companyId: session.companyId } });
    if (!existing) return apiError("Шаблон не найден", 404);
    await prisma.inspectionTemplate.update({ where: { id }, data: { isActive: false } });
    return apiSuccess({ ok: true });
  } catch (error) {
    return inspectionCatch(error);
  }
}
