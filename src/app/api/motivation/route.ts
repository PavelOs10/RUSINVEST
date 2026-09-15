import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { claimMotivationReward, computeMotivationProgram } from "@/lib/motivation-service";
import { resolveFleetSummaryPeriod } from "@/lib/fleet-summary-period";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner"]);
    const sp = request.nextUrl.searchParams;
    const data = await computeMotivationProgram(session, {
      period: sp.get("period"),
      from: sp.get("from"),
      to: sp.get("to"),
    });
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner"]);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "");
    if (action !== "claim") return apiError("Неизвестное действие");
    const goalId = String(body.goalId || "");
    if (!goalId) return apiError("Укажите цель");
    const period = resolveFleetSummaryPeriod({
      period: String(body.period || "month"),
      from: body.from ? String(body.from) : undefined,
      to: body.to ? String(body.to) : undefined,
    });
    const result = await claimMotivationReward({
      companyId: session.companyId,
      userId: session.id,
      userName: session.fullName,
      goalId,
      periodKey: `${period.key}:${period.fromIso}:${period.toIso}`,
    });
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
