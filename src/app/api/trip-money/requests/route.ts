import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { createTripMoneyRequest, serializeRequest } from "@/lib/trip-money-service";
import { saveTripMoneyUpload } from "@/lib/trip-money-files";

const MAX_SIZE = 10 * 1024 * 1024;

async function userCanCreate(userId: string, role: UserRole) {
  if (role === "admin") return true;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { canManageFinance: true } });
  return user?.canManageFinance !== false;
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner"] as UserRole[]);
    if (!(await userCanCreate(session.id, session.role))) {
      return apiError("Недостаточно прав для создания заявок на оплату расхода", 403);
    }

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

    const created = await createTripMoneyRequest({
      tripId: String(body.tripId || ""),
      companyId: session.companyId,
      userId: session.id,
      category: String(body.category || ""),
      amount: Number(String(body.amount || "").replace(",", ".")),
      supplierName: String(body.supplierName || ""),
      supplierInn: body.supplierInn != null ? String(body.supplierInn) : null,
      paymentPurpose: String(body.paymentPurpose || ""),
      comment: body.comment != null ? String(body.comment) : null,
      relatedWorks: body.relatedWorks != null ? String(body.relatedWorks) : null,
      basisUrl: body.basisUrl != null ? String(body.basisUrl) : null,
      basisFile: file ? await saveTripMoneyUpload(file) : null,
      submit: body.submit === true || body.submit === "true" || body.submit === "1",
    });

    if (created.status !== "draft") {
      await prisma.notification.create({
        data: {
          role: "admin",
          type: "trip_money",
          title: "Новая заявка на оплату расхода",
          body: `${created.number} · ${created.supplierName}`,
          link: `/admin/trip-money?requestId=${created.id}`,
        },
      });
    }

    return apiSuccess({ request: serializeRequest(created) }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
