import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  MAINTENANCE_READ_ROLES,
  MAINTENANCE_WRITE_ROLES,
  deleteReminder,
  getReminder,
  reserveReminderMaterials,
  updateReminder,
} from "@/lib/planned-maintenance-service";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...MAINTENANCE_READ_ROLES] as UserRole[]);
    const { id } = await params;
    const reminder = await getReminder(session.companyId, id);
    return apiSuccess({ reminder });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...MAINTENANCE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    if (body.action === "reserve") {
      const reminder = await reserveReminderMaterials(session, id);
      return apiSuccess({ reminder });
    }
    const reminder = await updateReminder(session, id, body);
    return apiSuccess({ reminder });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...MAINTENANCE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    await deleteReminder(session, id);
    return apiSuccess({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
