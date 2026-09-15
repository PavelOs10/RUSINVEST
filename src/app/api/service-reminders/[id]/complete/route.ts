import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { MAINTENANCE_WRITE_ROLES, completeReminder } from "@/lib/planned-maintenance-service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...MAINTENANCE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const result = await completeReminder(session, id, body);
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
