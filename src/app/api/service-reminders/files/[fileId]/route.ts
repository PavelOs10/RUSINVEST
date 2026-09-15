import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { MAINTENANCE_READ_ROLES } from "@/lib/planned-maintenance-service";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function GET(_: NextRequest, { params }: { params: Promise<{ fileId: string }> }) {
  try {
    const session = await requireSession([...MAINTENANCE_READ_ROLES] as UserRole[]);
    const { fileId } = await params;
    const file = await prisma.serviceReminderCompletionFile.findFirst({
      where: { id: fileId, completion: { companyId: session.companyId } },
    });
    if (!file) return apiError("Файл не найден", 404);
    const abs = path.join(path.resolve(UPLOAD_DIR), file.filePath);
    const buffer = await readFile(abs);
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": file.mimeType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${encodeURIComponent(file.fileName)}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
