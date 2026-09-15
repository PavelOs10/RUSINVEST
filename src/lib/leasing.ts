/**
 * Утверждённая бизнес-логика модуля «РУСИНВЕСТ Флот — Авто в лизинг».
 *
 * Формула, ставка, остаточная стоимость и границы фильтров живут здесь.
 * UI их не хардкодит и не выбирает формулу самостоятельно.
 *
 * Ориентировочный платёж: финансовый лизинг, аннуитет с остаточной стоимостью (PMT).
 * До индивидуального предложения партнёра все суммы предварительные и показываются как «от».
 */

export const LEASING_FORMULA = "annuity_with_residual" as const;

/** Параметры расчёта модуля. Партнёр может переопределить ставку/остаток в карточке. */
export const LEASING_CALC = {
  formula: LEASING_FORMULA,
  /** Годовая ставка ориентировочного расчёта, % */
  annualRatePercent: 18,
  /** Остаточная стоимость, % от цены ТС */
  residualValuePct: 10,
  minAdvancePct: 10,
  defaultAdvancePct: 20,
  maxAdvancePct: 50,
  advanceStepPct: 5,
  termMonths: [12, 24, 36, 48, 60] as const,
  defaultTermMonths: 36,
  minTermMonths: 12,
  maxTermMonths: 60,
} as const;

export const LEASING_VEHICLE_KINDS = [
  { value: "truck", label: "Тягачи" },
  { value: "trailer", label: "Прицепы" },
] as const;

export const LEASING_VEHICLE_SUBTYPES = [
  { value: "tractor", kind: "truck", label: "Седельный тягач" },
  { value: "curtainsider", kind: "trailer", label: "Шторный полуприцеп" },
  { value: "container_20", kind: "trailer", label: "Контейнеровоз 20 фт" },
  { value: "container_40", kind: "trailer", label: "Контейнеровоз 40 фт" },
  { value: "container_45", kind: "trailer", label: "Контейнеровоз 45 фт" },
  { value: "refrigerator", kind: "trailer", label: "Рефрижератор" },
  { value: "other", kind: "trailer", label: "Другой полуприцеп" },
] as const;

export const LEASING_CONDITIONS = [
  { value: "new", label: "Новые" },
  { value: "used", label: "С пробегом" },
] as const;

export const LEASING_AVAILABILITY = [
  { value: "in_stock", label: "В наличии" },
  { value: "limited", label: "Ограничено" },
  { value: "unavailable", label: "Нет в наличии" },
] as const;

export const LEASING_PUBLISH_STATUSES = [
  { value: "draft", label: "Черновик" },
  { value: "published", label: "Опубликовано" },
  { value: "paused", label: "Приостановлено" },
  { value: "out_of_stock", label: "Нет в наличии" },
  { value: "archived", label: "Архив" },
] as const;

export const LEASING_SOURCE_TYPES = [
  { value: "manual", label: "Ручное предложение РУСИНВЕСТ" },
  { value: "partner_api", label: "Каталог партнёра после синхронизации" },
] as const;

/**
 * Границы фильтра «Платёж / мес.». Меняются здесь, не в UI.
 * Значения — рубли в месяц.
 */
export const LEASING_PAYMENT_RANGES = [
  { id: "all", label: "Все", min: null, max: null },
  { id: "lt100", label: "до 100 000 ₽", min: 0, max: 100_000 },
  { id: "100-150", label: "100–150 тыс. ₽", min: 100_000, max: 150_000 },
  { id: "150-200", label: "150–200 тыс. ₽", min: 150_000, max: 200_000 },
  { id: "200plus", label: "200+ тыс. ₽", min: 200_000, max: null },
] as const;

