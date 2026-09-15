import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertCanViewAudit } from "@/lib/internal-access";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["admin"]);
    assertCanViewAudit(session);
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim();
    const rows = await prisma.platformActionLog.findMany({
      where: q
        ? {
            OR: [
              { action: { contains: q, mode: "insensitive" } },
              { summary: { contains: q, mode: "insensitive" } },
              { entityType: { contains: q, mode: "insensitive" } },
            ],
          }
        : {},
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        user: { select: { fullName: true, email: true } },
        company: { select: { companyName: true } },
      },
    });
    return apiSuccess({ logs: rows, immutable: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH() {
  return apiError("Журнал аудита неизменяемый", 405);
}

export async function DELETE() {
  return apiError("Журнал аудита неизменяемый", 405);
}
