import { NextRequest, NextResponse } from "next/server";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { parsePhotos } from "@/lib/leasing";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function GET(request: NextRequest) {
  try {
    await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    const file = new URL(request.url).searchParams.get("file") || "";
    if (!file.startsWith("leasing/") || file.includes("..")) return apiError("Некорректный файл", 400);
    const filePath = path.join(path.resolve(UPLOAD_DIR), file);
    const buffer = await readFile(filePath);
    const ext = path.extname(file).toLowerCase();
    const type = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    return new NextResponse(buffer, {
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=86400" },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireSession(["admin"] as UserRole[]);
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const offerId = String(formData.get("offerId") || "");
    if (!file) return apiError("Не указан файл");
    if (file.size > MAX_SIZE) return apiError("Файл слишком большой (макс. 5 МБ)");
    const ext = path.extname(file.name).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) return apiError("Допустимые форматы: JPG, PNG, WEBP");
    const mime = (file.type || "").split(";")[0].trim().toLowerCase();
    if (mime && !ALLOWED_MIME.has(mime)) return apiError("Недопустимый MIME-тип файла");

    const storedName = `leasing/${randomUUID()}${ext}`;
    const uploadPath = path.resolve(UPLOAD_DIR);
    await mkdir(path.join(uploadPath, "leasing"), { recursive: true });
    await writeFile(path.join(uploadPath, storedName), Buffer.from(await file.arrayBuffer()));
    const url = `/api/leasing-offers/photos?file=${encodeURIComponent(storedName)}`;

    if (offerId) {
      const offer = await prisma.leasingOffer.findUnique({ where: { id: offerId } });
      if (offer) {
        const photos = [...parsePhotos(offer.photos, offer.imageUrl), url];
        await prisma.leasingOffer.update({
          where: { id: offerId },
          data: { photos, imageUrl: offer.imageUrl || url },
        });
      }
    }

    return apiSuccess({ url, path: storedName });
  } catch (error) {
    return handleApiError(error);
  }
}
