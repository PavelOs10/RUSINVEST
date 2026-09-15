import prisma from "@/lib/prisma";
import { writePlatformActionLog } from "@/lib/nominal-account";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;

export async function createUserSession(params: {
  userId: string;
  userAgent?: string | null;
  ip?: string | null;
}) {
  return prisma.userSession.create({
    data: {
      userId: params.userId,
      userAgent: params.userAgent ? String(params.userAgent).slice(0, 400) : null,
      ip: params.ip ? String(params.ip).slice(0, 64) : null,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
}

export async function findActiveSession(sessionId: string, userId: string) {
  const row = await prisma.userSession.findUnique({ where: { id: sessionId } });
  if (!row || row.userId !== userId) return null;
  if (row.revokedAt) return null;
  if (row.expiresAt.getTime() < Date.now()) return null;
  return row;
}

export async function touchSession(sessionId: string, lastSeenAt: Date) {
  if (Date.now() - lastSeenAt.getTime() < LAST_SEEN_THROTTLE_MS) return;
  await prisma.userSession.update({
    where: { id: sessionId },
    data: { lastSeenAt: new Date() },
  }).catch(() => undefined);
}

export async function revokeSession(params: {
  sessionId: string;
  actorUserId: string;
  companyId: string;
}) {
  const existing = await prisma.userSession.findUnique({ where: { id: params.sessionId } });
  if (!existing || existing.revokedAt) return existing;
  const updated = await prisma.userSession.update({
    where: { id: params.sessionId },
    data: { revokedAt: new Date(), revokedByUserId: params.actorUserId },
  });
  await writePlatformActionLog(prisma, {
    companyId: params.companyId,
    userId: params.actorUserId,
    action: "session_revoke",
    entityType: "user_session",
    entityId: params.sessionId,
    summary: "Принудительное завершение сессии",
    payload: { userId: existing.userId },
  });
  return updated;
}

export async function revokeAllUserSessions(params: {
  userId: string;
  actorUserId: string;
  companyId: string;
  exceptSessionId?: string | null;
}) {
  await prisma.userSession.updateMany({
    where: {
      userId: params.userId,
      revokedAt: null,
      ...(params.exceptSessionId ? { id: { not: params.exceptSessionId } } : {}),
    },
    data: { revokedAt: new Date(), revokedByUserId: params.actorUserId },
  });
  await writePlatformActionLog(prisma, {
    companyId: params.companyId,
    userId: params.actorUserId,
    action: "session_revoke_all",
    entityType: "user",
    entityId: params.userId,
    summary: "Завершены все сессии пользователя",
  });
}

export function clientIpFromHeaders(headers: Headers) {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || null;
  return headers.get("x-real-ip");
}
