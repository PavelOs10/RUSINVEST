/** Опции и константы для собственных заявок перевозчика (форма заявки на перевозку). */

import { NOVOROSSIYSK_PORTS, CONTAINER_TYPES_DETAILED, type PortCode } from "@/lib/order-options";

export const TRANSPORT_STATUS_OPTIONS = [
  { value: "", label: "Выберите статус перевозки" },
  { value: "at_loading", label: "На погрузке" },
  { value: "loaded", label: "Погрузилась" },
  { value: "at_unloading", label: "На разгрузке" },
  { value: "unloaded", label: "Разгрузилась" },
  { value: "problem", label: "Проблема" },
] as const;

export function getTransportStatusLabel(value?: string | null) {
  return TRANSPORT_STATUS_OPTIONS.find((o) => o.value === value)?.label || value || "—";
}

export const PAYMENT_FORM_OPTIONS = [
  { value: "", label: "— выберите —" },
  { value: "cash", label: "Наличный расчет" },
  { value: "cashless_vat_exempt", label: "Безналичный расчет НДС не облагается" },
  { value: "cashless_vat_0", label: "Безналичный расчет в т.ч. НДС 0%" },
  { value: "cashless_vat_5", label: "Безналичный расчет в т.ч. НДС 5%" },
  { value: "cashless_vat_7", label: "Безналичный расчет в т.ч. НДС 7%" },
  { value: "cashless_vat_22", label: "Безналичный расчет в т.ч. НДС 22%" },
] as const;

const VAT_PAYMENT_FORMS = new Set([
  "cashless_vat_0",
  "cashless_vat_5",
  "cashless_vat_7",
  "cashless_vat_22",
  "cashless_incl_vat",
  "cashless_vat",
]);

export function paymentFormHasVat(form?: string | null) {
  return VAT_PAYMENT_FORMS.has(String(form || ""));
}

export function normalizePaymentForm(form?: string | null) {
  const v = String(form || "");
  if (v === "cashless_incl_vat" || v === "cashless_vat") return "cashless_vat_22";
  return v;
}

/** Ставка НДС берётся из формы оплаты заявки. `null` — без НДС. */
const VAT_RATE_BY_PAYMENT_FORM: Record<string, number> = {
  cashless_vat_0: 0,
  cashless_vat_5: 5,
  cashless_vat_7: 7,
  cashless_vat_22: 22,
};

export function paymentFormVatRate(form?: string | null): number | null {
  const normalized = normalizePaymentForm(form);
  const rate = VAT_RATE_BY_PAYMENT_FORM[normalized];
  return rate === undefined ? null : rate;
}

/** НДС «в том числе»: выделяется из суммы документа, а не начисляется сверху. */
export function extractVatAmount(amount: number, rate: number | null) {
  if (rate == null || rate <= 0 || !Number.isFinite(amount)) return 0;
  return Math.round(((amount * rate) / (100 + rate)) * 100) / 100;
}

export function paymentFormVatLabel(form?: string | null) {
  const rate = paymentFormVatRate(form);
  if (rate == null) return "Без НДС";
  return `НДС ${rate}%`;
}

export const PAYMENT_CONDITION_OPTIONS = [
  { value: "", label: "— выберите —" },
  { value: "copies", label: "По копиям накладных (ТН, ТТН, CMR, Договор перевозки, Договор-Заявка)" },
  { value: "originals", label: "По оригиналам накладных (ТН, ТТН, CMR, Договор перевозки, Договор-Заявка)" },
  { value: "on_loading", label: "По факту загрузки" },
  { value: "on_unloading", label: "По факту разгрузки" },
] as const;

export const ROUTE_POINT_TYPE_OPTIONS = [
  { value: "port_issue", label: "Выдача контейнера в порту" },
  { value: "empty_pickup", label: "Получение порожнего" },
  { value: "loading", label: "Загрузка" },
  { value: "unloading", label: "Разгрузка" },
  { value: "port_drop", label: "Сдача груженого" },
  { value: "empty_return", label: "Сдача порожнего оборудования" },
  { value: "other", label: "Прочее" },
] as const;

/** Точки, где контейнер порожний: вес и груз не заполняются. */
export const EMPTY_CARGO_POINT_TYPES = ["empty_return", "empty_pickup"] as const;

export const EXPORT_REQUIRED_POINT_TYPES = ["empty_pickup", "loading", "port_drop"] as const;

export const IMPORT_POINT_TYPES = ["port_issue", "unloading", "empty_return", "other"] as const;
export const EXPORT_POINT_TYPES = ["empty_pickup", "loading", "port_drop", "other"] as const;

export function routePointTypeOptionsForDirection(direction?: string | null) {
  const allowed = direction === "export_backhaul" ? EXPORT_POINT_TYPES : IMPORT_POINT_TYPES;
  return ROUTE_POINT_TYPE_OPTIONS.filter((o) => (allowed as readonly string[]).includes(o.value));
}

export { ORDER_ARCHIVE_DOC_TYPES as OWN_ORDER_DOC_TYPE_OPTIONS } from "@/lib/document-access";

