import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    const { searchParams } = new URL(request.url);
    const city = searchParams.get("city")?.trim();
    if (city) {
      const portCity = "Новороссийск";
      return apiSuccess({
        suggestedPickup: city,
        suggestedDropoff: city === portCity ? "Москва" : portCity,
      });
    }

    const status = searchParams.get("status");

    const where: Record<string, unknown> = {};
    if (status) where.status = status;

    if (session.role === "carrier_owner") {
      where.baseTrip = { carrierCompanyId: session.companyId };
    }

    const suggestions = await prisma.backhaulSuggestion.findMany({
      where,
      include: {
        baseTrip: {
          include: {
            order: { select: { orderNumber: true, dropoffCity: true } },
          },
        },
        candidateOrder: {
          select: {
            orderNumber: true,
            pickupCity: true,
            dropoffCity: true,
            ratePrice: true,
            containerType: true,
            readyDate: true,
          },
        },
      },
      orderBy: { score: "desc" },
    });

    return apiSuccess(suggestions);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "dispatcher"] as import("@prisma/client").UserRole[]);
    const body = await request.json();
    const { id, action } = body;

    const suggestion = await prisma.backhaulSuggestion.findUnique({
      where: { id },
      include: { baseTrip: true, candidateOrder: true },
    });
    if (!suggestion) throw new Error("Предложение не найдено");

    if (action === "accept") {
      await prisma.backhaulSuggestion.update({
        where: { id },
        data: { status: "accepted" },
      });

      const backhaulTrip = await prisma.trip.create({
        data: {
          orderId: suggestion.candidateOrderId,
          carrierCompanyId: suggestion.baseTrip.carrierCompanyId,
          assignedVehicleId: suggestion.baseTrip.assignedVehicleId,
          assignedDriverId: suggestion.baseTrip.assignedDriverId,
          dispatcherId: suggestion.baseTrip.dispatcherId,
          tripType: "backhaul_trip",
          startCity: suggestion.suggestedPickupCity,
          endCity: suggestion.suggestedDropoffCity,
          revenue: suggestion.estimatedRevenue,
          costEstimate: suggestion.estimatedExtraCost,
          marginEstimate: suggestion.estimatedMargin,
          status: "accepted",
        },
      });

      await prisma.backhaulSuggestion.update({
        where: { id },
        data: { candidateTripId: backhaulTrip.id },
      });

      await prisma.order.update({
        where: { id: suggestion.candidateOrderId },
        data: { status: "assigned" },
      });

      return apiSuccess({ accepted: true, trip: backhaulTrip });
    }

    if (action === "reject") {
      await prisma.backhaulSuggestion.update({
        where: { id },
        data: { status: "rejected" },
      });
      return apiSuccess({ rejected: true });
    }

    if (action === "generate") {
      if (session.role !== "dispatcher" && session.role !== "carrier_owner") {
        throw new Error("Доступ запрещён");
      }
      if (!body.tripId) throw new Error("Не указан рейс");
      const { generateBackhaulSuggestions } = await import("@/lib/services");
      const suggestions = await generateBackhaulSuggestions(body.tripId);
      return apiSuccess({ suggestions, count: Array.isArray(suggestions) ? suggestions.length : 0 });
    }

    throw new Error("Неизвестное действие");
  } catch (error) {
    return handleApiError(error);
  }
}
