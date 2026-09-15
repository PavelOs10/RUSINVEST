import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { listRouteChangeProposals } from "@/lib/route-change";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "dispatcher", "carrier_owner"]);
    const status = new URL(request.url).searchParams.get("status") || undefined;
    const proposals = await listRouteChangeProposals({ session, status });
    return apiSuccess({ proposals });
  } catch (error) {
    return handleApiError(error);
  }
}
