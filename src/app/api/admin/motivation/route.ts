import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { CATALOG_GOALS, LEVELS, MOTIVATION_PROGRAM_VERSION } from "@/lib/motivation-catalog";
import { saveMotivationSettings } from "@/lib/motivation-service";

export async function GET() {
  try {
    await requireSession(["admin"]);
    return apiSuccess({
      version: MOTIVATION_PROGRAM_VERSION,
      draft: true,
      levels: LEVELS,
      goals: CATALOG_GOALS.map((g) => ({
        id: g.id,
        title: g.title,
        category: g.category,
        threshold: g.threshold,
        unit: g.unit,
        source: g.source,
        requiresEvent: g.requiresEvent || null,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["admin"]);
    const body = (await request.json().catch(() => ({}))) as { disabledGoalIds?: unknown };
    const disabledGoalIds = Array.isArray(body.disabledGoalIds) ? body.disabledGoalIds.map(String) : [];
    const allowed = new Set(CATALOG_GOALS.map((g) => g.id));
    const clean = disabledGoalIds.filter((id) => allowed.has(id));
    await saveMotivationSettings({
      actorId: session.id,
      actorCompanyId: session.companyId,
      disabledGoalIds: clean,
    });
    return apiSuccess({ ok: true, disabledGoalIds: clean });
  } catch (error) {
    return handleApiError(error);
  }
}
