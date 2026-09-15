import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin"]);
    const { id } = await params;
    const app = await prisma.financingApplication.findUnique({ where: { id } });
    if (!app) return apiError("Заявка не найдена", 404);
    const repayments = await prisma.financingRepayment.findMany({
      where: { applicationId: id },
      orderBy: { occurredAt: "desc" },
      include: { actor: { select: { fullName: true } } },
    });
    return apiSuccess({ repayments, applicationId: id, companyId: app.companyId });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin"]);
    const { id } = await params;
    const body = await request.json();
    const app = await prisma.financingApplication.findUnique({ where: { id } });
    if (!app) return apiError("Заявка не найдена", 404);
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) return apiError("Укажите сумму погашения", 400);
    const sourceType = String(body.sourceType || "manual");
    if (!["trip_payout", "settlement", "trip_money", "manual"].includes(sourceType)) {
      return apiError("Недопустимый источник погашения", 400);
    }
    const row = await prisma.financingRepayment.create({
      data: {
        applicationId: id,
        companyId: app.companyId,
        amount,
        sourceType,
        sourceId: body.sourceId ? String(body.sourceId) : null,
        tripId: body.tripId ? String(body.tripId) : null,
        actorUserId: session.id,
        note: body.note ? String(body.note).slice(0, 500) : null,
        occurredAt: body.occurredAt ? new Date(body.occurredAt) : new Date(),
      },
    });
    await prisma.settlementAdjustment.create({
      data: {
        companyId: app.companyId,
        tripId: row.tripId,
        kind: "financing_offset",
        category: "other",
        amount: -Math.abs(amount),
        basis: `Погашение финансирования ${amount.toLocaleString("ru-RU")} ₽`,
        comment: row.note,
        sourceModule: "financing",
        sourceId: app.id,
        sourceHref: `/admin/financing-applications`,
        createdByUserId: session.id,
      },
    });
    const { recordAutomation, AUTOMATION_KINDS } = await import("@/lib/automations");
    await recordAutomation({
      kind: AUTOMATION_KINDS.financing_to_settlements,
      sourceType: "financing_application",
      sourceId: app.id,
      targetType: "financing_repayment",
      targetId: row.id,
      summary: `Погашение финансирования прослеживаемо в расчётах`,
    });
    return apiSuccess({ repayment: row }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
