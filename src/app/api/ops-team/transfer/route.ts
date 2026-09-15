import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { transferWork } from "@/lib/ops-team";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "dispatcher"]);
    const body = await request.json();
    const result = await transferWork({
      session,
      fromUserId: String(body.fromUserId || ""),
      toUserId: String(body.toUserId || ""),
      reason: String(body.reason || ""),
    });
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
