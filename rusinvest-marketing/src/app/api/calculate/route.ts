import { NextRequest, NextResponse } from "next/server";
import {
  FORM_SOURCE,
  validateCalculatorInput,
  type CalculatorFieldErrors,
} from "@/lib/calculator-schema";

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 8;

type RateBucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, RateBucket>();

function clientKey(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip") || "anonymous";
}

function takeRateSlot(key: string): { ok: true } | { ok: false; retryAfterSeconds: number } {
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { ok: true };
  }
  if (existing.count >= RATE_LIMIT) {
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  existing.count += 1;
  return { ok: true };
}

function jsonError(
  status: number,
  error: string,
  extras: {
    correlationId: string;
    code?: string;
    fields?: CalculatorFieldErrors;
    retryAfterSeconds?: number;
  }
) {
  const headers = new Headers({ "X-Correlation-Id": extras.correlationId });
  if (extras.retryAfterSeconds) {
    headers.set("Retry-After", String(extras.retryAfterSeconds));
  }
  return NextResponse.json(
    {
      error,
      correlationId: extras.correlationId,
      ...(extras.code ? { code: extras.code } : {}),
      ...(extras.fields ? { fields: extras.fields } : {}),
      ...(extras.retryAfterSeconds ? { retryAfterSeconds: extras.retryAfterSeconds } : {}),
    },
    { status, headers }
  );
}

export async function POST(request: NextRequest) {
  const correlationId = request.headers.get("x-correlation-id") || crypto.randomUUID();
  const rate = takeRateSlot(clientKey(request));
  if (!rate.ok) {
    console.warn("[calculate] rate_limited", correlationId);
    return jsonError(429, "Слишком много запросов. Подождите немного и повторите.", {
      correlationId,
      code: "rate_limited",
      retryAfterSeconds: rate.retryAfterSeconds,
    });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonError(400, "Некорректное тело запроса", {
      correlationId,
      code: "invalid_json",
    });
  }

  const validation = validateCalculatorInput({
    from: body.from,
    to: body.to,
    containerType: body.containerType ?? body.vehicleType,
    weightTons: body.weightTons,
    transportDate: body.transportDate,
    name: body.name,
    phone: body.phone,
    email: body.email,
    consent: body.consent === true || body.consent === "true",
  });

  if (!validation.ok) {
    return jsonError(422, "Проверьте поля формы", {
      correlationId,
      code: "validation_failed",
      fields: validation.errors,
    });
  }

  const idempotencyKey =
    request.headers.get("idempotency-key") ||
    (typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "") ||
    crypto.randomUUID();

  if (idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    return jsonError(400, "Некорректный Idempotency-Key", {
      correlationId,
      code: "invalid_idempotency_key",
    });
  }

  const backend = process.env.BACKEND_API_URL;
  if (!backend) {
    return jsonError(503, "Сервис расчёта временно не настроен", {
      correlationId,
      code: "backend_unconfigured",
    });
  }

  const value = validation.value;
  const payload = {
    from: value.from,
    to: value.to,
    containerType: value.containerType,
    vehicleType: value.containerLabel,
    weightTons: value.weightTons,
    transportDate: value.transportDate,
    name: value.name,
    phone: value.phone,
    email: value.email || undefined,
    consent: true as const,
    sessionId: typeof body.sessionId === "string" ? body.sessionId.slice(0, 80) : undefined,
    source: typeof body.source === "string" ? body.source.slice(0, 64) : "calculator",
    formSource: typeof body.formSource === "string" ? body.formSource.slice(0, 64) : FORM_SOURCE,
    consentAcceptedAt:
      typeof body.consentAcceptedAt === "string" ? body.consentAcceptedAt.slice(0, 40) : undefined,
    policyVersion: typeof body.policyVersion === "string" ? body.policyVersion.slice(0, 40) : undefined,
    consentType: typeof body.consentType === "string" ? body.consentType.slice(0, 40) : undefined,
    idempotencyKey,
    utm: body.utm && typeof body.utm === "object" ? body.utm : undefined,
    pageUrl: typeof body.pageUrl === "string" ? body.pageUrl.slice(0, 500) : undefined,
  };

  try {
    const res = await fetch(`${backend.replace(/\/$/, "")}/api/public/calculations`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Correlation-Id": correlationId,
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const fields =
      data.fields && typeof data.fields === "object"
        ? (data.fields as CalculatorFieldErrors)
        : undefined;

    if (!res.ok) {
      console.warn("[calculate] backend_error", correlationId, res.status);
      return NextResponse.json(
        {
          error:
            typeof data.error === "string"
              ? data.error
              : "Не удалось сохранить запрос ставки",
          correlationId:
            typeof data.correlationId === "string" ? data.correlationId : correlationId,
          code: typeof data.code === "string" ? data.code : "backend_error",
          ...(fields ? { fields } : {}),
        },
        {
          status: res.status,
          headers: { "X-Correlation-Id": correlationId },
        }
      );
    }

    return NextResponse.json(
      {
        ...data,
        correlationId:
          typeof data.correlationId === "string" ? data.correlationId : correlationId,
      },
      {
        status: res.status,
        headers: { "X-Correlation-Id": correlationId },
      }
    );
  } catch (error) {
    console.error("[calculate]", correlationId, error instanceof Error ? error.name : "unknown");
    return jsonError(502, "Расчёт сейчас недоступен. Повторите отправку позже.", {
      correlationId,
      code: "backend_unavailable",
    });
  }
}
