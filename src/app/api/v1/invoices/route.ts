import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { requireCompanyApiKey } from "@/lib/company-api-auth";
import { decimalToNumber } from "@/lib/utils";

export async function GET(request: NextRequest) {
  try {
    const { session } = await requireCompanyApiKey(request, "finance.read");
    const invoices = await prisma.invoice.findMany({
      where: { companyId: session.companyId, markedForDeletion: false },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        invoiceNumber: true,
        updNumber: true,
        amount: true,
        paidAmount: true,
        status: true,
        dueDate: true,
        edoStatus: true,
        paidAt: true,
        trip: { select: { id: true, order: { select: { id: true, orderNumber: true } } } },
      },
    });
    return apiSuccess({
      items: invoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        updNumber: inv.updNumber,
        amount: decimalToNumber(inv.amount),
        paidAmount: decimalToNumber(inv.paidAmount),
        status: inv.status,
        dueDate: inv.dueDate,
        edoStatus: inv.edoStatus,
        paidAt: inv.paidAt,
        orderNumber: inv.trip?.order.orderNumber || null,
        orderId: inv.trip?.order.id || null,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
