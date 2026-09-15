import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import {
  CALLBACK_ALLOWED_EXTENSIONS,
  CALLBACK_MAX_FILE_SIZE,
  CALLBACK_MAX_FILES,
} from "@/lib/callback-constants";

export {
  CALLBACK_MAX_FILE_SIZE,
  CALLBACK_MAX_FILES,
  CALLBACK_STATUS_LABELS,
} from "@/lib/callback-constants";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

const ALLOWED_EXTENSIONS = new Set<string>(CALLBACK_ALLOWED_EXTENSIONS);

const ALLOWED_MIMES = new Set([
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
  "text/plain",
  "application/zip",
]);

export function validateCallbackFile(file: File): string | null {
  if (file.size > CALLBACK_MAX_FILE_SIZE) return `Файл «${file.name}» слишком большой (макс. 10 МБ)`;
  const ext = path.extname(file.name).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return `Недопустимый тип файла «${file.name}»`;
  }
  const mime = (file.type || "").split(";")[0].trim().toLowerCase();
  if (mime && !ALLOWED_MIMES.has(mime)) {
    return `Недопустимый MIME-тип файла «${file.name}»`;
  }
  return null;
}

export async function storeCallbackFiles(
  files: File[],
  opts: {
    requestId: string;
    messageId?: string | null;
    uploadedByUserId?: string | null;
  }
) {
  if (!files.length) return [];

  const uploadRoot = path.resolve(UPLOAD_DIR, "callbacks");
  await mkdir(uploadRoot, { recursive: true });

  const created = [];
  for (const file of files) {
    const error = validateCallbackFile(file);
    if (error) throw new Error(error);

    const ext = path.extname(file.name).toLowerCase() || "";
    const storedName = `${opts.requestId}/${randomUUID()}${ext}`;
    const absDir = path.join(uploadRoot, opts.requestId);
    await mkdir(absDir, { recursive: true });
    const absPath = path.join(uploadRoot, storedName);
    await writeFile(absPath, Buffer.from(await file.arrayBuffer()));

    const row = await prisma.callbackAttachment.create({
      data: {
        requestId: opts.requestId,
        messageId: opts.messageId || null,
        fileName: file.name,
        filePath: `callbacks/${storedName}`,
        fileSize: file.size,
        mimeType: file.type || "application/octet-stream",
        uploadedByUserId: opts.uploadedByUserId || null,
      },
    });
    created.push(row);
  }
  return created;
}

export function collectFilesFromFormData(formData: FormData, fieldName = "files"): File[] {
  const files: File[] = [];
  for (const value of formData.getAll(fieldName)) {
    if (value instanceof File && value.size > 0 && value.name) files.push(value);
  }
  const single = formData.get("file");
  if (single instanceof File && single.size > 0 && single.name) files.push(single);
  return files.slice(0, CALLBACK_MAX_FILES);
}

export const callbackRequestInclude = {
  company: { select: { id: true, companyName: true } },
  user: { select: { id: true, fullName: true, email: true } },
  assignedTo: { select: { id: true, fullName: true } },
  messages: {
    orderBy: { createdAt: "asc" as const },
    include: {
      attachments: true,
      authorUser: { select: { id: true, fullName: true, role: true } },
      replyTo: {
        select: {
          id: true,
          body: true,
          authorName: true,
          authorRole: true,
        },
      },
    },
  },
  attachments: {
    where: { messageId: null },
    orderBy: { createdAt: "asc" as const },
  },
  _count: { select: { messages: true, attachments: true } },
};
