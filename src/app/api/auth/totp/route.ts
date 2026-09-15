import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { getSession, requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decryptTotpSecret, encryptTotpSecret, generateTotpSecret, totpOtpauthUrl, verifyTotp } from "@/lib/totp";
import { writePlatformActionLog } from "@/lib/nominal-account";

/** Настройка 2FA для текущего пользователя. Secret показывается один раз при старте. */
export async function GET() {
  try {
    const session = await requireSession();
    const user = await prisma.user.findUnique({
      where: { id: session.id },
      select: { totpEnabled: true, totpEnabledAt: true },
    });
    return apiSuccess({ totpEnabled: user?.totpEnabled === true, totpEnabledAt: user?.totpEnabledAt });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession();
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "start");

    if (action === "start") {
      const existing = await prisma.user.findUnique({
        where: { id: session.id },
        select: { totpEnabled: true, email: true },
      });
      if (existing?.totpEnabled) return apiError("2FA уже включена", 409);
      const secret = generateTotpSecret();
      await prisma.user.update({
        where: { id: session.id },
        data: { totpSecret: encryptTotpSecret(secret), totpEnabled: false, totpEnabledAt: null },
      });
      return apiSuccess({
        secret,
        otpauthUrl: totpOtpauthUrl({ email: existing?.email || session.email, secret }),
      });
    }

    if (action === "confirm") {
      const user = await prisma.user.findUnique({ where: { id: session.id } });
      if (!user?.totpSecret) return apiError("Сначала получите секрет", 400);
      if (user.totpEnabled) return apiError("2FA уже включена", 409);
      let secret: string;
      try {
        secret = decryptTotpSecret(user.totpSecret);
      } catch {
        return apiError("Секрет повреждён, запросите новый", 400);
      }
      if (!verifyTotp(secret, String(body.code || ""))) {
        return apiError("Неверный код подтверждения", 400);
      }
      await prisma.user.update({
        where: { id: session.id },
        data: { totpEnabled: true, totpEnabledAt: new Date() },
      });
      await writePlatformActionLog(prisma, {
        companyId: session.companyId,
        userId: session.id,
        action: "totp_enable",
        entityType: "user",
        entityId: session.id,
        summary: "Включена двухфакторная аутентификация",
      });
      return apiSuccess({ totpEnabled: true });
    }

    if (action === "disable") {
      const user = await prisma.user.findUnique({ where: { id: session.id } });
      if (!user?.totpEnabled || !user.totpSecret) return apiError("2FA не включена", 400);
      let secret: string;
      try {
        secret = decryptTotpSecret(user.totpSecret);
      } catch {
        return apiError("Не удалось проверить код", 400);
      }
      if (!verifyTotp(secret, String(body.code || ""))) {
        return apiError("Неверный код подтверждения", 400);
      }
      await prisma.user.update({
        where: { id: session.id },
        data: { totpSecret: null, totpEnabled: false, totpEnabledAt: null },
      });
      await writePlatformActionLog(prisma, {
        companyId: session.companyId,
        userId: session.id,
        action: "totp_disable",
        entityType: "user",
        entityId: session.id,
        summary: "Отключена двухфакторная аутентификация",
      });
      return apiSuccess({ totpEnabled: false });
    }

    return apiError("Неизвестное действие", 400);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE() {
  const session = await getSession();
  if (!session) return apiError("UNAUTHORIZED", 401);
  return apiError("Для отключения 2FA отправьте POST с action=disable и кодом", 405);
}
