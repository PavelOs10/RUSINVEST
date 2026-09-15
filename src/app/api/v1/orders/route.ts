import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertCanStartNewOps } from "@/lib/company-access";
import { requireCompanyApiKey } from "@/lib/company-api-auth";
import { createPlatformOrders } from "@/lib/create-platform-order";
import { assertCanCreateShipperOrders } from "@/lib/shipper-access";
import { DomainError } from "@/lib/domain-error";

export async function GET(request: NextRequest) {
  try {
    const { session } = await requireCompanyApiKey(request, "orders.read");
    const orders = await prisma.order.findMany({
      where: {
        shipperCompanyId: session.companyId,
        orderSource: "platform",
        markedForDeletion: false,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        financialAdmission: true,
        intakeChannel: true,
        dispatchPriority: true,
        pickupCity: true,
        dropoffCity: true,
        readyDate: true,
        ratePrice: true,
        containerTypeDetailed: true,
        externalId: true,
        createdAt: true,
      },
    });
    return apiSuccess({ items: orders });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { session } = await requireCompanyApiKey(request, "orders.write");
    if (session.companyType !== "shipper" && session.companyType !== "mixed") {
      throw new DomainError("Создание площадочных заявок через API доступно заказчику", 403, "NOT_SHIPPER");
    }
    assertCanStartNewOps(session);
    assertCanCreateShipperOrders(session);
    const body = (await request.json()) as Record<string, unknown>;
    const idempotency = request.headers.get("idempotency-key");
    if (idempotency && !body.idempotencyKey) body.idempotencyKey = idempotency;
    const created = await createPlatformOrders({
      session,
      body,
      intakeChannel: "api",
      shipperCompanyId: session.companyId,
    });
    return apiSuccess(
      {
        id: created[0].id,
        orderNumber: created[0].orderNumber,
        status: created[0].status,
        financialAdmission: created[0].financialAdmission,
        intakeChannel: created[0].intakeChannel,
        count: created.length,
        orders: created.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          status: o.status,
          financialAdmission: o.financialAdmission,
        })),
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
