import { NextRequest } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber, rublesToKopecks } from "@/lib/utils";
import { calcPaymentDueDate } from "@/lib/order-options";
import { recomputeFinancePaymentStatus } from "@/lib/services";
import { onTripPaymentStatusChanged } from "@/lib/credit-limit-service";
import { buildServiceDescription, formatContainerNumber } from "@/lib/service-description";
import { extractVatAmount, paymentFormVatRate } from "@/lib/carrier-own-order-options";
import { Prisma, UserRole, InvoiceStatus } from "@prisma/client";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

// П.3 ТЗ: отмечать оплату и вносить платежи могут только менеджер (диспетчер),
// админ и владелец перевозчика — не заказчик/морская линия (они только смотрят).
const PAYMENT_MANAGER_ROLES: UserRole[] = ["admin", "dispatcher", "carrier_owner"];

async function userCanManageFinance(userId: string, role: UserRole) {
  if (role === "admin") return true;
  if (!PAYMENT_MANAGER_ROLES.includes(role)) return false;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { canManageFinance: true } });
  if (role === "dispatcher") return user?.canManageFinance === true;
  return user?.canManageFinance !== false;
}

async function logPaymentChange(
  tripId: string,
  actorId: string,
  action: string,
  paymentId?: string | null,
  payload?: unknown
) {
  await prisma.paymentChange.create({
    data: {
      tripId,
      paymentId: paymentId || null,
      actorId,
      action,
      payload: payload == null ? null : JSON.stringify(payload),
    },
  });
}

async function savePaymentFile(file: File) {
  const dir = path.resolve(UPLOAD_DIR);
  await mkdir(dir, { recursive: true });
  const ext = path.extname(file.name).toLowerCase() || ".bin";
  const stored = `${randomUUID()}${ext}`;
  await writeFile(path.join(dir, stored), Buffer.from(await file.arrayBuffer()));
  return { filePath: stored, fileName: file.name, fileSize: file.size, mimeType: file.type || "application/octet-stream" };
}

async function readFinanceBody(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const body: Record<string, unknown> = {};
    for (const [key, value] of form.entries()) {
      if (key === "file" && value instanceof File && value.size > 0) body.file = value;
      else if (typeof value === "string") body[key] = value;
    }
    return body;
  }
  return request.json();
}

