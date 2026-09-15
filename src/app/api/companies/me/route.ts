import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { maskInn, isValidInn } from "@/lib/formatters";
import { TAX_REGIME_OPTIONS } from "@/lib/status-semantics";
import { COMPANY_PROFILE_AUDIT_FIELDS, parseJsonList, shipperProfileCompleteness } from "@/lib/shipper-profile";

const SELF_EDIT_ROLES = ["carrier_owner", "shipper"] as const;
const VAT_MODES = ["no_vat", "vat_0", "vat_5", "vat_7", "vat_10", "vat_22"] as const;
const TAX_REGIMES = TAX_REGIME_OPTIONS.map((o) => o.value);

function reliabilityFactors(input: {
  inn?: string | null;
  bankBik?: string | null;
  settlementAccount?: string | null;
  emailVerifiedUsers: number;
  completedTrips: number;
  rejectedDocs: number;
  rating?: number | null;
}) {
  const factors: Array<{ title: string; ok: boolean; action?: string }> = [
    {
      title: "Реквизиты компании заполнены",
      ok: Boolean(input.inn),
      action: "Укажите ИНН — так контрагенты быстрее проверят компанию",
    },
    {
      title: "Банковские реквизиты для счетов и УПД",
      ok: Boolean(input.bankBik && input.settlementAccount),
      action: "Добавьте расчётный счёт и БИК — закрывающие документы заполнятся сами",
    },
    {
      title: "Подтверждённые сотрудники",
      ok: input.emailVerifiedUsers > 0,
      action: "Попросите сотрудников подтвердить email",
    },
    {
      title: "Завершённые перевозки",
      ok: input.completedTrips > 0,
      action: "Первые закрытые рейсы повышают доверие на площадке",
    },
    {
      title: "Документы принимаются с первого раза",
      ok: input.rejectedDocs === 0,
      action: "Проверяйте читаемость фото перед загрузкой — отклонённые копии снижают оценку",
    },
  ];
  const score =
    input.rating ??
    Math.min(
      5,
      3 + factors.filter((f) => f.ok).length * 0.4 - (input.rejectedDocs > 0 ? 0.5 : 0)
    );
  return { factors, score: Number(score.toFixed(1)) };
}

