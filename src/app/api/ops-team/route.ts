import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { listOpsTeam, patchOpsMember } from "@/lib/ops-team";

export async function GET() {
  try {
    await requireSession(["admin", "dispatcher"]);
    const [team, transfers] = await Promise.all([
      listOpsTeam(),
      prisma.workTransfer.findMany({
        orderBy: { createdAt: "desc" },
        take: 30,
        include: {
          from: { select: { fullName: true } },
          to: { select: { fullName: true } },
          actor: { select: { fullName: true } },
        },
      }),
    ]);
    return apiSuccess({ team, transfers });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "dispatcher"]);
    const body = await request.json();
    const userId = String(body.userId || "");
    const updated = await patchOpsMember(session, userId, {
      opsStatus: body.opsStatus,
      opsZone: body.opsZone,
      autoAssignNewOrders: body.autoAssignNewOrders,
      substituteUserId: body.substituteUserId,
    });
    return apiSuccess({ member: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
