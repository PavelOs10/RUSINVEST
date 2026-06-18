import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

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
  invoices: true,
  documents: { include: { uploadedBy: { select: { fullName: true } } } },
  carrierCompany: { select: { companyName: true } },
};

async function getOwnTrip(id: string, session: { role: string; companyId: string }) {
  const trip = await prisma.trip.findUnique({
    where: { id },
    include: tripInclude,
  });
  if (!trip || trip.order.orderSource !== "carrier_own") return null;
  if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) return null;
  return trip;
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as import("@prisma/client").UserRole[]);
    const { id } = await params;
    const trip = await getOwnTrip(id, session);
    if (!trip) return apiError("Заявка не найдена", 404);
    return apiSuccess(trip);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as import("@prisma/client").UserRole[]);
    const { id } = await params;
    const body = await request.json();

    const trip = await getOwnTrip(id, session);
    if (!trip) return apiError("Заявка не найдена", 404);
    if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
      return apiError("Доступ запрещён", 403);
    }

    const orderUpdate: Record<string, unknown> = {};
    if (body.externalCustomerName !== undefined) orderUpdate.externalCustomerName = body.externalCustomerName;
    if (body.externalCustomerPhone !== undefined) orderUpdate.externalCustomerPhone = body.externalCustomerPhone;
    if (body.externalCustomerInn !== undefined) orderUpdate.externalCustomerInn = body.externalCustomerInn;
    if (body.pickupCity !== undefined) orderUpdate.pickupCity = body.pickupCity;
    if (body.pickupAddress !== undefined) orderUpdate.pickupAddress = body.pickupAddress;
    if (body.dropoffCity !== undefined) orderUpdate.dropoffCity = body.dropoffCity;
    if (body.dropoffAddress !== undefined) orderUpdate.dropoffAddress = body.dropoffAddress;
    if (body.readyDate !== undefined) orderUpdate.readyDate = new Date(body.readyDate);
    if (body.ratePrice !== undefined) orderUpdate.ratePrice = body.ratePrice;
    if (body.paymentTerms !== undefined) orderUpdate.paymentTerms = body.paymentTerms;
    if (body.cargoName !== undefined) orderUpdate.cargoName = body.cargoName;

    const tripUpdate: Record<string, unknown> = {};
    if (body.assignedVehicleId !== undefined) tripUpdate.assignedVehicleId = body.assignedVehicleId || null;
    if (body.assignedDriverId !== undefined) tripUpdate.assignedDriverId = body.assignedDriverId || null;
    if (body.status !== undefined) tripUpdate.status = body.status;
    if (body.pickupCity !== undefined || body.dropoffCity !== undefined) {
      tripUpdate.startCity = body.pickupCity ?? trip.order.pickupCity;
      tripUpdate.endCity = body.dropoffCity ?? trip.order.dropoffCity;
    }
    if (body.ratePrice !== undefined) tripUpdate.revenue = body.ratePrice;

    const updated = await prisma.$transaction(async (tx) => {
      if (Object.keys(orderUpdate).length) {
        await tx.order.update({ where: { id: trip.orderId }, data: orderUpdate });
      }
      const nextTrip = Object.keys(tripUpdate).length
        ? await tx.trip.update({ where: { id }, data: tripUpdate, include: tripInclude })
        : trip;

      if (body.ratePrice !== undefined) {
        await tx.financeRecord.upsert({
          where: { tripId: id },
          create: {
            tripId: id,
            revenueAmount: body.ratePrice,
            paymentStatus: trip.financeRecord?.paymentStatus || "pending",
          },
          update: { revenueAmount: body.ratePrice },
        });
      }

      if (body.action === "mark_paid" || body.action === "unmark_paid") {
        const paymentStatus = body.action === "mark_paid" ? "paid" : "pending";
        await tx.financeRecord.updateMany({
          where: { tripId: id },
          data: { paymentStatus },
        });
        const invoice = trip.invoices[0];
        if (invoice) {
          await tx.invoice.update({
            where: { id: invoice.id },
            data: {
              status: body.action === "mark_paid" ? "paid" : "issued",
              paidAmount: body.action === "mark_paid" ? invoice.amount : 0,
              paidAt: body.action === "mark_paid" ? new Date() : null,
            },
          });
        }
        if (body.action === "mark_paid") {
          await tx.order.update({ where: { id: trip.orderId }, data: { status: "closed" } });
          await tx.trip.update({ where: { id }, data: { status: "completed" } });
        }
      }

      return tx.trip.findUnique({ where: { id }, include: tripInclude });
    });

    return apiSuccess(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as import("@prisma/client").UserRole[]);
    const { id } = await params;
    const trip = await getOwnTrip(id, session);
    if (!trip) return apiError("Заявка не найдена", 404);
    if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
      return apiError("Доступ запрещён", 403);
    }

    const hasPaid = trip.financeRecord?.paymentStatus === "paid" || trip.invoices.some((i) => i.status === "paid");
    if (hasPaid) throw new Error("Нельзя удалить оплаченную заявку");

    await prisma.$transaction([
      prisma.document.deleteMany({ where: { tripId: id } }),
      prisma.invoice.deleteMany({ where: { tripId: id } }),
      prisma.financeRecord.deleteMany({ where: { tripId: id } }),
      prisma.tripEvent.deleteMany({ where: { tripId: id } }),
      prisma.trip.delete({ where: { id } }),
      prisma.order.delete({ where: { id: trip.orderId } }),
    ]);

    return apiSuccess({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
