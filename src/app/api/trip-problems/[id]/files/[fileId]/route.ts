import { NextRequest } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { assertCanAccessTripProblem } from "@/lib/trip-problem-service";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  try {
    const session = await requireSession(["admin", "dispatcher", "carrier_owner", "driver_light"]);
    const { id, fileId } = await params;
    const file = await prisma.tripProblemFile.findFirst({
      where: { id: fileId, problemId: id },
      include: { problem: { include: { trip: { select: { carrierCompanyId: true, assignedDriverId: true } } } } },
    });
    if (!file) return apiError("Файл не найден", 404);
    await assertCanAccessTripProblem(session, file.problem.trip);
    const abs = path.resolve(UPLOAD_DIR, file.filePath);
    const buf = await readFile(abs);
    return new Response(buf, {
      headers: {
        "Content-Type": file.mimeType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${encodeURIComponent(file.fileName)}"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
