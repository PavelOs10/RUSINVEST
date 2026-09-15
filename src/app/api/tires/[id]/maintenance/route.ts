import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { TIRE_WRITE_ROLES, createMaintenanceFromTire } from "@/lib/tire-service";

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...TIRE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const reminder = await createMaintenanceFromTire(session, id);
    return apiSuccess({ reminder }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
