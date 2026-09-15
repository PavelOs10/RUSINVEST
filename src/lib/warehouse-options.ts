export const WAREHOUSE_READ_ROLES = ["carrier_owner", "admin", "dispatcher"] as const;
export const WAREHOUSE_WRITE_ROLES = ["carrier_owner", "admin"] as const;

/** Категории номенклатуры склада (ТЗ п.18). */
export const WAREHOUSE_CATEGORIES = [
  { value: "engine", label: "Двигатель" },
  { value: "brakes", label: "Тормозная система" },
  { value: "suspension", label: "Подвеска" },
  { value: "electrical", label: "Электрика" },
  { value: "filters", label: "Фильтры" },
  { value: "fluids", label: "Масла/жидкости" },
  { value: "body", label: "Кузов" },
  { value: "trailer", label: "Прицеп" },
  { value: "tires", label: "Шины" },
  { value: "other", label: "Другое" },
] as const;

export type WarehouseCategory = (typeof WAREHOUSE_CATEGORIES)[number]["value"];

const LEGACY_CATEGORY: Record<string, WarehouseCategory> = {
  двигатель: "engine",
  тормоза: "brakes",
  "тормозная система": "brakes",
  подвеска: "suspension",
  электрика: "electrical",
  фильтры: "filters",
  масла: "fluids",
  "масла/жидкости": "fluids",
  жидкости: "fluids",
  кузов: "body",
  прицеп: "trailer",
  шины: "tires",
  другое: "other",
};

export function normalizeWarehouseCategory(raw?: string | null): WarehouseCategory {
  const v = String(raw || "").trim();
  if (!v) return "other";
  if (WAREHOUSE_CATEGORIES.some((c) => c.value === v)) return v as WarehouseCategory;
  return LEGACY_CATEGORY[v.toLowerCase()] || "other";
}

export function warehouseCategoryLabel(value?: string | null) {
  const n = normalizeWarehouseCategory(value);
  return WAREHOUSE_CATEGORIES.find((c) => c.value === n)?.label || "Другое";
}

export const STOCK_MOVEMENT_TYPES = [
  { value: "receipt", label: "Приход" },
  { value: "write_off", label: "Списание" },
  { value: "transfer", label: "Перемещение" },
  { value: "reserve", label: "Резерв" },
  { value: "unreserve", label: "Снятие резерва" },
  { value: "return", label: "Возврат" },
  { value: "adjustment", label: "Корректировка" },
] as const;

export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number]["value"];

export function movementTypeLabel(type?: string | null) {
  return STOCK_MOVEMENT_TYPES.find((t) => t.value === type)?.label || type || "Операция";
}

export const STOCK_AVAILABILITY_FILTERS = [
  { value: "", label: "Наличие: все" },
  { value: "in_stock", label: "В наличии" },
  { value: "out", label: "Нет в наличии" },
  { value: "low", label: "Заканчивается" },
] as const;

export type StockAvailability = "ok" | "low" | "out";

export function stockAvailability(available: number, minQuantity: number): StockAvailability {
  if (available <= 0) return "out";
  if (minQuantity > 0 && available < minQuantity) return "low";
  return "ok";
}

export function purchaseNeed(available: number, minQuantity: number) {
  const min = Math.max(0, minQuantity || 0);
  const avail = Math.max(0, available || 0);
  const orderQty = Math.max(0, min - avail);
  return {
    needsPurchase: min > 0 && avail < min,
    orderQty,
    available: avail,
    minQuantity: min,
  };
}

export function formatQty(n: number, unit = "шт.") {
  const rounded = Number.isInteger(n) ? String(n) : n.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
  return `${rounded} ${unit}`;
}

export function formatRub(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 0,
  }).format(n);
}

export function formatCompactRub(n: number) {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) {
    const mln = n / 1_000_000;
    return `₽ ${mln.toLocaleString("ru-RU", { maximumFractionDigits: 1 })} млн`;
  }
  if (abs >= 10_000) {
    return formatRub(n);
  }
  return formatRub(n);
}

export function unitCost(part: { averageCost?: number | null; purchasePrice?: number | null; price?: number | null }) {
  return part.averageCost ?? part.purchasePrice ?? part.price ?? null;
}

export const PURCHASE_STATUSES = [
  { value: "ordered", label: "К поступлению" },
  { value: "received", label: "Оприходовано" },
  { value: "cancelled", label: "Отменено" },
] as const;

export const INVENTORY_STATUSES = [
  { value: "draft", label: "Черновик" },
  { value: "posted", label: "Проведена" },
  { value: "cancelled", label: "Отменена" },
] as const;

export function purchaseStatusLabel(status?: string | null) {
  return PURCHASE_STATUSES.find((s) => s.value === status)?.label || status || "—";
}

export function inventoryStatusLabel(status?: string | null) {
  return INVENTORY_STATUSES.find((s) => s.value === status)?.label || status || "—";
}
