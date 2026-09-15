import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { requireCompanyApiKey } from "@/lib/company-api-auth";
import { DomainError } from "@/lib/domain-error";
import { serializeLastKnownPosition } from "@/lib/trip-geo";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { session } = await requireCompanyApiKey(request, "orders.read");
    const { id } = await params;
    const order = await prisma.order.findFirst({
      where: { id, shipperCompanyId: session.companyId, orderSource: "platform" },
      include: {
        assignments: {
          where: { status: "confirmed" },
          select: {
            status: true,
            confirmationMethod: true,
            confirmedAt: true,
            carrierCompany: { select: { companyName: true } },
          },
        },
        trips: {
          select: {
            id: true,
            status: true,
            etaAt: true,
            actualDepartureAt: true,
            actualArrivalAt: true,
            carrierCompany: { select: { companyName: true } },
            assignedDriver: { select: { fullName: true } },
            assignedVehicle: {
              select: {
                truckNumber: true,
                displayName: true,
                assignedTrailer: { select: { truckNumber: true, trailerNumber: true } },
              },
            },
            events: {
              where: { geoLat: { not: null }, geoLng: { not: null } },
              orderBy: { eventTime: "asc" },
              select: { geoLat: true, geoLng: true, eventTime: true, source: true, eventType: true, comment: true },
            },
          },
          take: 1,
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!order) throw new DomainError("Заявка не найдена", 404, "NOT_FOUND");
    const trip = order.trips[0] || null;
    return apiSuccess({
      id: order.id,
      orderNumber: order.orderNumber,
      externalId: order.externalId,
      status: order.status,
      financialAdmission: order.financialAdmission,
      pickupCity: order.pickupCity,
      dropoffCity: order.dropoffCity,
      readyDate: order.readyDate,
      ratePrice: order.ratePrice,
      etaAt: trip?.etaAt || null,
      tripStatus: trip?.status || null,
      carrierName: trip?.carrierCompany?.companyName || order.assignments[0]?.carrierCompany.companyName || null,
      driverName: trip?.assignedDriver?.fullName || null,
      vehiclePlate: trip?.assignedVehicle?.truckNumber || trip?.assignedVehicle?.displayName || null,
      trailerPlate:
        trip?.assignedVehicle?.assignedTrailer?.trailerNumber ||
        trip?.assignedVehicle?.assignedTrailer?.truckNumber ||
        null,
      lastKnownPosition: serializeLastKnownPosition(trip?.events),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
