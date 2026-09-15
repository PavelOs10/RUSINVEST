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

export const FLEET_TYPE_FILTER_OPTIONS = [
  { value: "passenger", label: "Легковой" },
  { value: "cargo", label: "Грузовой" },
  { value: "trailer", label: "Прицеп" },
  { value: "semi_trailer", label: "Полуприцеп" },
] as const;

export const TRUCK_BODY_TYPES = [
  { value: "passenger", label: "Легковой" },
  { value: "cargo", label: "Грузовой" },
  { value: "container_truck", label: "Контейнеровоз" },
  { value: "tractor", label: "Тягач" },
] as const;

export const TRAILER_BODY_TYPES = [
  { value: "trailer", label: "Прицеп" },
  { value: "semi_trailer", label: "Полуприцеп" },
  { value: "platform", label: "Платформа" },
  { value: "refrigerator", label: "Рефрижератор" },
] as const;

export const COUNTER_TYPE_OPTIONS = [
  { value: "odometer", label: "Одометр (км)" },
  { value: "motohours", label: "Моточасы" },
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
  const all = [...TRUCK_BODY_TYPES, ...TRAILER_BODY_TYPES];
  const match = all.find((o) => o.value === value);
  if (match) return match.label;
  return FLEET_TYPE_FILTER_OPTIONS.find((o) => o.value === value)?.label || value || "—";
}

export function formatOdometer(km?: number | null, counterType?: string | null) {
  if (km == null) return "—";
  if (counterType === "motohours") return `${km.toLocaleString("ru-RU", { maximumFractionDigits: 1 })} м/ч`;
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
  make?: string | null;
  model?: string | null;
  vin?: string | null;
  stsSeries?: string | null;
  stsNumber?: string | null;
  garageNumber?: string | null;
  odometerKm?: number | null;
  fleetStatus?: string | null;
  bodyType?: string | null;
  ownershipType?: string | null;
  vehicleGroup?: string | null;
  assignedTrailerId?: string | null;
  availabilityStatus?: string;
  vehicleType?: string;
  avatarPath?: string | null;
  counterType?: string | null;
  secondCounterEnabled?: boolean | null;
  gibddFinesEnabled?: boolean | null;
  fuelSettings?: unknown;
  axleLayout?: unknown;
  defaultProblemResponsibleUserId?: string | null;
  defaultProblemResponsibleName?: string | null;
  driver?: { fullName?: string } | null;
  assignedTrailer?: { id: string; displayName?: string | null; truckNumber: string; trailerNumber?: string | null } | null;
  coupledTruck?: { id: string; displayName?: string | null; truckNumber: string } | null;
  lastInspection?: {
    lastInspectionAt: string | null;
    lastInspectionResult: string | null;
    lastInspectionId: string | null;
    missedCount: number;
    warning: boolean;
  } | null;
};
