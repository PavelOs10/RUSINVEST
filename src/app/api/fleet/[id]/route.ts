import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

const vehicleInclude = {
  driver: { select: { fullName: true } },
  assignedTrailer: { select: { id: true, displayName: true, truckNumber: true, trailerNumber: true } },
  coupledTruck: { select: { id: true, displayName: true, truckNumber: true } },
};

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner", "admin"]);
    const { id } = await params;

    const vehicle = await prisma.vehicle.findFirst({
      where: { id, companyId: session.companyId },
      include: vehicleInclude,
    });
    if (!vehicle) throw new Error("ТС не найдено");

    return apiSuccess(vehicle);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner", "admin"]);
    const { id } = await params;
    const body = await request.json();

    if (body.entityType === "driver") {
      const driver = await prisma.driver.findFirst({
        where: { id, companyId: session.companyId },
      });
      if (!driver) throw new Error("Водитель не найден");

      const assignedVehicleId = body.assignedVehicleId || null;

      if (assignedVehicleId) {
        await prisma.vehicle.updateMany({
          where: { companyId: session.companyId, driverId: driver.id },
          data: { driverId: null },
        });
        await prisma.vehicle.update({
          where: { id: assignedVehicleId },
          data: { driverId: driver.id },
        });
      } else {
        await prisma.vehicle.updateMany({
          where: { companyId: session.companyId, driverId: driver.id },
          data: { driverId: null },
        });
      }

      const updated = await prisma.driver.update({
        where: { id },
        data: {
          fullName: body.fullName ?? driver.fullName,
          phone: body.phone ?? driver.phone,
          licenseNumber: body.licenseNumber ?? driver.licenseNumber,
          assignedVehicleId,
          notes: body.notes ?? driver.notes,
          currentLocation: body.currentLocation ?? driver.currentLocation,
        },
        include: {
          vehicle: { select: { id: true, displayName: true, truckNumber: true } },
        },
      });

      return apiSuccess(updated);
    }

    const vehicle = await prisma.vehicle.findFirst({
      where: { id, companyId: session.companyId },
    });
    if (!vehicle) throw new Error("ТС не найдено");

    const assignedTrailerId = vehicle.vehicleKind === "truck"
      ? (body.assignedTrailerId !== undefined ? body.assignedTrailerId || null : vehicle.assignedTrailerId)
      : null;

    if (vehicle.vehicleKind === "truck" && body.assignedTrailerId !== undefined) {
      await prisma.vehicle.updateMany({
        where: { companyId: session.companyId, assignedTrailerId: vehicle.assignedTrailerId || undefined },
        data: { assignedTrailerId: null },
      });
    }

    const updated = await prisma.vehicle.update({
      where: { id },
      data: {
        displayName: body.displayName ?? vehicle.displayName,
        manufactureYear: body.manufactureYear ?? vehicle.manufactureYear,
        truckNumber: body.truckNumber ?? vehicle.truckNumber,
        trailerNumber: body.trailerNumber ?? vehicle.trailerNumber,
        makeModel: body.makeModel ?? vehicle.makeModel,
        vin: body.vin ?? vehicle.vin,
        stsNumber: body.stsNumber ?? vehicle.stsNumber,
        requisites: body.requisites ?? vehicle.requisites,
        garageNumber: body.garageNumber ?? vehicle.garageNumber,
        odometerKm: body.odometerKm ?? vehicle.odometerKm,
        fleetStatus: body.fleetStatus ?? vehicle.fleetStatus,
        bodyType: body.bodyType ?? vehicle.bodyType,
        ownershipType: body.ownershipType ?? vehicle.ownershipType,
        vehicleGroup: body.vehicleGroup ?? vehicle.vehicleGroup,
        assignedTrailerId,
        currentCity: body.currentCity ?? vehicle.currentCity,
        availabilityStatus: body.availabilityStatus ?? vehicle.availabilityStatus,
        notes: body.notes ?? vehicle.notes,
      },
      include: vehicleInclude,
    });

    return apiSuccess(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
