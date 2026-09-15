import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { isLeasingAppStatus } from "@/lib/leasing-apps";
import {
  loadLeasingApplication,
  serializeLeasingApplication,
  setLeasingAppStatus,
} from "@/lib/leasing-app-service";

const ROLES = ["carrier_owner", "admin"] as UserRole[];

async function scopedApp(id: string, session: { role: string; companyId: string }) {
  return loadLeasingApplication(id, session.role === "admin" ? null : session.companyId);
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(ROLES);
    const { id } = await params;
    const app = await scopedApp(id, session);
    if (!app) return apiError("Заявка не найдена", 404);
    return apiSuccess({ application: serializeLeasingApplication(app) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(ROLES);
    const { id } = await params;
    const existing = await scopedApp(id, session);
    if (!existing) return apiError("Заявка не найдена", 404);
    const body = await request.json();

    if (body.status) {
      if (session.role !== "admin" && body.status !== "cancelled") {
        return apiError("Недостаточно прав", 403);
      }
      if (session.role !== "admin" && !["draft", "in_review", "needs_docs"].includes(existing.status)) {
        return apiError("Заявку на этом этапе нельзя отменить самостоятельно");
      }
      if (!isLeasingAppStatus(String(body.status))) return apiError("Неизвестный статус");
      const application = await setLeasingAppStatus({
        applicationId: id,
        status: body.status,
        actorRole: session.role === "admin" ? "admin" : "carrier",
        note: body.note ?? null,
      });
      return apiSuccess({ application });
    }

    return apiError("Нет изменений");
  } catch (error) {
    return handleApiError(error);
  }
}
