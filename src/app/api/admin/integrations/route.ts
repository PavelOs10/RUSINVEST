import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertCanManageIntegrations } from "@/lib/internal-access";
import { listPlatformIntegrations } from "@/lib/platform-integrations";

export async function GET() {
  try {
    const session = await requireSession(["admin"]);
    assertCanManageIntegrations(session);
    const integrations = await listPlatformIntegrations();
    return apiSuccess({ integrations });
  } catch (error) {
    return handleApiError(error);
  }
}
