import type { OrderStatus, TripStatus } from "@prisma/client";
import prisma from "@/lib/prisma";

/**
 * Маппинг статуса рейса → статуса заявки.
 * Перевозчик двигает Trip.status; заказчик смотрит Order.status —
 * без синхронизации поля расходятся (Order зависает на assigned).
 * completed не маппится: финальный Order.status задаёт finalizeTripCompletion.
 */
export function mapTripStatusToOrderStatus(tripStatus: TripStatus): OrderStatus | null {
  switch (tripStatus) {
    case "assigned":
      return "assigned";
    case "accepted":
    case "en_route":
    case "at_pickup":
    case "loaded":
    case "at_dropoff":
    case "unloaded":
    case "returned":
      return "in_progress";
    case "awaiting_documents":
      return "docs_pending";
    case "issue":
      return "dispute";
    case "completed":
      return null;
    case "cancelled":
      return "cancelled";
    default:
      return null;
  }
}

/** Терминальные статусы заявки — не откатываем их при промежуточных апдейтах рейса. */
const TERMINAL_ORDER: OrderStatus[] = ["closed", "completed", "cancelled"];

export async function syncOrderStatusFromTrip(
  orderId: string,
  tripStatus: TripStatus,
  options?: { force?: boolean }
) {
  const next = mapTripStatusToOrderStatus(tripStatus);
  if (!next) return null;

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { status: true },
  });
  if (!order) return null;
  if (!options?.force && TERMINAL_ORDER.includes(order.status)) return null;
  if (order.status === next) return order.status;

  await prisma.order.update({
    where: { id: orderId },
    data: { status: next },
  });
  return next;
}
