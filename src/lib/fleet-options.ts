export const FLEET_STATUS_OPTIONS = [
  { value: "active", label: "Активно" },
  { value: "inactive", label: "Неактивно" },
  { value: "repair", label: "В ремонте" },
] as const;

export const OWNERSHIP_OPTIONS = [
  { value: "own", label: "Собственность" },
  { value: "rent", label: "Арендованный" },
  { value: "leasing", label: "В лизинге" },
] as const;

export const TRUCK_BODY_TYPES = [
  { value: "cargo", label: "Грузовой" },
  { value: "container_truck", label: "Контейнеровоз" },
  { value: "tractor", label: "Тягач" },
] as const;

export const TRAILER_BODY_TYPES = [
  { value: "semi_trailer", label: "Полуприцеп" },
  { value: "platform", label: "Платформа" },
  { value: "refrigerator", label: "Рефрижератор" },
] as const;

export const AVAILABILITY_LABELS: Record<string, string> = {
  free: "Свободен",
  busy: "Занят",
  maintenance: "На обслуживании",
};

export function getFleetStatusLabel(value?: string | null) {
  return FLEET_STATUS_OPTIONS.find((o) => o.value === value)?.label || value || "—";
}

export function getOwnershipLabel(value?: string | null) {
  return OWNERSHIP_OPTIONS.find((o) => o.value === value)?.label || value || "—";
}

export function getBodyTypeLabel(value?: string | null, kind?: string | null) {
  const list = kind === "trailer" ? TRAILER_BODY_TYPES : TRUCK_BODY_TYPES;
  return list.find((o) => o.value === value)?.label || value || "—";
}

export function formatOdometer(km?: number | null) {
  if (km == null) return "—";
  return `${km.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} км`;
}

export type FleetVehicle = {
  id: string;
  vehicleKind: string;
  displayName?: string | null;
  truckNumber: string;
  trailerNumber?: string | null;
  manufactureYear?: number | null;
  makeModel?: string | null;
  vin?: string | null;
  stsNumber?: string | null;
  requisites?: string | null;
  garageNumber?: string | null;
  odometerKm?: number | null;
  fleetStatus?: string | null;
  bodyType?: string | null;
  ownershipType?: string | null;
  vehicleGroup?: string | null;
  assignedTrailerId?: string | null;
  availabilityStatus?: string;
  vehicleType?: string;
  driver?: { fullName?: string } | null;
  assignedTrailer?: { id: string; displayName?: string | null; truckNumber: string } | null;
  coupledTruck?: { id: string; displayName?: string | null; truckNumber: string } | null;
};
