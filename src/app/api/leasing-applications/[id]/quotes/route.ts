import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { addLeasingQuote, loadLeasingApplication } from "@/lib/leasing-app-service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["admin"] as UserRole[]);
    const { id } = await params;
    const app = await loadLeasingApplication(id);
    if (!app) return apiError("Заявка не найдена", 404);
    const body = await request.json();
    const partnerName = String(body.partnerName || "").trim();
    if (!partnerName) return apiError("Укажите лизинговую компанию");
    const advancePct = Number(body.advancePct);
    const termMonths = Number(body.termMonths);
    const monthlyPayment = Number(body.monthlyPayment);
    if (!Number.isFinite(advancePct) || advancePct < 5) return apiError("Укажите аванс");
    if (!Number.isFinite(termMonths) || termMonths < 12) return apiError("Укажите срок");
    if (!Number.isFinite(monthlyPayment) || monthlyPayment <= 0) {
      return apiError("Укажите ежемесячный платёж из реального предложения");
    }
    const application = await addLeasingQuote({
      applicationId: id,
      sourceType: body.sourceType === "partner_api" ? "partner_api" : "manual",
      partnerId: body.partnerId || null,
      partnerName,
      externalId: body.externalId || null,
      lastSyncedAt: body.sourceType === "partner_api" ? new Date() : null,
      advancePct,
      termMonths,
      monthlyPayment,
      totalPayments: body.totalPayments != null ? Number(body.totalPayments) : null,
      appreciationPct: body.appreciationPct != null ? Number(body.appreciationPct) : null,
      buyoutPayment: body.buyoutPayment != null ? Number(body.buyoutPayment) : null,
      insuranceAnnual: body.insuranceAnnual != null ? Number(body.insuranceAnnual) : null,
      commissions: body.commissions != null ? Number(body.commissions) : null,
      guarantors: body.guarantors?.trim() || null,
      approvalDays: body.approvalDays != null ? Number(body.approvalDays) : null,
      extraConditions: body.extraConditions?.trim() || null,
      validUntil: body.validUntil ? new Date(body.validUntil) : null,
    });
    return apiSuccess({ application }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
