import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertActAccess, loadAct, reportDiscrepancy, requireReconciliationAccess } from "@/lib/reconciliation-service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    await requireReconciliationAccess(session, "manage");
    const { id } = await params;
    const act = await loadAct(id);
    if (!act) return apiError("Акт не найден", 404);
    await assertActAccess(session, act);

    const contentType = request.headers.get("content-type") || "";
    let amount = 0;
    let comment = "";
    let file: { buffer: Buffer; fileName: string; mimeType: string; size: number } | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      amount = Number(form.get("amount") || 0);
      comment = String(form.get("comment") || "");
      const uploaded = form.get("file");
      if (uploaded && typeof uploaded === "object" && "arrayBuffer" in uploaded) {
        const blob = uploaded as File;
        file = {
          buffer: Buffer.from(await blob.arrayBuffer()),
          fileName: blob.name || "document",
          mimeType: blob.type || "application/octet-stream",
          size: blob.size,
        };
      }
    } else {
      const body = await request.json();
      amount = Number(body.amount || 0);
      comment = String(body.comment || "");
    }

    const updated = await reportDiscrepancy({ actId: id, session, amount, comment, file });
    return apiSuccess({ act: updated }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