function formatContainerSelectLabel(fullLabel: string) {
  const short = fullLabel.split("—")[0].trim();
  const letterFirst = short.match(/^([A-Z]{2,})\s+(\d+)/i);
  if (letterFirst) return `${letterFirst[2]} ${letterFirst[1].toUpperCase()}`;
  return short.replace(/'/g, "");
}

export const CONTAINER_SELECT_OPTIONS = [
  { value: "", label: "—" },
  ...CONTAINER_TYPES_DETAILED.map((c) => ({
    value: c.value,
    label: formatContainerSelectLabel(c.label),
  })),
];

export const PORT_ROW_OPTIONS = [
  { value: "", label: "Выберите" },
  ...Object.entries(NOVOROSSIYSK_PORTS).map(([k, v]) => ({ value: k, label: v.label })),
  { value: "LINE_INSTRUCTION", label: "Сдача по инструкции линии" },
];

export type PortTimeSlot = { from: string; to: string };

/** Терминальные окна подачи. Для остальных портов время вводится вручную. */
export const PORT_TIME_SLOTS: Partial<Record<PortCode, readonly PortTimeSlot[]>> = {
  NUTEP: [
    { from: "08:00", to: "12:00" },
    { from: "13:00", to: "16:00" },
    { from: "16:30", to: "19:30" },
    { from: "20:00", to: "00:00" },
    { from: "01:00", to: "04:00" },
    { from: "04:30", to: "07:30" },
  ],
  NLE: [
    { from: "10:00", to: "12:00" },
    { from: "13:00", to: "16:00" },
    { from: "16:00", to: "18:00" },
    { from: "18:00", to: "20:00" },
    { from: "20:00", to: "22:00" },
    { from: "22:00", to: "23:59" },
    { from: "01:00", to: "04:00" },
    { from: "04:00", to: "07:00" },
    { from: "07:00", to: "10:00" },
  ],
};

export function getPortTimeSlots(portCode?: string | null): readonly PortTimeSlot[] | null {
  if (!portCode) return null;
  return PORT_TIME_SLOTS[portCode as PortCode] || null;
}

export function formatTimeSlot(slot: PortTimeSlot) {
  return `с ${slot.from} до ${slot.to}`;
}

export function maskContainerNumber(raw: string) {
  const letters = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 11);
  const alpha = letters.replace(/[^A-Z]/g, "").slice(0, 4);
  const rest = letters.slice(alpha.length).replace(/[^0-9]/g, "").slice(0, 7);
  return `${alpha}${rest}`;
}

export function looksLikeContainerNumber(value?: string | null) {
  const s = String(value || "").replace(/\s/g, "").toUpperCase();
  return /^[A-Z]{4}\d{7}$/.test(s);
}

export type RoutePointInput = {
  id?: string;
  pointType: string;
  plannedDate?: string;
  timeFrom?: string;
  timeTo?: string;
  portCode?: string;
  city?: string;
  address?: string;
  containerType?: string;
  weightTons?: string;
  cargoName?: string;
  /** Номер контейнера */
  extras?: string;
  /** Комментарий к точке («Дополнительно») */
  notes?: string;
};

export function isEmptyCargoPoint(pointType?: string | null) {
  return EMPTY_CARGO_POINT_TYPES.includes(
    String(pointType || "") as (typeof EMPTY_CARGO_POINT_TYPES)[number]
  );
}


function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export function emptyRoutePoint(type: string = "loading"): RoutePointInput {
  return {
    pointType: type,
    plannedDate: todayIsoDate(),
    timeFrom: "",
    timeTo: "",
    portCode: "",
    city: "",
    address: "",
    containerType: "",
    weightTons: "",
    cargoName: "",
    extras: "",
    notes: "",
  };
}

export function applyPortToPoint(point: RoutePointInput, portCode: string): RoutePointInput {
  if (!portCode) return { ...point, portCode: "" };
  const port = NOVOROSSIYSK_PORTS[portCode as PortCode];
  if (!port) return { ...point, portCode };
  return { ...point, portCode, city: port.city, address: port.address };
}

/** Импорт: порт → разгрузка → возврат порожнего. Экспорт: порожний → погрузка → сдача в порт. */
export function defaultRoutePoints(direction: string): RoutePointInput[] {
  if (direction === "export_backhaul") {
    return [
      emptyRoutePoint("empty_pickup"),
      emptyRoutePoint("loading"),
      { ...emptyRoutePoint("port_drop"), city: "Новороссийск" },
    ];
  }
  return [
    { ...emptyRoutePoint("port_issue"), city: "Новороссийск" },
    emptyRoutePoint("unloading"),
    { ...emptyRoutePoint("empty_return"), city: "Новороссийск" },
  ];
}

const PICKUP_TYPES_IMPORT = ["port_issue", "loading", "empty_pickup"];
const PICKUP_TYPES_EXPORT = ["loading", "empty_pickup", "port_issue"];
const DROPOFF_TYPES_IMPORT = ["unloading", "port_drop"];
const DROPOFF_TYPES_EXPORT = ["port_drop", "unloading"];

