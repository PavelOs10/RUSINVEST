import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { assertCanManageShipperAccess } from "@/lib/shipper-access";
import {
  createCompanyWebhook,
  parseWebhookEvents,
  publicWebhookRow,
  SHIPPER_WEBHOOK_EVENTS,
} from "@/lib/shipper-webhooks";

export async function GET() {
  try {
    const session = await requireSession(["shipper"]);
    assertCanManageShipperAccess(session);
    const items = await prisma.companyWebhook.findMany({
      where: { companyId: session.companyId },
      orderBy: { createdAt: "desc" },
    });
    return apiSuccess({
      items: items.map(publicWebhookRow),
      events: SHIPPER_WEBHOOK_EVENTS.map((value) => ({
        value,
        label:
          value === "order.admitted"
            ? "Заявка допущена"
            : value === "order.assigned"
              ? "Перевозчик назначен"
              : value === "trip.status"
                ? "Статус рейса"
                : value === "trip.problem"
                  ? "Проблема по рейсу"
                  : value === "docs.confirmed"
                    ? "Комплект документов подтверждён"
                    : "Счёт сформирован",
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["shipper"]);
    assertCanManageShipperAccess(session);
    const body = await request.json();
    const created = await createCompanyWebhook({
      companyId: session.companyId,
      createdById: session.id,
      name: String(body.name || "").trim() || "Вебхук",
      url: String(body.url || "").trim(),
      events: parseWebhookEvents(body.events),
    });
    return apiSuccess(created, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT() {
  return apiError("Секрет вебхука повторно не выдаётся. Выполните ротацию.", 405);
}
