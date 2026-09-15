import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { hashLeasingPartnerKey, serializeLeasingOffer, upsertOfferDataFromBody } from "@/lib/leasing-service";

/**
 * Приём предложений от дилера / лизингового партнёра.
 * Идентификация: заголовок X-Leasing-Partner-Key.
 * Повторная загрузка с тем же externalId обновляет карточку, не создаёт дубль.
 */
export async function POST(request: NextRequest) {
  try {
    const rawKey = request.headers.get("x-leasing-partner-key") || "";
    if (!rawKey.trim()) return apiError("Не указан ключ партнёра", 401);

    const partner = await prisma.leasingPartner.findFirst({
      where: { apiKeyHash: hashLeasingPartnerKey(rawKey), isActive: true },
    });
    if (!partner) return apiError("Недействительный ключ партнёра", 401);

    const body = await request.json();
    const externalId = String(body.externalId || body.id || "").trim();
    if (!externalId) return apiError("Укажите externalId предложения");
    if (!String(body.title || "").trim()) return apiError("Укажите название предложения");

    const publishStatus = partner.autoPublish ? "published" : "draft";
    const data = upsertOfferDataFromBody(
      {
        ...body,
        publishStatus,
        needsReview: !partner.autoPublish,
        sourceType: "partner_api",
      },
      { sourceType: "partner_api", partnerId: partner.id, externalId }
    );

    const existing = await prisma.leasingOffer.findFirst({
      where: { partnerId: partner.id, externalId },
    });

    const now = new Date();
    const saved = existing
      ? await prisma.leasingOffer.update({
          where: { id: existing.id },
          data: {
            ...data,
            lastSyncedAt: now,
            syncStatus: "ok",
            needsReview: partner.autoPublish ? false : true,
            publishStatus: partner.autoPublish ? data.publishStatus : existing.publishStatus === "archived" ? "draft" : existing.publishStatus,
          },
          include: { partner: { select: { id: true, name: true, autoHideStale: true, staleAfterHours: true } } },
        })
      : await prisma.leasingOffer.create({
          data: {
            ...data,
            lastSyncedAt: now,
            syncStatus: "ok",
          },
          include: { partner: { select: { id: true, name: true, autoHideStale: true, staleAfterHours: true } } },
        });

    const { recordAutomation, AUTOMATION_KINDS } = await import("@/lib/automations");
    await recordAutomation({
      kind: AUTOMATION_KINDS.leasing_to_catalog,
      sourceType: saved.sourceType || "partner_api",
      sourceId: saved.partnerId || saved.externalId || saved.id,
      targetType: "leasing_offer",
      targetId: saved.id,
      summary: `Предложение «${saved.title}» из источника ${saved.sourceType || "api"} в едином каталоге`,
    });

    return apiSuccess({
      offer: serializeLeasingOffer(saved, { includeInternal: true }),
      created: !existing,
      pendingModeration: !partner.autoPublish && saved.publishStatus !== "published",
    }, existing ? 200 : 201);
  } catch (error) {
    return handleApiError(error);
  }
}
