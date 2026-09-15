import { NextRequest, NextResponse } from "next/server";
import { readFile, unlink } from "fs/promises";
import path from "path";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { FUEL_READ_ROLES, FUEL_WRITE_ROLES } from "@/lib/fuel-control-options";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  try {
    const session = await requireSession([...FUEL_READ_ROLES] as UserRole[]);
    const { id, fileId } = await params;
    const file = await prisma.fuelOperationFile.findFirst({
      where: { id: fileId, operationId: id, operation: { companyId: session.companyId } },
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

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  try {
    const session = await requireSession([...FUEL_WRITE_ROLES] as UserRole[]);
    const { id, fileId } = await params;
    const file = await prisma.fuelOperationFile.findFirst({
      where: { id: fileId, operationId: id, operation: { companyId: session.companyId } },
    });
    if (!file) return apiError("Файл не найден", 404);
    await prisma.fuelOperationFile.delete({ where: { id: fileId } });
    await unlink(path.join(path.resolve(UPLOAD_DIR), file.filePath)).catch(() => undefined);
    return apiSuccess({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
