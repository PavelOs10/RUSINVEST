import { mkdir, readFile, stat, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

const ALLOWED_EXT = new Set([
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".zip",
]);

export const LEASING_APP_MAX_FILE = 12 * 1024 * 1024;

export type StoredLeasingFile = {
  filePath: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
};

export function leasingAppFileAllowed(fileName: string) {
  return ALLOWED_EXT.has(path.extname(fileName).toLowerCase());
}

export async function saveLeasingAppFile(file: File, folder = "leasing-apps"): Promise<StoredLeasingFile> {
  if (file.size > LEASING_APP_MAX_FILE) {
    throw new Error("Файл слишком большой (макс. 12 МБ)");
  }
  const ext = path.extname(file.name).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) {
    throw new Error("Недопустимый тип файла");
  }
  const dir = path.resolve(UPLOAD_DIR, folder);
  await mkdir(dir, { recursive: true });
  const stored = `${randomUUID()}${ext}`;
  const buf = Buffer.from(await file.arrayBuffer());
  await writeFile(path.join(dir, stored), buf);
  return {
    filePath: `${folder}/${stored}`,
    fileName: file.name,
    fileSize: buf.length,
    mimeType: file.type || "application/octet-stream",
  };
}

export function resolveLeasingAppFile(storedPath: string) {
  const uploadRoot = path.resolve(UPLOAD_DIR);
  const candidate = path.normalize(path.join(uploadRoot, storedPath));
  if (!candidate.startsWith(uploadRoot + path.sep) && candidate !== uploadRoot) {
    throw new Error("Недопустимый путь к файлу");
  }
  return candidate;
}

export async function readLeasingAppFile(storedPath: string) {
  const filePath = resolveLeasingAppFile(storedPath);
  const info = await stat(filePath);
  if (!info.isFile()) throw new Error("Файл не найден");
  const buffer = await readFile(filePath);
  return { buffer, filePath };
}
