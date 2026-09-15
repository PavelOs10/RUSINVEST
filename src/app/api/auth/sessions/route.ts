import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function GET() {
  try {
    const session = await requireSession();
    const sessions = await prisma.userSession.findMany({
      where: { userId: session.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: "desc" },
      select: {
        id: true,
        userAgent: true,
        ip: true,
        createdAt: true,
        lastSeenAt: true,
        expiresAt: true,
      },
    });
    return apiSuccess({
      sessions: sessions.map((row) => ({
        ...row,
        current: row.id === session.sessionId,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
