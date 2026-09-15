import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession, verifyPassword, hashPassword } from "@/lib/auth";
import { apiSuccess, handleApiError, apiError } from "@/lib/api-helpers";
import { getDashboardPath } from "@/lib/constants";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession();
    const { currentPassword, newPassword } = await request.json();

    if (!currentPassword || !newPassword) {
      return apiError("Укажите текущий и новый пароль");
    }
    if (String(newPassword).length < 8) {
      return apiError("Новый пароль должен содержать не менее 8 символов");
    }
    if (String(currentPassword) === String(newPassword)) {
      return apiError("Новый пароль должен отличаться от текущего");
    }

    const user = await prisma.user.findUnique({ where: { id: session.id } });
    if (!user) return apiError("Пользователь не найден", 404);

    const valid = await verifyPassword(String(currentPassword), user.passwordHash);
    if (!valid) return apiError("Текущий пароль указан неверно", 400);

    // Extra safety: reject if new password hashes to the same (identical secret)
    const sameAsStored = await verifyPassword(String(newPassword), user.passwordHash);
    if (sameAsStored) {
      return apiError("Новый пароль должен отличаться от текущего");
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(String(newPassword)),
        passwordChangedAt: new Date(),
        mustChangePassword: false,
      },
    });

    return apiSuccess({ success: true, redirectTo: getDashboardPath(session.role) });
  } catch (error) {
    return handleApiError(error);
  }
}
