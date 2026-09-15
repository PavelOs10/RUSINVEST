import { NextRequest } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { addTripProblemFile } from "@/lib/trip-problem-service";
import { collectFilesFromFormData, validateCallbackFile } from "@/lib/callback-support";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["admin", "dispatcher", "carrier_owner", "driver_light"]);
    const { id } = await params;
    const form = await request.formData();
    const files = collectFilesFromFormData(form);
    if (!files.length) return apiError("Прикрепите файл", 400);
    const created = [];
    const root = path.resolve(UPLOAD_DIR, "trip-problems", id);
    await mkdir(root, { recursive: true });
    for (const file of files) {
      const invalid = validateCallbackFile(file);
      if (invalid) return apiError(invalid, 400);
      const ext = path.extname(file.name).toLowerCase() || "";
      const stored = `${randomUUID()}${ext}`;
      await writeFile(path.join(root, stored), Buffer.from(await file.arrayBuffer()));
      created.push(
        await addTripProblemFile(id, session, {
          fileName: file.name,
          filePath: `trip-problems/${id}/${stored}`,
          fileSize: file.size,
          mimeType: file.type || "application/octet-stream",
        })
      );
    }
    return apiSuccess({ files: created }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
