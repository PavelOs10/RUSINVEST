import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import { buildInvoicePdf, buildServiceDescription } from "@/lib/invoice-document";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["shipper", "carrier_owner", "admin", "dispatcher", "shipping_line"] as import("@prisma/client").UserRole[]);
    const { id } = await params;

    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: {
        company: { select: { companyName: true } },
        trip: {
          include: {
            order: true,
            assignedDriver: { select: { fullName: true } },
            assignedVehicle: {
              select: {
                makeModel: true,
                truckNumber: true,
                displayName: true,
                assignedTrailer: { select: { truckNumber: true, trailerNumber: true } },
              },
            },
          },
        },
      },
    });

    if (!invoice) return new NextResponse("Не найдено", { status: 404 });
    if (session.role === "shipper" && invoice.companyId !== session.companyId) {
      return new NextResponse("Forbidden", { status: 403 });
    }
    if (session.role === "shipping_line") {
      const trip = invoice.tripId
        ? await prisma.trip.findUnique({
            where: { id: invoice.tripId },
            include: { order: { select: { shippingLine: true } } },
          })
        : null;
      const company = await prisma.company.findUnique({
        where: { id: session.companyId },
        select: { shippingLineName: true },
      });
      if (!trip?.order?.shippingLine || trip.order.shippingLine !== company?.shippingLineName) {
        return new NextResponse("Forbidden", { status: 403 });
      }
    }

    const order = invoice.trip?.order;
    const description = order
      ? buildServiceDescription({
          orderNumber: order.orderNumber,
          pickupCity: order.pickupCity,
          dropoffCity: order.dropoffCity,
          portCode: order.portCode,
          customsRegime: order.customsRegime,
          customsAddress: order.customsAddress,
          orderDirection: order.orderDirection,
          driverName: invoice.trip?.assignedDriver?.fullName,
          truckMakeModel: invoice.trip?.assignedVehicle?.makeModel || invoice.trip?.assignedVehicle?.displayName,
          truckNumber: invoice.trip?.assignedVehicle?.truckNumber,
          trailerNumber:
            invoice.trip?.assignedVehicle?.assignedTrailer?.trailerNumber ||
            invoice.trip?.assignedVehicle?.assignedTrailer?.truckNumber,
        })
      : invoice.description || "Транспортные услуги";

    const pdf = await buildInvoicePdf({
      title: "Счёт на оплату",
      invoiceNumber: invoice.invoiceNumber,
      updNumber: invoice.updNumber,
      amount: decimalToNumber(invoice.amount),
      companyName: invoice.company.companyName,
      description,
      orderNumber: order?.orderNumber,
      dueDate: invoice.dueDate,
      edoDeadline: invoice.edoDeadline,
    });

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="schet-${invoice.invoiceNumber}.pdf"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
