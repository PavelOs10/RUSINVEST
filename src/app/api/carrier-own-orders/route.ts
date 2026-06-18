import { NextRequest } from "next/server";
import { ContainerType, PickupType } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { generateCarrierOwnOrderNumber } from "@/lib/services";

const tripInclude = {
  order: true,
  assignedDriver: { select: { id: true, fullName: true } },
  assignedVehicle: {
    select: {
      id: true,
      truckNumber: true,
      displayName: true,
      makeModel: true,
      assignedTrailer: { select: { truckNumber: true, trailerNumber: true } },
    },
  },
  financeRecord: true,
  invoices: { select: { id: true, amount: true, paidAmount: true, status: true, invoiceNumber: true } },
  carrierCompany: { select: { companyName: true } },
};

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as import("@prisma/client").UserRole[]);
    const { searchParams } = new URL(request.url);

    const orderWhere =
      session.role === "admin"
        ? { orderSource: "carrier_own" as const }
        : {
            orderSource: "carrier_own" as const,
            ownerCarrierCompanyId: session.companyId,
          };

    const trips = await prisma.trip.findMany({
      where: {
        ...(session.role === "carrier_owner" ? { carrierCompanyId: session.companyId } : {}),
        order: orderWhere,
      },
      include: tripInclude,
      orderBy: { createdAt: "desc" },
    });

    if (searchParams.get("format") === "trips") {
      return apiSuccess(trips);
    }

    const orders = await prisma.order.findMany({
      where: orderWhere,
      include: {
        ownerCarrierCompany: { select: { companyName: true } },
        trips: { include: tripInclude, orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });

    return apiSuccess(orders);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner"]);
    const body = await request.json();

    const externalCustomerName = String(body.externalCustomerName || "").trim();
    const pickupCity = String(body.pickupCity || "").trim();
    const pickupAddress = String(body.pickupAddress || pickupCity).trim();
    const dropoffCity = String(body.dropoffCity || "").trim();
    const dropoffAddress = String(body.dropoffAddress || dropoffCity).trim();
    const ratePrice = Number(body.ratePrice);

    if (!externalCustomerName) throw new Error("Укажите заказчика");
    if (!pickupCity || !dropoffCity) throw new Error("Укажите маршрут");
    if (!Number.isFinite(ratePrice) || ratePrice <= 0) throw new Error("Укажите ставку");

    const orderNumber = await generateCarrierOwnOrderNumber();
    const readyDate = body.readyDate ? new Date(body.readyDate as string) : new Date();

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          orderNumber,
          shipperCompanyId: session.companyId,
          createdByUserId: session.id,
          orderSource: "carrier_own",
          ownerCarrierCompanyId: session.companyId,
          externalCustomerName,
          externalCustomerPhone: (body.externalCustomerPhone as string) || null,
          externalCustomerInn: (body.externalCustomerInn as string) || null,
          containerType: (body.containerType as ContainerType) || "ft40",
          pickupType: "warehouse" as PickupType,
          pickupAddress,
          pickupCity,
          dropoffAddress,
          dropoffCity,
          readyDate,
          ratePrice,
          currency: (body.currency as string) || "RUB",
          paymentTerms: (body.paymentTerms as string) || null,
          cargoName: (body.cargoName as string) || "Груз",
          status: "in_progress",
        },
      });

      const trip = await tx.trip.create({
        data: {
          orderId: order.id,
          carrierCompanyId: session.companyId,
          assignedVehicleId: (body.assignedVehicleId as string) || null,
          assignedDriverId: (body.assignedDriverId as string) || null,
          startCity: pickupCity,
          endCity: dropoffCity,
          status: "accepted",
          revenue: ratePrice,
        },
        include: tripInclude,
      });

      await tx.financeRecord.create({
        data: {
          tripId: trip.id,
          revenueAmount: ratePrice,
          paymentStatus: "pending",
        },
      });

      return trip;
    });

    return apiSuccess(result, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
