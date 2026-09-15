import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession, hashPassword } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

/**
 * Управление учётной записью водителя для входа на сайт.
 * Перевозчик задаёт email (логин) и пароль своему водителю; создаётся/обновляется
 * пользователь роли driver_light, связанный с карточкой водителя по телефону.
 */

async function loadDriver(id: string, companyId: string) {
  return prisma.driver.findFirst({ where: { id, companyId } });
}

async function findDriverUser(companyId: string, phone: string) {
  if (!phone) return null;
  return prisma.user.findFirst({
    where: { companyId, phone, role: "driver_light" },
  });
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"]);
    const { id } = await params;

    const driver = await loadDriver(id, session.companyId);
    if (!driver) return apiError("Водитель не найден", 404);

    const user = await findDriverUser(session.companyId, driver.phone);
    return apiSuccess({ hasLogin: !!user, email: user?.email || null, status: user?.status || null });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"]);
    const { id } = await params;
    const body = await request.json();

    const driver = await loadDriver(id, session.companyId);
    if (!driver) return apiError("Водитель не найден", 404);

    if (!driver.phone?.trim()) {
      return apiError("Сначала укажите телефон водителя — по нему привязывается вход");
    }

    const email = String(body.email || "").toLowerCase().trim();
    const password = String(body.password || "");

    if (!email || !email.includes("@")) return apiError("Укажите корректный email (логин)");

    const existing = await findDriverUser(session.companyId, driver.phone);

    // Email должен быть уникален среди всех пользователей
    const emailOwner = await prisma.user.findUnique({ where: { email } });
    if (emailOwner && emailOwner.id !== existing?.id) {
      return apiError("Этот email уже используется другим пользователем", 409);
    }

    if (existing) {
      // Обновляем существующий вход: email всегда, пароль — если задан
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          email,
          fullName: driver.fullName,
          status: "active",
          ...(password ? { passwordHash: await hashPassword(password), mustChangePassword: false } : {}),
        },
      });
      return apiSuccess({ hasLogin: true, email, updated: true });
    }

    // Создаём новый вход
    if (!password || password.length < 6) {
      return apiError("Задайте пароль не короче 6 символов");
    }

    await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(password),
        fullName: driver.fullName,
        phone: driver.phone,
        role: "driver_light",
        companyId: session.companyId,
        status: "active",
        emailVerified: true,
      },
    });

    // Актуализируем статус карточки водителя
    await prisma.driver.update({ where: { id: driver.id }, data: { status: "active" } });

    return apiSuccess({ hasLogin: true, email, created: true });
  } catch (error) {
    return handleApiError(error);
  }
}
