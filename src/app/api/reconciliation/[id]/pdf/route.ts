import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { assertActAccess, loadAct, requireReconciliationAccess, serializeAct } from "@/lib/reconciliation-service";
import { buildReconciliationPdf } from "@/lib/reconciliation-pdf";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher", "shipper"] as UserRole[]);
    await requireReconciliationAccess(session, "view");
    const { id } = await params;
    const act = await loadAct(id);
    if (!act) return apiError("Акт не найден", 404);
    await assertActAccess(session, act);
    const pdf = await buildReconciliationPdf(serializeAct(act));
    const inline = request.nextUrl.searchParams.get("inline") === "1";
    const filename = `${act.number || "act"}.pdf`;
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${filename}"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
