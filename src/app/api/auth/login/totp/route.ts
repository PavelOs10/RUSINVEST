import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import {
  COOKIE_NAME,
  getSessionCookieOptions,
  issueSessionCookiePayload,
  verifyTotpChallenge,
} from "@/lib/auth";
import { apiError, apiSuccess } from "@/lib/api-helpers";
import { getDashboardPath } from "@/lib/constants";
import { isPasswordRotationDue } from "@/lib/auth";
import { decryptTotpSecret, verifyTotp } from "@/lib/totp";
import { clientIpFromHeaders } from "@/lib/user-sessions";
import { loginBlockReason } from "@/lib/company-access";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const totpToken = String(body.totpToken || "");
    const code = String(body.code || "");
    const userId = verifyTotpChallenge(totpToken);
    if (!userId) return apiError("Сессия подтверждения истекла. Войдите снова.", 401);

    const user = await prisma.user.findUnique({ where: { id: userId }, include: { company: true } });
    if (!user || !user.totpEnabled || !user.totpSecret) {
      return apiError("Двухфакторная аутентификация не настроена", 400);
    }
    if (user.status === "blocked" || loginBlockReason(user.company)) {
      return apiError("Вход недоступен", 403);
    }

    let secret: string;
    try {
      secret = decryptTotpSecret(user.totpSecret);
    } catch {
      return apiError("Не удалось проверить код. Обратитесь к администратору.", 500);
    }
    if (!verifyTotp(secret, code)) {
      return apiError("Неверный код подтверждения", 401);
    }

    const sessionUser = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role,
      staffRole: user.staffRole,
      companyId: user.companyId,
      companyName: user.company.companyName,
      companyType: user.company.companyType,
      companyStatus: user.company.status,
      profileFillAllowed: user.company.profileFillAllowed,
      accessState: user.company.accessState,
      totpEnabled: true,
      canOverrideTripResources: user.role === "admin" || user.canOverrideTripResources,
      canCreateOrders: user.canCreateOrders !== false,
      canManageFinance: user.role === "admin" || user.canManageFinance !== false,
      canViewFinance: user.role === "admin" || user.canViewFinance !== false,
    };

    const needsPasswordChange = isPasswordRotationDue(user.passwordChangedAt, user.mustChangePassword);
    const token = await issueSessionCookiePayload(sessionUser, {
      userAgent: request.headers.get("user-agent"),
      ip: clientIpFromHeaders(request.headers),
    });
    const response = apiSuccess({
      user: sessionUser,
      mustChangePassword: needsPasswordChange,
      redirectTo: needsPasswordChange ? "/change-password" : getDashboardPath(user.role),
    });
    response.cookies.set(COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch {
    return apiError("Ошибка подтверждения", 500);
  }
}
