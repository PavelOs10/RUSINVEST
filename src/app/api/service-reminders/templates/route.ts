import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  MAINTENANCE_READ_ROLES,
  MAINTENANCE_WRITE_ROLES,
  applyTemplate,
  listTemplates,
  saveTemplate,
} from "@/lib/planned-maintenance-service";

export async function GET() {
  try {
    const session = await requireSession([...MAINTENANCE_READ_ROLES] as UserRole[]);
    const templates = await listTemplates(session.companyId);
    return apiSuccess({ templates });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...MAINTENANCE_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    if (body.action === "apply" && body.templateId) {
      const result = await applyTemplate(
        session,
        String(body.templateId),
        (body.vehicleIds || []).map(String),
        Boolean(body.applyToExisting)
      );
      return apiSuccess(result);
    }
    const template = await saveTemplate(session, body);
    return apiSuccess({ template }, body.id ? 200 : 201);
  } catch (error) {
    return handleApiError(error);
  }
}
