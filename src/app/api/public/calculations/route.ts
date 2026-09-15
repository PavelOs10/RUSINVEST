import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { logIntegrationExchange } from "@/lib/platform-integrations";
import { clientIpFromHeaders } from "@/lib/user-sessions";

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX = 8;
const IDEMPOTENCY_PROVIDER = "public_calculations";
const IDEMPOTENCY_KEY_MAX = 128;
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;

/** Контейнеры из marketing calculator-schema + подписи старой формы. */
const CONTAINER_ALIASES: Record<string, string> = {
  ft20: "ft20",
  ft40: "ft40",
  reefer: "reefer",
  high_cube: "high_cube",
  "20 футов": "ft20",
  "40 футов": "ft40",
  рефрижератор: "reefer",
  "high cube": "high_cube",
};

type RateBucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, RateBucket>();

function text(value: unknown, max = 300) {
  return String(value ?? "").trim().slice(0, max);
}

function resolveContainerType(body: Record<string, unknown>): string {
  const raw = text(body.containerType || body.vehicleType, 80);
  if (!raw) return "";
  const mapped = CONTAINER_ALIASES[raw] || CONTAINER_ALIASES[raw.toLowerCase()];
  return mapped || raw;
}

function resolveIdempotencyKey(request: NextRequest, body: Record<string, unknown>): string | null {
  const fromHeader = request.headers.get("idempotency-key")?.trim() || "";
  const fromBody = text(body.idempotencyKey, IDEMPOTENCY_KEY_MAX);
  const raw = fromHeader || fromBody;
  if (!raw) return null;
  if (!IDEMPOTENCY_KEY_RE.test(raw)) return null;
  return raw;
}

function storageIdempotencyKey(clientKey: string) {
  return `public_calc:${clientKey}`;
}

function checkRateLimit(ip: string): { ok: true } | { ok: false; retryAfterSeconds: number } {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { ok: true };
  }
  if (bucket.count >= RATE_LIMIT_MAX) {
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  bucket.count += 1;
  return { ok: true };
}

function successPayload(calculationId: string, correlationId: string, status = 201) {
  return apiSuccess(
    {
      calculationId,
      status: "manual_review" as const,
      message: "Запрос сохранён. Диспетчер свяжется с вами для подтверждения ставки.",
      currency: "RUB" as const,
      source: "production" as const,
      correlationId,
    },
    status
  );
}

function withCorrelation(response: NextResponse, correlationId: string) {
  response.headers.set("x-correlation-id", correlationId);
  return response;
}

/**
 * Публичный запрос ставки с маркетингового калькулятора.
 * Идемпотентность без миграции: уникальный IntegrationExchangeLog.idempotencyKey
 * хранит client key → relatedTicketId (CallbackRequest.id). Повтор не создаёт
 * второй callback и не шлёт повторный Bitrix webhook.
 */
