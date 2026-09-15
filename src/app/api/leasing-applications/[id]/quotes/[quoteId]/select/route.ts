import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { loadLeasingApplication, selectLeasingQuote } from "@/lib/leasing-app-service";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; quoteId: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const { id, quoteId } = await params;
    const app = await loadLeasingApplication(id, session.role === "admin" ? null : session.companyId);
    if (!app) return apiError("Заявка не найдена", 404);
    if (!["offers_received", "offer_selected"].includes(app.status) && session.role !== "admin") {
      return apiError("Сначала дождитесь предложений партнёров");
    }
    const application = await selectLeasingQuote(id, quoteId);
    return apiSuccess({ application });
  } catch (error) {
    return handleApiError(error);
  }
}
