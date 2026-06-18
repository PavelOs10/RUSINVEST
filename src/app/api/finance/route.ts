import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import { calcPaymentDueDate } from "@/lib/order-options";
import { Prisma } from "@prisma/client";

const tripInclude = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      orderSource: true,
      pickupCity: true,
      dropoffCity: true,
      portCode: true,
      customsRegime: true,
      customsAddress: true,
      orderDirection: true,
      readyDate: true,
      paymentTerms: true,
    },
  },
  assignedDriver: { select: { fullName: true } },
  assignedVehicle: {
    select: {
      displayName: true,
      truckNumber: true,
      makeModel: true,
      assignedTrailer: { select: { truckNumber: true, trailerNumber: true, displayName: true } },
    },
  },
};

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
      const lineFilter = { order: { shippingLine: company.shippingLineName } };
      invoiceWhere.trip = lineFilter;
      financeWhere.trip = lineFilter;
    }

    const invoicesRaw = await prisma.invoice.findMany({
      where: invoiceWhere,
      include: {
        company: { select: { companyName: true } },
        trip: { include: tripInclude },
      },
      orderBy: { createdAt: "desc" },
    });

    const grouped = new Map<string, typeof invoicesRaw>();
    for (const inv of invoicesRaw) {
      const key = inv.invoiceNumber.replace(/-\d+$/, "");
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(inv);
    }

    const invoices = invoicesRaw.map((inv) => {
      const key = inv.invoiceNumber.replace(/-\d+$/, "");
      const siblings = grouped.get(key) || [inv];
      const edo = inv.edoDeadline || inv.dueDate;
      const paymentDueDate = calcPaymentDueDate(edo, inv.trip?.order?.paymentTerms);
      return {
        ...inv,
        paymentDueDate,
        lineItems: siblings.map((s) => ({
          id: s.id,
          tripId: s.tripId,
          amount: decimalToNumber(s.amount),
          order: s.trip?.order,
          driver: s.trip?.assignedDriver,
          vehicle: s.trip?.assignedVehicle,
        })),
        isConsolidated: siblings.length > 1,
      };
    });

    const financeRecords = await prisma.financeRecord.findMany({
      where: financeWhere,
      include: {
        trip: { include: tripInclude },
      },
      orderBy: { createdAt: "desc" },
    });

    const totalDebt = invoices
      .filter((i) => i.status !== "paid" && i.status !== "cancelled")
      .reduce((sum, i) => sum + decimalToNumber(i.amount) - decimalToNumber(i.paidAmount), 0);

    const totalPaid = invoices
      .filter((i) => i.status === "paid")
      .reduce((sum, i) => sum + decimalToNumber(i.paidAmount), 0);

    let carrierReceivable = 0;
    if (session.role === "carrier_owner") {
      carrierReceivable = financeRecords
        .filter((r) => r.paymentStatus === "pending" || r.paymentStatus === "partial")
        .reduce((sum, r) => sum + decimalToNumber(r.revenueAmount), 0);
    }

    return apiSuccess({
      invoices,
      financeRecords,
      summary: { totalDebt, totalPaid, carrierReceivable },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireSession([
      "admin",
      "dispatcher",
      "shipper",
      "shipping_line",
      "carrier_owner",
    ] as import("@prisma/client").UserRole[]);
    const body = await request.json();
    const { invoiceId, paidAmount, status, action, tripId } = body;

    if (session.role === "carrier_owner" && tripId && (action === "mark_paid" || action === "unmark_paid")) {
      const trip = await prisma.trip.findUnique({
        where: { id: tripId },
        include: { order: true, invoices: { take: 1 }, financeRecord: true },
      });
      if (!trip || trip.carrierCompanyId !== session.companyId || trip.order.orderSource !== "carrier_own") {
        throw new Error("FORBIDDEN");
      }

      const paymentStatus = action === "mark_paid" ? "paid" : "pending";
      await prisma.financeRecord.updateMany({
        where: { tripId },
        data: { paymentStatus },
      });

      const invoice = trip.invoices[0];
      if (invoice) {
        await prisma.invoice.update({
          where: { id: invoice.id },
          data: {
            status: action === "mark_paid" ? "paid" : "issued",
            paidAmount: action === "mark_paid" ? invoice.amount : 0,
            paidAt: action === "mark_paid" ? new Date() : null,
          },
        });
      }

      if (action === "mark_paid") {
        await prisma.order.update({ where: { id: trip.orderId }, data: { status: "closed" } });
        await prisma.trip.update({ where: { id: tripId }, data: { status: "completed" } });
      }

      return apiSuccess({ tripId, paymentStatus });
    }

    const existing = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!existing) throw new Error("Счёт не найден");

    if (session.role === "shipper" && existing.companyId !== session.companyId) {
      throw new Error("FORBIDDEN");
    }
    if (session.role === "shipping_line") {
      const trip = existing.tripId
        ? await prisma.trip.findUnique({
            where: { id: existing.tripId },
            include: { order: { select: { shippingLine: true } } },
          })
        : null;
      const company = await prisma.company.findUnique({
        where: { id: session.companyId },
        select: { shippingLineName: true },
      });
      if (!trip?.order?.shippingLine || trip.order.shippingLine !== company?.shippingLineName) {
        throw new Error("FORBIDDEN");
      }
    }

    const nextStatus = action === "mark_paid" ? "paid" : action === "unmark_paid" ? "issued" : status;
    const nextPaid =
      action === "mark_paid"
        ? decimalToNumber(existing.amount)
        : action === "unmark_paid"
          ? 0
          : paidAmount !== undefined
            ? paidAmount
            : decimalToNumber(existing.paidAmount);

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
