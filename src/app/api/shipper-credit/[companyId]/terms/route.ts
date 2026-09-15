import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { upsertShipperTerms } from "@/lib/credit-limit-service";

export async function PUT(request: NextRequest, { params }: { params: Promise<{ companyId: string }> }) {
  try {
    const session = await requireSession(["admin"]);
    const { companyId } = await params;
    const body = await request.json();
    const snapshot = await upsertShipperTerms({
      session,
      companyId,
      limitAmount: Number(body.limitAmount),
      defermentDays: Number(body.defermentDays),
      status: body.status === "inactive" ? "inactive" : "active",
      note: body.note == null ? null : String(body.note),
      validFrom: body.validFrom ? new Date(body.validFrom) : null,
      validTo: body.validTo ? new Date(body.validTo) : null,
    });
    return apiSuccess(snapshot);
  } catch (error) {
    return handleApiError(error);
  }
}
