import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { TIRE_WRITE_ROLES, rotateTires } from "@/lib/tire-service";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...TIRE_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    const result = await rotateTires(session, body);
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
