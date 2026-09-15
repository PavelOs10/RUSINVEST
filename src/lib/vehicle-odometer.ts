import prisma from "@/lib/prisma";

export type OdometerSource = "glonass" | "inspection" | "manual";

export function inferOdometerSource(gpsEnabled?: boolean | null, explicit?: string | null): OdometerSource {
  if (explicit === "glonass" || explicit === "inspection" || explicit === "manual") return explicit;
  return gpsEnabled ? "glonass" : "manual";
}

export async function writeVehicleOdometer(opts: {
  vehicleId: string;
  companyId: string;
  odometerKm?: number | null;
  engineHours?: number | null;
  source: OdometerSource;
  at?: Date;
  /** Не откатывать текущий пробег назад (исторические заправки). */
  onlyIfGreater?: boolean;
}) {
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: opts.vehicleId, companyId: opts.companyId },
    select: { id: true, odometerKm: true, engineHours: true },
  });
  if (!vehicle) return null;
  const at = opts.at || new Date();
  const data: {
    odometerKm?: number;
    odometerSource?: OdometerSource;
    odometerUpdatedAt?: Date;
    engineHours?: number;
    engineHoursUpdatedAt?: Date;
  } = {};
  if (opts.odometerKm != null && Number.isFinite(opts.odometerKm)) {
    const skipRollback =
      opts.onlyIfGreater && vehicle.odometerKm != null && opts.odometerKm < vehicle.odometerKm;
    if (!skipRollback) {
      data.odometerKm = opts.odometerKm;
      data.odometerSource = opts.source;
      data.odometerUpdatedAt = at;
    }
  }
  if (opts.engineHours != null && Number.isFinite(opts.engineHours)) {
    data.engineHours = opts.engineHours;
    data.engineHoursUpdatedAt = at;
  }
  if (!Object.keys(data).length) return vehicle;
  return prisma.vehicle.update({ where: { id: vehicle.id }, data });
}
