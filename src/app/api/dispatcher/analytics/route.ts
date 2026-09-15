import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { loadDispatcherAnalytics } from "@/lib/dispatcher-analytics";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "dispatcher"]);
    const period = new URL(request.url).searchParams.get("period") || "month";
    const data = await loadDispatcherAnalytics(period, session.canViewFinance !== false);
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}
