import { NextRequest } from "next/server";
import {
  authenticateUser,
  COOKIE_NAME,
  formatLockoutTime,
  getSessionCookieOptions,
  issueSessionCookiePayload,
  signTotpChallenge,
} from "@/lib/auth";
import { apiError, apiSuccess } from "@/lib/api-helpers";
import { getDashboardPath } from "@/lib/constants";
import { clientIpFromHeaders } from "@/lib/user-sessions";

export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json();
    if (!email || !password) return apiError("Email и пароль обязательны");

    const auth = await authenticateUser(email, password);

    if (!auth.ok) {
      if (auth.reason === "pending_approval") {
        return apiError(
          "Ваша заявка на регистрацию отправлена и ожидает проверки администратором. Мы откроем доступ, как только данные будут подтверждены.",
          403
        );
      }
      if (auth.reason === "rejected") {
        return apiError(
          auth.rejectionReason
            ? `Регистрация отклонена администратором: ${auth.rejectionReason}`
            : "Регистрация отклонена администратором. Свяжитесь с поддержкой платформы.",
          403
        );
      }
      if (auth.reason === "blocked") {
        return apiError("Учётная запись заблокирована. Обратитесь к администратору.", 403);
      }
      if (auth.reason === "company_blocked") {
        return apiError(
          auth.rejectionReason
            ? `Доступ компании закрыт: ${auth.rejectionReason}`
            : "Доступ компании закрыт. Обратитесь в РУСИНВЕСТ.",
          403
        );
      }
      if (auth.reason === "locked" && auth.lockedUntil) {
        return apiError(
          `Вход временно заблокирован до ${formatLockoutTime(auth.lockedUntil)}. Попробуйте позже.`,
          429
        );
      }
      return apiError("Неверный email или пароль", 401);
    }

    const { needsPasswordChange, ...user } = auth.user;
    if (user.totpEnabled) {
      return apiSuccess({
        needsTotp: true,
        totpToken: signTotpChallenge(user.id),
      });
    }

    const token = await issueSessionCookiePayload(user, {
      userAgent: request.headers.get("user-agent"),
      ip: clientIpFromHeaders(request.headers),
    });
    const response = apiSuccess({
      user,
      mustChangePassword: needsPasswordChange,
      redirectTo: needsPasswordChange ? "/change-password" : getDashboardPath(user.role),
    });
    response.cookies.set(COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch {
    return apiError("Ошибка авторизации", 500);
  }
}
