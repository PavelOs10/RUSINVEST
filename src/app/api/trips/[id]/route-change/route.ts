import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { listRouteChangeProposals, proposeRouteChange } from "@/lib/route-change";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["admin", "dispatcher", "carrier_owner"]);
    const { id } = await params;
    const proposals = await listRouteChangeProposals({ session, tripId: id, status: "all" });
    return apiSuccess({ proposals });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["admin", "dispatcher", "carrier_owner"]);
    const { id } = await params;
    const body = await request.json();
    const created = await proposeRouteChange({
      session,
      tripId: id,
      points: Array.isArray(body.points) ? body.points : [],
      reason: String(body.reason || ""),
    });
    return apiSuccess({ proposal: created }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
