import { NextRequest } from "next/server";
import type { TripProblemSeverity, TripProblemStatus } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { getTripProblem, patchTripProblem } from "@/lib/trip-problem-service";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["admin", "dispatcher", "carrier_owner", "driver_light"]);
    const { id } = await params;
    return apiSuccess({ problem: await getTripProblem(id, session) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["admin", "dispatcher"]);
    const { id } = await params;
    const body = await request.json();
    const updated = await patchTripProblem(id, session, {
      status: body.status as TripProblemStatus | undefined,
      severity: body.severity as TripProblemSeverity | undefined,
      ownerUserId: body.ownerUserId === undefined ? undefined : body.ownerUserId || null,
      financialImpactAmount:
        body.financialImpactAmount === undefined || body.financialImpactAmount === ""
          ? undefined
          : body.financialImpactAmount === null
            ? null
            : Number(body.financialImpactAmount),
      financialImpactNote: body.financialImpactNote === undefined ? undefined : body.financialImpactNote,
      financialImpactConfirmed:
        typeof body.financialImpactConfirmed === "boolean" ? body.financialImpactConfirmed : undefined,
      closeResult: body.closeResult ? String(body.closeResult) : null,
    });
    return apiSuccess({ problem: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
