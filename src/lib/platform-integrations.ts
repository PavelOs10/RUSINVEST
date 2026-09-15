import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

type Db = Prisma.TransactionClient | typeof prisma;

export async function logIntegrationExchange(
  input: {
    provider: string;
    companyId?: string | null;
    direction?: "inbound" | "outbound";
    status: "ok" | "error" | "retry";
    errorClass?: string | null;
    idempotencyKey?: string | null;
    summary: string;
    meta?: Prisma.InputJsonValue;
    relatedTicketId?: string | null;
  },
  db: Db = prisma
) {
  try {
    await db.integrationExchangeLog.create({
      data: {
        provider: input.provider,
        companyId: input.companyId ?? null,
        direction: input.direction ?? "outbound",
        status: input.status,
        errorClass: input.errorClass ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        summary: input.summary.slice(0, 500),
        meta: input.meta ?? undefined,
        relatedTicketId: input.relatedTicketId ?? null,
      },
    });
  } catch {
    // Журнал не должен ломать основной вызов.
  }
}

export type PlatformIntegrationCard = {
  id: string;
  title: string;
  implemented: true;
  configured: boolean;
  lastSyncAt: string | null;
  lastStatus: string | null;
  note: string;
};

function envSet(...keys: string[]) {
  return keys.every((key) => Boolean(process.env[key]?.trim()));
}

export async function listPlatformIntegrations(): Promise<PlatformIntegrationCard[]> {
  const lastByProvider = await prisma.integrationExchangeLog.groupBy({
    by: ["provider"],
    _max: { createdAt: true },
  });
  const lastIds = await Promise.all(
    lastByProvider.map(async (row) => {
      const last = await prisma.integrationExchangeLog.findFirst({
        where: { provider: row.provider, createdAt: row._max.createdAt ?? undefined },
        orderBy: { createdAt: "desc" },
        select: { provider: true, createdAt: true, status: true },
      });
      return last;
    })
  );
  const lastMap = new Map(lastIds.filter(Boolean).map((row) => [row!.provider, row!]));

  const [apiKeyCount, leasingPartnersWithKey, webhookCount] = await Promise.all([
    prisma.companyApiKey.count({ where: { revokedAt: null } }),
    prisma.leasingPartner.count({ where: { apiKeyHash: { not: null }, isActive: true } }),
    prisma.companyWebhook.count({ where: { revokedAt: null, isActive: true } }),
  ]);

  function card(
    id: string,
    title: string,
    configured: boolean,
    note: string
  ): PlatformIntegrationCard {
    const last = lastMap.get(id);
    return {
      id,
      title,
      implemented: true,
      configured,
      lastSyncAt: last?.createdAt?.toISOString() ?? null,
      lastStatus: last?.status ?? null,
      note,
    };
  }

  return [
    card(
      "kontur_focus",
      "Контур.Фокус",
      envSet("KONTUR_FOCUS_API_KEY"),
      "Проверка ИНН и надёжности. Ключ не пишется в журнал и URL логов."
    ),
    card("dadata", "DaData", envSet("DADATA_API_KEY", "DADATA_SECRET_KEY"), "Реквизиты и подсказки адресов."),
    card(
      "yandex_maps",
      "Яндекс Карты / геокодер",
      Boolean(process.env.YANDEX_JS_API_KEY || process.env.YANDEX_GEOCODER_KEY),
      "Карта рейсов и геокодирование."
    ),
    card("smtp", "Почта (SMTP)", envSet("SMTP_HOST", "SMTP_USER"), "Письма подтверждения и восстановления доступа."),
    card(
      "rest_api",
      "REST API заказчиков",
      apiKeyCount > 0,
      `Активных ключей компаний: ${apiKeyCount}. Secret показывается один раз.`
    ),
    card(
      "shipper_webhook",
      "Вебхуки заказчиков",
      webhookCount > 0,
      `Активных вебхуков: ${webhookCount}. Secret показывается один раз, URL в журнал не пишется.`
    ),
    card(
      "leasing_ingest",
      "Приём лизинговых предложений",
      leasingPartnersWithKey > 0,
      leasingPartnersWithKey > 0
        ? `Ключ выдан ${leasingPartnersWithKey} партнёру(ам). Каталог работает и без внешнего API — вручную.`
        : "Ручной каталог работает. Партнёрский API — только после выдачи ключа и синхронизации."
    ),
  ];
}
