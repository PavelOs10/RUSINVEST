import path from "path";
import { createHash } from "crypto";

export const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024;

export const ALLOWED_DOC_EXTENSIONS = new Set([
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".csv",
  ".zip",
]);

export const ALLOWED_DOC_MIMES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "application/zip",
  "application/x-zip-compressed",
]);

function startsWith(buffer: Buffer, bytes: number[]) {
  if (buffer.length < bytes.length) return false;
  return bytes.every((b, i) => buffer[i] === b);
}

export function validateDocumentBuffer(input: {
  originalName: string;
  mimeType?: string | null;
  size: number;
  buffer: Buffer;
}) {
  if (!input.size || input.buffer.length === 0) {
    return "Файл пустой — загрузите читаемую копию";
  }
  if (input.size > MAX_DOCUMENT_SIZE || input.buffer.length > MAX_DOCUMENT_SIZE) {
    return "Файл слишком большой (макс. 10 МБ)";
  }

  const ext = path.extname(input.originalName || "").toLowerCase();
  if (!ALLOWED_DOC_EXTENSIONS.has(ext)) {
    return "Недопустимый формат. Допустимы PDF, JPG, PNG, WEBP, DOC, XLS, ZIP";
  }

  const mime = (input.mimeType || "").split(";")[0].trim().toLowerCase();
  if (mime && !ALLOWED_DOC_MIMES.has(mime) && mime !== "application/octet-stream") {
    return "Недопустимый MIME-тип файла";
  }

  if (ext === ".pdf" || mime === "application/pdf") {
    const head = input.buffer.subarray(0, 5).toString("latin1");
    if (!head.startsWith("%PDF")) return "Файл не открывается как PDF — загрузите корректный документ";
  }
  if (ext === ".png" || mime === "image/png") {
    if (!startsWith(input.buffer, [0x89, 0x50, 0x4e, 0x47])) return "Файл PNG повреждён или пустой";
  }
  if (ext === ".jpg" || ext === ".jpeg" || mime === "image/jpeg") {
    if (!startsWith(input.buffer, [0xff, 0xd8, 0xff])) return "Файл JPEG повреждён или пустой";
  }
  if (ext === ".webp" || mime === "image/webp") {
    const riff = input.buffer.subarray(0, 4).toString("latin1");
    const webp = input.buffer.subarray(8, 12).toString("latin1");
    if (riff !== "RIFF" || webp !== "WEBP") return "Файл WEBP повреждён или пустой";
  }
  if (ext === ".gif" || mime === "image/gif") {
    const head = input.buffer.subarray(0, 3).toString("latin1");
    if (head !== "GIF") return "Файл GIF повреждён или пустой";
  }

  return null;
}

export function documentFileHash(buffer: Buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export function payloadFileHash(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const hash = (payload as { fileHash?: unknown }).fileHash;
  return typeof hash === "string" && hash.length ? hash : null;
}

export function contentDisposition(fileName: string, inline: boolean) {
  const safe = (fileName || "document").replace(/["\\\r\n]/g, "_");
  const ascii = safe.replace(/[^\x20-\x7E]/g, "_").replace(/_+/g, "_") || "document";
  const encoded = encodeURIComponent(safe);
  const kind = inline ? "inline" : "attachment";
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
