import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { buildServiceDescription } from "@/lib/invoice-document";
import { decimalToNumber } from "@/lib/utils";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as import("@prisma/client").UserRole[]);
    const { id } = await params;

    const trip = await prisma.trip.findUnique({
      where: { id },
      include: {
        order: true,
        carrierCompany: { select: { companyName: true, id: true } },
        assignedDriver: { select: { fullName: true } },
        assignedVehicle: {
          select: {
            makeModel: true,
            truckNumber: true,
            displayName: true,
            assignedTrailer: { select: { truckNumber: true, trailerNumber: true } },
          },
        },
        invoices: { take: 1 },
      },
    });

    if (!trip) throw new Error("Рейс не найден");
    if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
      throw new Error("FORBIDDEN");
    }

    const description = buildServiceDescription({
      orderNumber: trip.order.orderNumber,
      pickupCity: trip.order.pickupCity,
      dropoffCity: trip.order.dropoffCity,
      portCode: trip.order.portCode,
      customsRegime: trip.order.customsRegime,
      customsAddress: trip.order.customsAddress,
      orderDirection: trip.order.orderDirection,
      driverName: trip.assignedDriver?.fullName,
      truckMakeModel: trip.assignedVehicle?.makeModel || trip.assignedVehicle?.displayName,
      truckNumber: trip.assignedVehicle?.truckNumber,
      trailerNumber:
        trip.assignedVehicle?.assignedTrailer?.trailerNumber ||
        trip.assignedVehicle?.assignedTrailer?.truckNumber,
    });

    let invoice = trip.invoices[0];
    const isOwn = trip.order.orderSource === "carrier_own";

    if (!invoice) {
      const invoiceNumber = `СЧ-${trip.order.orderNumber.replace(/[^0-9A-Z-]/gi, "")}`;
      const due = new Date();
      due.setDate(due.getDate() + 14);
      const invoiceDescription = isOwn
        ? `${description} | Заказчик: ${trip.order.externalCustomerName || "—"}`
        : description;
      invoice = await prisma.invoice.create({
        data: {
          invoiceNumber,
          companyId: isOwn ? trip.carrierCompanyId! : trip.order.shipperCompanyId,
          tripId: trip.id,
          amount: trip.revenue || trip.order.ratePrice,
          dueDate: due,
          edoDeadline: due,
          updNumber: `УПД-${trip.order.orderNumber}`,
          description: invoiceDescription,
          status: "issued",
        },
      });
    } else if (!invoice.description) {
      invoice = await prisma.invoice.update({
        where: { id: invoice.id },
        data: { description },
      });
    }

    return apiSuccess({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      updNumber: invoice.updNumber,
      amount: decimalToNumber(invoice.amount),
      description: invoice.description || description,
      pdfUrl: `/api/finance/invoices/${invoice.id}/pdf`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
