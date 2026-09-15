import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { FUEL_WRITE_ROLES, createProblemFromFuel } from "@/lib/fuel-control-service";

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...FUEL_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const problem = await createProblemFromFuel(session, id);
    return apiSuccess({ problem }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
