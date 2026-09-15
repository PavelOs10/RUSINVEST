import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher", "shipper"] as UserRole[]);
    const body = await request.json();
    const rating = body.rating != null ? Number(body.rating) : null;
    if (rating != null && (rating < 1 || rating > 5)) return apiError("Оценка от 1 до 5");
    const feedback = await prisma.menuFeedback.create({
      data: {
        companyId: session.companyId,
        userId: session.id,
        rating,
        comment: body.comment?.trim() || null,
      },
    });
    return apiSuccess({ feedback }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
