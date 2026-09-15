import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { saveLeasingAppFile } from "@/lib/leasing-app-files";
import { addLeasingAppMessage, loadLeasingApplication } from "@/lib/leasing-app-service";

const ROLES = ["carrier_owner", "admin"] as UserRole[];

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(ROLES);
    const { id } = await params;
    const app = await loadLeasingApplication(id, session.role === "admin" ? null : session.companyId);
    if (!app) return apiError("Заявка не найдена", 404);
    return apiSuccess({ messages: app.messages, application: app });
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
    let body = "";
    let file: Awaited<ReturnType<typeof saveLeasingAppFile>> | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      body = String(form.get("body") || "");
      const uploaded = form.get("file");
      if (uploaded instanceof File && uploaded.size > 0) {
        file = await saveLeasingAppFile(uploaded);
      }
    } else {
      const json = await request.json();
      body = String(json.body || "");
    }

    const application = await addLeasingAppMessage({
      applicationId: id,
      authorRole: session.role === "admin" ? "admin" : "carrier",
      authorName: session.role === "admin" ? session.fullName : session.companyName || session.fullName,
      authorUserId: session.id,
      body,
      file,
    });
    return apiSuccess({ application }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
