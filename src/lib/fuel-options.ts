export const FUEL_TYPE_OPTIONS = [
  { value: "diesel", label: "Дизельное топливо" },
  { value: "ai92", label: "Бензин АИ-92" },
  { value: "ai95", label: "Бензин АИ-95" },
  { value: "ai98", label: "Бензин АИ-98" },
  { value: "lpg", label: "Сжиженный газ (СУГ)" },
  { value: "cng", label: "Сжатый газ (метан)" },
  { value: "electric", label: "Электричество" },
] as const;

export function getFuelTypeLabel(value?: string | null) {
  return FUEL_TYPE_OPTIONS.find((o) => o.value === value)?.label || value || "—";
}

export type FuelTank = {
  id: string;
  fuelType: string;
  volumeLiters: string;
};

export type FuelNorm = {
  id: string;
  fuelType: string;
  litersPer100km: string;
};

export type VehicleFuelSettings = {
  tanks: FuelTank[];
  norms: FuelNorm[];
  dutTolerance: {
    litersEnabled: boolean;
    liters: string;
    percentEnabled: boolean;
    percent: string;
  };
};

export function emptyFuelSettings(): VehicleFuelSettings {
  return {
    tanks: [],
    norms: [],
    dutTolerance: {
      litersEnabled: false,
      liters: "",
      percentEnabled: false,
      percent: "",
    },
  };
}

function newId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `fuel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyFuelTank(): FuelTank {
  return { id: newId(), fuelType: "diesel", volumeLiters: "" };
}

export function emptyFuelNorm(): FuelNorm {
  return { id: newId(), fuelType: "diesel", litersPer100km: "" };
}

export function parseFuelSettings(raw: unknown): VehicleFuelSettings {
  const base = emptyFuelSettings();
  if (!raw || typeof raw !== "object") return base;
  const data = raw as Record<string, unknown>;

  if (Array.isArray(data.tanks)) {
    base.tanks = data.tanks
      .filter((t) => t && typeof t === "object")
      .map((t) => {
        const tank = t as Record<string, unknown>;
        return {
          id: String(tank.id || newId()),
          fuelType: String(tank.fuelType || "diesel"),
          volumeLiters: String(tank.volumeLiters ?? ""),
        };
      });
  }

  if (Array.isArray(data.norms)) {
    base.norms = data.norms
      .filter((n) => n && typeof n === "object")
      .map((n) => {
        const norm = n as Record<string, unknown>;
        return {
          id: String(norm.id || newId()),
          fuelType: String(norm.fuelType || "diesel"),
          litersPer100km: String(norm.litersPer100km ?? ""),
        };
      });
  }

  const dut = data.dutTolerance;
  if (dut && typeof dut === "object") {
    const d = dut as Record<string, unknown>;
    base.dutTolerance = {
      litersEnabled: !!d.litersEnabled,
      liters: String(d.liters ?? ""),
      percentEnabled: !!d.percentEnabled,
      percent: String(d.percent ?? ""),
    };
  }

  return base;
}