export const LEASING_REGIONS: { value: string; label: string }[] = [
  { value: "Москва", label: "Москва" },
  { value: "Санкт-Петербург", label: "Санкт-Петербург" },
  { value: "Московская область", label: "Московская область" },
  { value: "Ленинградская область", label: "Ленинградская область" },
  { value: "Краснодарский край", label: "Краснодарский край" },
  { value: "Ростовская область", label: "Ростовская область" },
  { value: "Ставропольский край", label: "Ставропольский край" },
  { value: "Волгоградская область", label: "Волгоградская область" },
  { value: "Воронежская область", label: "Воронежская область" },
  { value: "Нижегородская область", label: "Нижегородская область" },
  { value: "Республика Татарстан", label: "Республика Татарстан" },
  { value: "Самарская область", label: "Самарская область" },
  { value: "Свердловская область", label: "Свердловская область" },
  { value: "Челябинская область", label: "Челябинская область" },
  { value: "Новосибирская область", label: "Новосибирская область" },
  { value: "Красноярский край", label: "Красноярский край" },
  { value: "Пермский край", label: "Пермский край" },
  { value: "Республика Башкортостан", label: "Республика Башкортостан" },
  { value: "Тюменская область", label: "Тюменская область" },
  { value: "Приморский край", label: "Приморский край" },
  { value: "Хабаровский край", label: "Хабаровский край" },
  { value: "Калининградская область", label: "Калининградская область" },
  { value: "Белгородская область", label: "Белгородская область" },
  { value: "Тульская область", label: "Тульская область" },
  { value: "Калужская область", label: "Калужская область" },
];

export type LeasingVehicleKind = (typeof LEASING_VEHICLE_KINDS)[number]["value"];
export type LeasingCondition = (typeof LEASING_CONDITIONS)[number]["value"];
export type LeasingAvailability = (typeof LEASING_AVAILABILITY)[number]["value"];
export type LeasingPublishStatus = (typeof LEASING_PUBLISH_STATUSES)[number]["value"];
export type LeasingSourceType = (typeof LEASING_SOURCE_TYPES)[number]["value"];

export type TruckSpecs = {
  kind: "truck";
  mileageKm?: number | null;
  powerHp?: number | null;
  wheelFormula?: string | null;
  ecoClass?: string | null;
  gearbox?: string | null;
  retarder?: boolean | null;
  extra?: string[];
};

export type TrailerSpecs = {
  kind: "trailer";
  axleCount?: number | null;
  suspension?: string | null;
  payloadTons?: number | null;
  containerFit?: Array<"20" | "40" | "45">;
  extendable?: boolean | null;
  extra?: string[];
};

export type LeasingSpecs = TruckSpecs | TrailerSpecs;

export type LeasingQuoteInput = {
  price: number;
  advancePct: number;
  termMonths: number;
  annualRatePercent?: number | null;
  residualValuePct?: number | null;
};

export type LeasingQuote = {
  formula: typeof LEASING_FORMULA;
  price: number;
  advancePct: number;
  advanceAmount: number;
  financedAmount: number;
  termMonths: number;
  annualRatePercent: number;
  residualValuePct: number;
  residualAmount: number;
  monthlyPayment: number;
  preliminary: true;
};

export function labelFrom<T extends { value: string; label: string }>(
  opts: readonly T[],
  v?: string | null
) {
  return opts.find((o) => o.value === v)?.label || v || "—";
}

export function leasingKindLabel(kind?: string | null) {
  return labelFrom(LEASING_VEHICLE_KINDS, kind);
}

export function leasingKindBadgeLabel(kind?: string | null) {
  if (kind === "truck") return "Тягач";
  if (kind === "trailer") return "Прицеп";
  return leasingKindLabel(kind);
}

export function leasingSubtypeLabel(subtype?: string | null) {
  return LEASING_VEHICLE_SUBTYPES.find((s) => s.value === subtype)?.label || subtype || null;
}

export function leasingConditionLabel(v?: string | null) {
  return labelFrom(LEASING_CONDITIONS, v);
}

export function leasingAvailabilityLabel(v?: string | null) {
  return labelFrom(LEASING_AVAILABILITY, v);
}

