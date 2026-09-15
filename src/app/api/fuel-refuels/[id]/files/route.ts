import { NextRequest } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { FUEL_WRITE_ROLES } from "@/lib/fuel-control-options";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const MAX_SIZE = 25 * 1024 * 1024;

function fileKind(mime: string, name: string, requested?: string | null) {
  if (requested && ["receipt", "column", "odometer", "photo", "document"].includes(requested)) return requested;
  if (mime.startsWith("image/")) return "photo";
  const ext = path.extname(name).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic"].includes(ext)) return "photo";
  return "document";
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...FUEL_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.fuelRefuel.findFirst({ where: { id, companyId: session.companyId } });
    if (!existing) return apiError("Операция не найдена", 404);

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) return apiError("Выберите файл");
    if (file.size > MAX_SIZE) return apiError("Файл слишком большой (макс. 25 МБ)");

    const ext = path.extname(file.name).toLowerCase() || ".bin";
    const stored = `fuel/${id}/${randomUUID()}${ext}`;
    const root = path.resolve(UPLOAD_DIR);
    await mkdir(path.join(root, "fuel", id), { recursive: true });
    await writeFile(path.join(root, stored), Buffer.from(await file.arrayBuffer()));

    const saved = await prisma.fuelOperationFile.create({
      data: {
        operationId: id,
        fileName: file.name,
        filePath: stored,
        mimeType: file.type || null,
        sizeBytes: file.size,
        kind: fileKind(file.type || "", file.name, String(formData.get("kind") || "")),
      },
    });
    return apiSuccess({ file: saved }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
