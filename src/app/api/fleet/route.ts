import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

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
        include: {
          vehicle: { select: { id: true, displayName: true, truckNumber: true, assignedTrailerId: true } },
        },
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
    requisites: body.requisites as string | undefined,
    garageNumber: body.garageNumber as string | undefined,
    odometerKm: body.odometerKm as number | undefined,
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
      const assignedVehicleId = body.assignedVehicleId || null;
      const driver = await prisma.driver.create({
        data: {
          companyId,
          fullName: body.fullName,
          phone: body.phone,
          licenseNumber: body.licenseNumber,
          currentLocation: body.currentLocation,
          assignedVehicleId,
          notes: body.notes,
        },
      });

      if (assignedVehicleId) {
        await prisma.vehicle.update({
          where: { id: assignedVehicleId },
          data: { driverId: driver.id },
        });
      }

      return apiSuccess(driver, 201);
    }

    throw new Error("Неизвестный тип");
  } catch (error) {
    return handleApiError(error);
  }
}
