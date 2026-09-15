import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { invoiceDisposition, loadInvoiceForPdf, renderInvoicePdfBytes } from "@/lib/render-invoice-pdf";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["shipper", "carrier_owner", "admin", "dispatcher", "shipping_line"] as import("@prisma/client").UserRole[]);
    const { id } = await params;
    const invoice = await loadInvoiceForPdf(id);
    if (!invoice) return new NextResponse("Не найдено", { status: 404 });
    if (session.role === "shipper" && invoice.companyId !== session.companyId) {
      return new NextResponse("Forbidden", { status: 403 });
    }
    if (session.role === "carrier_owner") {
      const carrierId = invoice.trip?.carrierCompany?.id || invoice.companyId;
      if (carrierId !== session.companyId && invoice.companyId !== session.companyId) {
        return new NextResponse("Forbidden", { status: 403 });
      }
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

    const pdf = await renderInvoicePdfBytes(invoice);
    const inline = _request.nextUrl.searchParams.get("inline") === "1";
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": invoiceDisposition(invoice, inline),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не удалось сформировать PDF";
    return new NextResponse(message, {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
