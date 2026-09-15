import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  AUTOMATION_KIND_LABELS,
  automationEntityHref,
  automationKindCounts,
  backfillAutomations,
  listAutomations,
} from "@/lib/automations";

export async function GET(request: NextRequest) {
  try {
    await requireSession(["admin"]);
    const { searchParams } = new URL(request.url);
    const kind = searchParams.get("kind") || undefined;
    const q = searchParams.get("q") || undefined;
    await backfillAutomations({ force: searchParams.get("backfill") === "1" });
    const [links, counts] = await Promise.all([listAutomations({ kind, q }), automationKindCounts()]);
    return apiSuccess({
      kinds: AUTOMATION_KIND_LABELS,
      counts,
      links: links.map((row) => ({
        ...row,
        kindLabel: AUTOMATION_KIND_LABELS[row.kind as keyof typeof AUTOMATION_KIND_LABELS] || row.kind,
        sourceHref: automationEntityHref(row.sourceType, row.sourceId),
        targetHref: automationEntityHref(row.targetType, row.targetId),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST() {
  try {
    await requireSession(["admin"]);
    const counts = await backfillAutomations({ force: true });
    return apiSuccess({ backfilled: true, counts });
  } catch (error) {
    return handleApiError(error);
  }
}
