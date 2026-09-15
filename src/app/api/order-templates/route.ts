import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertCanCreateShipperOrders } from "@/lib/shipper-access";

export async function GET() {
  try {
    const session = await requireSession(["shipper"]);
    const items = await prisma.orderTemplate.findMany({
      where: { companyId: session.companyId },
      orderBy: { updatedAt: "desc" },
      take: 50,
    });
    return apiSuccess({ items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["shipper"]);
    assertCanCreateShipperOrders(session);
    const body = await request.json();
    const name = String(body.name || "").trim();
    if (!name) return apiError("Укажите название шаблона", 400);
    if (!body.payload || typeof body.payload !== "object") return apiError("Нет данных шаблона", 400);
    const created = await prisma.orderTemplate.create({
      data: {
        companyId: session.companyId,
        name,
        payload: body.payload,
        createdByUserId: session.id,
      },
    });
    return apiSuccess(created, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
