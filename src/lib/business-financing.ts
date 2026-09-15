/**
 * Конфиг и расчёт модуля «Финансирование для перевозчиков».
 * Ставки, лимиты, сроки, цели и форматы задаются здесь — UI их не хардкодит.
 *
 * Цель финансирования хранится в FinancingApplication.kind,
 * формат финансирования — в payloadJson.financingFormat.
 */

export const BUSINESS_FINANCING_FORMULA = "annuity" as const;

/** Цель финансирования (kind заявки) */
export type BusinessFinancingKind = "working_capital" | "taxes" | "cash_gap" | "fuel_repair";

/** Формат финансирования (payloadJson.financingFormat) */
export type BusinessFinancingFormat = "one_time" | "credit_line";

export type PartnerSyncStatus = "none" | "pending" | "synced" | "error";

export type BusinessFinancingProduct = {
  id: BusinessFinancingKind;
  label: string;
  shortDescription: string;
  /** Ключ иконки, который страница отображает в свой набор lucide */
  icon: "refresh" | "landmark" | "activity" | "fuel";
  /** null — ставка не задана: платёж не показываем, пишем «Ставка уточняется» */
  annualRatePercent: number | null;
  formula: typeof BUSINESS_FINANCING_FORMULA;
  minAmount: number;
  maxAmount: number;
  defaultAmount: number;
  amountPresets: number[];
  termMonths: number[];
  defaultTermMonths: number;
  /** Сумма, выше которой заявка идёт на индивидуальное согласование */
  autoLimitAmount: number;
  allowIndividualApproval: boolean;
  applicationEnabled: boolean;
};

/** Общие лимиты и параметры продукта */
export const BUSINESS_FINANCING_LIMITS = {
  minAmount: 500_000,
  maxAmount: 30_000_000,
  defaultAmount: 500_000,
  amountPresets: [500_000, 1_000_000, 3_000_000, 5_000_000, 10_000_000],
  termMonths: [3, 6, 12, 18, 24],
  defaultTermMonths: 6,
  autoLimitAmount: 10_000_000,
} as const;

/** Ставка текущей версии продукта — 30% годовых, аннуитет. null = «уточняется». */
const BASE_ANNUAL_RATE: number | null = 30;

/** Окно, в котором повторная такая же заявка считается дублем */
export const BUSINESS_FINANCING_DUPLICATE_WINDOW_MINUTES = 10;

function baseProduct(
  id: BusinessFinancingKind,
  label: string,
  shortDescription: string,
  icon: BusinessFinancingProduct["icon"]
): BusinessFinancingProduct {
  return {
    id,
    label,
    shortDescription,
    icon,
    annualRatePercent: BASE_ANNUAL_RATE,
    formula: BUSINESS_FINANCING_FORMULA,
    minAmount: BUSINESS_FINANCING_LIMITS.minAmount,
    maxAmount: BUSINESS_FINANCING_LIMITS.maxAmount,
    defaultAmount: BUSINESS_FINANCING_LIMITS.defaultAmount,
    amountPresets: [...BUSINESS_FINANCING_LIMITS.amountPresets],
    termMonths: [...BUSINESS_FINANCING_LIMITS.termMonths],
    defaultTermMonths: BUSINESS_FINANCING_LIMITS.defaultTermMonths,
    autoLimitAmount: BUSINESS_FINANCING_LIMITS.autoLimitAmount,
    allowIndividualApproval: true,
    applicationEnabled: true,
  };
}

/** Цели финансирования в порядке отображения на странице */
export const BUSINESS_FINANCING_PRODUCTS: BusinessFinancingProduct[] = [
  baseProduct(
    "working_capital",
    "Оборотные средства",
    "Пополнение оборотных средств и текущие расходы бизнеса.",
    "refresh"
  ),
  baseProduct(
    "taxes",
    "Налоги и платежи",
    "Налоги, сборы и обязательные платежи.",
    "landmark"
  ),
  baseProduct(
    "cash_gap",
    "Кассовый разрыв",
    "Покрытие кассового разрыва между отгрузкой и оплатой рейсов.",
    "activity"
  ),
  baseProduct(
    "fuel_repair",
    "ГСМ и ремонт",
    "Топливо, запчасти и ремонт техники. Лизинг оформляется отдельно.",
    "fuel"
  ),
];

