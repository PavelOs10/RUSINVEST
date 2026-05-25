import { NextRequest } from "next/server";
import { Prisma, UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession, hashPassword } from "@/lib/auth";
import { apiSuccess, handleApiError, apiError } from "@/lib/api-helpers";
import { canManageRole, companyTypesForRole } from "@/lib/user-management";
import { syncDriverRecord, userSelect } from "@/lib/user-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "dispatcher"]);
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim();
    const role = searchParams.get("role") as UserRole | null;

    const where: Prisma.UserWhereInput = {};

    if (session.role === "dispatcher") {
      where.role = { in: ["shipper", "carrier_owner", "driver_light"] };
    }

    if (role && canManageRole(session.role, role)) {
      where.role = role;
    }

    if (q) {
      where.OR = [
        { fullName: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
        { company: { companyName: { contains: q, mode: "insensitive" } } },
      ];
    }

    const users = await prisma.user.findMany({
      where,
      select: userSelect(),
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    return apiSuccess(users);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "dispatcher"]);
    const body = await request.json();

    const role = body.role as UserRole;
    if (!canManageRole(session.role, role)) {
      return apiError("Недостаточно прав для создания пользователя с этой ролью", 403);
    }

    const company = await prisma.company.findUnique({ where: { id: body.companyId } });
    if (!company) return apiError("Компания не найдена", 404);

    const allowedTypes = companyTypesForRole(role);
    if (!allowedTypes.includes(company.companyType)) {
      return apiError("Компания не подходит для выбранной роли", 400);
    }

    const email = String(body.email).toLowerCase().trim();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return apiError("Пользователь с таким email уже существует", 409);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(body.password || "demo123"),
        fullName: String(body.fullName).trim(),
        phone: String(body.phone).trim(),
        role,
        companyId: body.companyId,
        status: body.status || "active",
      },
      select: userSelect(),
    });

    await syncDriverRecord(user);

    return apiSuccess(user, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
