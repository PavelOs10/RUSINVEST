import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { PROSPECT_FUNNEL_STAGES, prospectAssessment } from "@/lib/prospect-customers";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireSession(["admin"]);
    const { id } = await params;
    const row = await prisma.prospectCustomer.findUnique({
      where: { id },
      include: {
        owner: { select: { id: true, fullName: true, email: true } },
        linkedCompany: { select: { id: true, companyName: true, status: true } },
        signals: { orderBy: { createdAt: "desc" }, take: 20 },
      },
    });
    if (!row) return apiError("Карточка не найдена", 404);
    return apiSuccess({
      prospect: { ...row, assessment: prospectAssessment(row) },
      funnelStages: PROSPECT_FUNNEL_STAGES,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin"]);
    const { id } = await params;
    const body = await request.json();
    const existing = await prisma.prospectCustomer.findUnique({ where: { id } });
    if (!existing) return apiError("Карточка не найдена", 404);

    const data: Record<string, unknown> = {};
    if (body.funnelStage && PROSPECT_FUNNEL_STAGES.some((s) => s.value === body.funnelStage)) {
      data.funnelStage = body.funnelStage;
    }
    if (body.notes !== undefined) data.notes = String(body.notes || "").trim() || null;
    if (body.ownerUserId !== undefined) data.ownerUserId = body.ownerUserId || null;
    if (body.city !== undefined) data.city = String(body.city || "").trim() || null;

    const updated = await prisma.prospectCustomer.update({ where: { id }, data });
    if (body.signalSummary) {
      await prisma.prospectSignal.create({
        data: {
          prospectId: id,
          kind: "manual",
          summary: String(body.signalSummary).slice(0, 400),
          factCount: 0,
        },
      });
    }
    void session;
    return apiSuccess({ prospect: { ...updated, assessment: prospectAssessment(updated) } });
  } catch (error) {
    return handleApiError(error);
  }
}
