import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { MAINTENANCE_WRITE_ROLES, createCatalogTask } from "@/lib/planned-maintenance-service";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...MAINTENANCE_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    const task = await createCatalogTask(session, body);
    return apiSuccess({ task }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
