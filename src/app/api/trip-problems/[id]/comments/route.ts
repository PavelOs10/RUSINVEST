import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { addTripProblemComment } from "@/lib/trip-problem-service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["admin", "dispatcher", "carrier_owner", "driver_light"]);
    const { id } = await params;
    const body = await request.json();
    const comment = await addTripProblemComment(id, session, String(body.body || ""), Boolean(body.internal));
    return apiSuccess({ comment }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