export function leasingPublishLabel(v?: string | null) {
  return labelFrom(LEASING_PUBLISH_STATUSES, v);
}

export function leasingSourceLabel(v?: string | null) {
  return labelFrom(LEASING_SOURCE_TYPES, v);
}

export function parsePhotos(value: unknown, fallback?: string | null): string[] {
  if (Array.isArray(value)) {
    const list = value.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
    if (list.length) return list;
  }
  if (fallback && fallback.trim()) return [fallback.trim()];
  return [];
}

export function parseSpecs(value: unknown, kind: string): LeasingSpecs {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const raw = value as Record<string, unknown>;
    if (kind === "trailer" || raw.kind === "trailer") {
      return {
        kind: "trailer",
        axleCount: numOrNull(raw.axleCount),
        suspension: strOrNull(raw.suspension),
        payloadTons: numOrNull(raw.payloadTons),
        containerFit: parseContainerFit(raw.containerFit),
        extendable: typeof raw.extendable === "boolean" ? raw.extendable : null,
        extra: Array.isArray(raw.extra) ? raw.extra.filter((x): x is string => typeof x === "string") : [],
      };
    }
    return {
      kind: "truck",
      mileageKm: numOrNull(raw.mileageKm),
      powerHp: numOrNull(raw.powerHp),
      wheelFormula: strOrNull(raw.wheelFormula),
      ecoClass: strOrNull(raw.ecoClass),
      gearbox: strOrNull(raw.gearbox),
      retarder: typeof raw.retarder === "boolean" ? raw.retarder : null,
      extra: Array.isArray(raw.extra) ? raw.extra.filter((x): x is string => typeof x === "string") : [],
    };
  }
  return kind === "trailer" ? { kind: "trailer" } : { kind: "truck" };
}

function numOrNull(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function strOrNull(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s || null;
}

function parseContainerFit(v: unknown): Array<"20" | "40" | "45"> {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is "20" | "40" | "45" => x === "20" || x === "40" || x === "45");
}

export function formatMileage(km?: number | null) {
  if (km == null) return null;
  if (km <= 0) return "без пробега";
  return `${new Intl.NumberFormat("ru-RU").format(km)} км`;
}

export function formatTons(t?: number | null) {
  if (t == null) return null;
  return `${String(t).replace(".", ",")} т`;
}

/** 3–5 ключевых характеристик для карточки каталога. */
export function catalogKeySpecs(input: {
  vehicleKind: string;
  year?: number | null;
  condition?: string | null;
  specs: LeasingSpecs;
}): string[] {
  const items: string[] = [];
  if (input.specs.kind === "truck") {
    if (input.specs.wheelFormula) items.push(input.specs.wheelFormula);
    if (input.specs.powerHp) items.push(`${input.specs.powerHp} л.с.`);
    if (input.specs.gearbox) items.push(input.specs.gearbox);
    if (input.specs.retarder) items.push("ретардер");
    const mileage = formatMileage(input.specs.mileageKm);
    if (mileage) items.push(mileage);
  } else {
    if (input.specs.axleCount) items.push(`${input.specs.axleCount} оси`);
    if (input.specs.suspension) items.push(input.specs.suspension);
    const payload = formatTons(input.specs.payloadTons);
    if (payload) items.push(`нагрузка ${payload}`);
    if (input.specs.containerFit?.length) {
      items.push(`${input.specs.containerFit.join("/")} фт`);
    }
    if (input.specs.extendable === true) items.push("раздвижной");
    if (input.specs.extendable === false) items.push("нераздвижной");
  }
  return items.slice(0, 5);
}

