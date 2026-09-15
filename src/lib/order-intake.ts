export const ORDER_INTAKE_CHANNELS = ["cabinet", "api", "rusinvest_manual"] as const;
export type OrderIntakeChannelValue = (typeof ORDER_INTAKE_CHANNELS)[number];

export const ORDER_INTAKE_CHANNEL_LABELS: Record<OrderIntakeChannelValue, string> = {
  cabinet: "Кабинет заказчика",
  api: "API / интеграция",
  rusinvest_manual: "Ручное создание РУСИНВЕСТ",
};

export const ORDER_DISPATCH_PRIORITIES = ["normal", "high", "urgent"] as const;
export type OrderDispatchPriority = (typeof ORDER_DISPATCH_PRIORITIES)[number];

export const ORDER_DISPATCH_PRIORITY_LABELS: Record<OrderDispatchPriority, string> = {
  normal: "Обычный",
  high: "Высокий",
  urgent: "Срочный",
};

export function parseDispatchPriority(value: unknown): OrderDispatchPriority | null {
  const raw = String(value || "").trim();
  if (ORDER_DISPATCH_PRIORITIES.includes(raw as OrderDispatchPriority)) {
    return raw as OrderDispatchPriority;
  }
  return null;
}

export function assignmentMethodLabel(method: string | null | undefined) {
  if (method === "self_take") return "Перевозчик взял сам";
  if (method === "carrier_staff") return "Диспетчер перевозчика";
  if (method === "rusinvest_platform") return "РУСИНВЕСТ в платформе";
  if (method === "rusinvest_phone") return "РУСИНВЕСТ по телефону";
  return method || "—";
}
