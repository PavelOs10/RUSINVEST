import { NextRequest, NextResponse } from "next/server";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { WAREHOUSE_READ_ROLES, WAREHOUSE_WRITE_ROLES } from "@/lib/warehouse-options";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...WAREHOUSE_READ_ROLES] as UserRole[]);
    const { id } = await params;
    const part = await prisma.sparePart.findFirst({
      where: { id, companyId: session.companyId },
      select: { imagePath: true },
    });
    if (!part?.imagePath) return new NextResponse(null, { status: 404 });
    const filePath = path.join(path.resolve(UPLOAD_DIR), part.imagePath);
    const buffer = await readFile(filePath);
    const ext = path.extname(part.imagePath).toLowerCase();
    const type = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    return new NextResponse(buffer, {
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=3600" },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...WAREHOUSE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const part = await prisma.sparePart.findFirst({ where: { id, companyId: session.companyId } });
    if (!part) return apiError("Позиция не найдена", 404);
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) return apiError("Не указан файл");
    if (file.size > MAX_SIZE) return apiError("Файл слишком большой (макс. 5 МБ)");
    const ext = path.extname(file.name).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) return apiError("Допустимые форматы: JPG, PNG, WEBP");
    const mime = (file.type || "").split(";")[0].trim().toLowerCase();
    if (mime && !ALLOWED_MIME.has(mime)) return apiError("Недопустимый тип файла");
    const storedName = `warehouse/${id}-${randomUUID()}${ext}`;
    const uploadPath = path.resolve(UPLOAD_DIR);
    await mkdir(path.join(uploadPath, "warehouse"), { recursive: true });
    await writeFile(path.join(uploadPath, storedName), Buffer.from(await file.arrayBuffer()));
    await prisma.sparePart.update({ where: { id }, data: { imagePath: storedName } });
    return apiSuccess({ imagePath: storedName });
  } catch (error) {
    return handleApiError(error);
  }
}
