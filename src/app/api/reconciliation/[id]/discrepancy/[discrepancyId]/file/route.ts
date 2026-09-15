import { NextRequest } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { assertActAccess, loadAct, requireReconciliationAccess } from "@/lib/reconciliation-service";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function GET(
  _: NextRequest,
  { params }: { params: Promise<{ id: string; discrepancyId: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    await requireReconciliationAccess(session, "view");
    const { id, discrepancyId } = await params;
    const act = await loadAct(id);
    if (!act) return apiError("Акт не найден", 404);
    await assertActAccess(session, act);
    const disc = await prisma.reconciliationDiscrepancy.findFirst({
      where: { id: discrepancyId, actId: id },
    });
    if (!disc?.filePath) return apiError("Файл не найден", 404);
    const bytes = await readFile(path.join(UPLOAD_DIR, disc.filePath));
    return new Response(bytes, {
      headers: {
        "Content-Type": disc.mimeType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(disc.fileName || "document")}"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
