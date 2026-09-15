/**
 * Единственный источник правды для валидации «Запроса ставки».
 * Модуль используется и формой в браузере, и route handler'ом `/api/calculate`,
 * поэтому не должен зависеть от DOM, next/* или Node-специфичных API.
 */

export type ContainerOption = {
  /** Код справочника, совпадает с enum ContainerType на бэкенде. */
  value: string;
  label: string;
  /** Предельная масса груза в контейнере, тонн. */
  maxWeightTons: number;
};

export const CONTAINER_TYPES: readonly ContainerOption[] = [
  { value: "ft20", label: "20 футов", maxWeightTons: 28 },
  { value: "ft40", label: "40 футов", maxWeightTons: 26.5 },
  { value: "reefer", label: "Рефрижератор", maxWeightTons: 27 },
  { value: "high_cube", label: "High Cube", maxWeightTons: 26 },
] as const;

export const MIN_WEIGHT_TONS = 0.1;
export const MAX_TRANSPORT_DATE_DAYS = 365;
export const CONSENT_TYPE = "pd_processing";
export const FORM_SOURCE = "marketing_calculator";

export const FIELD_LIMITS = {
  city: 120,
  name: 120,
  phone: 24,
  email: 160,
} as const;

const PHONE_MIN_DIGITS = 10;
const PHONE_MAX_DIGITS = 15;

const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M}\s'’.-]*$/u;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type CalculatorField =
  | "from"
  | "to"
  | "containerType"
  | "weightTons"
  | "transportDate"
  | "name"
  | "phone"
  | "email"
  | "consent";

export type CalculatorFieldErrors = Partial<Record<CalculatorField, string>>;

export type CalculatorInput = {
  from?: unknown;
  to?: unknown;
  containerType?: unknown;
  weightTons?: unknown;
  transportDate?: unknown;
  name?: unknown;
  phone?: unknown;
  email?: unknown;
  consent?: unknown;
};

export type NormalizedCalculatorInput = {
  from: string;
  to: string;
  containerType: string;
  containerLabel: string;
  weightTons: number;
  transportDate: string;
  name: string;
  phone: string;
  email: string | null;
  consent: true;
};

export type CalculatorValidationResult =
  | { ok: true; value: NormalizedCalculatorInput }
  | { ok: false; errors: CalculatorFieldErrors };

export function findContainer(value: unknown): ContainerOption | undefined {
  if (typeof value !== "string") return undefined;
  const code = value.trim();
  return (
    CONTAINER_TYPES.find((option) => option.value === code) ||
    // подпись из формы принимается для обратной совместимости со старым payload
    CONTAINER_TYPES.find((option) => option.label.toLowerCase() === code.toLowerCase())
  );
}

function text(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

/** Нормализация города для сравнения маршрута: регистр, ё/е и пунктуация не важны. */
function routeKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

export function digitsOf(value: string): string {
  return value.replace(/\D+/g, "");
}

/** Текущая дата в часовом поясе операций (Москва) — одинаково в браузере и на сервере. */
export function operationalToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return parts;
}

export function maxTransportDate(now: Date = new Date()): string {
  const limit = new Date(now.getTime() + MAX_TRANSPORT_DATE_DAYS * 24 * 60 * 60 * 1000);
  return operationalToday(limit);
}

