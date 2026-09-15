import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const { id } = await params;
    const body = await request.json();

    const customer = await prisma.carrierCustomer.findFirst({
      where: { id, companyId: session.companyId },
    });
    if (!customer) return apiError("Заказчик не найден", 404);

    const fullName = String(body.fullName || "").trim();
    if (!fullName) return apiError("Укажите ФИО контактного лица");

    const contact = await prisma.carrierCustomerContact.create({
      data: {
        customerId: id,
        fullName,
        phone: body.phone ? String(body.phone).trim() : null,
        email: body.email ? String(body.email).trim() : null,
        isPrimary: Boolean(body.isPrimary),
      },
    });

    return apiSuccess({ contact }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