export function derivePickupDropoff(
  points: Array<{ pointType?: string; city?: string | null; address?: string | null }>,
  direction: string
) {
  const pickupTypes = direction === "export_backhaul" ? PICKUP_TYPES_EXPORT : PICKUP_TYPES_IMPORT;
  const dropoffTypes = direction === "export_backhaul" ? DROPOFF_TYPES_EXPORT : DROPOFF_TYPES_IMPORT;
  const pickup =
    pickupTypes
      .map((type) => points.find((p) => String(p.pointType || "") === type && (p.city || p.address)))
      .find(Boolean) || points[0];
  const dropoff =
    dropoffTypes
      .map((type) => points.find((p) => String(p.pointType || "") === type && (p.city || p.address)))
      .find(Boolean) ||
    points.filter((p) => p.pointType !== "empty_return").slice(-1)[0] ||
    points[points.length - 1];

  const pickupCity = String(pickup?.city || "").trim();
  const dropoffCity = String(dropoff?.city || "").trim();
  return {
    pickupCity,
    pickupAddress: String(pickup?.address || pickupCity).trim(),
    dropoffCity,
    dropoffAddress: String(dropoff?.address || dropoffCity).trim(),
  };
}

export function firstFilled(values: Array<string | null | undefined>) {
  return values.map((v) => String(v || "").trim()).find(Boolean) || "";
}

export function cascadeContainerToFollowing(
  points: RoutePointInput[],
  fromIndex: number,
  keys: Array<"containerType" | "extras">
): RoutePointInput[] {
  const src = points[fromIndex];
  if (!src) return points;
  return points.map((p, i) => {
    if (i <= fromIndex) return p;
    const next = { ...p };
    for (const key of keys) next[key] = src[key] || "";
    return next;
  });
}

/**
 * Тип и номер контейнера — во все точки, включая возврат порожнего.
 * Вес и наименование груза — только в точки движения гружёного контейнера.
 */
export function cascadeLinkedRouteFields(
  points: RoutePointInput[],
  fromIndex: number,
  changed: "containerType" | "extras" | "weightTons" | "cargoName"
): RoutePointInput[] {
  const src = points[fromIndex];
  if (!src) return points;
  const value = src[changed] || "";

  if (changed === "containerType" || changed === "extras") {
    return points.map((p, i) => (i <= fromIndex ? p : { ...p, [changed]: value }));
  }

  return points.map((p, i) => {
    if (i < fromIndex) return p;
    if (isEmptyCargoPoint(p.pointType)) {
      return { ...p, weightTons: "", cargoName: "" };
    }
    if (i === fromIndex) return p;
    return { ...p, [changed]: value };
  });
}

export function applyEmptyCargoRules(points: RoutePointInput[]): RoutePointInput[] {
  return points.map((p) =>
    isEmptyCargoPoint(p.pointType) ? { ...p, weightTons: "", cargoName: "" } : p
  );
}

export function hasExportRequiredPoints(points: Array<{ pointType?: string }>) {
  return EXPORT_REQUIRED_POINT_TYPES.every((type) => points.some((p) => p.pointType === type));
}

export function hasPointType(points: Array<{ pointType?: string }>, type: string) {
  return points.some((p) => p.pointType === type);
}

export function ensureImportEmptyReturn(points: RoutePointInput[]): RoutePointInput[] {
  if (hasPointType(points, "empty_return")) return points;
  const portSrc = points.find((p) => p.portCode || p.pointType === "port_issue") || points[0];
  const extra = emptyRoutePoint("empty_return");
  if (portSrc) {
    extra.portCode = portSrc.portCode || "";
    extra.city = portSrc.city || "Новороссийск";
    extra.address = portSrc.address || "";
    extra.containerType = portSrc.containerType || "";
    extra.extras = portSrc.extras || "";
    extra.weightTons = "";
    extra.cargoName = "";
  }
  return [...points, extra];
}

/** Аббревиатура компании для внутреннего номера (старый формат, оставлен для совместимости). */
export function companyNameToPrefix(companyName: string): string {
  const cleaned = companyName.replace(/["'«»]/g, " ").replace(/\s+/g, " ").trim();
  const upper = cleaned.toUpperCase();
  if (upper.startsWith("ИП ")) {
    const rest = cleaned.slice(3).trim().split(/\s+/).filter(Boolean);
    const initials = rest
      .map((w) => w[0] || "")
      .join("")
      .toUpperCase()
      .replace(/[^A-ZА-ЯЁ]/gi, "");
    return `ИП${initials || "Х"}`;
  }
  const words = cleaned.split(/\s+/).filter(Boolean);
  const letters = words
    .map((w) => w[0] || "")
    .join("")
    .toUpperCase()
    .replace(/[^A-ZА-ЯЁ0-9]/gi, "");
  return letters.slice(0, 8) || "СВ";
}

/** Внутренний номер заявки: RI-000194 */
export function formatCarrierInternalNumber(_prefix: string, seq: number) {
  return `RI-${String(seq).padStart(6, "0")}`;
}

export function formatOwnOrderCreatedAt(value?: string | Date | null) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toLocaleString("ru-RU");
  return d.toLocaleString("ru-RU");
}
