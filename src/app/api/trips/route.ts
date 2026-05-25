import { NextRequest } from "next/server";
import { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { estimateCityDistance } from "@/lib/distances";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const filter = searchParams.get("filter");

    const where: Record<string, unknown> = {};

    if (session.role === "carrier_owner") {
      where.OR = [
        { carrierCompanyId: session.companyId },
        { carrierCompanyId: null, order: { status: "published" } },
      ];
    }

    if (session.role === "driver_light") {
      where.assignedDriver = { phone: { in: await getDriverPhones(session.id) } };
    }

    if (session.role === "shipper") {
      where.order = { shipperCompanyId: session.companyId };
    }

    if (status) where.status = status;

    if (filter === "unassigned") where.carrierCompanyId = null;
    if (filter === "issues") where.issueFlag = true;
    if (filter === "active") {
      where.status = { in: ["assigned", "accepted", "en_route", "at_pickup", "loaded", "at_dropoff", "unloaded", "returned"] };
    }

    const trips = await prisma.trip.findMany({
      where,
      include: {
        order: { include: { shipperCompany: { select: { companyName: true } } } },
        carrierCompany: { select: { companyName: true } },
        assignedDriver: { select: { id: true, fullName: true, phone: true } },
        assignedVehicle: { select: { id: true, truckNumber: true, trailerNumber: true } },
        dispatcher: { select: { fullName: true } },
        events: { orderBy: { eventTime: "desc" }, take: 1 },
      },
      orderBy: { createdAt: "desc" },
    });

    return apiSuccess(trips);
  } catch (error) {
    return handleApiError(error);
  }
}

async function getDriverPhones(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  return user ? [user.phone] : [];
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["dispatcher", "admin"] as UserRole[]);
    const body = await request.json();

    const order = await prisma.order.findUnique({ where: { id: body.orderId } });
    if (!order) throw new Error("Заявка не найдена");

    const loadedMiles = estimateCityDistance(order.pickupCity, order.dropoffCity);

    const trip = await prisma.trip.create({
      data: {
        orderId: body.orderId,
        carrierCompanyId: body.carrierCompanyId || null,
        assignedVehicleId: body.assignedVehicleId || null,
        assignedDriverId: body.assignedDriverId || null,
        dispatcherId: session.id,
        tripType: body.tripType || "main_container_trip",
        startCity: order.pickupCity,
        endCity: order.dropoffCity,
        plannedDepartureAt: body.plannedDepartureAt ? new Date(body.plannedDepartureAt) : null,
        plannedArrivalAt: body.plannedArrivalAt ? new Date(body.plannedArrivalAt) : null,
        loadedMiles,
        revenue: order.ratePrice,
        status: body.carrierCompanyId ? "assigned" : "assigned",
      },
      include: {
        order: true,
        carrierCompany: true,
        assignedDriver: true,
        assignedVehicle: true,
      },
    });

    await prisma.order.update({
      where: { id: body.orderId },
      data: { status: "assigned" },
    });

    if (body.carrierCompanyId) {
      await prisma.tripEvent.create({
        data: {
          tripId: trip.id,
          eventType: "accepted",
          createdByUserId: session.id,
          source: "dispatcher",
          comment: "Рейс назначен перевозчику",
        },
      });
    }

    return apiSuccess(trip, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
