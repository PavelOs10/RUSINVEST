import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { INSPECTION_ADMIN_ROLES, INSPECTION_READ_ROLES } from "@/lib/inspection-options";
import {
  copyTemplate,
  ensureCompanyInspectionSetup,
  InspectionFieldError,
  InspectionVersionConflict,
  saveSettings,
  saveTemplate,
} from "@/lib/inspection-service";
import { expandTemplateItem } from "@/lib/inspection-templates";

function inspectionCatch(error: unknown) {
  if (error instanceof InspectionFieldError) return apiError(error.message, 400, { fields: error.fields });
  if (error instanceof InspectionVersionConflict) return apiError(error.message, 409, { code: "VERSION_CONFLICT" });
  return handleApiError(error);
}

export async function GET() {
  try {
    const session = await requireSession([...INSPECTION_READ_ROLES] as UserRole[]);
    await ensureCompanyInspectionSetup(session.companyId);
    const templates = await prisma.inspectionTemplate.findMany({
      where: { companyId: session.companyId },
      include: { items: { orderBy: { sortOrder: "asc" } } },
      orderBy: [{ isSystem: "desc" }, { sortOrder: "asc" }, { name: "asc" }, { version: "desc" }],
    });
    const unique = new Map<string, (typeof templates)[number]>();
    for (const row of templates) {
      const key = row.isSystem ? `sys:${row.type}:${row.vehicleKind}:${row.name}` : row.id;
      if (!unique.has(key)) unique.set(key, row);
    }
    return apiSuccess({
      templates: [...unique.values()].map((t) => ({
        ...t,
        sourceLabel: t.isSystem ? "Системный" : "Мой шаблон",
        itemCount: t.items.length,
        items: t.items.map((item) => expandTemplateItem(item)),
      })),
    });
  } catch (error) {
    return inspectionCatch(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...INSPECTION_ADMIN_ROLES] as UserRole[]);
    const body = await request.json();
    if (body.kind === "settings") {
      const settings = await saveSettings(session, body);
      return apiSuccess({ settings });
    }
    if (body.kind === "copy" && body.sourceId) {
      const template = await copyTemplate(session, String(body.sourceId));
      return apiSuccess({ template }, 201);
    }
    const template = await saveTemplate(session, body);
    return apiSuccess({ template }, 201);
  } catch (error) {
    return inspectionCatch(error);
  }
}
