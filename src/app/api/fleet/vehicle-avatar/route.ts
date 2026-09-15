import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir, readFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const MAX_SIZE = 3 * 1024 * 1024;
const ALLOWED_IMG_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const ALLOWED_IMG_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as import("@prisma/client").UserRole[]);
    const vehicleId = new URL(request.url).searchParams.get("vehicleId");
    if (!vehicleId) return apiError("Не указано ТС");

    const vehicle = await prisma.vehicle.findFirst({
      where: { id: vehicleId, companyId: session.companyId },
      select: { avatarPath: true },
    });
    if (!vehicle?.avatarPath) return new NextResponse(null, { status: 404 });

    const filePath = path.join(path.resolve(UPLOAD_DIR), vehicle.avatarPath);
    const buffer = await readFile(filePath);
    const ext = path.extname(vehicle.avatarPath).toLowerCase();
    const type =
      ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";

    return new NextResponse(buffer, {
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=3600" },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as import("@prisma/client").UserRole[]);
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const vehicleId = formData.get("vehicleId") as string | null;

    if (!file || !vehicleId) return apiError("Не указан файл или ТС");
    if (file.size > MAX_SIZE) return apiError("Файл слишком большой (макс. 3 МБ)");

    const ext = path.extname(file.name).toLowerCase();
    if (!ALLOWED_IMG_EXTENSIONS.has(ext)) return apiError("Допустимые форматы: JPG, PNG, WEBP");
    const mime = (file.type || "").split(";")[0].trim().toLowerCase();
    if (mime && !ALLOWED_IMG_MIMES.has(mime)) return apiError("Недопустимый MIME-тип файла");

    const vehicle = await prisma.vehicle.findFirst({
      where: { id: vehicleId, companyId: session.companyId },
    });
    if (!vehicle) return apiError("ТС не найдено", 404);

    const storedName = `vehicle-avatars/${vehicleId}-${randomUUID()}${ext}`;
    const uploadPath = path.resolve(UPLOAD_DIR);
    await mkdir(path.join(uploadPath, "vehicle-avatars"), { recursive: true });
    await writeFile(path.join(uploadPath, storedName), Buffer.from(await file.arrayBuffer()));

    const updated = await prisma.vehicle.update({
      where: { id: vehicleId },
      data: { avatarPath: storedName },
    });

    return apiSuccess({ avatarPath: updated.avatarPath });
  } catch (error) {
    return handleApiError(error);
  }
}
