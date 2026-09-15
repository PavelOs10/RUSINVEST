import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { deleteCompanyById } from "@/lib/company-delete";
import { maskInn } from "@/lib/formatters";
import { setCompanyAccessState } from "@/lib/company-access";
import type { CompanyAccessState } from "@prisma/client";

const ALLOWED_COMPANY_TYPES = [
  "platform_operator",
  "shipper",
  "carrier",
  "shipping_line",
  "mixed",
] as const;

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin"]);

    const { id } = await params;
    const body = await request.json();

    const existing = await prisma.company.findUnique({ where: { id } });
    if (!existing) return apiError("Компания не найдена", 404);

    const data: Record<string, unknown> = {};

    if (body.companyName !== undefined) {
      const companyName = String(body.companyName).trim();
      if (!companyName) return apiError("Название компании обязательно", 400);
      data.companyName = companyName;
    }

    if (body.companyType !== undefined) {
      if (!ALLOWED_COMPANY_TYPES.includes(body.companyType)) {
        return apiError("Недопустимый тип компании", 400);
      }
      data.companyType = body.companyType;
    }

    if (body.inn !== undefined) {
      const inn = body.inn ? maskInn(String(body.inn)) || null : null;
      if (inn && inn !== existing.inn) {
        const duplicate = await prisma.company.findFirst({
          where: { inn, id: { not: id } },
        });
        if (duplicate) return apiError("Компания с таким ИНН уже существует", 409);
      }
      data.inn = inn;
    }

    if (body.city !== undefined) data.city = body.city ? String(body.city).trim() : null;
    if (body.address !== undefined) data.address = body.address ? String(body.address).trim() : null;
    if (body.contactPerson !== undefined)
      data.contactPerson = body.contactPerson ? String(body.contactPerson).trim() : null;
    if (body.phone !== undefined) data.phone = body.phone ? String(body.phone).trim() : null;
    if (body.email !== undefined)
      data.email = body.email ? String(body.email).toLowerCase().trim() : null;
    if (body.vatMode !== undefined) data.vatMode = body.vatMode ?? "vat_22";
    if (body.manager !== undefined) data.manager = body.manager ? String(body.manager).trim() : null;
    if (body.managerContact !== undefined)
      data.managerContact = body.managerContact ? String(body.managerContact).trim() : null;
    if (body.rating !== undefined) {
      const rating = body.rating === null || body.rating === "" ? null : Number(body.rating);
      if (rating !== null && (Number.isNaN(rating) || rating < 0 || rating > 5)) {
        return apiError("Рейтинг должен быть числом от 0 до 5", 400);
      }
      data.rating = rating;
    }
    if (body.accessState !== undefined || body.isBlacklisted !== undefined) {
      let accessState = body.accessState as CompanyAccessState | undefined;
      if (!accessState && body.isBlacklisted !== undefined) {
        accessState = body.isBlacklisted ? "emergency_blocked" : "operational";
      }
      if (accessState && !["operational", "restricted_new_ops", "emergency_blocked"].includes(accessState)) {
        return apiError("Недопустимое состояние доступа", 400);
      }
      if (accessState) {
        await setCompanyAccessState({
          companyId: id,
          accessState,
          reason: body.accessReason || body.blacklistReason || existing.accessReason,
          actorUserId: session.id,
        });
      }
    } else if (body.blacklistReason !== undefined && existing.isBlacklisted) {
      data.blacklistReason = body.blacklistReason ? String(body.blacklistReason).trim() : null;
      data.accessReason = data.blacklistReason;
    }
    if (body.riskLevel !== undefined) {
      const level = body.riskLevel ? String(body.riskLevel) : null;
      if (level && !["green", "yellow", "red"].includes(level)) {
        return apiError("Недопустимый уровень надёжности", 400);
      }
      data.riskLevel = level;
    }
    if (body.riskHint !== undefined) {
      data.riskHint = body.riskHint ? String(body.riskHint).trim() : null;
    }
    if (typeof body.profileNeedsReview === "boolean") {
      data.profileNeedsReview = body.profileNeedsReview;
      if (!body.profileNeedsReview) {
        await prisma.companyProfileRevision.updateMany({
          where: { companyId: id, needsReview: true },
          data: { needsReview: false, reviewedAt: new Date(), reviewedById: session.id },
        });
      }
    }

    const company =
      Object.keys(data).length > 0
        ? await prisma.company.update({ where: { id }, data })
        : await prisma.company.findUnique({ where: { id } });
    if (!company) return apiError("Компания не найдена", 404);

    return apiSuccess(company);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireSession(["admin"]);

    const { id } = await params;
    await deleteCompanyById(id);

    return apiSuccess({ deleted: true });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "Компания не найдена") {
        return apiError(error.message, 404);
      }
      if (
        error.message.startsWith("Нельзя удалить") ||
        error.message.startsWith("Нельзя удалить компанию оператора")
      ) {
        return apiError(error.message, 409);
      }
    }
    return handleApiError(error);
  }
}
