import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { PROBLEM_READ_ROLES } from "@/lib/fleet-problem-service";
import { buildFleetHealthReport } from "@/lib/fleet-health";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession([...PROBLEM_READ_ROLES] as UserRole[]);
    const sp = new URL(request.url).searchParams;
    const daysRaw = sp.get("days");
    const report = await buildFleetHealthReport(session.companyId, {
      period: sp.get("period"),
      from: sp.get("from"),
      to: sp.get("to"),
      days: daysRaw != null && daysRaw !== "" ? Number(daysRaw) : null,
      kind: sp.get("kind"),
    });
    return apiSuccess(report);
  } catch (error) {
    return handleApiError(error);
  }
}
