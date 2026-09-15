import { NextRequest } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { PROBLEM_WRITE_ROLES, getFleetProblem } from "@/lib/fleet-problem-service";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const MAX_SIZE = 25 * 1024 * 1024;

function fileKind(mime: string, name: string) {
  if (mime.startsWith("image/")) return "photo";
  if (mime.startsWith("video/")) return "video";
  const ext = path.extname(name).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic"].includes(ext)) return "photo";
  if ([".mp4", ".mov", ".webm"].includes(ext)) return "video";
  return "document";
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...PROBLEM_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.fleetProblem.findFirst({ where: { id, companyId: session.companyId } });
    if (!existing) return apiError("Проблема не найдена", 404);

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) return apiError("Выберите файл");
    if (file.size > MAX_SIZE) return apiError("Файл слишком большой (макс. 25 МБ)");

    const ext = path.extname(file.name).toLowerCase() || ".bin";
    const stored = `fleet-problems/${id}/${randomUUID()}${ext}`;
    const root = path.resolve(UPLOAD_DIR);
    await mkdir(path.join(root, "fleet-problems", id), { recursive: true });
    await writeFile(path.join(root, stored), Buffer.from(await file.arrayBuffer()));

    const kind = fileKind(file.type || "", file.name);
    await prisma.fleetProblemFile.create({
      data: {
        problemId: id,
        fileName: file.name,
        filePath: stored,
        mimeType: file.type || null,
        sizeBytes: file.size,
        kind,
        authorUserId: session.id,
        authorName: session.fullName,
      },
    });
    await prisma.fleetProblemEvent.create({
      data: {
        problemId: id,
        actorUserId: session.id,
        actorName: session.fullName,
        action: "file_added",
        message: `Добавлен файл: ${file.name}`,
      },
    });

    const problem = await getFleetProblem(session.companyId, id);
    return apiSuccess({ problem });
  } catch (error) {
    return handleApiError(error);
  }
}
