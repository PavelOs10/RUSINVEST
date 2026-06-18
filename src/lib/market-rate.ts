import { estimateCityDistance } from "@/lib/distances";
import { getOrderRouteCities } from "@/lib/order-options";

/** Средняя рыночная ставка ₽/км для контейнеровоза */
const AVG_RUB_PER_KM = 52;

export function estimateMarketRate(params: {
  pickupCity?: string;
  dropoffCity?: string;
  portCode?: string | null;
  orderDirection?: string | null;
}) {
  const { from, to } = getOrderRouteCities(params);
  const km = estimateCityDistance(from, to);
  if (!km) return null;
  const rate = Math.round(km * AVG_RUB_PER_KM / 500) * 500;
  return { km, rate, rubPerKm: AVG_RUB_PER_KM };
}

/** Оценка прибыли перевозчика (~55% от ставки после условных расходов) */
export function estimateCarrierProfit(rate: number) {
  if (!rate) return 0;
  return Math.round(rate * 0.45);
}
