type DriverLike = {
  phone?: string | null;
  phones?: Array<{ phone?: string | null; label?: string | null }> | null;
};

export function stripDriverContact<T extends DriverLike>(driver: T | null | undefined): T | null | undefined {
  if (!driver) return driver;
  return {
    ...driver,
    phone: undefined,
    phones: undefined,
  };
}

export function stripTripDriverContacts<T extends { assignedDriver?: DriverLike | null }>(trip: T): T {
  if (!trip.assignedDriver) return trip;
  return {
    ...trip,
    assignedDriver: stripDriverContact(trip.assignedDriver) as T["assignedDriver"],
  };
}

const INTERNAL_FINANCE_KEYS = [
  "marginFact",
  "estimatedMargin",
  "driverPayment",
  "plannedPayoutAt",
  "fuelCostEstimate",
  "platonCost",
  "avtodorCost",
  "repairCost",
  "extraCosts",
  "tollCostEstimate",
  "perDiemCost",
  "downtimeCost",
  "idleAccrual",
  "extraServiceAccrual",
  "autoExport1c",
] as const;

/** Договорная экономика заказчика: сумма/срок/оплата. Без маржи и выплат перевозчику. */
export function stripInternalFinance<T extends Record<string, unknown>>(record: T | null | undefined): Partial<T> | null {
  if (!record) return null;
  const next = { ...record };
  for (const key of INTERNAL_FINANCE_KEYS) {
    delete next[key];
  }
  return next;
}

export function stripShipperTripPayload<T extends { assignedDriver?: DriverLike | null; financeRecord?: Record<string, unknown> | null }>(
  trip: T
): T {
  const withoutPhones = stripTripDriverContacts(trip);
  return {
    ...withoutPhones,
    financeRecord: stripInternalFinance(withoutPhones.financeRecord as Record<string, unknown> | null) as T["financeRecord"],
  };
}
