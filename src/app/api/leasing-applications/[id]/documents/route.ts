import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  loadLeasingApplication,
  requestLeasingAppDocument,
  reviewLeasingAppDocument,
  serializeLeasingApplication,
  uploadLeasingAppDocument,
} from "@/lib/leasing-app-service";

const ROLES = ["carrier_owner", "admin"] as UserRole[];

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(ROLES);
    const { id } = await params;
    const app = await loadLeasingApplication(id, session.role === "admin" ? null : session.companyId);
    if (!app) return apiError("Заявка не найдена", 404);
    return apiSuccess({ application: serializeLeasingApplication(app) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(ROLES);
    const { id } = await params;
    const app = await loadLeasingApplication(id, session.role === "admin" ? null : session.companyId);
    if (!app) return apiError("Заявка не найдена", 404);

    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const documentId = String(form.get("documentId") || "");
      const file = form.get("file");
      if (!documentId) return apiError("Укажите документ");
      if (!(file instanceof File) || file.size === 0) return apiError("Приложите файл");
      const application = await uploadLeasingAppDocument({ applicationId: id, documentId, file });
      return apiSuccess({ application });
    }

    if (session.role !== "admin") return apiError("Недостаточно прав", 403);
    const body = await request.json();
    if (body.action === "request") {
      const title = String(body.title || "").trim();
      if (!title) return apiError("Укажите, какой документ нужен");
      const application = await requestLeasingAppDocument({
        applicationId: id,
        title,
        note: body.note ?? null,
      });
      return apiSuccess({ application }, 201);
    }
    if (body.action === "review") {
      const documentId = String(body.documentId || "");
      const status = body.status as "accepted" | "required" | "under_review";
      if (!documentId || !status) return apiError("Укажите документ и решение");
      const application = await reviewLeasingAppDocument({
        applicationId: id,
        documentId,
        status,
        note: body.note ?? null,
      });
      return apiSuccess({ application });
    }
    return apiError("Неизвестное действие");
  } catch (error) {
    return handleApiError(error);
  }
}
