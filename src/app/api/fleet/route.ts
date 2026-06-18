import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  buildDriverCoreData,
  replaceDriverIdentityDocuments,
  replaceDriverPhones,
  syncDriverVehicle,
  type DriverPayload,
  driverDetailInclude,
} from "@/lib/driver-service";

const vehicleInclude = {
  driver: { select: { fullName: true } },
  assignedTrailer: { select: { id: true, displayName: true, truckNumber: true, trailerNumber: true } },
  coupledTruck: { select: { id: true, displayName: true, truckNumber: true } },
};

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as import("@prisma/client").UserRole[]);
    const { searchParams } = new URL(request.url);
    const companyId = searchParams.get("companyId") || session.companyId;

    const [vehicles, drivers] = await Promise.all([
      prisma.vehicle.findMany({
        where: { companyId },
        include: vehicleInclude,
        orderBy: { displayName: "asc" },
      }),
      prisma.driver.findMany({
        where: { companyId },
        include: driverDetailInclude,
        orderBy: { fullName: "asc" },
      }),
    ]);

    return apiSuccess({ vehicles, drivers });
  } catch (error) {
    return handleApiError(error);
  }
}

function vehicleDataFromBody(body: Record<string, unknown>, kind: "truck" | "trailer") {
  return {
    truckNumber: body.truckNumber as string,
    trailerNumber: kind === "trailer" ? (body.trailerNumber as string || body.truckNumber as string) : (body.trailerNumber as string | undefined),
    vehicleKind: kind,
    displayName: body.displayName as string | undefined,
    manufactureYear: body.manufactureYear as number | undefined,
    makeModel: body.makeModel as string | undefined,
    vin: body.vin as string | undefined,
    stsNumber: body.stsNumber as string | undefined,
    garageNumber: body.garageNumber as string | undefined,
    odometerKm: body.odometerKm as number | undefined,
    counterType: (body.counterType as string) || "odometer",
    secondCounterEnabled: (body.secondCounterEnabled as boolean) ?? false,
    gibddFinesEnabled: (body.gibddFinesEnabled as boolean) ?? false,
    fleetStatus: (body.fleetStatus as string) || "active",
    bodyType: body.bodyType as string | undefined,
    ownershipType: body.ownershipType as string | undefined,
    vehicleGroup: body.vehicleGroup as string | undefined,
    assignedTrailerId: kind === "truck" ? (body.assignedTrailerId as string | undefined) || null : null,
    vehicleType: (body.vehicleType as import("@prisma/client").VehicleType) || (kind === "trailer" ? "universal" : "container_truck"),
    containerTypesSupported: (body.containerTypesSupported as string[]) || ["ft20", "ft40"],
    payloadTons: body.payloadTons as number | undefined,
    currentCity: body.currentCity as string | undefined,
    gpsEnabled: (body.gpsEnabled as boolean) ?? false,
    notes: body.notes as string | undefined,
    fuelSettings: body.fuelSettings ?? undefined,
  };
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as import("@prisma/client").UserRole[]);
    const body = await request.json();
    const companyId = body.companyId || session.companyId;

    if (body.type === "vehicle") {
      const kind = (body.vehicleKind || "truck") as "truck" | "trailer";
      const vehicle = await prisma.vehicle.create({
        data: {
          companyId,
          ...vehicleDataFromBody(body, kind),
        },
        include: vehicleInclude,
      });
      return apiSuccess(vehicle, 201);
    }

    if (body.type === "driver") {
      const payload = body as DriverPayload & { type: string };
      if (!payload.firstName?.trim() || !payload.lastName?.trim()) {
        return apiError("Укажите фамилию и имя");
      }
      if (!payload.phones?.some((p) => p.phone?.trim())) {
        return apiError("Добавьте хотя бы один телефон");
      }
      const primaryDoc = payload.identityDocuments?.find((d) => d.number?.trim());
      if (!primaryDoc) {
        return apiError("Укажите основное удостоверение личности");
      }

      const core = buildDriverCoreData(payload);
      const driver = await prisma.$transaction(async (tx) => {
        const created = await tx.driver.create({
          data: { companyId, ...core },
        });
        await replaceDriverPhones(tx, created.id, payload.phones);
        await replaceDriverIdentityDocuments(tx, created.id, payload.identityDocuments);
        if (core.assignedVehicleId) {
          await syncDriverVehicle(tx, companyId, created.id, core.assignedVehicleId);
        }
        return tx.driver.findUniqueOrThrow({
          where: { id: created.id },
          include: driverDetailInclude,
        });
      });

      return apiSuccess(driver, 201);
    }

    throw new Error("Неизвестный тип");
  } catch (error) {
    return handleApiError(error);
  }
}
