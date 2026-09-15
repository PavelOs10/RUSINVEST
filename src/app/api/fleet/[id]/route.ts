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
import { inferOdometerSource } from "@/lib/vehicle-odometer";
import { tanksRequiredError } from "@/lib/fuel-options";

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

    const driver = await prisma.driver.findFirst({
      where: { id, companyId: session.companyId },
      include: driverDetailInclude,
    });
    if (driver) return apiSuccess(driver);

    const vehicle = await prisma.vehicle.findFirst({
      where: { id, companyId: session.companyId },
      include: vehicleInclude,
    });
    if (!vehicle) throw new Error("Не найдено");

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

      const payload = body as DriverPayload & { entityType: string };
      if (!payload.firstName?.trim() || !payload.lastName?.trim()) {
        return apiError("Укажите фамилию и имя");
      }
      if (!payload.phones?.some((p) => p.phone?.trim())) {
        return apiError("Добавьте хотя бы один телефон");
      }
      if (!payload.identityDocuments?.some((d) => d.number?.trim())) {
        return apiError("Укажите удостоверение личности");
      }

      const core = buildDriverCoreData(payload);
      const updated = await prisma.$transaction(async (tx) => {
        await tx.driver.update({
          where: { id },
          data: core,
        });
        await replaceDriverPhones(tx, id, payload.phones);
        await replaceDriverIdentityDocuments(tx, id, payload.identityDocuments);
        await syncDriverVehicle(tx, session.companyId, id, core.assignedVehicleId);
        return tx.driver.findUniqueOrThrow({
          where: { id },
          include: driverDetailInclude,
        });
      });

      if (body.assignedTrailerId && core.assignedVehicleId) {
        await prisma.vehicle.update({
          where: { id: core.assignedVehicleId },
          data: { assignedTrailerId: body.assignedTrailerId || null },
        });
      }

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

    const nextFuelSettings = body.fuelSettings !== undefined ? body.fuelSettings : vehicle.fuelSettings;
    const tankError = tanksRequiredError(vehicle.vehicleKind, nextFuelSettings);
    if (tankError) return apiError(tankError, 400);

    const odometerChanged = body.odometerKm !== undefined && body.odometerKm !== vehicle.odometerKm;
    const gpsEnabled = body.gpsEnabled !== undefined ? Boolean(body.gpsEnabled) : vehicle.gpsEnabled;
    const odometerSource = odometerChanged
      ? inferOdometerSource(gpsEnabled, (body.odometerSource as string | null) || vehicle.odometerSource)
      : vehicle.odometerSource;

    const updated = await prisma.vehicle.update({
      where: { id },
      data: {
        displayName: body.displayName ?? vehicle.displayName,
        manufactureYear: body.manufactureYear ?? vehicle.manufactureYear,
        truckNumber: body.truckNumber ?? vehicle.truckNumber,
        trailerNumber: body.trailerNumber ?? vehicle.trailerNumber,
        makeModel: body.makeModel ?? vehicle.makeModel,
        make: body.make ?? vehicle.make,
        model: body.model ?? vehicle.model,
        vin: body.vin ?? vehicle.vin,
        stsSeries: body.stsSeries ?? vehicle.stsSeries,
        stsNumber: body.stsNumber ?? vehicle.stsNumber,
        garageNumber: body.garageNumber ?? vehicle.garageNumber,
        odometerKm: body.odometerKm ?? vehicle.odometerKm,
        odometerSource,
        odometerUpdatedAt: odometerChanged ? new Date() : vehicle.odometerUpdatedAt,
        gpsEnabled,
        counterType: body.counterType ?? vehicle.counterType,
        secondCounterEnabled: body.secondCounterEnabled ?? vehicle.secondCounterEnabled,
        gibddFinesEnabled: body.gibddFinesEnabled ?? vehicle.gibddFinesEnabled,
        fleetStatus: body.fleetStatus ?? vehicle.fleetStatus,
        bodyType: body.bodyType ?? vehicle.bodyType,
        ownershipType: body.ownershipType ?? vehicle.ownershipType,
        vehicleGroup: body.vehicleGroup ?? vehicle.vehicleGroup,
        assignedTrailerId,
        currentCity: body.currentCity ?? vehicle.currentCity,
        availabilityStatus: body.availabilityStatus ?? vehicle.availabilityStatus,
        notes: body.notes ?? vehicle.notes,
        fuelSettings: nextFuelSettings,
        axleLayout: body.axleLayout !== undefined ? body.axleLayout : vehicle.axleLayout,
        defaultProblemResponsibleUserId:
          body.defaultProblemResponsibleUserId !== undefined
            ? body.defaultProblemResponsibleUserId || null
            : vehicle.defaultProblemResponsibleUserId,
        defaultProblemResponsibleName:
          body.defaultProblemResponsibleName !== undefined
            ? body.defaultProblemResponsibleName || null
            : vehicle.defaultProblemResponsibleName,
      },
      include: vehicleInclude,
    });

    return apiSuccess(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner", "admin"]);
    const { id } = await params;
    const entityType = new URL(request.url).searchParams.get("entityType") || "driver";

    if (entityType === "driver") {
      const driver = await prisma.driver.findFirst({
        where: { id, companyId: session.companyId },
      });
      if (!driver) return apiError("Водитель не найден", 404);

      const activeTrips = await prisma.trip.count({
        where: { assignedDriverId: id, status: { not: "completed" } },
      });
      if (activeTrips > 0) {
        return apiError("Нельзя удалить водителя с активными рейсами");
      }

      await prisma.vehicle.updateMany({
        where: { companyId: session.companyId, driverId: id },
        data: { driverId: null },
      });
      await prisma.driver.delete({ where: { id } });
      return apiSuccess({ ok: true });
    }

    return apiError("Удаление доступно только для водителей");
  } catch (error) {
    return handleApiError(error);
  }
}
