import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { TIRE_WRITE_ROLES, applyTireSet } from "@/lib/tire-service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...TIRE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const result = await applyTireSet(session, id, body);
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
