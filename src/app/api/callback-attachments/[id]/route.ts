import { NextRequest } from "next/server";
import { readFile, stat } from "fs/promises";
import path from "path";
import prisma from "@/lib/prisma";
import { requireSession, type SessionUser } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

function canAccessRequest(session: SessionUser, request: { userId: string | null; companyId: string | null }) {
  if (session.role === "admin" || session.role === "dispatcher") return true;
  if (request.userId && request.userId === session.id) return true;
  if (request.companyId && request.companyId === session.companyId) return true;
  return false;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession([
      "admin",
      "dispatcher",
      "carrier_owner",
      "shipper",
    ] as import("@prisma/client").UserRole[]);
    const { id } = await params;
    const inline = new URL(request.url).searchParams.get("inline") === "1";

    const attachment = await prisma.callbackAttachment.findUnique({
      where: { id },
      include: { request: { select: { userId: true, companyId: true } } },
    });
    if (!attachment) return apiError("Файл не найден", 404);
    if (!canAccessRequest(session, attachment.request)) return apiError("Нет доступа", 403);

    const uploadRoot = path.resolve(UPLOAD_DIR);
    const candidate = path.normalize(path.join(uploadRoot, attachment.filePath));
    if (!candidate.startsWith(uploadRoot + path.sep) && candidate !== uploadRoot) {
      return apiError("Недопустимый путь к файлу", 400);
    }

    const info = await stat(candidate);
    if (!info.isFile()) return apiError("Файл не найден на сервере", 404);

    const buffer = await readFile(candidate);
    const disposition = inline ? "inline" : "attachment";

    return new Response(buffer, {
      headers: {
        "Content-Type": attachment.mimeType || "application/octet-stream",
        "Content-Disposition": `${disposition}; filename="${encodeURIComponent(attachment.fileName)}"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