/** Полный набор характеристик для детальной карточки — разный для тягача и прицепа. */
export function detailCharacteristics(input: {
  brand?: string | null;
  model?: string | null;
  year?: number | null;
  condition?: string | null;
  vehicleKind: string;
  vehicleSubtype?: string | null;
  specs: LeasingSpecs;
}): { label: string; value: string }[] {
  if (input.specs.kind === "trailer") {
    const fit = input.specs.containerFit?.length ? `${input.specs.containerFit.join(" / ")} фт` : "—";
    const extend =
      input.specs.extendable == null ? "—" : input.specs.extendable ? "Раздвижной" : "Нераздвижной";
    const extra = input.specs.extra?.filter(Boolean) ?? [];
    return [
      { label: "Тип", value: leasingSubtypeLabel(input.vehicleSubtype) || leasingKindLabel(input.vehicleKind) },
      { label: "Год", value: input.year ? String(input.year) : "—" },
      { label: "Количество осей", value: input.specs.axleCount ? String(input.specs.axleCount) : "—" },
      { label: "Подвеска", value: input.specs.suspension || "—" },
      { label: "Нагрузка", value: formatTons(input.specs.payloadTons) || "—" },
      { label: "Совместимость 20/40/45 фт", value: fit },
      { label: "Раздвижной / нераздвижной", value: extend },
      { label: "Состояние", value: leasingConditionLabel(input.condition) },
      ...extra.map((line) => ({ label: "Дополнительно", value: line })),
    ];
  }
  return [
    { label: "Марка", value: input.brand || "—" },
    { label: "Модель", value: input.model || "—" },
    { label: "Год", value: input.year ? String(input.year) : "—" },
    { label: "Пробег", value: formatMileage(input.specs.mileageKm) || "—" },
    { label: "Мощность", value: input.specs.powerHp ? `${input.specs.powerHp} л.с.` : "—" },
    { label: "Колёсная формула", value: input.specs.wheelFormula || "—" },
    { label: "Экологический класс", value: input.specs.ecoClass || "—" },
    { label: "КПП", value: input.specs.gearbox || "—" },
    { label: "Ретардер", value: input.specs.retarder == null ? "—" : input.specs.retarder ? "Есть" : "Нет" },
    { label: "Состояние", value: leasingConditionLabel(input.condition) },
  ];
}

export function specsSummaryLine(input: {
  vehicleKind: string;
  year?: number | null;
  condition?: string | null;
  specs: LeasingSpecs;
}) {
  return catalogKeySpecs(input).join(" · ");
}

function annuityWithResidual(
  principal: number,
  residual: number,
  monthlyRate: number,
  periods: number
): number {
  if (periods <= 0) return 0;
  if (monthlyRate === 0) return Math.max(0, principal - residual) / periods;
  const factor = (1 + monthlyRate) ** periods;
  return ((principal - residual / factor) * monthlyRate * factor) / (factor - 1);
}

export function calculateLeasingPayment(input: LeasingQuoteInput): LeasingQuote | null {
  const price = Number(input.price);
  const advancePct = Number(input.advancePct);
  const termMonths = Number(input.termMonths);
  if (!Number.isFinite(price) || price <= 0) return null;
  if (!Number.isFinite(advancePct) || advancePct < 0 || advancePct >= 100) return null;
  if (!Number.isFinite(termMonths) || termMonths < 1) return null;

  const annualRatePercent =
    input.annualRatePercent != null && Number.isFinite(input.annualRatePercent)
      ? Number(input.annualRatePercent)
      : LEASING_CALC.annualRatePercent;
  const residualValuePct =
    input.residualValuePct != null && Number.isFinite(input.residualValuePct)
      ? Number(input.residualValuePct)
      : LEASING_CALC.residualValuePct;

  const advanceAmount = Math.round(price * (advancePct / 100));
  const financedAmount = Math.max(0, price - advanceAmount);
  const residualAmount = Math.round(price * (residualValuePct / 100));
  const monthlyRate = annualRatePercent / 12 / 100;
  const monthlyPayment = Math.round(
    annuityWithResidual(financedAmount, residualAmount, monthlyRate, termMonths)
  );

  return {
    formula: LEASING_FORMULA,
    price,
    advancePct,
    advanceAmount,
    financedAmount,
    termMonths,
    annualRatePercent,
    residualValuePct,
    residualAmount,
    monthlyPayment,
    preliminary: true,
  };
}

