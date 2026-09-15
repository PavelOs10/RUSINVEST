import { NextRequest } from "next/server";
import { readFile, stat } from "fs/promises";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { resolveLeasingAppFile } from "@/lib/leasing-app-files";
import { findLeasingFile, loadLeasingApplication } from "@/lib/leasing-app-service";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const { id } = await params;
    const app = await loadLeasingApplication(id, session.role === "admin" ? null : session.companyId);
    if (!app) return apiError("Заявка не найдена", 404);

    const sp = new URL(request.url).searchParams;
    const kind = (sp.get("kind") || "document") as "document" | "message" | "dealer";
    const fileId = sp.get("fileId");
    const inline = sp.get("inline") === "1";

    const file = await findLeasingFile(id, kind, fileId);
    if (!file) return apiError("Файл не найден", 404);

    const filePath = resolveLeasingAppFile(file.filePath);
    const info = await stat(filePath);
    if (!info.isFile()) return apiError("Файл не найден", 404);
    const buffer = await readFile(filePath);
    return new Response(buffer, {
      headers: {
        "Content-Type": file.mimeType || "application/octet-stream",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${encodeURIComponent(file.fileName)}"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
