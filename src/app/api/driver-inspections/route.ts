import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { INSPECTION_READ_ROLES, INSPECTION_WRITE_ROLES } from "@/lib/inspection-options";
import {
  assignInspection,
  bootstrapInspectionPage,
  completeInspection,
  InspectionFieldError,
  listInspections,
  remindInspection,
  startInspection,
} from "@/lib/inspection-service";

function inspectionCatch(error: unknown) {
  if (error instanceof InspectionFieldError) {
    return apiError(error.message, 400, { fields: error.fields });
  }
  return handleApiError(error);
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession([...INSPECTION_READ_ROLES] as UserRole[]);
    const { searchParams } = new URL(request.url);
    if (searchParams.get("bootstrap") === "1") {
      const boot = await bootstrapInspectionPage(session);
      return apiSuccess(boot);
    }
    const data = await listInspections(session, {
      result: searchParams.get("result"),
      results: searchParams.get("results"),
      type: searchParams.get("type"),
      types: searchParams.get("types"),
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      period: searchParams.get("period"),
      dateField: searchParams.get("dateField"),
      tz: searchParams.get("tz"),
      vehicleId: searchParams.get("vehicleId"),
      vehicleIds: searchParams.get("vehicleIds"),
      trailerId: searchParams.get("trailerId"),
      driverId: searchParams.get("driverId"),
      driverIds: searchParams.get("driverIds"),
      tripId: searchParams.get("tripId"),
      q: searchParams.get("q"),
      id: searchParams.get("id"),
      statuses: searchParams.get("statuses"),
      overdueOnly: searchParams.get("overdueOnly"),
      overdueAny: searchParams.get("overdueAny"),
      kpi: searchParams.get("kpi"),
      templateId: searchParams.get("templateId"),
      assignedByUserId: searchParams.get("assignedByUserId"),
      remarkState: searchParams.get("remarkState"),
      page: searchParams.get("page"),
      pageSize: searchParams.get("pageSize"),
    });
    return apiSuccess(data);
  } catch (error) {
    return inspectionCatch(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...INSPECTION_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    const action = body.action || "start";
    if (action === "complete" && body.id) {
      const inspection = await completeInspection(session, String(body.id), body);
      return apiSuccess({ inspection });
    }
    if (action === "assign") {
      const inspection = await assignInspection(session, body);
      return apiSuccess({ inspection, message: "Осмотр назначен" }, 201);
    }
    if (action === "remind") {
      const result = await remindInspection(session, String(body.id || body.taskId || ""));
      return apiSuccess(result);
    }
    const inspection = await startInspection(session, body);
    return apiSuccess({ inspection }, 201);
  } catch (error) {
    return inspectionCatch(error);
  }
}
