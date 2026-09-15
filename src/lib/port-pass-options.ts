export const PORT_PASS_READ_ROLES = ["carrier_owner", "admin", "dispatcher", "driver_light"] as const;
export const PORT_PASS_WRITE_ROLES = ["carrier_owner", "admin", "driver_light"] as const;
export const PORT_PASS_MANAGE_ROLES = ["carrier_owner", "admin"] as const;

export const PORT_PASS_TYPES = [
  { value: "port", label: "Порт" },
  { value: "mkad", label: "МКАД" },
] as const;

export const PORT_OBJECTS = [
  { value: "nutep", label: "НУТЭП" },
  { value: "nle", label: "НЛЭ" },
  { value: "novorossiysk", label: "Новороссийск (порт)" },
  { value: "spb_bronka", label: "Бронка" },
  { value: "spb_plt", label: "ПЛП / Первый терминал" },
  { value: "ust_luga", label: "Усть-Луга" },
  { value: "other", label: "Иной объект" },
] as const;

export const MKAD_OBJECTS = [
  { value: "mkad", label: "МКАД" },
  { value: "ttk", label: "ТТК" },
  { value: "sk", label: "СК" },
] as const;

export const PORT_PASS_OBJECT_TYPES = [
  { value: "driver", label: "Водитель" },
  { value: "vehicle", label: "ТС" },
  { value: "driver_vehicle", label: "Водитель + ТС" },
  { value: "truck_trailer", label: "Тягач + Прицеп" },
] as const;

export const PORT_PASS_STATUSES = [
  { value: "draft", label: "Черновик" },
  { value: "in_progress", label: "В работе" },
  { value: "needs_docs", label: "Нужны документы" },
  { value: "done", label: "Выполнен" },
  { value: "rejected", label: "Отклонён" },
  { value: "cancelled", label: "Аннулирован" },
] as const;

export const PORT_PASS_PAYMENT_STATUSES = [
  { value: "unpaid", label: "Не оплачено" },
  { value: "partial", label: "Частично оплачено" },
  { value: "paid", label: "Оплачено" },
  { value: "refund", label: "Возврат" },
  { value: "refunded", label: "Возвращено" },
] as const;

export const PORT_PASS_REFUND_SCENARIOS = [
  { value: "none", label: "Без возврата" },
  { value: "partial", label: "Частичный возврат" },
  { value: "full", label: "Полный возврат" },
] as const;

export const PORT_PASS_PERIOD_PRESETS: Record<string, { days: number; label: string }[]> = {
  port: [
    { days: 1, label: "1 сутки" },
    { days: 7, label: "7 дней" },
    { days: 30, label: "30 дней" },
    { days: 90, label: "90 дней" },
    { days: 365, label: "1 год" },
  ],
  mkad: [
    { days: 30, label: "30 дней" },
    { days: 90, label: "90 дней" },
    { days: 365, label: "1 год" },
  ],
};

/** Известные тарифы. null — цена после проверки, выдумывать нельзя. */
const KNOWN_PRICES: Record<string, number | null> = {
  "port:nutep": 5000,
  "port:nle": 4500,
  "port:novorossiysk": 5000,
  "port:spb_bronka": 5500,
  "port:spb_plt": 5500,
  "port:ust_luga": 4800,
  "port:other": null,
  "mkad:mkad": 8500,
  "mkad:ttk": 6500,
  "mkad:sk": 4200,
};

export type PortPassRequiredDoc = {
  key: string;
  label: string;
  entity: "driver" | "vehicle" | "trailer";
  /** identity | file */
  kind: "identity" | "file";
  identityType?: string;
  documentType?: string;
};

export function objectsForPassType(passType: string) {
  if (passType === "mkad") return MKAD_OBJECTS;
  return PORT_OBJECTS;
}

export function catalogPrice(passType: string, portObject?: string | null): number | null {
  const key = `${passType}:${portObject || (passType === "mkad" ? "mkad" : "other")}`;
  if (key in KNOWN_PRICES) return KNOWN_PRICES[key] ?? null;
  return null;
}

export function requiredDocsForPass(input: {
  passType: string;
  objectType: string;
  hasTrailer?: boolean;
}): PortPassRequiredDoc[] {
  const docs: PortPassRequiredDoc[] = [];
  const needDriver = input.objectType === "driver" || input.objectType === "driver_vehicle" || input.objectType === "truck_trailer";
  const needVehicle = input.objectType === "vehicle" || input.objectType === "driver_vehicle" || input.objectType === "truck_trailer";
  const needTrailer = input.objectType === "truck_trailer" || Boolean(input.hasTrailer);

  if (needDriver) {
    docs.push({
      key: "passport",
      label: "Паспорт водителя",
      entity: "driver",
      kind: "identity",
      identityType: "passport_rf",
      documentType: "identity_scan",
    });
    docs.push({
      key: "license",
      label: "Водительское удостоверение",
      entity: "driver",
      kind: "identity",
      identityType: "driver_license",
      documentType: "identity_scan",
    });
  }
  if (needVehicle) {
    docs.push({
      key: "sts",
      label: "СТС тягача",
      entity: "vehicle",
      kind: "file",
      documentType: "vehicle_sts",
    });
  }
  if (needTrailer) {
    docs.push({
      key: "trailer_sts",
      label: "СТС прицепа",
      entity: "trailer",
      kind: "file",
      documentType: "vehicle_sts",
    });
  }
  if (input.passType === "port" && needDriver) {
    docs.push({
      key: "poa",
      label: "Доверенность / заявка в порт",
      entity: "driver",
      kind: "file",
      documentType: "power_of_attorney",
    });
  }
  return docs;
}

