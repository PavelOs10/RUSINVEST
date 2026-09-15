import { NextRequest } from "next/server";
import { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { stripTripDriverContacts, stripShipperTripPayload } from "@/lib/privacy";
import { confirmOrderAssignment } from "@/lib/order-assignment";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const filter = searchParams.get("filter");

    const where: Record<string, unknown> = {};

    const deleted = searchParams.get("deleted") === "1";
    const orderFilter = { markedForDeletion: deleted };

    if (session.role === "carrier_owner") {
      where.carrierCompanyId = session.companyId;
      where.order = orderFilter;
    }

    if (session.role === "driver_light") {
      where.assignedDriver = { phone: { in: await getDriverPhones(session.id) } };
      where.order = orderFilter;
    }

    if (session.role === "shipper") {
      where.order = { shipperCompanyId: session.companyId, ...orderFilter };
    }

    if (session.role !== "carrier_owner" && session.role !== "shipper" && session.role !== "driver_light") {
      where.order = orderFilter;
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

    const payload =
      session.role === "shipper"
        ? trips.map((t) => stripShipperTripPayload({ ...t, assignedDriver: t.assignedDriver ? { ...t.assignedDriver, phone: undefined } : null }))
        : trips;

    return apiSuccess(payload);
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
    if (order.orderSource === "carrier_own") {
      throw new Error("Собственные заявки перевозчика не создаются через диспетчерское назначение площадки");
    }
    if (!body.carrierCompanyId) {
      throw new Error("Нельзя создать рейс без подтверждённого перевозчика. Сначала подтвердите назначение.");
    }
    const basis = String(body.confirmationBasis || body.comment || "").trim();
    if (basis.length < 8) {
      throw new Error("Укажите основание подтверждения: кто подтвердил, когда и каким образом");
    }

    const result = await confirmOrderAssignment({
      orderId: body.orderId,
      carrierCompanyId: String(body.carrierCompanyId),
      session,
      method:
        body.confirmationMethod === "rusinvest_phone" || body.method === "rusinvest_phone"
          ? "rusinvest_phone"
          : "rusinvest_platform",
      confirmationBasis: basis,
      driverId: body.assignedDriverId || null,
      vehicleId: body.assignedVehicleId || null,
      overrideBan: Boolean(body.overrideBan),
      overrideReason: body.overrideReason ? String(body.overrideReason) : undefined,
    });

    const trip = await prisma.trip.findUnique({
      where: { id: result.tripId },
      include: {
        order: true,
        carrierCompany: true,
        assignedDriver: true,
        assignedVehicle: true,
      },
    });

    return apiSuccess(trip, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