export function validateCalculatorInput(
  input: CalculatorInput,
  now: Date = new Date()
): CalculatorValidationResult {
  const errors: CalculatorFieldErrors = {};

  const from = text(input.from);
  const to = text(input.to);
  const name = text(input.name);
  const rawPhone = text(input.phone);
  const email = text(input.email);
  const transportDate = text(input.transportDate);
  const container = findContainer(input.containerType);

  if (!from) {
    errors.from = "Укажите город отправления";
  } else if (from.length < 2 || from.length > FIELD_LIMITS.city) {
    errors.from = `Город отправления — от 2 до ${FIELD_LIMITS.city} символов`;
  }

  if (!to) {
    errors.to = "Укажите город назначения";
  } else if (to.length < 2 || to.length > FIELD_LIMITS.city) {
    errors.to = `Город назначения — от 2 до ${FIELD_LIMITS.city} символов`;
  }

  if (!errors.from && !errors.to && routeKey(from) === routeKey(to)) {
    errors.to = "Города отправления и назначения должны отличаться";
  }

  if (!container) {
    errors.containerType = "Выберите тип контейнера из справочника";
  }

  const weightTons =
    typeof input.weightTons === "number"
      ? input.weightTons
      : Number(String(input.weightTons ?? "").replace(",", ".").trim());

  if (!String(input.weightTons ?? "").trim()) {
    errors.weightTons = "Укажите вес груза";
  } else if (!Number.isFinite(weightTons) || weightTons < MIN_WEIGHT_TONS) {
    errors.weightTons = `Минимальный вес — ${MIN_WEIGHT_TONS} т`;
  } else if (container && weightTons > container.maxWeightTons) {
    errors.weightTons = `Для «${container.label}» максимум ${container.maxWeightTons} т`;
  }

  if (!transportDate) {
    errors.transportDate = "Укажите дату перевозки";
  } else if (!DATE_RE.test(transportDate) || Number.isNaN(Date.parse(`${transportDate}T00:00:00Z`))) {
    errors.transportDate = "Некорректная дата";
  } else if (transportDate < operationalToday(now)) {
    errors.transportDate = "Дата не может быть в прошлом";
  } else if (transportDate > maxTransportDate(now)) {
    errors.transportDate = `Дата не должна быть дальше ${MAX_TRANSPORT_DATE_DAYS} дней`;
  }

  if (!name) {
    errors.name = "Укажите имя";
  } else if (name.length < 2 || name.length > FIELD_LIMITS.name) {
    errors.name = `Имя — от 2 до ${FIELD_LIMITS.name} символов`;
  } else if (!NAME_RE.test(name)) {
    errors.name = "Имя может содержать только буквы, пробел и дефис";
  }

  const phoneDigits = digitsOf(rawPhone);
  if (!rawPhone) {
    errors.phone = "Укажите телефон";
  } else if (rawPhone.length > FIELD_LIMITS.phone) {
    errors.phone = "Слишком длинный номер";
  } else if (!/^[\d\s()+.-]+$/.test(rawPhone)) {
    errors.phone = "Телефон может содержать только цифры и символы + ( ) - .";
  } else if (phoneDigits.length < PHONE_MIN_DIGITS || phoneDigits.length > PHONE_MAX_DIGITS) {
    errors.phone = `Телефон должен содержать от ${PHONE_MIN_DIGITS} до ${PHONE_MAX_DIGITS} цифр`;
  }

  if (email) {
    if (email.length > FIELD_LIMITS.email) {
      errors.email = `Email — не длиннее ${FIELD_LIMITS.email} символов`;
    } else if (!EMAIL_RE.test(email)) {
      errors.email = "Некорректный email";
    }
  }

  if (input.consent !== true) {
    errors.consent = "Нужно согласие на обработку персональных данных";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      from,
      to,
      containerType: container!.value,
      containerLabel: container!.label,
      weightTons: Math.round(weightTons * 1000) / 1000,
      transportDate,
      name,
      phone: normalizePhone(phoneDigits),
      email: email ? email.toLowerCase() : null,
      consent: true,
    },
  };
}

/** Российские номера приводим к +7XXXXXXXXXX, остальные — к +<цифры>. */
export function normalizePhone(digits: string): string {
  if (digits.length === 11 && (digits.startsWith("8") || digits.startsWith("7"))) {
    return `+7${digits.slice(1)}`;
  }
  if (digits.length === 10) return `+7${digits}`;
  return `+${digits}`;
}

export const FIELD_ORDER: readonly CalculatorField[] = [
  "from",
  "to",
  "containerType",
  "weightTons",
  "transportDate",
  "name",
  "phone",
  "email",
  "consent",
];

export function firstError(errors: CalculatorFieldErrors): CalculatorField | null {
  return FIELD_ORDER.find((field) => errors[field]) || null;
}
