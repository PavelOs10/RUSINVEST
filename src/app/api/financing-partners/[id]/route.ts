import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  deletePartnerLogoFile,
  getUploadedFile,
  savePartnerLogo,
  serializeFinancingPartner,
} from "@/lib/financing-partners";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSession(["admin"] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.financingPartner.findUnique({ where: { id } });
    if (!existing) return apiError("Партнёр не найден", 404);

    const form = await request.formData();
    const data: { name?: string; isActive?: boolean; sortOrder?: number; logoPath?: string } = {};
    if (form.has("name")) {
      const name = String(form.get("name") || "").trim();
      if (!name) return apiError("Укажите название партнёра");
      data.name = name;
    }
    if (form.has("isActive")) data.isActive = String(form.get("isActive")) !== "false";
    if (form.has("sortOrder")) {
      const n = Number(form.get("sortOrder"));
      if (Number.isFinite(n)) data.sortOrder = n;
    }
    const file = getUploadedFile(form, "logo");
    if (file) {
      try {
        const logoPath = await savePartnerLogo(id, file);
        await deletePartnerLogoFile(existing.logoPath);
        data.logoPath = logoPath;
      } catch (err) {
        return apiError(err instanceof Error ? err.message : "Не удалось обработать логотип");
      }
    }

    const partner = await prisma.financingPartner.update({ where: { id }, data });
    return apiSuccess({ partner: serializeFinancingPartner(partner) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSession(["admin"] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.financingPartner.findUnique({ where: { id } });
    if (!existing) return apiError("Партнёр не найден", 404);
    await prisma.financingPartner.delete({ where: { id } });
    await deletePartnerLogoFile(existing.logoPath);
    return apiSuccess({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
