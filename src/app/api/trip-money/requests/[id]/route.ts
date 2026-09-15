import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { serializeRequest, updateTripMoneyRequest } from "@/lib/trip-money-service";
import { saveTripMoneyUpload } from "@/lib/trip-money-files";

const MAX_SIZE = 10 * 1024 * 1024;

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    const { id } = await params;
    const req = await prisma.tripMoneyRequest.findUnique({
      where: { id },
      include: {
        createdBy: { select: { fullName: true } },
        payment: { include: { confirmedBy: { select: { fullName: true } } } },
      },
    });
    if (!req) return apiError("Заявка не найдена", 404);
    if (session.role === "carrier_owner" && req.companyId !== session.companyId) {
      return apiError("Нет доступа", 403);
    }
    return apiSuccess({ request: serializeRequest(req) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner"] as UserRole[]);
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
    if (file && file.size > MAX_SIZE) return apiError("Файл не должен превышать 10 МБ");

    const action = String(body.action || "update_draft") as "submit" | "cancel" | "update_draft";
    const updated = await updateTripMoneyRequest({
      requestId: id,
      companyId: session.companyId,
      userId: session.id,
      action,
      category: body.category != null ? String(body.category) : undefined,
      amount: body.amount != null ? Number(String(body.amount).replace(",", ".")) : undefined,
      supplierName: body.supplierName != null ? String(body.supplierName) : undefined,
      supplierInn: body.supplierInn != null ? String(body.supplierInn) : undefined,
      paymentPurpose: body.paymentPurpose != null ? String(body.paymentPurpose) : undefined,
      comment: body.comment != null ? String(body.comment) : undefined,
      relatedWorks: body.relatedWorks != null ? String(body.relatedWorks) : undefined,
      basisUrl: body.basisUrl != null ? String(body.basisUrl) : undefined,
      basisFile: file ? await saveTripMoneyUpload(file) : null,
    });

    if (updated.status === "pending_review" && action === "submit") {
      await prisma.notification.create({
        data: {
          role: "admin",
          type: "trip_money",
          title: "Заявка на оплату расхода отправлена",
          body: `${updated.number} · ${updated.supplierName}`,
          link: `/admin/trip-money?requestId=${updated.id}`,
        },
      });
    }

    return apiSuccess({ request: serializeRequest(updated) });
  } catch (error) {
    return handleApiError(error);
  }
}
