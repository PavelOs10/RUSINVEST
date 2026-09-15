import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { requireCompanyApiKey } from "@/lib/company-api-auth";
import { DomainError } from "@/lib/domain-error";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { session } = await requireCompanyApiKey(_request, "documents.read");
    const { id } = await params;
    const order = await prisma.order.findFirst({
      where: { id, shipperCompanyId: session.companyId, orderSource: "platform" },
      select: { id: true, orderNumber: true },
    });
    if (!order) throw new DomainError("Заявка не найдена", 404, "NOT_FOUND");

    const documents = await prisma.document.findMany({
      where: {
        verificationStatus: "approved",
        markedForDeletion: false,
        OR: [
          { entityType: "order", entityId: id },
          { trip: { orderId: id } },
        ],
      },
      orderBy: { uploadedAt: "desc" },
      select: {
        id: true,
        documentType: true,
        fileName: true,
        uploadedAt: true,
        tripId: true,
        originalStatus: true,
      },
    });

    return apiSuccess({
      orderId: order.id,
      orderNumber: order.orderNumber,
      items: documents,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
