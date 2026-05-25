import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import { Prisma } from "@prisma/client";

export async function GET() {
  try {
    const session = await requireSession();

    const invoiceWhere: Prisma.InvoiceWhereInput = {};
    const financeWhere: Prisma.FinanceRecordWhereInput = {};

    if (session.role === "shipper") {
      invoiceWhere.companyId = session.companyId;
      financeWhere.trip = { order: { shipperCompanyId: session.companyId } };
    } else if (session.role === "carrier_owner") {
      invoiceWhere.trip = { carrierCompanyId: session.companyId };
      financeWhere.trip = { carrierCompanyId: session.companyId };
    } else if (session.role === "shipping_line") {
      const company = await prisma.company.findUnique({
        where: { id: session.companyId },
        select: { shippingLineName: true },
      });
      if (!company?.shippingLineName) {
        return apiSuccess({ invoices: [], financeRecords: [], summary: { totalDebt: 0, totalPaid: 0 } });
      }
      financeWhere.trip = { order: { shippingLine: company.shippingLineName } };
    }

    const invoices = await prisma.invoice.findMany({
      where: invoiceWhere,
      include: {
        company: { select: { companyName: true } },
        trip: { include: { order: { select: { orderNumber: true, pickupCity: true, dropoffCity: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });

    const financeRecords = await prisma.financeRecord.findMany({
      where: financeWhere,
      include: {
        trip: {
          include: {
            order: {
              select: {
                orderNumber: true,
                pickupCity: true,
                dropoffCity: true,
                portCode: true,
                customsRegime: true,
                customsAddress: true,
                orderDirection: true,
              },
            },
            assignedDriver: { select: { fullName: true } },
            carrierCompany: { select: { companyName: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const totalDebt = invoices
      .filter((i) => i.status !== "paid" && i.status !== "cancelled")
      .reduce((sum, i) => sum + decimalToNumber(i.amount) - decimalToNumber(i.paidAmount), 0);

    const totalPaid = invoices
      .filter((i) => i.status === "paid")
      .reduce((sum, i) => sum + decimalToNumber(i.paidAmount), 0);

    return apiSuccess({ invoices, financeRecords, summary: { totalDebt, totalPaid } });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireSession(["admin", "dispatcher", "shipper"] as import("@prisma/client").UserRole[]);
    const body = await request.json();
    const { invoiceId, paidAmount, status, action } = body;

    const existing = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!existing) throw new Error("Счёт не найден");

    if (session.role === "shipper" && existing.companyId !== session.companyId) {
      throw new Error("FORBIDDEN");
    }

    const nextStatus = action === "mark_paid" ? "paid" : action === "unmark_paid" ? "issued" : status;
    const nextPaid = action === "mark_paid" ? existing.amount : action === "unmark_paid" ? 0 : paidAmount;

    const invoice = await prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        paidAmount: nextPaid,
        status: nextStatus,
        paidAt: nextStatus === "paid" ? new Date() : null,
      },
    });

    if (invoice.tripId) {
      await prisma.financeRecord.updateMany({
        where: { tripId: invoice.tripId },
        data: { paymentStatus: nextStatus === "paid" ? "paid" : nextStatus === "issued" ? "pending" : "partial" },
      });
    }

    return apiSuccess(invoice);
  } catch (error) {
    return handleApiError(error);
  }
}
