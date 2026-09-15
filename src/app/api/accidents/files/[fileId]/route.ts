import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { ACCIDENT_READ_ROLES, ACCIDENT_WRITE_ROLES, moveAccidentFile } from "@/lib/accident-service";
import { resolveSessionDriver as resolveDriver } from "@/lib/inspection-service";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function GET(_: NextRequest, { params }: { params: Promise<{ fileId: string }> }) {
  try {
    const session = await requireSession(ACCIDENT_READ_ROLES);
    const { fileId } = await params;
    const file = await prisma.accidentFile.findFirst({
      where: { id: fileId, accident: { companyId: session.companyId } },
      include: { accident: { select: { driverId: true } } },
    });
    if (!file) return apiError("Файл не найден", 404);
    if (session.role === "driver_light") {
      const driver = await resolveDriver(session);
      if (!driver || file.accident.driverId !== driver.id) return apiError("Нет доступа", 403);
    }
    const abs = path.join(path.resolve(UPLOAD_DIR), file.filePath);
    const buffer = await readFile(abs);
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": file.mimeType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${encodeURIComponent(file.fileName)}"`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-SHA256": file.sha256 || "",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ fileId: string }> }) {
  try {
    const session = await requireSession(ACCIDENT_WRITE_ROLES);
    const { fileId } = await params;
    const body = await request.json();
    const category = String(body.category || "").trim();
    if (!category) return apiError("Укажите категорию");
    const accident = await moveAccidentFile(session, fileId, category);
    return apiSuccess({ accident });
  } catch (error) {
    return handleApiError(error);
  }
}
