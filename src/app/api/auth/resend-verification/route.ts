import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import {
  generateEmailVerificationCode,
  EMAIL_VERIFICATION_TTL_MS,
  EMAIL_VERIFICATION_RESEND_COOLDOWN_MS,
} from "@/lib/auth";
import { sendVerificationCodeEmail } from "@/lib/mailer";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";

/** Повторная отправка 6-значного кода подтверждения email (с антиспам-таймаутом). */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || "").toLowerCase().trim();
    if (!email) return apiError("Не указан email", 400);

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return apiError("Пользователь не найден", 404);

    if (user.emailVerified) {
      return apiSuccess({ verified: true, email: user.email });
    }

    if (user.emailVerificationSentAt) {
      const elapsed = Date.now() - user.emailVerificationSentAt.getTime();
      if (elapsed < EMAIL_VERIFICATION_RESEND_COOLDOWN_MS) {
        const waitSec = Math.ceil((EMAIL_VERIFICATION_RESEND_COOLDOWN_MS - elapsed) / 1000);
        return apiError(`Повторная отправка будет доступна через ${waitSec} с`, 429);
      }
    }

    const code = generateEmailVerificationCode();
    const now = new Date();
    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerificationToken: code,
        emailVerificationSentAt: now,
        emailVerificationExpiresAt: new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS),
        emailVerificationAttempts: 0,
      },
    });

    try {
      await sendVerificationCodeEmail(user.email, code, user.fullName);
    } catch (error) {
      console.error("[resend-verification] не удалось отправить письмо:", error);
      return apiError("Не удалось отправить письмо. Попробуйте позже", 502);
    }

    return apiSuccess({ sent: true });
  } catch (error) {
    return handleApiError(error);
  }
}
