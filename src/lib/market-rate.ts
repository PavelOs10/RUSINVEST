import { resolveRouteDistance } from "@/lib/distances";
import { getOrderRouteCities } from "@/lib/order-options";

function configuredRate() {
  const rubPerKm = Number(process.env.MARKET_RATE_RUB_PER_KM);
  const minimum = Number(process.env.MARKET_RATE_MINIMUM || 0);
  if (!Number.isFinite(rubPerKm) || rubPerKm <= 0) return null;
  return { rubPerKm, minimum: Number.isFinite(minimum) && minimum >= 0 ? minimum : 0 };
}

export function estimateMarketRate(params: {
  pickupCity?: string;
  dropoffCity?: string;
  portCode?: string | null;
  orderDirection?: string | null;
}) {
  void params;
  return null;
}

/**
 * Возвращает ставку только при наличии утверждённой конфигурации.
 */
export async function estimateMarketRateAsync(params: {
  pickupCity?: string;
  dropoffCity?: string;
  portCode?: string | null;
  orderDirection?: string | null;
}) {
  const { from, to } = getOrderRouteCities(params);
  const config = configuredRate();
  if (!config) return null;
  const { km: routeKm, durationMin, source } = await resolveRouteDistance(from, to, { mode: "truck" });
  if (routeKm <= 0) return null;
  const rate = Math.max(config.minimum, Math.round((routeKm * config.rubPerKm) / 500) * 500);
  return { km: routeKm, rate, rubPerKm: config.rubPerKm, durationMin, source };
}

/** Оценка прибыли перевозчика (~55% от ставки после условных расходов) */
export function estimateCarrierProfit(rate: number) {
  void rate;
  return 0;
}

/** Оценка маржи площадки: прибыль и % от ставки (для колонки маржинальности). */
export function estimateCarrierEconomics(rate: number) {
  const profit = estimateCarrierProfit(rate);
  const percent = rate ? Math.round((profit / rate) * 100) : 0;
  return { profit, percent, costs: rate - profit };
}