export async function POST(request: NextRequest) {
  const correlationId = request.headers.get("x-correlation-id")?.trim() || randomUUID();

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const ip = clientIpFromHeaders(request.headers) || "unknown";

    const rate = checkRateLimit(ip);
    if (!rate.ok) {
      return withCorrelation(
        apiError("Слишком много запросов. Повторите позже.", 429, {
          correlationId,
          code: "rate_limited",
          retryAfterSeconds: rate.retryAfterSeconds,
        }),
        correlationId
      );
    }

    const from = text(body.from, 200);
    const to = text(body.to, 200);
    const name = text(body.name, 120);
    const phone = text(body.phone, 40);
    const email = text(body.email, 160).toLowerCase();
    const containerType = resolveContainerType(body);
    const weightTons = Number(body.weightTons);
    const transportDate = text(body.transportDate, 20);
    const sessionId = text(body.sessionId, 80);
    const source = text(body.source, 80) || "calculator";
    const formSource = text(body.formSource, 80);
    const consentAcceptedAt = text(body.consentAcceptedAt, 40);
    const policyVersion = text(body.policyVersion, 64);
    const consentType = text(body.consentType, 64);
    const consentFlag = body.consent === true || body.consent === "true";

    if (!from || !to) {
      return withCorrelation(apiError("Укажите города отправления и назначения", 422, { correlationId }), correlationId);
    }
    if (!name) {
      return withCorrelation(apiError("Укажите имя", 422, { correlationId }), correlationId);
    }
    if (!phone) {
      return withCorrelation(apiError("Укажите телефон", 422, { correlationId }), correlationId);
    }
    if (email && !/^\S+@\S+\.\S+$/.test(email)) {
      return withCorrelation(apiError("Укажите корректный email", 422, { correlationId }), correlationId);
    }
    if (!containerType) {
      return withCorrelation(apiError("Укажите тип контейнера", 422, { correlationId }), correlationId);
    }
    if (!Number.isFinite(weightTons) || weightTons <= 0 || weightTons > 100) {
      return withCorrelation(apiError("Укажите корректный вес груза", 422, { correlationId }), correlationId);
    }
    if (!consentFlag || !consentAcceptedAt || !policyVersion || !consentType || !sessionId) {
      return withCorrelation(
        apiError("Нужно согласие на обработку персональных данных", 422, {
          correlationId,
          code: "consent_required",
          fields: {
            ...(!consentFlag || !consentAcceptedAt ? { consent: "required" } : {}),
            ...(!policyVersion ? { policyVersion: "required" } : {}),
            ...(!consentType ? { consentType: "required" } : {}),
            ...(!sessionId ? { sessionId: "required" } : {}),
          },
        }),
        correlationId
      );
    }

    const clientIdempotencyKey = resolveIdempotencyKey(request, body);
    if (request.headers.get("idempotency-key") && !clientIdempotencyKey) {
      return withCorrelation(
        apiError("Некорректный Idempotency-Key", 400, { correlationId, code: "invalid_idempotency_key" }),
        correlationId
      );
    }

    if (clientIdempotencyKey) {
      const existing = await prisma.integrationExchangeLog.findUnique({
        where: { idempotencyKey: storageIdempotencyKey(clientIdempotencyKey) },
        select: { relatedTicketId: true },
      });
      if (existing?.relatedTicketId) {
        const response = successPayload(existing.relatedTicketId, correlationId, 200);
        response.headers.set("Idempotency-Replayed", "true");
        return withCorrelation(response, correlationId);
      }
    }

    // topic без PII (email/phone) — они уже в отдельных полях CallbackRequest.
    const topicParts = [
      `Ручной расчёт: ${from} → ${to}`,
      `контейнер: ${containerType}`,
      `вес: ${weightTons} т`,
      `дата: ${transportDate || "не указана"}`,
      `source: ${source}`,
      formSource ? `form: ${formSource}` : null,
      `consent: ${consentType}@${policyVersion}`,
    ].filter(Boolean);

    let createdId: string;
    try {
      const created = await prisma.$transaction(async (tx) => {
        const callback = await tx.callbackRequest.create({
          data: {
            name,
            phone,
            category: "calculation",
            priority: "normal",
            relatedEntityType: "public_calculation",
            relatedEntityId: sessionId.slice(0, 64),
            topic: topicParts.join("; "),
          },
        });
        await tx.callbackMessage.create({
          data: {
            requestId: callback.id,
            authorRole: "user",
            authorName: name,
            body: `Запрос расчёта ${from} → ${to}`,
          },
        });
        await tx.notification.create({
          data: {
            role: "dispatcher",
            type: "public_calculation",
            title: "Запрос расчёта с rsnvs.ru",
            body: `${from} → ${to}, ${containerType}, ${weightTons} т`,
            link: `/admin/support?id=${callback.id}`,
          },
        });

        if (clientIdempotencyKey) {
          await tx.integrationExchangeLog.create({
            data: {
              provider: IDEMPOTENCY_PROVIDER,
              direction: "inbound",
              status: "ok",
              idempotencyKey: storageIdempotencyKey(clientIdempotencyKey),
              summary: `Публичный расчёт принят (${callback.id})`,
              relatedTicketId: callback.id,
              meta: {
                event: "public_calculation_accepted",
                correlationId,
                from,
                to,
                containerType,
                weightTons,
                transportDate: transportDate || null,
                source,
                formSource: formSource || null,
                policyVersion,
                consentType,
                // sessionId — не PII, нужен для трассировки маркетинговой сессии
                sessionId,
                consentAcceptedAt,
                hasEmail: Boolean(email),
              },
            },
          });
        }

        return callback;
      });
      createdId = created.id;
    } catch (error) {
      // Гонка по Idempotency-Key: второй запрос получает уже созданный ticket.
      const code = error && typeof error === "object" && "code" in error ? String((error as { code?: string }).code) : "";
      if (code === "P2002" && clientIdempotencyKey) {
        const existing = await prisma.integrationExchangeLog.findUnique({
          where: { idempotencyKey: storageIdempotencyKey(clientIdempotencyKey) },
          select: { relatedTicketId: true },
        });
        if (existing?.relatedTicketId) {
          const response = successPayload(existing.relatedTicketId, correlationId, 200);
          response.headers.set("Idempotency-Replayed", "true");
          return withCorrelation(response, correlationId);
        }
      }
      throw error;
    }

    const bitrixPayload = {
      calculationId: createdId,
      role: "shipper",
      source,
      formSource: formSource || undefined,
      from,
      to,
      containerType,
      vehicleType: containerType,
      weightTons,
      transportDate,
      name,
      phone,
      email: email || undefined,
      sessionId,
      consentAcceptedAt,
      policyVersion,
      consentType,
      correlationId,
    };

    const webhook = process.env.BITRIX_CALCULATION_WEBHOOK_URL;
    if (webhook) {
      try {
        const response = await fetch(webhook, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": createdId,
            "X-Correlation-Id": correlationId,
          },
          body: JSON.stringify(bitrixPayload),
          signal: AbortSignal.timeout(8_000),
        });
        if (!response.ok) throw new Error(`HTTP_${response.status}`);
        await logIntegrationExchange({
          provider: "bitrix24",
          status: "ok",
          idempotencyKey: `bitrix24:calculation:${createdId}`,
          summary: `Запрос расчёта ${createdId} передан в Bitrix24`,
          relatedTicketId: createdId,
          meta: {
            event: "public_calculation",
            correlationId,
            from,
            to,
            containerType,
            weightTons,
            // без name/phone/email в журнале
          },
        });
      } catch (error) {
        console.error("[bitrix-calculation]", correlationId, createdId, error instanceof Error ? error.message : "error");
        await logIntegrationExchange({
          provider: "bitrix24",
          status: "error",
          errorClass: error instanceof Error ? error.message.slice(0, 100) : "unknown",
          idempotencyKey: `bitrix24:calculation:${createdId}`,
          summary: `Запрос расчёта ${createdId} ожидает повторной отправки в Bitrix24`,
          relatedTicketId: createdId,
          meta: { event: "public_calculation", correlationId },
        });
      }
    } else {
      await logIntegrationExchange({
        provider: "bitrix24",
        status: "error",
        errorClass: "not_configured",
        idempotencyKey: `bitrix24:calculation:${createdId}`,
        summary: `Запрос расчёта ${createdId} сохранён, Bitrix24 не настроен`,
        relatedTicketId: createdId,
        meta: { event: "public_calculation", correlationId },
      });
    }

    // Без PII в stdout — только correlation + id маршрута.
    console.info("[public-calculations]", correlationId, createdId, `${from}→${to}`, containerType);

    return withCorrelation(successPayload(createdId, correlationId, 201), correlationId);
  } catch (error) {
    console.error("[public-calculations]", correlationId, error instanceof Error ? error.message : "error");
    const response = handleApiError(error);
    // Добавляем correlationId к телу ошибки, если это JSON.
    try {
      const clone = response.clone();
      const data = await clone.json();
      return withCorrelation(
        NextResponse.json({ ...data, correlationId }, { status: response.status }),
        correlationId
      );
    } catch {
      return withCorrelation(response, correlationId);
    }
  }
}
