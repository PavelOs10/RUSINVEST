import { NextRequest } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { INSPECTION_WRITE_ROLES } from "@/lib/inspection-options";
import { getInspection } from "@/lib/inspection-service";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const MAX_SIZE = 25 * 1024 * 1024;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...INSPECTION_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.driverInspection.findFirst({
      where: { id, companyId: session.companyId },
      select: { id: true, lifecycle: true },
    });
    if (!existing) return apiError("Осмотр не найден", 404);

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const itemId = String(formData.get("itemId") || "") || null;
    const capturedAt = String(formData.get("capturedAt") || "") || null;
    if (!file) return apiError("Выберите файл");
    if (file.size > MAX_SIZE) return apiError("Файл слишком большой (макс. 25 МБ)");

    const ext = path.extname(file.name).toLowerCase() || ".jpg";
    const stored = `inspections/${id}/${randomUUID()}${ext}`;
    const root = path.resolve(UPLOAD_DIR);
    await mkdir(path.join(root, "inspections", id), { recursive: true });
    await writeFile(path.join(root, stored), Buffer.from(await file.arrayBuffer()));

    await prisma.driverInspectionPhoto.create({
      data: {
        inspectionId: id,
        itemId,
        fileName: file.name,
        filePath: stored,
        mimeType: file.type || null,
        sizeBytes: file.size,
        capturedAt: capturedAt ? new Date(capturedAt) : new Date(),
      },
    });
    if (existing.lifecycle === "completed") {
      await prisma.driverInspectionAudit.create({
        data: {
          inspectionId: id,
          actorUserId: session.id,
          actorName: session.fullName,
          action: "photo_added",
          field: itemId,
          newValue: file.name,
          reason: "Фото добавлено после завершения",
        },
      });
    }
    const inspection = await getInspection(session, id);
    return apiSuccess({ inspection });
  } catch (error) {
    return handleApiError(error);
  }
}