export const ACTIVE_PASS_STATUSES = ["draft", "in_progress", "needs_docs"] as const;
export const HISTORY_PASS_STATUSES = ["rejected", "cancelled"] as const;
export const OPEN_PASS_STATUSES = ["draft", "in_progress", "needs_docs", "done"] as const;

export function passStatusLabel(v?: string | null) {
  return PORT_PASS_STATUSES.find((s) => s.value === v)?.label || v || "—";
}

export function passPaymentLabel(v?: string | null) {
  return PORT_PASS_PAYMENT_STATUSES.find((s) => s.value === v)?.label || v || "—";
}

export function passTypeLabel(v?: string | null) {
  return PORT_PASS_TYPES.find((s) => s.value === v)?.label || v || "—";
}

export function passObjectLabel(passType: string, portObject?: string | null) {
  const list = objectsForPassType(passType);
  return list.find((o) => o.value === portObject)?.label || portObject || "—";
}

export function objectTypeLabel(v?: string | null) {
  return PORT_PASS_OBJECT_TYPES.find((s) => s.value === v)?.label || v || "—";
}

export function daysUntil(date: Date | string | null | undefined) {
  if (!date) return null;
  const t = new Date(date).getTime();
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - Date.now()) / (24 * 60 * 60 * 1000));
}

export function remainingLabel(days: number | null | undefined, expired?: boolean) {
  if (expired || (days != null && days < 0)) return "Истёк";
  if (days == null) return "—";
  if (days === 0) return "Истекает сегодня";
  const n = Math.abs(days);
  const mod10 = n % 10;
  const mod100 = n % 100;
  const unit = mod10 === 1 && mod100 !== 11 ? "день" : mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20) ? "дня" : "дней";
  return `${n} ${unit}`;
}

export function remainingTone(days: number | null | undefined, expired?: boolean): "green" | "yellow" | "orange" | "red" | "muted" {
  if (expired || (days != null && days < 0)) return "red";
  if (days == null) return "muted";
  if (days <= 3) return "orange";
  if (days <= 14) return "yellow";
  return "green";
}

export function nextPassAction(p: {
  status: string;
  paymentStatus?: string | null;
  expired?: boolean;
  remaining?: number | null;
  amount?: number | null;
  passFileJson?: unknown;
  docs?: Array<{ ready: boolean }>;
}): { action: string; reason?: string } {
  if (p.status === "draft") return { action: "Заполнить и отправить заявку" };
  if (p.status === "needs_docs") return { action: "Загрузить недостающие документы" };
  if (p.status === "in_progress") return { action: "Ожидается оформление пропуска" };
  if (p.status === "rejected" || p.status === "cancelled" || p.expired) return { action: "Повторить заказ" };
  if (p.status === "done" && !p.passFileJson) return { action: "Дождаться файла готового пропуска" };
  if (p.status === "done" && p.paymentStatus !== "paid" && (p.remaining || 0) > 0) return { action: `Оплатить ${p.amount != null ? "остаток" : "пропуск"}` };
  if (p.status === "done") return { action: "Скачать пропуск" };
  return { action: "Проверить заявку" };
}

export function isPassExpired(validTo: Date | string, status?: string) {
  if (status === "cancelled" || status === "rejected") return false;
  return new Date(validTo).getTime() < Date.now();
}

export function docsNeedAttention(docs?: Array<{ ready: boolean; state?: string }>) {
  if (!docs?.length) return false;
  return docs.some((d) => !d.ready || d.state === "expired" || d.state === "missing");
}

export function isPassExpiring(validTo: Date | string, days = 30, status?: string) {
  if (status === "cancelled" || status === "rejected") return false;
  const left = daysUntil(validTo);
  return left != null && left >= 0 && left <= days;
}

export function tripLooksLikePortAccess(order: {
  pickupType?: string | null;
  pickupCity?: string | null;
  pickupAddress?: string | null;
  pickupPointName?: string | null;
  terminal?: string | null;
  portCode?: string | null;
}) {
  if (order.pickupType === "port" || order.pickupType === "terminal") return true;
  if (order.portCode || order.terminal) return true;
  const blob = [order.pickupCity, order.pickupAddress, order.pickupPointName, order.terminal]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return /порт|нутеп|нлэ|новоросс|усть-луг|бронка|терминал|мкad|мкад|ттк/.test(blob);
}

export function addDaysIso(from: string, days: number) {
  const d = new Date(`${from}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function todayIso() {
  const d = new Date();
  const tz = d.getTime() - d.getTimezoneOffset() * 60000;
  return new Date(tz).toISOString().slice(0, 10);
}
