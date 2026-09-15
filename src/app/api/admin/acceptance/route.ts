import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { backfillAutomations } from "@/lib/automations";
import { buildAcceptanceReport } from "@/lib/acceptance";

export async function GET() {
  try {
    await requireSession(["admin"]);
    await backfillAutomations();
    const report = await buildAcceptanceReport();
    return apiSuccess(report);
  } catch (error) {
    return handleApiError(error);
  }
}
