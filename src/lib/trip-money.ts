/** Модуль «Деньги на рейс» — константы, типы и чистые расчёты (ТЗ 06 v3). */

export const TRIP_MONEY_CATEGORIES = [
  { value: "gsm", label: "ГСМ" },
  { value: "platon", label: "Платон" },
  { value: "avtodor", label: "Автодор" },
  { value: "repair", label: "Ремонт" },
  { value: "spare_parts", label: "Запчасти" },
  { value: "tires", label: "Шины" },
  { value: "maintenance", label: "Техническое обслуживание" },
  { value: "other", label: "Другое согласованное назначение" },
] as const;

export type TripMoneyCategory = (typeof TRIP_MONEY_CATEGORIES)[number]["value"];

export const TRIP_MONEY_REQUEST_STATUSES = [
  { value: "draft", label: "Черновик", hint: "Заявка сохранена, но не отправлена." },
  { value: "pending_review", label: "На согласовании", hint: "РУСИНВЕСТ проверяет расход, основание и доступный лимит." },
  { value: "needs_data", label: "Нужны данные", hint: "Требуется документ или уточнение от перевозчика." },
  { value: "to_pay", label: "К оплате", hint: "Расход одобрен и поставлен в очередь на оплату." },
  { value: "paid", label: "Оплачено", hint: "Платёж поставщику проведён; сумма участвует во взаиморасчётах." },
  { value: "rejected", label: "Отклонено", hint: "Расход не согласован; причина обязательна." },
  { value: "cancelled", label: "Отменено", hint: "Заявка отменена до проведения оплаты." },
] as const;

export type TripMoneyRequestStatus = (typeof TRIP_MONEY_REQUEST_STATUSES)[number]["value"];

export const TRIP_MONEY_PAYMENT_STATUSES = [
  { value: "paid", label: "Оплачено" },
  { value: "refunded", label: "Возврат" },
  { value: "cancelled", label: "Отменено" },
] as const;

export const TRIP_MONEY_PAYMENT_SOURCES = [
  { value: "bank_transfer", label: "Банковский перевод поставщику" },
  { value: "partner_gsm", label: "Партнёр ГСМ" },
  { value: "partner_platon", label: "Партнёр Платон" },
  { value: "partner_avtodor", label: "Партнёр Автодор" },
  { value: "partner_other", label: "Другой партнёр / сервис" },
] as const;

export const DEFAULT_TRIP_MONEY_RESERVE_STATUSES: TripMoneyRequestStatus[] = [
  "pending_review",
  "needs_data",
  "to_pay",
];

/** Статусы рейса, для которых сервис доступен, пока бизнес не задал свой список. */
export const DEFAULT_TRIP_MONEY_ELIGIBLE_STATUSES = [
  "accepted",
  "en_route",
  "at_pickup",
  "loaded",
  "at_dropoff",
  "unloaded",
  "returned",
  "awaiting_documents",
  "completed",
] as const;

export const TRIP_MONEY_SETTLEMENT_METHOD = "trip_money_expense";

export const TRIP_MONEY_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  TRIP_MONEY_CATEGORIES.map((c) => [c.value, c.label])
);

export const TRIP_MONEY_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  TRIP_MONEY_REQUEST_STATUSES.map((s) => [s.value, s.label])
);

export const TRIP_MONEY_PAYMENT_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  TRIP_MONEY_PAYMENT_STATUSES.map((s) => [s.value, s.label])
);

export const TRIP_MONEY_SOURCE_LABELS: Record<string, string> = Object.fromEntries(
  TRIP_MONEY_PAYMENT_SOURCES.map((s) => [s.value, s.label])
);

/** Badge-status ключи: зелёный / оранжевый / красный / синий по ТЗ. */
export const TRIP_MONEY_STATUS_TONE: Record<string, string> = {
  draft: "draft",
  pending_review: "pending_review",
  needs_data: "needs_data",
  to_pay: "to_pay",
  paid: "paid",
  rejected: "rejected",
  cancelled: "cancelled",
  refunded: "rejected",
};

export const REPAIR_LIKE_CATEGORIES = new Set<string>(["repair", "spare_parts", "maintenance"]);

export type TripMoneyBalance = {
  approved: number;
  paid: number;
  reserved: number;
  /** Одобрено минус оплачено — остаток после фактических выплат. */
  remaining: number;
  /** Остаток, который можно отправить новой заявкой: remaining минус резерв. */
  available: number;
  usedPercent: number;
};

export type TripMoneySupplierDto = {
  id: string;
  category: string;
  name: string;
  inn: string | null;
  paymentPurposeTemplate: string | null;
  isRusinvestPartner: boolean;
  sortOrder: number;
};

/** Черновик и финальные статусы никогда не резервируют лимит, даже если так задано в настройках. */
export const TRIP_MONEY_NEVER_RESERVE_STATUSES = new Set<string>([
  "draft",
  "paid",
  "rejected",
  "cancelled",
]);

