import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertCanManageIntegrations } from "@/lib/internal-access";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["admin"]);
    assertCanManageIntegrations(session);
    const { searchParams } = new URL(request.url);
    const provider = searchParams.get("provider") || undefined;
    const status = searchParams.get("status") || undefined;
    const rows = await prisma.integrationExchangeLog.findMany({
      where: {
        ...(provider ? { provider } : {}),
        ...(status ? { status } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { company: { select: { companyName: true } } },
    });
    return apiSuccess({ logs: rows });
  } catch (error) {
    return handleApiError(error);
  }
}