/** «Платёж от» — минимальный ориентировочный платёж (мин. аванс в карточке, макс. срок). */
export function indicativePaymentFrom(input: {
  price: number | null | undefined;
  advanceFromPct?: number | null;
  termMaxMonths?: number | null;
  annualRatePercent?: number | null;
  residualValuePct?: number | null;
  storedMonthly?: number | null;
}): number | null {
  if (input.price == null || input.price <= 0) {
    return input.storedMonthly ?? null;
  }
  const quote = calculateLeasingPayment({
    price: input.price,
    advancePct: input.advanceFromPct ?? LEASING_CALC.defaultAdvancePct,
    termMonths: input.termMaxMonths ?? LEASING_CALC.maxTermMonths,
    annualRatePercent: input.annualRatePercent,
    residualValuePct: input.residualValuePct,
  });
  return quote?.monthlyPayment ?? input.storedMonthly ?? null;
}

export function formatPaymentFrom(amount: number | null | undefined) {
  if (amount == null || !Number.isFinite(amount)) return null;
  return `от ${new Intl.NumberFormat("ru-RU").format(Math.round(amount))} ₽/мес.`;
}

export function formatAdvanceFrom(pct: number | null | undefined) {
  if (pct == null || !Number.isFinite(pct)) return `от ${LEASING_CALC.defaultAdvancePct}%`;
  return `от ${pct}%`;
}

export function formatTermRange(min?: number | null, max?: number | null) {
  const from = min || LEASING_CALC.minTermMonths;
  const to = max || LEASING_CALC.maxTermMonths;
  return `${from}–${to} мес.`;
}

export function isCatalogVisible(status: {
  publishStatus?: string | null;
  isActive?: boolean | null;
  availabilityStatus?: string | null;
}): boolean {
  if (status.isActive === false) return false;
  const pub = status.publishStatus || "published";
  if (pub !== "published") return false;
  if (status.availabilityStatus === "unavailable") return false;
  return true;
}

export function paymentRangeById(id?: string | null) {
  return LEASING_PAYMENT_RANGES.find((r) => r.id === id) ?? LEASING_PAYMENT_RANGES[0];
}

export function matchesPaymentRange(monthly: number | null | undefined, rangeId?: string | null) {
  const range = paymentRangeById(rangeId);
  if (range.min == null && range.max == null) return true;
  if (monthly == null) return false;
  if (range.min != null && monthly < range.min) return false;
  if (range.max != null && monthly >= range.max) return false;
  return true;
}

export type LeasingCatalogOffer = {
  id: string;
  sku: string | null;
  title: string;
  vehicleKind: string;
  vehicleSubtype: string | null;
  brand: string | null;
  model: string | null;
  year: number | null;
  condition: string | null;
  specs: string;
  specsJson: LeasingSpecs;
  photos: string[];
  imageUrl: string | null;
  region: string | null;
  monthlyPayment: number | null;
  price: number | null;
  priceOld: number | null;
  vatIncluded: boolean;
  advanceFromPct: number;
  termMinMonths: number;
  termMaxMonths: number;
  availabilityStatus: string;
  quantity: number | null;
  warrantyNotes: string | null;
  partnerOffersAvailable: boolean;
  calcRateAnnualPct: number;
  residualValuePct: number;
  keySpecs: string[];
  characteristics: { label: string; value: string }[];
  catalogVisible: boolean;
  stale: boolean;
};

export const LEASING_PRELIMINARY_NOTE =
  "Ориентировочный расчёт. Не является офертой и гарантированным предложением лизинговой компании.";

export const LEASING_MULTI_PARTNER_NOTE =
  "По этой технике могут поступить предложения нескольких лизинговых партнёров. Сравнение — в разделе «Заявки на лизинг».";