export async function GET() {
  try {
    const session = await requireSession([...SELF_EDIT_ROLES] as import("@prisma/client").UserRole[]);
    const company = await prisma.company.findUnique({ where: { id: session.companyId } });
    if (!company) return apiError("Компания не найдена", 404);

    const [completedTrips, emailVerifiedUsers, rejectedDocs] = await Promise.all([
      prisma.trip.count({
        where: {
          OR: [{ carrierCompanyId: company.id }, { order: { shipperCompanyId: company.id } }],
          status: "completed",
        },
      }),
      prisma.user.count({ where: { companyId: company.id, emailVerified: true } }),
      prisma.document.count({
        where: { verificationStatus: "rejected", trip: { carrierCompanyId: company.id } },
      }),
    ]);

    const daysOnPlatform = Math.max(
      1,
      Math.floor((Date.now() - new Date(company.createdAt).getTime()) / 86400000)
    );

    if (session.role === "shipper") {
      const completeness = shipperProfileCompleteness(company);
      const audit = await prisma.platformActionLog.findMany({
        where: { companyId: company.id, entityType: "company_profile" },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: { user: { select: { fullName: true } } },
      });
      const [revisions, documents] = await Promise.all([
        prisma.companyProfileRevision.findMany({
          where: { companyId: company.id },
          orderBy: { createdAt: "desc" },
          take: 20,
          include: { actor: { select: { fullName: true } } },
        }),
        prisma.document.findMany({
          where: { entityType: "company", entityId: company.id, markedForDeletion: false },
          orderBy: { uploadedAt: "desc" },
          include: { uploadedBy: { select: { fullName: true } } },
        }),
      ]);
      const { riskLevel, riskHint, rating, ...safeCompany } = company;
      void riskLevel;
      void riskHint;
      void rating;
      return apiSuccess({
        ...safeCompany,
        completeness,
        audit,
        revisions,
        documents,
        summary: {
          registeredAt: company.createdAt,
          daysOnPlatform,
          completedTrips,
          factors: completeness.checks,
        },
      });
    }

    const reliability = reliabilityFactors({
      inn: company.inn,
      bankBik: company.bankBik,
      settlementAccount: company.settlementAccount,
      emailVerifiedUsers,
      completedTrips,
      rejectedDocs,
      rating: company.rating,
    });

    return apiSuccess({
      ...company,
      summary: {
        registeredAt: company.createdAt,
        daysOnPlatform,
        completedTrips,
        rating: reliability.score,
        factors: reliability.factors,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireSession([...SELF_EDIT_ROLES] as import("@prisma/client").UserRole[]);
    const existing = await prisma.company.findUnique({ where: { id: session.companyId } });
    if (!existing) return apiError("Компания не найдена", 404);

    const body = await request.json();
    const data: Record<string, unknown> = {};

    if (body.companyName !== undefined) {
      const companyName = String(body.companyName).trim();
      if (!companyName) return apiError("Название компании обязательно", 400);
      data.companyName = companyName;
    }

    if (body.inn !== undefined) {
      const inn = body.inn ? maskInn(String(body.inn)) || null : null;
      if (inn && !isValidInn(inn)) return apiError("ИНН должен содержать 10 или 12 цифр", 400);
      if (inn && inn !== existing.inn) {
        const duplicate = await prisma.company.findFirst({
          where: { inn, id: { not: existing.id } },
        });
        if (duplicate) return apiError("Компания с таким ИНН уже существует", 409);
      }
      data.inn = inn;
    }

    if (body.kpp !== undefined) data.kpp = body.kpp ? String(body.kpp).replace(/\D/g, "").slice(0, 9) : null;
    if (body.ogrn !== undefined) data.ogrn = body.ogrn ? String(body.ogrn).replace(/\D/g, "").slice(0, 15) : null;
    if (body.city !== undefined) data.city = body.city ? String(body.city).trim() : null;
    if (body.address !== undefined) data.address = body.address ? String(body.address).trim() : null;
    if (body.contactPerson !== undefined)
      data.contactPerson = body.contactPerson ? String(body.contactPerson).trim() : null;
    if (body.phone !== undefined) data.phone = body.phone ? String(body.phone).trim() : null;
    if (body.email !== undefined)
      data.email = body.email ? String(body.email).toLowerCase().trim() : null;

    if (body.vatMode !== undefined) {
      if (!VAT_MODES.includes(body.vatMode)) return apiError("Недопустимый режим НДС", 400);
      data.vatMode = body.vatMode;
    }
    if (body.taxRegime !== undefined) {
      const taxRegime = body.taxRegime ? String(body.taxRegime) : null;
      if (taxRegime && !TAX_REGIMES.includes(taxRegime as (typeof TAX_REGIMES)[number])) {
        return apiError("Недопустимый налоговый режим", 400);
      }
      data.taxRegime = taxRegime;
    }
    if (body.bankName !== undefined) data.bankName = body.bankName ? String(body.bankName).trim() : null;
    if (body.bankBik !== undefined) data.bankBik = body.bankBik ? String(body.bankBik).replace(/\D/g, "").slice(0, 9) : null;
    if (body.settlementAccount !== undefined)
      data.settlementAccount = body.settlementAccount ? String(body.settlementAccount).replace(/\D/g, "").slice(0, 20) : null;
    if (body.correspondentAccount !== undefined)
      data.correspondentAccount = body.correspondentAccount
        ? String(body.correspondentAccount).replace(/\D/g, "").slice(0, 20)
        : null;

    if (body.tripDocumentDeadlineHours !== undefined) {
      const hours = Number(body.tripDocumentDeadlineHours);
      if (!Number.isFinite(hours) || hours < 1 || hours > 24 * 60) {
        return apiError("Срок сдачи документов — от 1 часа до 60 дней", 400);
      }
      data.tripDocumentDeadlineHours = Math.round(hours);
    }
    if (body.blockPaymentUntilDocsConfirmed !== undefined) {
      data.blockPaymentUntilDocsConfirmed = Boolean(body.blockPaymentUntilDocsConfirmed);
    }

    if (session.role === "shipper") {
      if (body.edoOperator !== undefined) data.edoOperator = body.edoOperator ? String(body.edoOperator).trim() : null;
      if (body.edoId !== undefined) data.edoId = body.edoId ? String(body.edoId).trim() : null;
      if (body.logisticsProfile !== undefined)
        data.logisticsProfile = body.logisticsProfile ? String(body.logisticsProfile).trim() : null;
      if (body.standardRequirements !== undefined)
        data.standardRequirements = body.standardRequirements ? String(body.standardRequirements).trim() : null;
      if (body.signersJson !== undefined) {
        data.signersJson = parseJsonList(body.signersJson) as Prisma.InputJsonValue;
      }
      if (body.sitesJson !== undefined) {
        data.sitesJson = parseJsonList(body.sitesJson) as Prisma.InputJsonValue;
      }
      data.profileUpdatedAt = new Date();
    }

    const company = await prisma.company.update({
      where: { id: existing.id },
      data,
    });

    if (session.role === "shipper") {
      const changes = COMPANY_PROFILE_AUDIT_FIELDS.flatMap((field) => {
        const before = existing[field] == null ? "" : String(existing[field]);
        const after = company[field] == null ? "" : String(company[field]);
        if (before === after) return [];
        return [`${field}: ${before || "—"} → ${after || "—"}`];
      });
      if (changes.length) {
        const nextVersion = (existing.profileVersion || 1) + 1;
        const snapshot = Object.fromEntries(
          COMPANY_PROFILE_AUDIT_FIELDS.map((field) => [field, company[field] ?? null])
        );
        await prisma.$transaction([
          prisma.company.update({
            where: { id: existing.id },
            data: { profileVersion: nextVersion, profileNeedsReview: true },
          }),
          prisma.companyProfileRevision.create({
            data: {
              companyId: existing.id,
              version: nextVersion,
              snapshot,
              changedFields: changes,
              actorUserId: session.id,
              needsReview: true,
            },
          }),
          prisma.platformActionLog.create({
            data: {
              companyId: existing.id,
              userId: session.id,
              action: "company_profile_update",
              entityType: "company_profile",
              entityId: existing.id,
              summary: `Изменены реквизиты (v${nextVersion}): ${changes.join("; ")}`,
              payload: { fields: changes, version: nextVersion },
            },
          }),
        ]);
      }
      const { riskLevel, riskHint, rating, ...safe } = await prisma.company.findUniqueOrThrow({
        where: { id: existing.id },
      });
      void riskLevel;
      void riskHint;
      void rating;
      return apiSuccess(safe);
    }

    return apiSuccess(company);
  } catch (error) {
    return handleApiError(error);
  }
}
