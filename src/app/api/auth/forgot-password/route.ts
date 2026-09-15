import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import {
  generatePasswordResetToken,
  PASSWORD_RESET_TTL_MS,
  PASSWORD_RESET_RESEND_COOLDOWN_MS,
} from "@/lib/auth";
import { sendPasswordResetEmail } from "@/lib/mailer";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";

function getAppUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://rusinvestcargo.ru").replace(/\/$/, "");
}

// Единый ответ для любого исхода — чтобы нельзя было по ответу определить,
// зарегистрирован ли email в системе (защита от перебора учётных записей).
const GENERIC_MESSAGE =
  "Если этот адрес зарегистрирован, мы отправили на него ссылку для восстановления пароля.";

/**
 * Запрос восстановления пароля («Забыли пароль?»). Всегда возвращает одинаковый
 * успешный ответ (без раскрытия существования пользователя). Если пользователь
 * существует — генерируем одноразовый токен, сохраняем срок его действия (1 час)
 * и отправляем письмо со ссылкой ${NEXT_PUBLIC_APP_URL}/reset-password?token=...
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || "").toLowerCase().trim();
    if (!email) return apiError("Не указан email", 400);

    const user = await prisma.user.findUnique({ where: { email } });

    // Пользователь не найден — молча возвращаем тот же успех (no user enumeration).
    if (!user) return apiSuccess({ message: GENERIC_MESSAGE });

    // Лёгкий антиспам: не отправляем повторное письмо чаще, чем раз в минуту,
    // но наружу это никак не проявляется (тот же успешный ответ).
    if (user.passwordResetSentAt) {
      const elapsed = Date.now() - user.passwordResetSentAt.getTime();
      if (elapsed < PASSWORD_RESET_RESEND_COOLDOWN_MS) {
        return apiSuccess({ message: GENERIC_MESSAGE });
      }
    }

    const token = generatePasswordResetToken();
    const now = new Date();
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordResetToken: token,
        passwordResetSentAt: now,
        passwordResetExpiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
      },
    });

    const resetUrl = `${getAppUrl()}/reset-password?token=${token}`;
    try {
      await sendPasswordResetEmail(user.email, resetUrl, user.fullName);
    } catch (error) {
      // Ошибку отправки не раскрываем наружу — просто логируем, ответ единый.
      console.error("[forgot-password] не удалось отправить письмо:", error);
    }

    return apiSuccess({ message: GENERIC_MESSAGE });
  } catch (error) {
    return handleApiError(error);
  }
}
