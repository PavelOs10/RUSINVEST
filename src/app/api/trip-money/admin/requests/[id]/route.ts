import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { payTripMoneyRequest, refundTripMoneyPayment, reviewTripMoneyRequest } from "@/lib/trip-money-service";
import { saveTripMoneyBuffer, saveTripMoneyUpload, buildTripMoneyPaymentPdf } from "@/lib/trip-money-files";
import prisma from "@/lib/prisma";
import { decimalToNumber } from "@/lib/utils";
import { tripMoneyCategoryLabel } from "@/lib/trip-money";
import { serializeRequest } from "@/lib/trip-money-service";

const STAFF: UserRole[] = ["admin", "dispatcher"];

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(STAFF);
    const { id } = await params;
    const contentType = request.headers.get("content-type") || "";
    let body: Record<string, unknown> = {};
    let file: File | null = null;
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      for (const [key, value] of form.entries()) {
        if (key === "file" && value instanceof File && value.size > 0) file = value;
        else if (typeof value === "string") body[key] = value;
      }
    } else {
      body = await request.json();
    }

    const action = String(body.action || "");
    if (action === "approve" || action === "needs_data" || action === "reject") {
      const updated = await reviewTripMoneyRequest({
        requestId: id,
        actorId: session.id,
        action,
        comment: body.comment != null ? String(body.comment) : null,
      });
      return apiSuccess({ request: serializeRequest(updated) });
    }

    if (action === "refund") {
      await refundTripMoneyPayment({
        requestId: id,
        actorId: session.id,
        reason: body.reason != null ? String(body.reason) : null,
      });
      const req = await prisma.tripMoneyRequest.findUnique({
        where: { id },
        include: {
          createdBy: { select: { fullName: true } },
          payment: { include: { confirmedBy: { select: { fullName: true } } } },
        },
      });
      return apiSuccess({ request: req ? serializeRequest(req) : null });
    }

    if (action === "pay") {
      const req = await prisma.tripMoneyRequest.findUnique({
        where: { id },
        include: { trip: { include: { order: true } } },
      });
      if (!req) return apiError("Заявка не найдена", 404);

      const paymentFile = file ? await saveTripMoneyUpload(file) : null;
      let generatedDoc = null;
      if (!paymentFile) {
        const pdf = await buildTripMoneyPaymentPdf({
          number: req.number,
          tripNumber: req.trip.order.orderNumber,
          route: `${req.trip.startCity} → ${req.trip.endCity}`,
          recipientName: req.supplierName,
          recipientInn: req.supplierInn,
          amount: decimalToNumber(req.amount),
          purpose: req.paymentPurpose,
          paidAt: new Date(),
          categoryLabel: tripMoneyCategoryLabel(req.category),
        });
        generatedDoc = await saveTripMoneyBuffer({
          bytes: pdf,
          fileName: `Оплата-${req.number}.pdf`,
          mimeType: "application/pdf",
        });
      }

      const result = await payTripMoneyRequest({
        requestId: id,
        actorId: session.id,
        paymentSource: body.paymentSource != null ? String(body.paymentSource) : undefined,
        paymentDocNumber: body.paymentDocNumber != null ? String(body.paymentDocNumber) : null,
        paymentFile,
        generatedDoc,
        externalId: body.externalId != null ? String(body.externalId) : null,
      });
      return apiSuccess({ request: serializeRequest(result.request) });
    }

    return apiError("Неизвестное действие");
  } catch (error) {
    return handleApiError(error);
  }
}
