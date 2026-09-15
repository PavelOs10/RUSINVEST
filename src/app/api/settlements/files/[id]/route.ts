import { NextRequest } from "next/server";
import { readFile, stat } from "fs/promises";
import path from "path";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await params;
    const row = await prisma.settlementDiscrepancy.findUnique({
      where: { id },
      include: { trip: { select: { carrierCompanyId: true } } },
    });
    if (!row?.filePath) return apiError("Файл не найден", 404);
    const platform = session.role === "admin" || session.role === "dispatcher";
    if (!platform && row.trip.carrierCompanyId !== session.companyId) return apiError("Нет доступа", 403);
    const root = path.resolve(UPLOAD_DIR);
    const filePath = path.normalize(path.join(root, row.filePath));
    if (!filePath.startsWith(root + path.sep) && filePath !== root) return apiError("Недопустимый путь", 400);
    const info = await stat(filePath);
    if (!info.isFile()) return apiError("Файл не найден", 404);
    const buffer = await readFile(filePath);
    return new Response(buffer, {
      headers: {
        "Content-Type": row.mimeType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${encodeURIComponent(row.fileName || "discrepancy")}"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
