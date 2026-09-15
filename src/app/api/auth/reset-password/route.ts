import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { hashPassword, PASSWORD_MIN_LENGTH } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";

/**
 * Установка нового пароля по одноразовому токену из письма восстановления.
 * Проверяет токен и срок его действия, хеширует новый пароль, очищает токен
 * (одноразовость) и снимает возможную блокировку входа по брутфорсу.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const token = String(body.token || "").trim();
    const password = String(body.password || "");

    if (!token) return apiError("Ссылка недействительна. Запросите восстановление пароля заново", 400);
    if (password.length < PASSWORD_MIN_LENGTH) {
      return apiError(`Пароль должен содержать не менее ${PASSWORD_MIN_LENGTH} символов`, 400);
    }

    const user = await prisma.user.findUnique({ where: { passwordResetToken: token } });
    if (!user || !user.passwordResetExpiresAt) {
      return apiError("Ссылка недействительна. Запросите восстановление пароля заново", 400);
    }

    if (user.passwordResetExpiresAt.getTime() < Date.now()) {
      return apiError("Срок действия ссылки истёк. Запросите восстановление пароля заново", 400);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(password),
        passwordChangedAt: new Date(),
        mustChangePassword: false,
        passwordResetToken: null,
        passwordResetSentAt: null,
        passwordResetExpiresAt: null,
        // Восстановление пароля снимает временную блокировку входа по брутфорсу.
        failedLoginCount: 0,
        loginLockedUntil: null,
      },
    });

    return apiSuccess({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
