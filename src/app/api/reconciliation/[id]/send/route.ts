import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { formatDate } from "@/lib/utils";
import { sendReconciliationActEmail } from "@/lib/mailer";
import { buildReconciliationPdf } from "@/lib/reconciliation-pdf";
import { assertActAccess, loadAct, markSent, requireReconciliationAccess, serializeAct } from "@/lib/reconciliation-service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    await requireReconciliationAccess(session, "manage");
    const { id } = await params;
    const act = await loadAct(id);
    if (!act) return apiError("Акт не найден", 404);
    await assertActAccess(session, act);
    const body = await request.json().catch(() => ({}));
    const channel = String(body.channel || "email").trim() || "email";
    const recipient = String(body.recipient || act.company.email || session.email || "").trim();
    if (channel === "email" && (!recipient || !recipient.includes("@"))) return apiError("Укажите e-mail получателя");
    const dto = serializeAct(act);
    if (channel === "email") {
      const pdf = await buildReconciliationPdf(dto);
      await sendReconciliationActEmail({
        to: recipient,
        actNumber: act.number || id.slice(0, 8),
        periodLabel: `${formatDate(act.periodFrom)} — ${formatDate(act.periodTo)}`,
        companyName: act.company.companyName,
        link: `${(process.env.NEXT_PUBLIC_APP_URL || "https://rusinvestcargo.ru").replace(/\/$/, "")}/carrier/documents?type=reconciliation`,
        pdf,
      });
    }
    const updated = await markSent(id, session, recipient || session.fullName, channel);
    return apiSuccess({ act: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
