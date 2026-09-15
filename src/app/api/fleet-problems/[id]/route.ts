import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  PROBLEM_READ_ROLES,
  PROBLEM_WRITE_ROLES,
  addProblemComment,
  closeProblem,
  completeRepair,
  cancelProblem,
  getFleetProblem,
  pauseProblemSla,
  releaseProblemPart,
  reserveProblemParts,
  resumeProblemSla,
  startRepair,
  takeProblem,
  updateFleetProblem,
} from "@/lib/fleet-problem-service";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...PROBLEM_READ_ROLES] as UserRole[]);
    const { id } = await params;
    const problem = await getFleetProblem(session.companyId, id);
    if (!problem) return apiError("Проблема не найдена", 404);
    return apiSuccess({ problem });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...PROBLEM_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const action = String(body.action || "update");

    if (action === "take") {
      return apiSuccess({ problem: await takeProblem(session, id) });
    }
    if (action === "start_repair") {
      return apiSuccess({ problem: await startRepair(session, id) });
    }
    if (action === "pause_sla") {
      return apiSuccess({ problem: await pauseProblemSla(session, id, body) });
    }
    if (action === "resume_sla") {
      return apiSuccess({ problem: await resumeProblemSla(session, id, body.comment ? String(body.comment) : null) });
    }
    if (action === "cancel") {
      return apiSuccess({ problem: await cancelProblem(session, id, String(body.cancelReason || body.reason || "")) });
    }
    if (action === "comment") {
      return apiSuccess({ problem: await addProblemComment(session, id, String(body.body || "")) });
    }
    if (action === "reserve_parts") {
      return apiSuccess({ problem: await reserveProblemParts(session, id, body.items || []) });
    }
    if (action === "release_part") {
      return apiSuccess({ problem: await releaseProblemPart(session, id, String(body.partRowId || "")) });
    }
    if (action === "repair") {
      return apiSuccess({ problem: await completeRepair(session, id, body) });
    }
    if (action === "close") {
      return apiSuccess({ problem: await closeProblem(session, id) });
    }
    return apiSuccess({ problem: await updateFleetProblem(session, id, body) });
  } catch (error) {
    return handleApiError(error);
  }
}
