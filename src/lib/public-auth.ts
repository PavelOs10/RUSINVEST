/**
 * Общие правила публичных экранов входа и регистрации (/login, /register).
 *
 * Модуль намеренно не импортирует prisma и серверные хелперы: он используется
 * и на клиенте (формы), и на сервере (API регистрации, редиректы), поэтому
 * одна и та же проверка возвратного адреса и один и тот же набор параметров
 * контекста применяются на обеих сторонах.
 */

/** Единственный утверждённый логотип и написание названия для публичных экранов. */
export const BRAND_NAME = "РУСИНВЕСТ";
export const BRAND_LOGO_SRC = "/logos/rusinvest-logo.png";
export const BRAND_LOGO_WIDTH = 864;
export const BRAND_LOGO_HEIGHT = 247;

/** Утверждённая формулировка позиционирования — меняется только вместе с ТЗ. */
export const BRAND_POSITIONING =
  "РУСИНВЕСТ — цифровой экспедитор, который объединяет заказчиков, перевозчиков и сервисы контейнерной логистики в одной системе.";

/** Версия согласия на обработку персональных данных, которая фиксируется в журнале. */
export const CONSENT_VERSION = "privacy-2026-09-14";

export type PublicAuthRole = "carrier" | "shipper";

/** Параметры, которые публичные экраны принимают из маркетингового сайта и внутренних ссылок. */
export const REGISTRATION_CONTEXT_KEYS = [
  "source",
  "orderId",
  "calculationId",
  "returnUrl",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
] as const;

export type RegistrationContextKey = (typeof REGISTRATION_CONTEXT_KEYS)[number];
export type RegistrationContext = Partial<Record<RegistrationContextKey, string>>;

const CONTEXT_VALUE_MAX_LENGTH = 300;
const RETURN_URL_MAX_LENGTH = 512;
const ID_TOKEN_RE = /^[A-Za-z0-9_-]{1,64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UNSAFE_CHARS_RE = /[\\\u0000-\u001f\u007f]/;

/**
 * Значения контекста попадают в журнал действий, поэтому отбрасываем всё, что
 * похоже на персональные данные: адреса почты и телефонные номера.
 */
const PII_LIKE_RE = /@|\+?\d[\d\s()-]{6,}/;

/** Разделы, на которые разрешено возвращать пользователя после входа или регистрации. */
const RETURN_URL_ALLOWLIST = [
  "/public-orders",
  "/carrier",
  "/shipper",
  "/dispatcher",
  "/driver",
  "/shipping-line",
  "/account",
  "/admin",
] as const;

export function normalizePublicAuthRole(raw: unknown): PublicAuthRole | null {
  return raw === "carrier" || raw === "shipper" ? raw : null;
}

/**
 * Приводит возвратный адрес к безопасному внутреннему пути.
 *
 * Возвращает только путь без query и fragment: во-первых, это исключает уход на
 * внешний домен, во-вторых — в журнал и в CTA не утекают произвольные параметры,
 * в которых могли оказаться персональные данные.
 */
export function sanitizeReturnUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value || value.length > RETURN_URL_MAX_LENGTH) return null;

  // Только относительный путь: отсекаем схемы, protocol-relative и обратные слэши.
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (UNSAFE_CHARS_RE.test(value)) return null;

  // "%2F%2Fevil.tld" и "%5C" после декодирования браузером снова дают внешний адрес.
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return null;
  }
  if (decoded.startsWith("//") || UNSAFE_CHARS_RE.test(decoded)) return null;

  const path = value.split("#")[0].split("?")[0];
  if (path.includes("..")) return null;

  const allowed = RETURN_URL_ALLOWLIST.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`)
  );
  return allowed ? path : null;
}

export type AuthReturnTarget = {
  href: string;
  label: string;
  kind: "order" | "calculation" | "section";
};

/**
 * Определяет, куда вернуть пользователя после входа или регистрации.
 *
 * Приоритет: явно переданный безопасный returnUrl → публичная заявка по orderId →
 * создание заявки с расчётом, пришедшим с калькулятора. Если ничего из этого нет,
 * возвращается null — экран не придумывает адрес и оставляет обычный сценарий.
 */
export function buildAuthReturnTarget(input: {
  role?: string | null;
  orderId?: string | null;
  calculationId?: string | null;
  returnUrl?: string | null;
}): AuthReturnTarget | null {
  const safeReturnUrl = sanitizeReturnUrl(input.returnUrl);
  if (safeReturnUrl) {
    const isOrder = safeReturnUrl.startsWith("/public-orders");
    return {
      href: safeReturnUrl,
      label: isOrder ? "Перейти к заявке" : "Продолжить в кабинете",
      kind: isOrder ? "order" : "section",
    };
  }

  const orderId = typeof input.orderId === "string" ? input.orderId.trim() : "";
  if (UUID_RE.test(orderId)) {
    return {
      href: `/public-orders/${encodeURIComponent(orderId)}`,
      label: "Перейти к заявке",
      kind: "order",
    };
  }

  const calculationId = typeof input.calculationId === "string" ? input.calculationId.trim() : "";
  if (ID_TOKEN_RE.test(calculationId) && normalizePublicAuthRole(input.role) !== "carrier") {
    return {
      href: `/shipper/orders/new?calculationId=${encodeURIComponent(calculationId)}`,
      label: "Продолжить с расчётом",
      kind: "calculation",
    };
  }

  return null;
}

function toContextRecord(raw: unknown): Record<string, unknown> {
  if (raw instanceof URLSearchParams) return Object.fromEntries(raw.entries());
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw as Record<string, unknown>;
}

/**
 * Оставляет только разрешённые параметры контекста регистрации и очищает их
 * значения. Результат пишется в журнал ровно один раз — при создании заявки
 * на регистрацию, поэтому здесь же гарантируется отсутствие персональных данных.
 */
export function sanitizeRegistrationContext(raw: unknown): RegistrationContext {
  const source = toContextRecord(raw);
  const context: RegistrationContext = {};

  for (const key of REGISTRATION_CONTEXT_KEYS) {
    const input = source[key];
    const value = Array.isArray(input) ? input[0] : input;
    if (typeof value !== "string") continue;

    const trimmed = value.trim().slice(0, CONTEXT_VALUE_MAX_LENGTH);
    if (!trimmed) continue;

    if (key === "returnUrl") {
      const safe = sanitizeReturnUrl(trimmed);
      if (safe) context.returnUrl = safe;
      continue;
    }
    if (UNSAFE_CHARS_RE.test(trimmed) || PII_LIKE_RE.test(trimmed)) continue;
    context[key] = trimmed;
  }

  return context;
}
