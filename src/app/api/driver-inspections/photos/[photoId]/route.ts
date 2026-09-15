import { NextRequest } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { INSPECTION_READ_ROLES } from "@/lib/inspection-options";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ photoId: string }> }) {
  try {
    const session = await requireSession([...INSPECTION_READ_ROLES] as UserRole[]);
    const { photoId } = await params;
    const photo = await prisma.driverInspectionPhoto.findFirst({
      where: { id: photoId, inspection: { companyId: session.companyId } },
    });
    if (!photo) return apiError("Файл не найден", 404);
    const bytes = await readFile(path.join(path.resolve(UPLOAD_DIR), photo.filePath));
    return new Response(bytes, {
      headers: {
        "Content-Type": photo.mimeType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${encodeURIComponent(photo.fileName)}"`,
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
