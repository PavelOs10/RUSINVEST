import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertCanManageIntegrations } from "@/lib/internal-access";
import { lookupCompanyByInn } from "@/lib/kontur-focus";
import { lookupCompanyByInn as lookupDaData } from "@/lib/dadata";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin"]);
    assertCanManageIntegrations(session);
    const { id } = await params;
    const row = await prisma.integrationExchangeLog.findUnique({ where: { id } });
    if (!row) return apiError("Запись журнала не найдена", 404);
    if (row.status === "ok") return apiError("Повтор не нужен: операция уже успешна", 400);

    const meta = (row.meta || {}) as {
      inn?: string;
      method?: string;
      webhookId?: string;
      event?: string;
      orderId?: string | null;
      payload?: Record<string, unknown>;
    };
    const inn = meta.inn;
    let completed = false;
    if (row.provider === "shipper_webhook") {
      const { retryShipperWebhookDelivery } = await import("@/lib/shipper-webhooks");
      await retryShipperWebhookDelivery(meta);
    } else if (row.provider === "bitrix24" && meta.event === "public_calculation") {
      const webhook = process.env.BITRIX_CALCULATION_WEBHOOK_URL;
      if (!webhook) return apiError("Webhook Bitrix24 не настроен", 503);
      if (!meta.payload) return apiError("В записи нет данных для повторной отправки", 400);
      const response = await fetch(webhook, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": row.relatedTicketId || row.id,
        },
        body: JSON.stringify(meta.payload),
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) return apiError(`Bitrix24 вернул HTTP ${response.status}`, 502);
      completed = true;
    } else if (!inn) {
      return apiError("В записи нет данных для идемпотентного повтора", 400);
    } else if (row.provider === "kontur_focus") {
      await lookupCompanyByInn(inn);
    } else if (row.provider === "dadata") {
      await lookupDaData(inn);
    } else {
      return apiError("Для этой интеграции повтор не реализован", 400);
    }

    await prisma.integrationExchangeLog.update({
      where: { id },
      data: {
        retryCount: { increment: 1 },
        lastRetryAt: new Date(),
        status: completed ? "ok" : "retry",
        ...(completed ? { errorClass: null } : {}),
      },
    });
    return apiSuccess({ retried: true });
  } catch (error) {
    return handleApiError(error);
  }
}