export const BUSINESS_FINANCING_FORMATS: { value: BusinessFinancingFormat; label: string }[] = [
  { value: "one_time", label: "Разовое финансирование" },
  { value: "credit_line", label: "Кредитная линия" },
];

export const DEFAULT_BUSINESS_FINANCING_FORMAT: BusinessFinancingFormat = "one_time";

export const BUSINESS_FINANCING_KIND_IDS = BUSINESS_FINANCING_PRODUCTS.map((p) => p.id);

/**
 * Kind'ы прошлых версий модуля. Заявки с ними остаются в БД, поэтому журнал
 * читает их и маппит в актуальные цели.
 */
const LEGACY_KIND_TO_PURPOSE: Record<string, BusinessFinancingKind> = {
  credit_line: "working_capital",
  payroll_gap: "cash_gap",
  fleet_development: "fuel_repair",
};

/** Прошлый kind, который сам по себе задавал формат «кредитная линия» */
const LEGACY_KIND_TO_FORMAT: Record<string, BusinessFinancingFormat> = {
  credit_line: "credit_line",
};

export const BUSINESS_FINANCING_LEGACY_KIND_IDS = Object.keys(LEGACY_KIND_TO_PURPOSE);

/** Все kind'ы модуля — актуальные и устаревшие: нужны для выборки журнала и нумерации */
export const BUSINESS_FINANCING_ALL_KIND_IDS = [
  ...BUSINESS_FINANCING_KIND_IDS,
  ...BUSINESS_FINANCING_LEGACY_KIND_IDS,
];

export function isBusinessFinancingKind(kind: string): kind is BusinessFinancingKind {
  return (BUSINESS_FINANCING_KIND_IDS as string[]).includes(kind);
}

export function isBusinessFinancingFormat(value: unknown): value is BusinessFinancingFormat {
  return BUSINESS_FINANCING_FORMATS.some((f) => f.value === value);
}

export function financingFormatLabel(value: unknown): string {
  return BUSINESS_FINANCING_FORMATS.find((f) => f.value === value)?.label ?? "";
}

/** Приводит kind заявки (в том числе устаревший) к актуальной цели */
export function resolveBusinessPurpose(kind: string): BusinessFinancingKind | null {
  if (isBusinessFinancingKind(kind)) return kind;
  return LEGACY_KIND_TO_PURPOSE[kind] ?? null;
}

export function getBusinessProduct(id: string): BusinessFinancingProduct | undefined {
  const purpose = resolveBusinessPurpose(id);
  if (!purpose) return undefined;
  return BUSINESS_FINANCING_PRODUCTS.find((p) => p.id === purpose);
}

/** Формат заявки: из payload, иначе из устаревшего kind, иначе разовое */
export function resolveFinancingFormat(
  kind: string,
  payload: { financingFormat?: unknown } | null | undefined
): BusinessFinancingFormat {
  if (payload && isBusinessFinancingFormat(payload.financingFormat)) return payload.financingFormat;
  return LEGACY_KIND_TO_FORMAT[kind] ?? DEFAULT_BUSINESS_FINANCING_FORMAT;
}

export function roundMoney(value: number): number {
  return Math.round(value);
}

export function formatTermMonths(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 14) return `${n} месяцев`;
  if (mod10 === 1) return `${n} месяц`;
  if (mod10 >= 2 && mod10 <= 4) return `${n} месяца`;
  return `${n} месяцев`;
}

/** Короткая запись срока для таблиц: «6 мес.» */
export function formatTermShort(n: number): string {
  return `${n} мес.`;
}

export function formatAmountPlain(value: number): string {
  return new Intl.NumberFormat("ru-RU").format(Math.round(value));
}

