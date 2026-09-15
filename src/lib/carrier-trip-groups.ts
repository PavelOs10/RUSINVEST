import type { CarrierTripRow } from "@/components/features/carrier-trips-table";

export const CARRIER_TRIP_GROUPS = {
  active: {
    label: "В работе",
    description: "Принятые и выполняемые рейсы",
    statuses: [
      "assigned",
      "accepted",
      "en_route",
      "at_pickup",
      "loaded",
      "at_dropoff",
      "unloaded",
      "returned",
      "awaiting_documents",
      "issue",
    ],
  },
  awaiting_payment: {
    label: "Ожидает оплаты",
    description: "Завершён, ожидает оплату",
    statuses: ["completed"],
    paymentStatuses: ["unpaid", "partial", "overdue", "issued"],
  },
  archive: {
    label: "Завершённые",
    description: "Завершён и оплачен",
    statuses: ["completed"],
    paymentStatuses: ["paid"],
  },
} as const;

export type CarrierTripGroupId = keyof typeof CARRIER_TRIP_GROUPS;

// P1: любой рейс со статусом "completed" ОБЯЗАН попасть либо в "Ожидает оплаты",
// либо в "Завершённые" — раньше при незнакомом значении paymentStatus/invoice.status
// (например, "cancelled") рейс не попадал ни в одну группу и "пропадал" из журнала.
// Здесь группировка сделана исчерпывающей: "archive" — оплачен, всё остальное
// completed — "awaiting_payment".
export function filterCarrierTrips(trips: CarrierTripRow[], group: CarrierTripGroupId) {
  return trips.filter((trip) => {
    const pay = trip.financeRecord?.paymentStatus || trip.invoices[0]?.status || "unpaid";
    const isCompleted = trip.status === "completed";
    if (group === "active") {
      return !isCompleted && (CARRIER_TRIP_GROUPS.active.statuses as readonly string[]).includes(trip.status);
    }
    if (group === "archive") {
      return isCompleted && pay === "paid";
    }
    return isCompleted && pay !== "paid";
  });
}

export function countCarrierTripGroups(trips: CarrierTripRow[]) {
  return {
    active: filterCarrierTrips(trips, "active").length,
    awaiting_payment: filterCarrierTrips(trips, "awaiting_payment").length,
    archive: filterCarrierTrips(trips, "archive").length,
  };
}