const tripInclude = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      orderSource: true,
      pickupCity: true,
      dropoffCity: true,
      portCode: true,
      customsRegime: true,
      customsAddress: true,
      orderDirection: true,
      readyDate: true,
      paymentTerms: true,
    },
  },
  assignedDriver: { select: { fullName: true } },
  assignedVehicle: {
    select: {
      displayName: true,
      truckNumber: true,
      makeModel: true,
      assignedTrailer: { select: { truckNumber: true, trailerNumber: true, displayName: true } },
    },
  },
};

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    if (session.role === "shipper") {
      const { hasShipperPermission } = await import("@/lib/shipper-access");
      if (!hasShipperPermission(session, "finance.view")) {
        return apiError("Недостаточно прав для просмотра счетов", 403);
      }
    }
    const tripId = request.nextUrl.searchParams.get("tripId");

    if (tripId) {
      const trip = await prisma.trip.findUnique({
        where: { id: tripId },
        include: {
          order: {
            select: {
              orderSource: true,
              shipperCompanyId: true,
              createdByUserId: true,
              externalCustomerName: true,
              paymentForm: true,
              pickupCity: true,
              dropoffCity: true,
              portCode: true,
              customsRegime: true,
              customsAddress: true,
              orderDirection: true,
              containerNumbers: true,
            },
          },
          assignedDriver: { select: { fullName: true } },
          assignedVehicle: {
            select: {
              makeModel: true,
              displayName: true,
              truckNumber: true,
              assignedTrailer: { select: { truckNumber: true, trailerNumber: true } },
            },
          },
          invoices: { orderBy: { createdAt: "desc" } },
          financeRecord: {
            include: {
              payments: {
                orderBy: { paidAt: "desc" },
                include: {
                  createdBy: { select: { fullName: true } },
                  changes: {
                    orderBy: { createdAt: "desc" },
                    include: { actor: { select: { fullName: true } } },
                  },
                },
              },
            },
          },
        },
      });
      if (!trip) return apiError("Рейс не найден", 404);
      if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
        return apiError("Нет доступа", 403);
      }
      if (session.role === "shipper" && trip.order.shipperCompanyId !== session.companyId) {
        return apiError("Нет доступа", 403);
      }
      if (session.role === "shipper" && session.ownOrdersOnly && trip.order.createdByUserId !== session.id) {
        return apiError("Нет доступа", 403);
      }

      const payments = (trip.financeRecord?.payments || []).map((p) => ({
        id: p.id,
        amountKopecks: p.amountKopecks,
        method: p.method,
        paidAt: p.paidAt,
        payerName: p.payerName,
        documentNumber: p.documentNumber,
        comment: p.comment,
        fileName: p.fileName,
        createdBy: p.createdBy,
        changes: (p.changes || []).map((c) => ({
          id: c.id,
          action: c.action,
          payload: c.payload,
          createdAt: c.createdAt,
          actor: c.actor,
        })),
      }));
      const canManageFinance = await userCanManageFinance(session.id, session.role);
      const paid = payments.reduce((sum, p) => sum + p.amountKopecks / 100, 0);
      const accrued = trip.financeRecord ? decimalToNumber(trip.financeRecord.revenueAmount) : 0;
      let fullyPaidAt: string | null = null;
      if (accrued > 0) {
        let run = 0;
        const chronological = [...payments].sort(
          (a, b) => new Date(a.paidAt).getTime() - new Date(b.paidAt).getTime()
        );
        for (const p of chronological) {
          run += p.amountKopecks / 100;
          if (run + 0.009 >= accrued) {
            fullyPaidAt = new Date(p.paidAt).toISOString();
            break;
          }
        }
      }

      // Наименование услуги для предпросмотра в окне «Сформировать документы» —
      // ровно та строка, которая попадёт в счёт, акт, УПД и печатную форму.
      const containerNumber = formatContainerNumber(trip.order.containerNumbers);
      const service = buildServiceDescription({
        pickupCity: trip.order.pickupCity,
        dropoffCity: trip.order.dropoffCity,
        portCode: trip.order.portCode,
        customsRegime: trip.order.customsRegime,
        customsAddress: trip.order.customsAddress,
        orderDirection: trip.order.orderDirection,
        driverName: trip.assignedDriver?.fullName,
        truckMakeModel: trip.assignedVehicle?.makeModel || trip.assignedVehicle?.displayName,
        truckNumber: trip.assignedVehicle?.truckNumber,
        trailerNumber:
          trip.assignedVehicle?.assignedTrailer?.trailerNumber ||
          trip.assignedVehicle?.assignedTrailer?.truckNumber,
        containerNumber,
      });
      const vatRate = paymentFormVatRate(trip.order.paymentForm);

      return apiSuccess({
        invoices: trip.invoices.map((inv) => {
          const amountValue = decimalToNumber(inv.amount);
          return {
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            updNumber: inv.updNumber,
            amount: amountValue,
            paidAmount: decimalToNumber(inv.paidAmount),
            vatRate,
            vatAmount: extractVatAmount(amountValue, vatRate),
            status: inv.status,
            documentDate: inv.createdAt,
            dueDate: inv.dueDate,
            paidAt: inv.paidAt,
            documentKind: inv.documentKind,
            edoStatus: inv.edoStatus,
            description: inv.description,
            comment: inv.comment,
            counterpartyName: inv.counterpartyName,
            customTitle: inv.customTitle,
            containerNumber: inv.containerNumber,
            markedForDeletion: inv.markedForDeletion,
          };
        }),
        payments,
        canManageFinance,
        canHardDelete: session.role === "admin",
        autoExport1c: trip.financeRecord?.autoExport1c ?? false,
        fullyPaidAt,
        clientDueDate: trip.financeRecord?.clientDueDate,
        clientPaidAt: trip.financeRecord?.clientPaidAt,
        paymentForm: trip.order.paymentForm,
        vatRate,
        serviceDescription: service.text,
        serviceWarnings: service.warnings,
      });
    }

    const invoiceWhere: Prisma.InvoiceWhereInput = {};
    const financeWhere: Prisma.FinanceRecordWhereInput = {};

    if (session.role === "shipper") {
      invoiceWhere.companyId = session.companyId;
      financeWhere.trip = { order: { shipperCompanyId: session.companyId } };
      if (session.ownOrdersOnly) {
        invoiceWhere.trip = { order: { createdByUserId: session.id } };
        financeWhere.trip = { order: { shipperCompanyId: session.companyId, createdByUserId: session.id } };
      }
    } else if (session.role === "carrier_owner") {
      invoiceWhere.trip = { carrierCompanyId: session.companyId };
      financeWhere.trip = { carrierCompanyId: session.companyId };
    } else if (session.role === "shipping_line") {
      const company = await prisma.company.findUnique({
        where: { id: session.companyId },
        select: { shippingLineName: true },
      });
      if (!company?.shippingLineName) {
        return apiSuccess({ invoices: [], financeRecords: [], summary: { totalDebt: 0, totalPaid: 0 } });
      }
      const lineFilter = { order: { shippingLine: company.shippingLineName } };
      invoiceWhere.trip = lineFilter;
      financeWhere.trip = lineFilter;
    }

    const invoicesRaw = await prisma.invoice.findMany({
      where: invoiceWhere,
      include: {
        company: { select: { companyName: true } },
        trip: { include: tripInclude },
      },
      orderBy: { createdAt: "desc" },
    });

    const grouped = new Map<string, typeof invoicesRaw>();
    for (const inv of invoicesRaw) {
      const key = inv.invoiceNumber.replace(/-\d+$/, "");
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(inv);
    }

    const invoices = invoicesRaw.map((inv) => {
      const key = inv.invoiceNumber.replace(/-\d+$/, "");
      const siblings = grouped.get(key) || [inv];
      const edo = inv.edoDeadline || inv.dueDate;
      const paymentDueDate = calcPaymentDueDate(edo, inv.trip?.order?.paymentTerms);
      return {
        ...inv,
        paymentDueDate,
        lineItems: siblings.map((s) => ({
          id: s.id,
          tripId: s.tripId,
          amount: decimalToNumber(s.amount),
          order: s.trip?.order,
          driver: s.trip?.assignedDriver,
          vehicle: s.trip?.assignedVehicle,
        })),
        isConsolidated: siblings.length > 1,
      };
    });

    const financeRecords = await prisma.financeRecord.findMany({
      where: financeWhere,
      include: {
        trip: { include: tripInclude },
        payments: {
          orderBy: { paidAt: "desc" },
          include: { createdBy: { select: { fullName: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const totalDebt = invoices
      .filter((i) => i.status !== "paid" && i.status !== "cancelled")
      .reduce((sum, i) => sum + decimalToNumber(i.amount) - decimalToNumber(i.paidAmount), 0);

    const totalPaid = invoices
      .filter((i) => i.status === "paid")
      .reduce((sum, i) => sum + decimalToNumber(i.paidAmount), 0);

    let carrierReceivable = 0;
    if (session.role === "carrier_owner") {
      carrierReceivable = financeRecords
        .filter((r) => r.paymentStatus === "unpaid" || r.paymentStatus === "partial" || r.paymentStatus === "overdue")
        .reduce((sum, r) => sum + decimalToNumber(r.revenueAmount), 0);
    }

    return apiSuccess({
      invoices,
      financeRecords: session.role === "shipper" ? [] : financeRecords,
      summary: { totalDebt, totalPaid, carrierReceivable },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    // П.3 ТЗ: отмечать/вносить оплату — только менеджер (диспетчер), админ,
    // владелец перевозчика. Заказчик и морская линия видят счета, но не платят «за себя».
    const session = await requireSession(PAYMENT_MANAGER_ROLES);
    if (!(await userCanManageFinance(session.id, session.role))) {
      return apiError("Нет финансовых прав", 403);
    }
    const body = await readFinanceBody(request);
    const invoiceId = body.invoiceId as string | undefined;
    const paidAmount = body.paidAmount;
    const status = body.status as string | undefined;
    const action = body.action as string | undefined;
    const tripId = body.tripId as string | undefined;

    if (action === "add_payment" && tripId) {
      const trip = await prisma.trip.findUnique({
        where: { id: tripId },
        include: { financeRecord: true },
      });
      if (!trip || !trip.financeRecord) throw new Error("Финансовая карточка рейса не найдена");
      if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
        throw new Error("FORBIDDEN");
      }

      const amountRub = Number(body.amountRub);
      const amountKopecks = Number.isFinite(amountRub) && amountRub > 0
        ? rublesToKopecks(amountRub)
        : Number(body.amountKopecks);
      if (!Number.isFinite(amountKopecks) || amountKopecks <= 0) {
        return apiError("Укажите сумму платежа");
      }

      const documentNumber = String(body.documentNumber || "").trim() || null;
      if (documentNumber) {
        const dup = await prisma.payment.findFirst({
          where: { tripId, documentNumber },
        });
        if (dup) return apiError("Платёжный документ с таким номером уже проведён");
      }

      const fileMeta = body.file instanceof File ? await savePaymentFile(body.file) : {};
      const payment = await prisma.payment.create({
        data: {
          financeRecordId: trip.financeRecord.id,
          tripId,
          amountKopecks: Math.round(amountKopecks),
          method: (body.method as string) || "bank_transfer",
          paidAt: body.paidAt ? new Date(String(body.paidAt)) : new Date(),
          createdByUserId: session.id,
          payerName: String(body.payerName || "").trim() || null,
          documentNumber,
          comment: String(body.comment || "").trim() || null,
          ...fileMeta,
        },
      });
      await logPaymentChange(tripId, session.id, "created", payment.id, {
        amountKopecks: payment.amountKopecks,
        documentNumber,
        method: payment.method,
      });

      const result = await recomputeFinancePaymentStatus(tripId);
      if (trip.carrierCompanyId) {
        const { syncNominalAccountFromModules } = await import("@/lib/nominal-account");
        await syncNominalAccountFromModules(trip.carrierCompanyId);
      }
      return apiSuccess({ tripId, ...result });
    }

    if (action === "update_payment" && body.paymentId) {
      const payment = await prisma.payment.findUnique({
        where: { id: String(body.paymentId) },
        include: { trip: { select: { carrierCompanyId: true } } },
      });
      if (!payment) return apiError("Поступление не найдено", 404);
      if (session.role === "carrier_owner" && payment.trip.carrierCompanyId !== session.companyId) {
        throw new Error("FORBIDDEN");
      }

      const amountRub = Number(body.amountRub);
      const amountKopecks = Number.isFinite(amountRub) && amountRub > 0
        ? rublesToKopecks(amountRub)
        : Number(body.amountKopecks);
      if (!Number.isFinite(amountKopecks) || amountKopecks <= 0) {
        return apiError("Укажите сумму платежа");
      }

      const documentNumber = String(body.documentNumber || "").trim() || null;
      if (documentNumber) {
        const dup = await prisma.payment.findFirst({
          where: { tripId: payment.tripId, documentNumber, NOT: { id: payment.id } },
        });
        if (dup) return apiError("Платёжный документ с таким номером уже проведён");
      }

      const before = {
        amountKopecks: payment.amountKopecks,
        method: payment.method,
        paidAt: payment.paidAt,
        payerName: payment.payerName,
        documentNumber: payment.documentNumber,
        comment: payment.comment,
        fileName: payment.fileName,
      };
      const fileMeta = body.file instanceof File ? await savePaymentFile(body.file) : {};
      const updated = await prisma.payment.update({
        where: { id: payment.id },
        data: {
          amountKopecks: Math.round(amountKopecks),
          method: (body.method as string) || payment.method,
          paidAt: body.paidAt ? new Date(String(body.paidAt)) : payment.paidAt,
          payerName: String(body.payerName || "").trim() || null,
          documentNumber,
          comment: String(body.comment || "").trim() || null,
          updatedByUserId: session.id,
          ...fileMeta,
        },
      });
      await logPaymentChange(payment.tripId, session.id, "updated", payment.id, { before, after: updated });
      const result = await recomputeFinancePaymentStatus(payment.tripId);
      if (payment.trip.carrierCompanyId) {
        const { syncNominalAccountFromModules } = await import("@/lib/nominal-account");
        await syncNominalAccountFromModules(payment.trip.carrierCompanyId);
      }
      return apiSuccess({ tripId: payment.tripId, ...result });
    }

    if (action === "delete_payment" && body.paymentId) {
      const payment = await prisma.payment.findUnique({
        where: { id: body.paymentId },
        include: { trip: { select: { carrierCompanyId: true } } },
      });
      if (!payment) return apiError("Поступление не найдено", 404);
      if (session.role === "carrier_owner" && payment.trip.carrierCompanyId !== session.companyId) {
        throw new Error("FORBIDDEN");
      }
      const pid = payment.tripId;
      await logPaymentChange(pid, session.id, "deleted", payment.id, {
        amountKopecks: payment.amountKopecks,
        documentNumber: payment.documentNumber,
      });
      await prisma.payment.delete({ where: { id: payment.id } });
      const result = await recomputeFinancePaymentStatus(pid);
      if (payment.trip.carrierCompanyId) {
        const { syncNominalAccountFromModules } = await import("@/lib/nominal-account");
        await syncNominalAccountFromModules(payment.trip.carrierCompanyId);
      }
      return apiSuccess({ tripId: pid, ...result });
    }

    if (action === "set_auto_export_1c" && tripId) {
      await prisma.financeRecord.updateMany({
        where: { tripId },
        data: { autoExport1c: Boolean(body.autoExport1c) },
      });
      return apiSuccess({ tripId, autoExport1c: Boolean(body.autoExport1c) });
    }

    if (action === "set_edo_status" && invoiceId) {
      const invoice = await prisma.invoice.update({
        where: { id: invoiceId },
        data: { edoStatus: String(body.edoStatus || "sent") },
      });
      return apiSuccess(invoice);
    }

    if (tripId && (action === "mark_paid" || action === "unmark_paid")) {
      const trip = await prisma.trip.findUnique({
        where: { id: tripId },
        include: { order: true, invoices: { take: 1 }, financeRecord: true },
      });
      if (!trip) throw new Error("Рейс не найден");
      if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
        throw new Error("FORBIDDEN");
      }
      if (trip.order.orderSource !== "carrier_own" && session.role === "carrier_owner") {
        throw new Error("FORBIDDEN");
      }

      const paymentStatus = action === "mark_paid" ? "paid" : "unpaid";
      await prisma.financeRecord.updateMany({
        where: { tripId },
        data: { paymentStatus },
      });

      const invoice = trip.invoices[0];
      if (invoice) {
        await prisma.invoice.update({
          where: { id: invoice.id },
          data: {
            status: action === "mark_paid" ? "paid" : "issued",
            paidAmount: action === "mark_paid" ? invoice.amount : 0,
            paidAt: action === "mark_paid" ? new Date() : null,
          },
        });
      }

      if (action === "mark_paid") {
        if (trip.financeRecord) {
          await prisma.payment.create({
            data: {
              financeRecordId: trip.financeRecord.id,
              tripId,
              amountKopecks: rublesToKopecks(decimalToNumber(trip.financeRecord.revenueAmount)),
              method: "bank_transfer",
              createdByUserId: session.id,
            },
          });
        }
        if (trip.order.orderSource === "carrier_own") {
          await prisma.order.update({ where: { id: trip.orderId }, data: { status: "closed" } });
          await prisma.trip.update({ where: { id: tripId }, data: { status: "completed" } });
        }
      } else {
        await prisma.payment.deleteMany({ where: { tripId } });
      }

      await onTripPaymentStatusChanged(tripId, paymentStatus);
      return apiSuccess({ tripId, paymentStatus });
    }

    if (action === "update_invoice" && invoiceId) {
      const existing = await prisma.invoice.findUnique({ where: { id: invoiceId } });
      if (!existing) return apiError("Документ не найден", 404);
      if (session.role === "carrier_owner") {
        const trip = existing.tripId
          ? await prisma.trip.findUnique({ where: { id: existing.tripId }, select: { carrierCompanyId: true } })
          : null;
        if (!trip || trip.carrierCompanyId !== session.companyId) throw new Error("FORBIDDEN");
      }
      const nextNumber = body.invoiceNumber != null ? String(body.invoiceNumber).trim() : existing.invoiceNumber;
      if (!nextNumber) return apiError("Укажите номер документа");
      if (nextNumber !== existing.invoiceNumber) {
        const clash = await prisma.invoice.findFirst({ where: { invoiceNumber: nextNumber, NOT: { id: invoiceId } } });
        if (clash) return apiError("Документ с таким номером уже есть", 409);
      }
      const updated = await prisma.invoice.update({
        where: { id: invoiceId },
        data: {
          invoiceNumber: nextNumber,
          customTitle: body.customTitle !== undefined ? String(body.customTitle || "").trim() || null : existing.customTitle,
          containerNumber:
            body.containerNumber !== undefined
              ? String(body.containerNumber || "").trim() || null
              : existing.containerNumber,
        },
      });
      return apiSuccess(updated);
    }

    if (action === "mark_invoice_deletion" && invoiceId) {
      const existing = await prisma.invoice.findUnique({ where: { id: invoiceId } });
      if (!existing) return apiError("Документ не найден", 404);
      if (session.role === "carrier_owner") {
        const trip = existing.tripId
          ? await prisma.trip.findUnique({ where: { id: existing.tripId }, select: { carrierCompanyId: true } })
          : null;
        if (!trip || trip.carrierCompanyId !== session.companyId) throw new Error("FORBIDDEN");
      }
      const updated = await prisma.invoice.update({
        where: { id: invoiceId },
        data: {
          markedForDeletion: true,
          deletionRequestedAt: new Date(),
          deletionRequestedById: session.id,
        },
      });
      const { logTrashAction } = await import("@/lib/trash-service");
      await logTrashAction({
        companyId: existing.companyId,
        userId: session.id,
        action: "trash_mark",
        entityType: "invoice",
        entityId: existing.id,
        summary: `${session.fullName} пометил ${existing.invoiceNumber} на удаление`,
        payload: { reason: body.reason || null, comment: body.comment || null },
      });
      return apiSuccess({ markedForDeletion: true, invoice: updated });
    }

    if (action === "unmark_invoice_deletion" && invoiceId) {
      const existing = await prisma.invoice.findUnique({ where: { id: invoiceId } });
      if (!existing) return apiError("Документ не найден", 404);
      if (session.role === "carrier_owner") {
        const trip = existing.tripId
          ? await prisma.trip.findUnique({ where: { id: existing.tripId }, select: { carrierCompanyId: true } })
          : null;
        if (!trip || trip.carrierCompanyId !== session.companyId) throw new Error("FORBIDDEN");
      }
      const updated = await prisma.invoice.update({
        where: { id: invoiceId },
        data: { markedForDeletion: false, deletionRequestedAt: null, deletionRequestedById: null },
      });
      const { logTrashAction } = await import("@/lib/trash-service");
      await logTrashAction({
        companyId: existing.companyId,
        userId: session.id,
        action: "trash_restore",
        entityType: "invoice",
        entityId: existing.id,
        summary: `${session.fullName} восстановил ${existing.invoiceNumber}`,
      });
      return apiSuccess({ markedForDeletion: false, invoice: updated });
    }

    if (action === "delete_invoice" && invoiceId) {
      const existing = await prisma.invoice.findUnique({ where: { id: invoiceId } });
      if (!existing) throw new Error("Документ не найден");
      if (existing.status === "paid") return apiError("Оплаченный документ удалить нельзя", 409);
      if (session.role === "carrier_owner") {
        const trip = existing.tripId
          ? await prisma.trip.findUnique({ where: { id: existing.tripId }, select: { carrierCompanyId: true } })
          : null;
        if (!trip || trip.carrierCompanyId !== session.companyId) throw new Error("FORBIDDEN");
      }
      if (session.role !== "admin") {
        const updated = await prisma.invoice.update({
          where: { id: invoiceId },
          data: {
            markedForDeletion: true,
            deletionRequestedAt: existing.deletionRequestedAt || new Date(),
            deletionRequestedById: existing.deletionRequestedById || session.id,
          },
        });
        const { logTrashAction } = await import("@/lib/trash-service");
        await logTrashAction({
          companyId: existing.companyId,
          userId: session.id,
          action: "trash_mark",
          entityType: "invoice",
          entityId: existing.id,
          summary: `${session.fullName} пометил ${existing.invoiceNumber} на удаление`,
        });
        return apiSuccess({ markedForDeletion: true, invoice: updated });
      }
      await prisma.invoice.delete({ where: { id: invoiceId } });
      if (existing.tripId) await recomputeFinancePaymentStatus(existing.tripId);
      return apiSuccess({ deleted: true, invoiceId });
    }

    const existing = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!existing) throw new Error("Счёт не найден");

    if (session.role === "carrier_owner") {
      const trip = existing.tripId
        ? await prisma.trip.findUnique({ where: { id: existing.tripId }, select: { carrierCompanyId: true } })
        : null;
      if (!trip || trip.carrierCompanyId !== session.companyId) throw new Error("FORBIDDEN");
    }

    const nextStatus: InvoiceStatus | undefined =
      action === "mark_paid" ? "paid" : action === "unmark_paid" ? "issued" : (status as InvoiceStatus | undefined);
    const nextPaid =
      action === "mark_paid"
        ? decimalToNumber(existing.amount)
        : action === "unmark_paid"
          ? 0
          : paidAmount !== undefined
            ? paidAmount
            : decimalToNumber(existing.paidAmount);

    const invoice = await prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        paidAmount: nextPaid,
        status: nextStatus,
        paidAt: nextStatus === "paid" ? new Date() : null,
      },
    });

    if (invoice.tripId) {
      await prisma.financeRecord.updateMany({
        where: { tripId: invoice.tripId },
        data: {
          paymentStatus:
            nextStatus === "paid" ? "paid" : nextStatus === "overdue" ? "overdue" : nextStatus === "issued" ? "unpaid" : "partial",
        },
      });
    }

    return apiSuccess(invoice);
  } catch (error) {
    return handleApiError(error);
  }
}
