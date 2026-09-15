import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  MAINTENANCE_READ_ROLES,
  MAINTENANCE_WRITE_ROLES,
  createReminders,
  listReminders,
  maybeNotifyMaintenance,
  metaForCompany,
  summaryFromReminders,
} from "@/lib/planned-maintenance-service";

export async function GET() {
  try {
    const session = await requireSession([...MAINTENANCE_READ_ROLES] as UserRole[]);
    const [reminders, meta] = await Promise.all([
      listReminders(session.companyId),
      metaForCompany(session.companyId),
    ]);
    void maybeNotifyMaintenance(session.companyId).catch(() => undefined);
    return apiSuccess({
      reminders,
      summary: summaryFromReminders(reminders),
      ...meta,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...MAINTENANCE_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    const reminders = await createReminders(session, body);
    return apiSuccess({ reminders, reminder: reminders[0] }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
