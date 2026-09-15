import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { EMAIL_VERIFICATION_MAX_ATTEMPTS } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";

/** Подтверждение email 6-значным кодом, присланным письмом при регистрации. */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || "").toLowerCase().trim();
    const code = String(body.code || "").trim();

    if (!email) return apiError("Не указан email", 400);
    if (!/^\d{6}$/.test(code)) return apiError("Код должен содержать 6 цифр", 400);

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return apiError("Пользователь не найден", 404);

    if (user.emailVerified) {
      return apiSuccess({ verified: true, email: user.email });
    }

    if (!user.emailVerificationToken || !user.emailVerificationExpiresAt) {
      return apiError("Код не найден. Запросите новый код подтверждения", 400);
    }

    if (user.emailVerificationExpiresAt.getTime() < Date.now()) {
      return apiError("Срок действия кода истёк. Запросите новый код", 400);
    }

    if (user.emailVerificationAttempts >= EMAIL_VERIFICATION_MAX_ATTEMPTS) {
      return apiError("Превышено число попыток. Запросите новый код подтверждения", 429);
    }

    if (user.emailVerificationToken !== code) {
      await prisma.user.update({
        where: { id: user.id },
        data: { emailVerificationAttempts: { increment: 1 } },
      });
      const left = EMAIL_VERIFICATION_MAX_ATTEMPTS - user.emailVerificationAttempts - 1;
      return apiError(
        left > 0 ? `Неверный код. Осталось попыток: ${left}` : "Неверный код. Запросите новый код подтверждения",
        400
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        emailVerifiedAt: new Date(),
        emailVerificationToken: null,
        emailVerificationExpiresAt: null,
        emailVerificationAttempts: 0,
      },
    });

    return apiSuccess({ verified: true, email: user.email });
  } catch (error) {
    return handleApiError(error);
  }
}
