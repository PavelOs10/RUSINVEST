import { NextRequest } from "next/server";
import { Prisma, type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import { PORT_PASS_PAYMENT_STATUSES, PORT_PASS_READ_ROLES, PORT_PASS_STATUSES } from "@/lib/port-pass-options";
import {
  PASS_INCLUDE,
  assertPassAccess,
  authorRoleLabel,
  canManageCompanyPasses,
  checkRequiredDocs,
  notifyPassStakeholders,
  payPassFromNominal,
  refundPassPayment,
  serializePass,
} from "@/lib/port-pass-service";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...PORT_PASS_READ_ROLES] as UserRole[]);
    const { id } = await params;
    const pass = await prisma.portPass.findFirst({
      where: session.role === "admin" ? { id } : { id, companyId: session.companyId },
      include: PASS_INCLUDE,
    });
    if (!pass) return apiError("Пропуск не найден", 404);
    await assertPassAccess(session, pass);
    const docs = await checkRequiredDocs({
      passType: pass.passType,
      objectType: pass.objectType,
      driverId: pass.driverId,
      vehicleId: pass.vehicleId,
      trailerId: pass.trailerId,
      extraFiles: Array.isArray(pass.filesJson) ? (pass.filesJson as never) : [],
    });
    return apiSuccess({ pass: serializePass(pass, { docs }) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "driver_light"] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const existing = await prisma.portPass.findFirst({
      where: session.role === "admin" ? { id } : { id, companyId: session.companyId },
      include: PASS_INCLUDE,
    });
    if (!existing) return apiError("Пропуск не найден", 404);
    await assertPassAccess(session, existing);

    const isAdmin = session.role === "admin";
    const manager = canManageCompanyPasses(session);
    const data: Prisma.PortPassUpdateInput = {};
    let statusEvent: string | null = null;

    if (body.status !== undefined) {
      if (!PORT_PASS_STATUSES.some((s) => s.value === body.status)) return apiError("Неизвестный статус");
      const next = String(body.status);
      if (next === "cancelled") {
        const reason = String(body.cancelReason || "").trim();
        if (!reason) return apiError("Укажите причину аннулирования");
        if (!manager && session.role !== "driver_light") return apiError("Нет прав", 403);
        data.cancelReason = reason;
        const scenario = (body.refundScenario || "none") as "none" | "partial" | "full";
        data.refundScenario = scenario;
        const refund = await refundPassPayment({ session, pass: existing, scenario, refundAmount: body.refundAmount });
        data.paymentStatus = refund.paymentStatus;
        if (refund.amountPaid != null) data.amountPaid = new Prisma.Decimal(refund.amountPaid);
        statusEvent = `Аннулировано: ${reason}${refund.refunded ? ` · возврат ${refund.refunded.toLocaleString("ru-RU")} ₽` : ""}`;
      } else if (next === "rejected") {
        if (!isAdmin) return apiError("Отклонить заявку может менеджер РУСИНВЕСТ", 403);
        const reason = String(body.rejectReason || "").trim();
        if (!reason) return apiError("Укажите причину отклонения");
        data.rejectReason = reason;
        statusEvent = `Отклонено: ${reason}`;
      } else {
        if (!isAdmin && next !== "draft" && next !== "in_progress") return apiError("Смену статуса выполняет менеджер", 403);
        const labels: Record<string, string> = {
          draft: "Черновик",
          in_progress: "Передано в оформление",
          needs_docs: "Запрошены документы",
          done: "Пропуск готов",
        };
        statusEvent = labels[next] || next;
        if (next === "done") data.issuedAt = body.issuedAt ? new Date(body.issuedAt) : new Date();
      }
      data.status = next;
    }

    if (body.paymentStatus !== undefined) {
      if (!isAdmin) return apiError("Статус оплаты меняется автоматически или менеджером", 403);
      if (!PORT_PASS_PAYMENT_STATUSES.some((s) => s.value === body.paymentStatus)) return apiError("Неизвестный статус оплаты");
      data.paymentStatus = body.paymentStatus;
    }
    if (body.validFrom !== undefined) data.validFrom = new Date(body.validFrom);
    if (body.validTo !== undefined) data.validTo = new Date(body.validTo);
    if (body.amount !== undefined && (isAdmin || manager)) {
      data.amount = body.amount === "" || body.amount == null ? null : new Prisma.Decimal(Number(body.amount));
    }
    if (body.passFileJson !== undefined && isAdmin) data.passFileJson = body.passFileJson;
    if (body.tripId !== undefined && manager) data.trip = body.tripId ? { connect: { id: body.tripId } } : { disconnect: true };

    if (body.comment !== undefined && String(body.comment).trim()) {
      await prisma.portPassComment.create({
        data: {
          passId: id,
          authorName: session.fullName || session.email || "Пользователь",
          authorRole: authorRoleLabel(session.role),
          text: String(body.comment).trim(),
          fileJson: body.commentFile || null,
        },
      });
    }

    if (body.payment && (isAdmin || manager)) {
      const payAmt = new Prisma.Decimal(Number(body.payment.amount));
      await prisma.portPassPayment.create({
        data: {
          passId: id,
          amount: payAmt,
          method: body.payment.method || "external",
          operationRef: body.payment.operationRef || null,
          note: body.payment.note || null,
        },
      });
      const payments = await prisma.portPassPayment.findMany({ where: { passId: id } });
      const totalPaid = payments.reduce((sum, p) => sum + decimalToNumber(p.amount) - decimalToNumber(p.refundAmount || 0), 0);
      data.amountPaid = new Prisma.Decimal(totalPaid);
      const passAmount = existing.amount ? decimalToNumber(existing.amount) : 0;
      if (totalPaid >= passAmount && passAmount > 0) data.paymentStatus = "paid";
      else if (totalPaid > 0) data.paymentStatus = "partial";
    }

    if (body.payFromAccount) {
      const paid = await payPassFromNominal({ session, passId: id, amount: body.payAmount != null ? Number(body.payAmount) : undefined });
      return apiSuccess({ pass: serializePass(paid.pass) });
    }

    const pass = await prisma.portPass.update({
      where: { id },
      data: {
        ...data,
        ...(statusEvent
          ? {
              statusLog: {
                create: {
                  status: String(body.status || existing.status),
                  event: statusEvent,
                  createdBy: session.fullName || session.email,
                },
              },
            }
          : {}),
      },
      include: PASS_INCLUDE,
    });

    if (body.status === "done") {
      await notifyPassStakeholders({
        companyId: pass.companyId,
        passId: pass.id,
        passNumber: pass.passNumber,
        driverId: pass.driverId,
        type: "port_pass_ready",
        title: `Пропуск ${pass.passNumber} готов`,
        body: "Можно скачать готовый пропуск в разделе «Пропуска».",
      });
    }
    if (body.status === "needs_docs") {
      await notifyPassStakeholders({
        companyId: pass.companyId,
        passId: pass.id,
        passNumber: pass.passNumber,
        driverId: pass.driverId,
        type: "port_pass_docs",
        title: `По заявке ${pass.passNumber} нужны данные / документы`,
        body: body.comment ? String(body.comment) : "Загрузите недостающие документы в карточке пропуска.",
      });
    }

    const docs = await checkRequiredDocs({
      passType: pass.passType,
      objectType: pass.objectType,
      driverId: pass.driverId,
      vehicleId: pass.vehicleId,
      trailerId: pass.trailerId,
      extraFiles: Array.isArray(pass.filesJson) ? (pass.filesJson as never) : [],
    });
    return apiSuccess({ pass: serializePass(pass, { docs }) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.portPass.findFirst({
      where: session.role === "admin" ? { id } : { id, companyId: session.companyId },
    });
    if (!existing) return apiError("Пропуск не найден", 404);
    if (existing.status !== "draft") return apiError("Удалить можно только черновик");
    await prisma.portPass.delete({ where: { id } });
    return apiSuccess({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
