import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import type { FinancingPartner } from "@prisma/client";
import { convertImageToWebp, isAllowedImageUpload } from "@/lib/image-webp";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const MAX_SIZE = 6 * 1024 * 1024;

export type UploadedImage = {
  name: string;
  type: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
};

/** FormData file from Next.js is a Blob-like object; `instanceof File` can fail across realms. */
export function getUploadedFile(form: FormData, key: string): UploadedImage | null {
  const value = form.get(key);
  if (!value || typeof value === "string") return null;
  const file = value as File;
  if (typeof file.size !== "number" || file.size <= 0) return null;
  if (typeof file.arrayBuffer !== "function") return null;
  return {
    name: file.name || "logo.png",
    type: file.type || "",
    size: file.size,
    arrayBuffer: () => file.arrayBuffer(),
  };
}

export function serializeFinancingPartner(p: FinancingPartner) {
  const updatedAt = p.updatedAt instanceof Date ? p.updatedAt : new Date(p.updatedAt);
  const cacheBust = Number.isFinite(updatedAt.getTime()) ? updatedAt.getTime() : Date.now();
  return {
    id: p.id,
    name: p.name,
    isActive: p.isActive,
    sortOrder: p.sortOrder,
    hasLogo: Boolean(p.logoPath),
    logoUrl: p.logoPath ? `/api/financing-partners/${p.id}/logo?v=${cacheBust}` : null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export async function savePartnerLogo(partnerId: string, file: UploadedImage) {
  if (file.size > MAX_SIZE) throw new Error("Файл слишком большой (макс. 6 МБ)");
  if (!isAllowedImageUpload(file.name, file.type)) {
    throw new Error("Допустимые форматы логотипа: JPG, PNG, WEBP, GIF");
  }
  const webp = await convertImageToWebp(Buffer.from(await file.arrayBuffer()), {
    maxWidth: 640,
    quality: 80,
  });
  const storedName = `financing-partners/${partnerId}-${randomUUID()}.webp`;
  const uploadPath = path.resolve(UPLOAD_DIR);
  await mkdir(path.join(uploadPath, "financing-partners"), { recursive: true });
  await writeFile(path.join(uploadPath, storedName), webp);
  return storedName;
}

export async function deletePartnerLogoFile(logoPath: string | null | undefined) {
  if (!logoPath) return;
  const uploadRoot = path.resolve(UPLOAD_DIR);
  const candidate = path.normalize(path.join(uploadRoot, logoPath));
  if (!candidate.startsWith(uploadRoot + path.sep) && candidate !== uploadRoot) return;
  try {
    await unlink(candidate);
  } catch {
    /* already gone */
  }
}
