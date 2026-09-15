import type { UserRole } from "@prisma/client";
import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  getUploadedFile,
  savePartnerLogo,
  serializeFinancingPartner,
} from "@/lib/financing-partners";

export async function GET() {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const partners = await prisma.financingPartner.findMany({
      where: session.role === "admin" ? {} : { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return apiSuccess({ partners: partners.map(serializeFinancingPartner) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireSession(["admin"] as UserRole[]);
    const form = await request.formData();
    const name = String(form.get("name") || "").trim();
    if (!name) return apiError("Укажите название партнёра");
    const isActive = String(form.get("isActive") || "true") !== "false";
    const sortRaw = form.get("sortOrder");
    const sortOrder = sortRaw != null && String(sortRaw) !== "" ? Number(sortRaw) : 0;
    const file = getUploadedFile(form, "logo");
    if (!file) return apiError("Прикрепите логотип партнёра");

    const created = await prisma.financingPartner.create({
      data: { name, isActive, sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0 },
    });
    try {
      const logoPath = await savePartnerLogo(created.id, file);
      const updated = await prisma.financingPartner.update({
        where: { id: created.id },
        data: { logoPath },
      });
      return apiSuccess({ partner: serializeFinancingPartner(updated) }, 201);
    } catch (err) {
      await prisma.financingPartner.delete({ where: { id: created.id } }).catch(() => null);
      return apiError(err instanceof Error ? err.message : "Не удалось обработать логотип");
    }
  } catch (error) {
    return handleApiError(error);
  }
}
