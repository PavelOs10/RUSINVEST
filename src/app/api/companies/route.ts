import { NextRequest } from "next/server";
import { CompanyStatus, UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession, hashPassword } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { companyTypesForRole, roleForCompanyType } from "@/lib/user-management";
import { maskInn } from "@/lib/formatters";

const ALLOWED_COMPANY_TYPES = [
  "platform_operator",
  "shipper",
  "carrier",
  "shipping_line",
] as const;

const COMPANY_STATUS_VALUES: CompanyStatus[] = ["active", "archived", "pending_approval", "rejected"];

export async function GET(request: NextRequest) {
  try {
    await requireSession(["admin", "dispatcher"] as UserRole[]);

    const statusParam = new URL(request.url).searchParams.get("status") as CompanyStatus | null;
    const where =
      statusParam && COMPANY_STATUS_VALUES.includes(statusParam) ? { status: statusParam } : {};

    const companies = await prisma.company.findMany({
      where,
      include: {
        _count: { select: { users: true, vehicles: true, drivers: true } },
        users: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            role: true,
            status: true,
            emailVerified: true,
            emailVerifiedAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: "asc" },
        },
        approvedBy: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return apiSuccess(companies);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["admin"]);
    const body = await request.json();

    if (!body.companyName || typeof body.companyName !== "string") {
      return apiError("Название компании обязательно", 400);
    }
    if (!ALLOWED_COMPANY_TYPES.includes(body.companyType)) {
      return apiError("Недопустимый тип компании", 400);
    }

    const inn = body.inn ? maskInn(String(body.inn)) || undefined : undefined;
    if (inn) {
      const existing = await prisma.company.findFirst({ where: { inn } });
      if (existing) {
        const canReactivate = existing.status === "rejected" || existing.status === "archived";
        return apiError(
          canReactivate
            ? "Компания с таким ИНН уже есть. Повторная активация не создаёт дубль — откройте карточку и нажмите «Восстановить»."
            : "Компания с таким ИНН уже существует",
          409,
          { existingId: existing.id, canReactivate, status: existing.status }
        );
      }
    }

    const userRole = roleForCompanyType(body.companyType);
    const userEmail = body.userEmail ? String(body.userEmail).toLowerCase().trim() : "";
    const userPassword = body.userPassword ? String(body.userPassword) : "";
    const userFullName = body.userFullName
      ? String(body.userFullName).trim()
      : body.contactPerson
        ? String(body.contactPerson).trim()
        : String(body.companyName).trim();
    const userPhone = body.userPhone
      ? String(body.userPhone).trim()
      : body.phone
        ? String(body.phone).trim()
        : "";

    if (userRole) {
      if (!userEmail) return apiError("Укажите email (логин) для входа в систему", 400);
      if (userPassword.length < 8) return apiError("Пароль должен быть не короче 8 символов", 400);
      if (!userFullName) return apiError("Укажите ФИО пользователя компании", 400);
      if (!userPhone) return apiError("Укажите телефон пользователя компании", 400);

      const duplicateUser = await prisma.user.findUnique({ where: { email: userEmail } });
      if (duplicateUser) return apiError("Пользователь с таким email уже существует", 409);
    }

    const profileFillOnly = body.profileFillOnly !== false && Boolean(userRole);

    const result = await prisma.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: {
          companyName: String(body.companyName).trim(),
          companyType: body.companyType,
          inn,
          city: body.city ? String(body.city).trim() : undefined,
          address: body.address ? String(body.address).trim() : undefined,
          contactPerson: body.contactPerson ? String(body.contactPerson).trim() : undefined,
          phone: body.phone ? String(body.phone).trim() : undefined,
          email: body.email ? String(body.email).toLowerCase().trim() : undefined,
          vatMode: body.vatMode ?? "vat_22",
          manager: body.manager ? String(body.manager).trim() : undefined,
          managerContact: body.managerContact ? String(body.managerContact).trim() : undefined,
          shippingLineName: body.shippingLineName ? String(body.shippingLineName).trim() : undefined,
          riskLevel: body.riskLevel ? String(body.riskLevel) : undefined,
          riskHint: body.riskHint ? String(body.riskHint) : undefined,
          selfRegistered: false,
          status: profileFillOnly ? "pending_approval" : "active",
          profileFillAllowed: profileFillOnly,
          accessState: profileFillOnly ? "restricted_new_ops" : "operational",
          accessReason: profileFillOnly
            ? "Приглашение до проверки: только заполнение профиля"
            : null,
          approvedAt: profileFillOnly ? null : new Date(),
          approvedByUserId: profileFillOnly ? null : session.id,
        },
      });

      let user = null;
      if (userRole) {
        const allowedTypes = companyTypesForRole(userRole);
        if (!allowedTypes.includes(company.companyType)) {
          throw new Error("Компания не подходит для выбранной роли пользователя");
        }

        user = await tx.user.create({
          data: {
            email: userEmail,
            passwordHash: await hashPassword(userPassword),
            fullName: userFullName,
            phone: userPhone,
            role: userRole,
            companyId: company.id,
            status: "active",
          },
          select: {
            id: true,
            email: true,
            fullName: true,
            role: true,
          },
        });
      }

      return { company, user };
    });

    return apiSuccess(result, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