/** Подпись чипа суммы: «500 тыс.» / «3 млн» */
export function formatAmountPreset(value: number): string {
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${new Intl.NumberFormat("ru-RU").format(millions)} млн`;
  }
  const thousands = value / 1_000;
  return `${new Intl.NumberFormat("ru-RU").format(thousands)} тыс.`;
}

/** Из введённой строки берём только целые рубли ≥ 0 */
export function parseAmountInput(raw: string): number | null {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  const n = Number(digits);
  if (!Number.isFinite(n)) return null;
  return n;
}

export type PaymentScheduleRow = {
  period: number;
  payment: number;
  interest: number;
  principal: number;
  remaining: number;
};

export type BusinessFinancingQuote = {
  productId: BusinessFinancingKind;
  productLabel: string;
  format: BusinessFinancingFormat;
  formatLabel: string;
  amount: number;
  termMonths: number;
  /** null — ставка не определена продуктом */
  annualRatePercent: number | null;
  monthlyRate: number | null;
  formula: typeof BUSINESS_FINANCING_FORMULA;
  /** null, если ставка не определена: выдуманный платёж не показываем */
  monthlyPayment: number | null;
  totalRepay: number | null;
  totalInterest: number | null;
  requiresIndividualApproval: boolean;
  rateUnknown: boolean;
  schedule: PaymentScheduleRow[];
};

export type BusinessFinancingPayload = {
  module: "business_financing";
  productId: BusinessFinancingKind;
  productLabel: string;
  financingFormat: BusinessFinancingFormat;
  financingFormatLabel: string;
  applicationNumber: string;
  annualRatePercent: number | null;
  formula: typeof BUSINESS_FINANCING_FORMULA;
  monthlyRate: number | null;
  monthlyPayment: number | null;
  totalInterest: number | null;
  totalRepay: number | null;
  requiresIndividualApproval: boolean;
  /** Дополнительный этап поверх status — см. financing-status.ts */
  stage: string | null;
  partnerIds: string[];
  partnerNames: string[];
  partnerExternalId: string | null;
  partnerSyncStatus: PartnerSyncStatus;
  consentPersonal: boolean;
  consentPartnerTransfer: boolean;
  idempotencyKey: string | null;
  history: { at: string; label: string; comment?: string | null }[];
};

export type QuoteErrorCode =
  | "invalid_amount"
  | "amount_too_small"
  | "amount_too_large"
  | "invalid_term"
  | "invalid_format"
  | "unknown_product"
  | "product_disabled";

export type QuoteResult =
  | { ok: true; quote: BusinessFinancingQuote }
  | { ok: false; error: QuoteErrorCode; message: string };

/** Аннуитет: A = P * r * (1+r)^n / ((1+r)^n − 1). Считаем без округления. */
function annuityPayment(principal: number, monthlyRate: number, periods: number): number {
  if (periods <= 0) return 0;
  if (monthlyRate === 0) return principal / periods;
  const factor = (1 + monthlyRate) ** periods;
  return (principal * monthlyRate * factor) / (factor - 1);
}

/** График строится в копейках (без округления), округление — только при выводе */
function buildSchedule(
  principal: number,
  monthlyRate: number,
  periods: number,
  monthlyPayment: number
): PaymentScheduleRow[] {
  const rows: PaymentScheduleRow[] = [];
  let remaining = principal;
  for (let period = 1; period <= periods; period += 1) {
    const interest = remaining * monthlyRate;
    const isLast = period === periods;
    const principalPart = isLast ? remaining : monthlyPayment - interest;
    const payment = isLast ? principalPart + interest : monthlyPayment;
    const nextRemaining = Math.max(0, remaining - principalPart);
    rows.push({ period, payment, interest, principal: principalPart, remaining: nextRemaining });
    remaining = nextRemaining;
  }
  return rows;
}

export function calculateBusinessFinancing(input: {
  productId: string;
  amount: number;
  termMonths: number;
  format?: string;
}): QuoteResult {
  const product = getBusinessProduct(input.productId);
  if (!product) {
    return { ok: false, error: "unknown_product", message: "Неизвестная цель финансирования" };
  }
  if (!product.applicationEnabled) {
    return { ok: false, error: "product_disabled", message: "Цель финансирования недоступна" };
  }

  const format = input.format ?? DEFAULT_BUSINESS_FINANCING_FORMAT;
  if (!isBusinessFinancingFormat(format)) {
    return { ok: false, error: "invalid_format", message: "Выберите формат финансирования" };
  }

  const amount = input.amount;
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount)) {
    return { ok: false, error: "invalid_amount", message: "Укажите сумму целым числом рублей" };
  }
  if (amount < product.minAmount) {
    return {
      ok: false,
      error: "amount_too_small",
      message: `Минимальная сумма — ${formatAmountPlain(product.minAmount)} ₽`,
    };
  }
  if (amount > product.maxAmount) {
    return {
      ok: false,
      error: "amount_too_large",
      message: `Максимальная сумма — ${formatAmountPlain(product.maxAmount)} ₽`,
    };
  }
  if (!product.termMonths.includes(input.termMonths)) {
    return { ok: false, error: "invalid_term", message: "Выберите срок из доступных вариантов" };
  }

  const requiresIndividualApproval =
    product.allowIndividualApproval && amount > product.autoLimitAmount;
  const base = {
    productId: product.id,
    productLabel: product.label,
    format,
    formatLabel: financingFormatLabel(format),
    amount,
    termMonths: input.termMonths,
    formula: product.formula,
    requiresIndividualApproval,
  };

  if (product.annualRatePercent == null) {
    return {
      ok: true,
      quote: {
        ...base,
        annualRatePercent: null,
        monthlyRate: null,
        monthlyPayment: null,
        totalRepay: null,
        totalInterest: null,
        rateUnknown: true,
        schedule: [],
      },
    };
  }

  const monthlyRate = product.annualRatePercent / 12 / 100;
  const monthlyPayment = annuityPayment(amount, monthlyRate, input.termMonths);
  const totalRepay = monthlyPayment * input.termMonths;

  return {
    ok: true,
    quote: {
      ...base,
      annualRatePercent: product.annualRatePercent,
      monthlyRate,
      monthlyPayment,
      totalRepay,
      totalInterest: totalRepay - amount,
      rateUnknown: false,
      schedule: buildSchedule(amount, monthlyRate, input.termMonths, monthlyPayment),
    },
  };
}

export function quoteToPayload(
  quote: BusinessFinancingQuote,
  options: {
    applicationNumber: string;
    partners?: { id: string; name: string }[];
    consentPartnerTransfer?: boolean;
    idempotencyKey?: string | null;
  }
): BusinessFinancingPayload {
  const partners = options.partners ?? [];
  return {
    module: "business_financing",
    productId: quote.productId,
    productLabel: quote.productLabel,
    financingFormat: quote.format,
    financingFormatLabel: quote.formatLabel,
    applicationNumber: options.applicationNumber,
    annualRatePercent: quote.annualRatePercent,
    formula: quote.formula,
    monthlyRate: quote.monthlyRate,
    monthlyPayment: quote.monthlyPayment != null ? roundMoney(quote.monthlyPayment) : null,
    totalInterest: quote.totalInterest != null ? roundMoney(quote.totalInterest) : null,
    totalRepay: quote.totalRepay != null ? roundMoney(quote.totalRepay) : null,
    requiresIndividualApproval: quote.requiresIndividualApproval,
    stage: "new",
    partnerIds: partners.map((p) => p.id),
    partnerNames: partners.map((p) => p.name),
    partnerExternalId: null,
    partnerSyncStatus: "none",
    consentPersonal: true,
    consentPartnerTransfer: options.consentPartnerTransfer === true,
    idempotencyKey: options.idempotencyKey ?? null,
    history: [],
  };
}

export function formatBusinessApplicationNumber(seq: number): string {
  return `ФБ-${String(seq).padStart(6, "0")}`;
}

export function readBusinessPayload(raw: unknown): Partial<BusinessFinancingPayload> | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  if (p.module !== "business_financing" && !p.applicationNumber && !p.productId) return null;
  return p as Partial<BusinessFinancingPayload>;
}
