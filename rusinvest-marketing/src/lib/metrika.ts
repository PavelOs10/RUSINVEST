import { hasAnalyticsConsent } from "@/lib/consent";

declare global {
  interface Window {
    ym?: (id: number, method: string, ...args: unknown[]) => void;
  }
}

const METRIKA_ID = Number(process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID || 0);

/** Ключи, значения которых нельзя выгружать в Метрику ни при каких условиях. */
const PII_KEY_RE =
  /(name|phone|tel|mail|address|addr|contact|city|origin|destination|direction|route|from|to|comment|inn|company|passport|fio)/i;

const EMAIL_LIKE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE_LIKE = /(?:\+?\d[\s()-]?){10,}/;

function isSafeValue(value: unknown): value is string | number | boolean {
  if (typeof value === "boolean" || typeof value === "number") return Number.isFinite(value as number) || typeof value === "boolean";
  if (typeof value !== "string") return false;
  if (value.length > 64) return false;
  return !EMAIL_LIKE.test(value) && !PHONE_LIKE.test(value);
}

/**
 * Пропускает только неперсональные параметры: ПДн, города и точные адреса
 * в Метрику не уходят даже при наличии согласия на аналитику.
 */
export function sanitizeParams(params?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!params) return undefined;
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (PII_KEY_RE.test(key)) continue;
    if (!isSafeValue(value)) continue;
    safe[key] = value;
  }
  return Object.keys(safe).length ? safe : undefined;
}

export function trackGoal(goal: string, params?: Record<string, unknown>) {
  if (typeof window === "undefined" || !METRIKA_ID) return;
  if (!hasAnalyticsConsent()) return;
  if (!window.ym) return;
  try {
    const safe = sanitizeParams(params);
    if (safe) window.ym(METRIKA_ID, "reachGoal", goal, safe);
    else window.ym(METRIKA_ID, "reachGoal", goal);
  } catch {
    // no-op in local/dev without Metrika
  }
}

export const goals = {
  viewOrderFeed: "view_order_feed",
  filterOrders: "filter_orders",
  openOrder: "open_order",
  clickRegister: "click_register",
  registrationStart: "registration_start",
  calculatorSubmit: "calculator_submit",
  calculatorSuccess: "calculator_success",
  calculatorError: "calculator_error",
  calculatePrice: "calculator_submit",
  startRegistration: "click_register",
  formSuccess: "form_success",
} as const;
