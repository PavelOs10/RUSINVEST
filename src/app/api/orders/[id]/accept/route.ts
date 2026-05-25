import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { estimateCityDistance } from "@/lib/distances";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner"]);
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const { driverId, vehicleId, trailerId } = body as {
      driverId?: string | null;
      vehicleId?: string | null;
      trailerId?: string | null;
    };

    const order = await prisma.order.findUnique({
      where: { id },
      include: { trips: true },
    });

    if (!order) throw new Error("Заявка не найдена");
    if (!["published", "verified"].includes(order.status)) {
      throw new Error("Заявка недоступна для принятия");
    }

    const takenByOther = order.trips.find((t) => t.carrierCompanyId && t.carrierCompanyId !== session.companyId);
    if (takenByOther) throw new Error("Заявка уже взята другим перевозчиком");

    const existing = order.trips.find((t) => t.carrierCompanyId === session.companyId);
    if (existing) return apiSuccess({ tripId: existing.id });

    const openTrip = order.trips.find((t) => !t.carrierCompanyId);
    const loadedMiles = order.distanceKm || estimateCityDistance(order.pickupCity, order.dropoffCity);

    const tripData = {
      carrierCompanyId: session.companyId,
      assignedDriverId: driverId || null,
      assignedVehicleId: vehicleId || null,
      loadedMiles,
      revenue: order.ratePrice,
      status: "accepted" as const,
    };

    const trip = openTrip
      ? await prisma.trip.update({ where: { id: openTrip.id }, data: tripData })
      : await prisma.trip.create({
          data: {
            orderId: order.id,
            startCity: order.pickupCity,
            endCity: order.dropoffCity,
            ...tripData,
          },
        });

    if (vehicleId && trailerId) {
      await prisma.vehicle.update({
        where: { id: vehicleId },
        data: { assignedTrailerId: trailerId },
      });
    }

    if (driverId && vehicleId) {
      await prisma.driver.update({
        where: { id: driverId },
        data: { assignedVehicleId: vehicleId },
      });
    }

    await prisma.order.update({
      where: { id: order.id },
      data: { status: "assigned" },
    });

    await prisma.tripEvent.create({
      data: {
        tripId: trip.id,
        eventType: "accepted",
        createdByUserId: session.id,
        source: "carrier",
        comment: "Перевозка принята перевозчиком",
      },
    });

    return apiSuccess({ tripId: trip.id }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
