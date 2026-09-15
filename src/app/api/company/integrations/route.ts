import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { INTEGRATION_CATALOG, SHIPPER_IMPLEMENTED_CONNECTORS } from "@/lib/integrations-catalog";

const ALLOWED = ["carrier_owner", "shipper"] as const;

export async function GET() {
  try {
    const session = await requireSession([...ALLOWED]);
    if (session.role === "shipper") {
      return apiSuccess({
        items: SHIPPER_IMPLEMENTED_CONNECTORS.map((card) => ({
          ...card,
          status: "connected",
          connectedAt: null,
          lastSyncAt: null,
        })),
      });
    }
    const rows = await prisma.companyIntegration.findMany({
      where: { companyId: session.companyId },
    });
    const byProvider = new Map(rows.map((r) => [r.provider, r]));
    const items = INTEGRATION_CATALOG.map((card) => {
      const row = byProvider.get(card.provider);
      return {
        ...card,
        status: row?.status || "available",
        connectedAt: row?.connectedAt || null,
        lastSyncAt: row?.lastSyncAt || null,
      };
    });
    return apiSuccess({ items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...ALLOWED]);
    if (session.role === "shipper") {
      return apiError("Для заказчика доступен REST API. Ключи выпускаются в разделе «API и интеграции».", 400);
    }
    const body = await request.json();
    const provider = String(body.provider || "");
    const card = INTEGRATION_CATALOG.find((c) => c.provider === provider);
    if (!card) return apiError("Неизвестный сервис", 400);
    const connect = body.action !== "disconnect";

    const row = await prisma.companyIntegration.upsert({
      where: { companyId_provider: { companyId: session.companyId, provider } },
      create: {
        companyId: session.companyId,
        provider,
        status: connect ? "connected" : "available",
        connectedAt: connect ? new Date() : null,
        lastSyncAt: connect ? new Date() : null,
      },
      update: {
        status: connect ? "connected" : "available",
        connectedAt: connect ? new Date() : null,
        lastSyncAt: connect ? new Date() : null,
      },
    });

    return apiSuccess(row);
  } catch (error) {
    return handleApiError(error);
  }
}
