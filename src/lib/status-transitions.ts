import type { OrderStatus, TripStatus, UserRole } from "@prisma/client";

const TRIP_NEXT_STATUS: Partial<Record<TripStatus, TripStatus>> = {
  assigned: "accepted",
  accepted: "en_route",
  en_route: "at_pickup",
  at_pickup: "loaded",
  loaded: "at_dropoff",
  at_dropoff: "unloaded",
  unloaded: "returned",
  returned: "awaiting_documents",
  awaiting_documents: "completed",
};

export function nextTripStatus(status: TripStatus) {
  return TRIP_NEXT_STATUS[status] || null;
}

export function isTripTransitionAllowed(from: TripStatus, to: TripStatus) {
  return nextTripStatus(from) === to;
}

export function canCancelOrder(input: {
  role: UserRole;
  status: OrderStatus;
  hasConfirmedAssignment: boolean;
}) {
  if (input.role === "carrier_owner" || input.role === "driver_light" || input.role === "shipping_line") {
    return false;
  }
  if (["completed", "closed", "cancelled"].includes(input.status)) return false;
  if (input.role === "shipper") {
    return !input.hasConfirmedAssignment && ["draft", "new", "verified"].includes(input.status);
  }
  return input.role === "dispatcher" || input.role === "admin";
}

const ORDER_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  draft: ["new"],
  new: ["verified", "awaiting_financial_decision"],
  awaiting_financial_decision: ["verified"],
  verified: ["published", "awaiting_financial_decision"],
  published: ["assigned", "awaiting_financial_decision"],
  assigned: ["in_progress"],
  in_progress: ["docs_pending", "dispute"],
  docs_pending: ["completed", "dispute"],
  completed: ["closed", "dispute"],
  dispute: ["in_progress", "docs_pending", "completed", "closed"],
};

export function isOrderTransitionAllowed(from: OrderStatus, to: OrderStatus) {
  return Boolean(ORDER_TRANSITIONS[from]?.includes(to));
}