export function roundMoney(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function effectiveReserveStatuses(configured: string[]): string[] {
  return configured.filter((s) => !TRIP_MONEY_NEVER_RESERVE_STATUSES.has(s));
}

export function computeTripMoneyBalance(input: {
  approved: number;
  paid: number;
  reserved: number;
}): TripMoneyBalance {
  const approved = Math.max(0, roundMoney(input.approved));
  const paid = Math.max(0, roundMoney(input.paid));
  const reserved = Math.max(0, roundMoney(input.reserved));
  const remaining = roundMoney(Math.max(0, approved - paid));
  const available = roundMoney(Math.max(0, approved - paid - reserved));
  const usedPercent = approved > 0 ? Math.min(100, Math.round(((paid + reserved) / approved) * 100)) : 0;
  return { approved, paid, reserved, remaining, available, usedPercent };
}

export function fillSupplierPurpose(template: string | null | undefined, orderNumber: string) {
  if (!template) return "";
  return template.replace(/\{orderNumber\}/g, orderNumber);
}

export function isTripMoneyCategory(value: string): value is TripMoneyCategory {
  return TRIP_MONEY_CATEGORIES.some((c) => c.value === value);
}

export function isTripMoneyRequestStatus(value: string): value is TripMoneyRequestStatus {
  return TRIP_MONEY_REQUEST_STATUSES.some((s) => s.value === value);
}

export function tripMoneyCategoryLabel(value: string | null | undefined) {
  if (!value) return "—";
  return TRIP_MONEY_CATEGORY_LABELS[value] || value;
}

export function tripMoneyStatusLabel(value: string | null | undefined) {
  if (!value) return "—";
  return TRIP_MONEY_STATUS_LABELS[value] || value;
}

export function tripMoneySourceLabel(value: string | null | undefined) {
  if (!value) return "—";
  return TRIP_MONEY_SOURCE_LABELS[value] || value;
}

export function defaultPaymentSourceForCategory(category: string) {
  if (category === "gsm") return "partner_gsm";
  if (category === "platon") return "partner_platon";
  if (category === "avtodor") return "partner_avtodor";
  return "bank_transfer";
}

export function formatContainerLabel(order: {
  containerNumbers?: string[] | null;
  containerTypeDetailed?: string | null;
} | null | undefined) {
  const numbers = (order?.containerNumbers || []).filter(Boolean);
  if (numbers.length) return numbers.join(", ");
  return order?.containerTypeDetailed || "—";
}

export function formatVehicleLabel(vehicle: {
  makeModel?: string | null;
  displayName?: string | null;
  truckNumber?: string | null;
  assignedTrailer?: { trailerNumber?: string | null; truckNumber?: string | null; displayName?: string | null } | null;
} | null | undefined) {
  if (!vehicle) return "Не назначено";
  const name = vehicle.makeModel || vehicle.displayName || "ТС";
  const plate = vehicle.truckNumber ? ` (${vehicle.truckNumber})` : "";
  return `${name}${plate}`.trim();
}

export function formatTrailerLabel(vehicle: {
  assignedTrailer?: { trailerNumber?: string | null; truckNumber?: string | null; displayName?: string | null; makeModel?: string | null } | null;
} | null | undefined) {
  const trailer = vehicle?.assignedTrailer;
  if (!trailer) return null;
  const name = trailer.makeModel || trailer.displayName || "Полуприцеп";
  const plate = trailer.trailerNumber || trailer.truckNumber;
  return plate ? `${name} (${plate})` : name;
}

export type TripMoneySettingsDto = {
  reserveStatuses: string[];
  maxLimitPercentOfRate: number | null;
  allowOverLimitApproval: boolean;
  payerLegalName: string | null;
  payerInn: string | null;
  eligibleTripStatuses: string[];
};

export type TripMoneyRowDto = {
  tripId: string;
  orderNumber: string;
  route: string;
  startCity: string;
  endCity: string;
  container: string;
  vehicleLabel: string;
  trailerLabel: string | null;
  vehicleId: string | null;
  tripStatus: string;
  loadingDate: string | null;
  approved: number;
  paid: number;
  reserved: number;
  remaining: number;
  available: number;
  usedPercent: number;
  availableForService: boolean;
  unavailableReason: string | null;
  hasHistory: boolean;
  accrued: number;
};

export type TripMoneyRequestDto = {
  id: string;
  number: string;
  tripId: string;
  companyId: string;
  vehicleId: string | null;
  category: string;
  amount: number;
  supplierName: string;
  supplierInn: string | null;
  paymentPurpose: string;
  comment: string | null;
  relatedWorks: string | null;
  basisFileName: string | null;
  basisUrl: string | null;
  hasBasisFile: boolean;
  status: string;
  rejectionReason: string | null;
  needsDataComment: string | null;
  overLimitRequested: boolean;
  createdAt: string;
  submittedAt: string | null;
  createdByName: string | null;
  payment: TripMoneyPaymentDto | null;
};

export type TripMoneyPaymentDto = {
  id: string;
  requestId: string;
  amount: number;
  recipientName: string;
  recipientInn: string | null;
  purpose: string;
  paidAt: string;
  status: string;
  paymentSource: string;
  paymentDocName: string | null;
  paymentDocNumber: string | null;
  hasPaymentDoc: boolean;
  payerLegalName: string | null;
  payerInn: string | null;
  confirmedByName: string | null;
  externalId: string | null;
  externalSyncStatus: string | null;
};

export type TripMoneySettlementDto = {
  accrued: number;
  paidByRusinvest: number;
  otherPaid: number;
  due: number;
};
