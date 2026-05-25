import { NextRequest, NextResponse } from "next/server";
import { authenticateUser, COOKIE_NAME, getSessionCookieOptions, signToken } from "@/lib/auth";
import { apiError, apiSuccess } from "@/lib/api-helpers";
import { getDashboardPath } from "@/lib/constants";

export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json();
    if (!email || !password) return apiError("Email и пароль обязательны");

    const user = await authenticateUser(email, password);
    if (!user) return apiError("Неверный email или пароль", 401);

    const token = signToken(user);
    const response = apiSuccess({ user, redirectTo: getDashboardPath(user.role) });
    response.cookies.set(COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch {
    return apiError("Ошибка авторизации", 500);
  }
}
