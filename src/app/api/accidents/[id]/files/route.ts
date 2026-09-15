import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { ACCIDENT_WRITE_ROLES, saveAccidentFile } from "@/lib/accident-service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...ACCIDENT_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) return apiError("Выберите файл");
    const category = String(formData.get("category") || "other");
    const kind = formData.get("kind") ? String(formData.get("kind")) : undefined;
    const accident = await saveAccidentFile(
      session,
      id,
      { name: file.name, type: file.type, size: file.size, buffer: Buffer.from(await file.arrayBuffer()) },
      category,
      kind
    );
    return apiSuccess({ accident });
  } catch (error) {
    return handleApiError(error);
  }
}
