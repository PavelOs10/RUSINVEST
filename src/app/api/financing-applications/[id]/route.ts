import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  FINANCING_STAGE_LABELS,
  financingKindPath,
  financingStageLabel,
} from "@/lib/financing-status";
import { readBusinessPayload } from "@/lib/business-financing";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const where = session.role === "admin"
      ? { id }
      : { id, companyId: session.companyId };
    const existing = await prisma.financingApplication.findFirst({ where });
    if (!existing) return apiError("Заявка не найдена", 404);
    const data: Record<string, unknown> = {};
    if (body.status !== undefined) data.status = body.status;
    if (body.notes !== undefined) data.notes = body.notes?.trim() || null;
    if (body.adminComment !== undefined) data.adminComment = body.adminComment?.trim() || null;
    if (body.approvedAmount !== undefined && session.role === "admin") {
      const amount = body.approvedAmount === null || body.approvedAmount === "" ? null : Number(body.approvedAmount);
      if (amount != null && (!Number.isFinite(amount) || amount <= 0)) {
        return apiError("Сумма одобрения должна быть больше нуля", 400);
      }
      data.approvedAmount = amount;
      if (amount != null) {
        data.approvedAt = new Date();
        data.decidedByUserId = session.id;
      }
    }

    // Дополнительный этап (Передана партнёру, Договор подписан и т.п.) живёт в payloadJson,
    // чтобы не расширять enum-комментарий status в схеме.
    const stage =
      typeof body.stage === "string" && FINANCING_STAGE_LABELS[body.stage] ? body.stage : null;
    const payload = readBusinessPayload(existing.payloadJson);
    if (payload && (stage || body.status !== undefined || body.adminComment !== undefined)) {
      const history = Array.isArray(payload.history) ? [...payload.history] : [];
      const nextStatus = body.status !== undefined ? String(body.status) : existing.status;
      history.push({
        at: new Date().toISOString(),
        label: financingStageLabel(nextStatus, stage ?? payload.stage ?? null),
        comment: body.adminComment?.trim() || null,
      });
      data.payloadJson = { ...payload, stage: stage ?? payload.stage ?? null, history };
    }

    const application = await prisma.financingApplication.update({
      where: { id },
      data,
      include: { leasingOffer: true },
    });

    if (existing.kind === "working_capital" || existing.kind === "credit_line") {
      const { syncNominalAccountFromModules } = await import("@/lib/nominal-account");
      await syncNominalAccountFromModules(existing.companyId);
    }

    const payloadAfter = application.payloadJson as { stage?: string } | null;
    const inSettlements =
      application.status === "completed" ||
      payloadAfter?.stage === "funds_disbursed" ||
      payloadAfter?.stage === "contract_signed";
    if (inSettlements) {
      const { recordAutomation, AUTOMATION_KINDS } = await import("@/lib/automations");
      await recordAutomation({
        kind: AUTOMATION_KINDS.financing_to_settlements,
        sourceType: "financing_application",
        sourceId: application.id,
        targetType: "company",
        targetId: existing.companyId,
        summary: `Финансирование отражено в расчётах перевозчика`,
        meta: { status: application.status, stage: payloadAfter?.stage || null },
      });
    }

    // Notify carrier when admin responds
    if (session.role === "admin" && (body.status !== undefined || body.adminComment !== undefined || stage)) {
      await prisma.notification.create({
        data: {
          companyId: existing.companyId,
          type: "financing_response",
          title: `Заявка на финансирование: ${financingStageLabel(application.status, stage)}`,
          body: body.adminComment?.trim() || undefined,
          link: financingKindPath(existing.kind),
          isRead: false,
        },
      });
    }

    return apiSuccess({ application });
  } catch (error) {
    return handleApiError(error);
  }
}
