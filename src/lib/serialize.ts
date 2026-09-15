export function serializeForClient<T>(data: T): T {
  return JSON.parse(
    JSON.stringify(data, (_key, value) => {
      if (value !== null && typeof value === "object") {
        if (typeof value.toNumber === "function") {
          return value.toNumber();
        }
        if (value instanceof Date) {
          return value.toISOString();
        }
      }
      return value;
    })
  ) as T;
}

export function toTripActionProps(trip: {
  id: string;
  status: string;
  carrierCompanyId: string | null;
  assignedVehicleId: string | null;
  assignedDriverId: string | null;
  issueFlag: boolean;
  order: { returnContainerRequired: boolean };
}) {
  return {
    id: trip.id,
    status: trip.status,
    carrierCompanyId: trip.carrierCompanyId,
    assignedVehicleId: trip.assignedVehicleId,
    assignedDriverId: trip.assignedDriverId,
    issueFlag: trip.issueFlag,
    order: { returnContainerRequired: trip.order.returnContainerRequired },
  };
}

export function toOrderActionProps(order: {
  id: string;
  status: string;
  orderNumber: string;
  financialAdmission?: string;
  shipperCompanyId?: string;
  dispatchPriority?: string | null;
  trips: Array<{ id: string; carrierCompanyId: string | null }>;
  assignments?: Array<{
    id: string;
    status: string;
    carrierCompanyId: string;
    confirmationMethod?: string | null;
    confirmationBasis?: string | null;
    proposedAt?: Date | string | null;
    confirmedAt?: Date | string | null;
    proposedBy?: { fullName: string } | null;
    confirmedBy?: { fullName: string } | null;
    carrierCompany?: { companyName: string } | null;
  }>;
}) {
  return {
    id: order.id,
    status: order.status,
    orderNumber: order.orderNumber,
    financialAdmission: order.financialAdmission,
    shipperCompanyId: order.shipperCompanyId,
    dispatchPriority: order.dispatchPriority,
    trips: order.trips.map((t) => ({ id: t.id, carrierCompanyId: t.carrierCompanyId })),
    assignments: order.assignments,
  };
}
