import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import {
  LimitChangeRequestStatus,
  LimitChangeRequestType,
  Prisma,
} from "@prisma/client";
import prisma from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { DomainError } from "@/lib/domain-error";
import { writePlatformActionLog } from "@/lib/nominal-account";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const LETTER_MAX_BYTES = 15 * 1024 * 1024;
const LETTER_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

type Db = Prisma.TransactionClient | typeof prisma;

export const LIMIT_CHANGE_TYPE_LABELS: Record<LimitChangeRequestType, string> = {
  permanent: "Постоянное увеличение лимита",
  temporary: "Временное увеличение лимита",
  deferment: "Изменение отсрочки",
  one_off: "Разовое превышение",
};

export const LIMIT_CHANGE_STATUS_LABELS: Record<LimitChangeRequestStatus, string> = {
  pending: "На рассмотрении",
  approved: "Одобрено",
  rejected: "Отклонено",
  cancelled: "Отозвано",
};

export function money(value: Prisma.Decimal | number | string | null | undefined) {
  if (value == null) return 0;
  return Number(value);
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

export function isPostpayTerms(
  terms: {
    status: string;
    validFrom: Date | null;
    validTo: Date | null;
  } | null,
  now = new Date()
) {
  if (!terms || terms.status !== "active") return false;
  if (terms.validFrom && terms.validFrom > now) return false;
  if (terms.validTo && terms.validTo < now) return false;
  return true;
}

export function effectiveLimitAmount(
  terms: {
    limitAmount: Prisma.Decimal | number;
    temporaryIncreaseAmount?: Prisma.Decimal | number | null;
    temporaryIncreaseUntil?: Date | null;
  } | null,
  now = new Date()
) {
  if (!terms) return 0;
  const base = money(terms.limitAmount);
  const extra = money(terms.temporaryIncreaseAmount);
  const until = terms.temporaryIncreaseUntil;
  if (extra > 0 && until && until >= now) return roundMoney(base + extra);
  return roundMoney(base);
}

async function reservedSum(db: Db, termsId: string) {
  const agg = await db.limitReservation.aggregate({
    where: { termsId, status: "reserved" },
    _sum: { amount: true },
  });
  return roundMoney(money(agg._sum.amount));
}

async function syncUsedAmount(db: Db, termsId: string) {
  const used = await reservedSum(db, termsId);
  await db.shipperCreditTerms.update({
    where: { id: termsId },
    data: { usedAmount: used },
  });
  return used;
}

async function oneOffExtraForOrder(db: Db, companyId: string, orderId: string, now = new Date()) {
  const requests = await db.limitChangeRequest.findMany({
    where: {
      companyId,
      type: "one_off",
      status: "approved",
      orderIds: { has: orderId },
      OR: [{ validUntil: null }, { validUntil: { gte: now } }],
    },
  });
  if (!requests.length) return 0;

  let extra = 0;
  for (const req of requests) {
    const capacity = money(req.increaseAmount);
    if (capacity <= 0) continue;
    const used = await db.limitReservation.aggregate({
      where: {
        companyId,
        status: "reserved",
        orderId: { in: req.orderIds },
      },
      _sum: { amount: true },
    });
    extra += Math.max(0, capacity - money(used._sum.amount));
  }
  return roundMoney(extra);
}

export async function getCreditPolicy() {
  const existing = await prisma.shipperCreditPolicy.findUnique({ where: { id: "default" } });
  if (existing) return existing;
  return prisma.shipperCreditPolicy.create({
    data: { id: "default" },
  });
}

export async function loadFinanceFlags(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { canManageFinance: true, canViewFinance: true, role: true },
  });
  return {
    canManageFinance:
      user?.role === "admin"
        ? true
        : user?.role === "dispatcher"
          ? user.canManageFinance === true
          : user?.canManageFinance !== false,
    canViewFinance: user?.role === "admin" || user?.canViewFinance !== false,
  };
}

export async function assertCanViewShipperCredit(session: SessionUser, companyId: string) {
  if (session.role === "admin") return;
  if (session.role === "dispatcher") return;
  if (session.role === "shipper" && session.companyId === companyId) {
    const flags = await loadFinanceFlags(session.id);
    if (!flags.canViewFinance) {
      throw new DomainError("Недостаточно прав для просмотра финансового контура", 403, "FORBIDDEN");
    }
    return;
  }
  throw new DomainError("Доступ запрещён", 403, "FORBIDDEN");
}

export async function assertCanSetTerms(session: SessionUser) {
  if (session.role !== "admin") {
    throw new DomainError("Задавать условия заказчика может только администратор", 403, "FORBIDDEN");
  }
}

export async function assertCanDecideCredit(session: SessionUser, requestAmount: number | null) {
  if (session.role === "admin") return { via: "admin" as const };
  if (session.role !== "dispatcher") {
    throw new DomainError("Недостаточно прав для финансового решения", 403, "FORBIDDEN");
  }
  const flags = await loadFinanceFlags(session.id);
  if (!flags.canManageFinance) {
    throw new DomainError(
      "Диспетчер без финансового права не может одобрить исключение по лимиту",
      403,
      "NO_FINANCE_RIGHT"
    );
  }
  const policy = await getCreditPolicy();
  if (policy.dispatcherMaxApproveAmount == null) {
    throw new DomainError(
      "Порог полномочий диспетчера не задан. Решение принимает администратор.",
      403,
      "NO_DISPATCHER_THRESHOLD"
    );
  }
  const amount = Math.max(0, requestAmount ?? 0);
  if (amount - money(policy.dispatcherMaxApproveAmount) > 0.009) {
    throw new DomainError(
      "Сумма запроса выше порога полномочий диспетчера. Нужно решение администратора.",
      403,
      "ABOVE_THRESHOLD"
    );
  }
  return { via: "dispatcher" as const };
}

export async function getObligations(companyId: string) {
  const records = await prisma.financeRecord.findMany({
    where: {
      trip: {
        order: { shipperCompanyId: companyId, orderSource: "platform", markedForDeletion: false },
      },
    },
    include: {
      payments: { select: { amountKopecks: true } },
      trip: { select: { id: true, order: { select: { id: true, orderNumber: true, ratePrice: true } } } },
    },
    orderBy: { clientDueDate: "asc" },
  });

  const now = new Date();
  const nearest: Array<{
    tripId: string;
    orderId: string;
    orderNumber: string;
    dueDate: string | null;
    debt: number;
    overdue: boolean;
  }> = [];
  let overdueAmount = 0;
  let outstanding = 0;

  for (const rec of records) {
    const paid = rec.payments.reduce((s, p) => s + p.amountKopecks / 100, 0);
    const revenue = money(rec.revenueAmount);
    const debt = roundMoney(Math.max(0, revenue - paid));
    if (debt <= 0.01) continue;
    outstanding += debt;
    const due = rec.clientDueDate;
    const isOverdue = Boolean(due && due < now);
    if (isOverdue) overdueAmount += debt;
    nearest.push({
      tripId: rec.tripId,
      orderId: rec.trip.order.id,
      orderNumber: rec.trip.order.orderNumber,
      dueDate: due ? due.toISOString() : null,
      debt,
      overdue: isOverdue,
    });
  }

  return {
    overdueAmount: roundMoney(overdueAmount),
    outstanding: roundMoney(outstanding),
    nearestPayments: nearest.slice(0, 8),
  };
}

export async function getCreditSnapshot(companyId: string) {
  const [company, terms, policy, obligations, pendingRequests, awaitingOrders, reservations] = await Promise.all([
    prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, companyName: true, inn: true, companyType: true, status: true },
    }),
    prisma.shipperCreditTerms.findUnique({ where: { companyId } }),
    getCreditPolicy(),
    getObligations(companyId),
    prisma.limitChangeRequest.findMany({
      where: { companyId },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        requestedBy: { select: { fullName: true } },
        decidedBy: { select: { fullName: true } },
      },
    }),
    prisma.order.findMany({
      where: {
        shipperCompanyId: companyId,
        orderSource: "platform",
        markedForDeletion: false,
        OR: [
          { status: "awaiting_financial_decision" },
          { financialAdmission: "awaiting_decision" },
        ],
      },
      select: { id: true, orderNumber: true, ratePrice: true, status: true, financialAdmission: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.limitReservation.findMany({
      where: { companyId, status: "reserved" },
      include: { order: { select: { orderNumber: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  if (!company) throw new DomainError("Компания не найдена", 404, "COMPANY_NOT_FOUND");

  const postpay = isPostpayTerms(terms);
  const reserved = terms ? await reservedSum(prisma, terms.id) : reservations.reduce((s, r) => s + money(r.amount), 0);
  const limit = postpay ? effectiveLimitAmount(terms) : 0;
  const free = postpay ? roundMoney(Math.max(0, limit - reserved)) : null;

  return {
    company,
    postpay,
    terms: terms
      ? {
          id: terms.id,
          limitAmount: money(terms.limitAmount),
          effectiveLimit: effectiveLimitAmount(terms),
          defermentDays: terms.defermentDays,
          usedAmount: reserved,
          freeAmount: free,
          temporaryIncreaseAmount: money(terms.temporaryIncreaseAmount),
          temporaryIncreaseUntil: terms.temporaryIncreaseUntil,
          status: terms.status,
          validFrom: terms.validFrom,
          validTo: terms.validTo,
          note: terms.note,
        }
      : null,
    policy: {
      dispatcherMaxApproveAmount:
        policy.dispatcherMaxApproveAmount == null ? null : money(policy.dispatcherMaxApproveAmount),
    },
    obligations,
    awaitingOrders: awaitingOrders.map((o) => ({
      ...o,
      ratePrice: money(o.ratePrice),
    })),
    reservations: reservations.map((r) => ({
      id: r.id,
      orderId: r.orderId,
      orderNumber: r.order.orderNumber,
      amount: money(r.amount),
      createdAt: r.createdAt,
    })),
    requests: pendingRequests.map((r) => ({
      id: r.id,
      type: r.type,
      status: r.status,
      increaseAmount: r.increaseAmount == null ? null : money(r.increaseAmount),
      requestedDefermentDays: r.requestedDefermentDays,
      validUntil: r.validUntil,
      orderIds: r.orderIds,
      requesterNote: r.requesterNote,
      decisionReason: r.decisionReason,
      hasLetter: Boolean(r.letterFilePath),
      letterFileName: r.letterFileName,
      requestedBy: r.requestedBy,
      decidedBy: r.decidedBy,
      decidedAt: r.decidedAt,
      createdAt: r.createdAt,
    })),
  };
}

export async function listShipperCreditRows() {
  const companies = await prisma.company.findMany({
    where: { companyType: { in: ["shipper", "mixed"] }, status: { not: "archived" } },
    select: {
      id: true,
      companyName: true,
      inn: true,
      companyType: true,
      status: true,
      creditTerms: true,
    },
    orderBy: { companyName: "asc" },
  });

  const ids = companies.map((c) => c.id);
  if (!ids.length) return [];
  const [pending, awaiting, overdueRecords, reservedAgg] = await Promise.all([
    prisma.limitChangeRequest.groupBy({
      by: ["companyId"],
      where: { companyId: { in: ids }, status: "pending" },
      _count: { _all: true },
    }),
    prisma.order.groupBy({
      by: ["shipperCompanyId"],
      where: {
        shipperCompanyId: { in: ids },
        orderSource: "platform",
        markedForDeletion: false,
        OR: [{ status: "awaiting_financial_decision" }, { financialAdmission: "awaiting_decision" }],
      },
      _count: { _all: true },
    }),
    prisma.financeRecord.findMany({
      where: {
        trip: { order: { shipperCompanyId: { in: ids }, orderSource: "platform" } },
        paymentStatus: { in: ["overdue", "unpaid", "partial"] },
      },
      include: {
        payments: { select: { amountKopecks: true } },
        trip: { select: { order: { select: { shipperCompanyId: true } } } },
      },
    }),
    prisma.limitReservation.groupBy({
      by: ["companyId"],
      where: { companyId: { in: ids }, status: "reserved" },
      _sum: { amount: true },
    }),
  ]);

  const pendingMap = new Map(pending.map((p) => [p.companyId, p._count._all]));
  const awaitingMap = new Map(awaiting.map((p) => [p.shipperCompanyId, p._count._all]));
  const reservedMap = new Map(reservedAgg.map((r) => [r.companyId, money(r._sum.amount)]));
  const overdueMap = new Map<string, number>();
  const now = new Date();
  for (const rec of overdueRecords) {
    const companyId = rec.trip.order.shipperCompanyId;
    const paid = rec.payments.reduce((s, p) => s + p.amountKopecks / 100, 0);
    const debt = Math.max(0, money(rec.revenueAmount) - paid);
    const isOverdue = rec.paymentStatus === "overdue" || Boolean(rec.clientDueDate && rec.clientDueDate < now && debt > 0.01);
    if (!isOverdue || debt <= 0.01) continue;
    overdueMap.set(companyId, roundMoney((overdueMap.get(companyId) || 0) + debt));
  }

  return companies.map((c) => {
    const postpay = isPostpayTerms(c.creditTerms);
      const reserved = postpay ? reservedMap.get(c.id) || 0 : 0;
    const limit = postpay ? effectiveLimitAmount(c.creditTerms) : 0;
    return {
      id: c.id,
      companyName: c.companyName,
      inn: c.inn,
      companyType: c.companyType,
      status: c.status,
      postpay,
      limitAmount: postpay ? limit : null,
      usedAmount: postpay ? reserved : null,
      freeAmount: postpay ? roundMoney(Math.max(0, limit - reserved)) : null,
      defermentDays: c.creditTerms?.defermentDays ?? null,
      overdueAmount: overdueMap.get(c.id) || 0,
      pendingRequests: pendingMap.get(c.id) || 0,
      awaitingOrders: awaitingMap.get(c.id) || 0,
    };
  });
}

export async function upsertShipperTerms(params: {
  session: SessionUser;
  companyId: string;
  limitAmount: number;
  defermentDays: number;
  status?: string;
  note?: string | null;
  validFrom?: Date | null;
  validTo?: Date | null;
}) {
  await assertCanSetTerms(params.session);
  if (!(params.limitAmount >= 0) || !Number.isFinite(params.limitAmount)) {
    throw new DomainError("Укажите корректный лимит", 400, "INVALID_LIMIT");
  }
  if (!Number.isInteger(params.defermentDays) || params.defermentDays < 0 || params.defermentDays > 3650) {
    throw new DomainError("Отсрочка задаётся целым числом календарных дней", 400, "INVALID_DEFERMENT");
  }
  const company = await prisma.company.findUnique({ where: { id: params.companyId } });
  if (!company) throw new DomainError("Компания не найдена", 404, "COMPANY_NOT_FOUND");
  if (company.companyType !== "shipper" && company.companyType !== "mixed") {
    throw new DomainError("Условия постоплаты задаются для заказчика", 400, "NOT_SHIPPER");
  }

  const status = params.status === "inactive" ? "inactive" : "active";
  const terms = await prisma.shipperCreditTerms.upsert({
    where: { companyId: params.companyId },
    create: {
      companyId: params.companyId,
      limitAmount: params.limitAmount,
      defermentDays: params.defermentDays,
      status,
      note: params.note || null,
      validFrom: params.validFrom || null,
      validTo: params.validTo || null,
    },
    update: {
      limitAmount: params.limitAmount,
      defermentDays: params.defermentDays,
      status,
      note: params.note || null,
      validFrom: params.validFrom || null,
      validTo: params.validTo || null,
    },
  });

  await writePlatformActionLog(prisma, {
    companyId: params.companyId,
    userId: params.session.id,
    action: "shipper_credit_terms_upsert",
    entityType: "shipper_credit_terms",
    entityId: terms.id,
    summary: `${params.session.fullName} задал условия заказчика «${company.companyName}»: лимит ${params.limitAmount} ₽, отсрочка ${params.defermentDays} дн.`,
    payload: {
      limitAmount: params.limitAmount,
      defermentDays: params.defermentDays,
      status,
    },
  });

  await retryAwaitingOrders(params.companyId);
  return getCreditSnapshot(params.companyId);
}

export async function updateCreditPolicy(params: {
  session: SessionUser;
  dispatcherMaxApproveAmount: number | null;
}) {
  await assertCanSetTerms(params.session);
  if (params.dispatcherMaxApproveAmount != null) {
    if (!Number.isFinite(params.dispatcherMaxApproveAmount) || params.dispatcherMaxApproveAmount < 0) {
      throw new DomainError("Порог полномочий должен быть неотрицательным числом", 400, "INVALID_THRESHOLD");
    }
  }
  await getCreditPolicy();
  const policy = await prisma.shipperCreditPolicy.update({
    where: { id: "default" },
    data: {
      dispatcherMaxApproveAmount: params.dispatcherMaxApproveAmount,
      updatedByUserId: params.session.id,
    },
  });
  await writePlatformActionLog(prisma, {
    companyId: params.session.companyId,
    userId: params.session.id,
    action: "shipper_credit_policy",
    entityType: "shipper_credit_policy",
    entityId: "default",
    summary:
      params.dispatcherMaxApproveAmount == null
        ? `${params.session.fullName} снял порог полномочий диспетчера по условиям заказчиков`
        : `${params.session.fullName} задал порог полномочий диспетчера: ${params.dispatcherMaxApproveAmount} ₽`,
    payload: { dispatcherMaxApproveAmount: params.dispatcherMaxApproveAmount },
  });
  return {
    dispatcherMaxApproveAmount:
      policy.dispatcherMaxApproveAmount == null ? null : money(policy.dispatcherMaxApproveAmount),
  };
}

export async function saveGuaranteeLetter(file: File) {
  if (file.size > LETTER_MAX_BYTES) {
    throw new DomainError("Гарантийное письмо больше 15 МБ", 400, "FILE_TOO_LARGE");
  }
  const mime = file.type || "application/octet-stream";
  if (file.type && !LETTER_MIME.has(file.type) && !/\.pdf$|\.png$|\.jpe?g$|\.docx?$/i.test(file.name)) {
    throw new DomainError("Приложите PDF, изображение или Word", 400, "FILE_TYPE");
  }
  const dir = path.resolve(UPLOAD_DIR, "shipper-credit");
  await mkdir(dir, { recursive: true });
  const ext = path.extname(file.name).toLowerCase() || ".bin";
  const stored = `${randomUUID()}${ext}`;
  await writeFile(path.join(dir, stored), Buffer.from(await file.arrayBuffer()));
  return {
    letterFilePath: `shipper-credit/${stored}`,
    letterFileName: file.name,
    letterMimeType: mime,
    letterFileSize: file.size,
  };
}

export async function readGuaranteeLetter(session: SessionUser, requestId: string) {
  const request = await prisma.limitChangeRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new DomainError("Запрос не найден", 404, "NOT_FOUND");
  await assertCanViewShipperCredit(session, request.companyId);
  if (!request.letterFilePath) throw new DomainError("Гарантийное письмо не приложено", 404, "NO_LETTER");

  const uploadRoot = path.resolve(UPLOAD_DIR);
  const candidate = path.normalize(path.join(uploadRoot, request.letterFilePath));
  if (!candidate.startsWith(uploadRoot + path.sep) && candidate !== uploadRoot) {
    throw new DomainError("Недопустимый путь к файлу", 400, "BAD_PATH");
  }
  return {
    filePath: candidate,
    fileName: request.letterFileName || "letter",
    mime: request.letterMimeType || "application/octet-stream",
  };
}

export async function createLimitChangeRequest(params: {
  session: SessionUser;
  companyId: string;
  type: LimitChangeRequestType;
  increaseAmount?: number | null;
  requestedDefermentDays?: number | null;
  validUntil?: Date | null;
  orderIds?: string[];
  requesterNote?: string | null;
  letter?: File | null;
}) {
  await assertCanViewShipperCredit(params.session, params.companyId);
  if (params.session.role === "shipper" && params.companyId !== params.session.companyId) {
    throw new DomainError("Доступ запрещён", 403, "FORBIDDEN");
  }
  if (params.session.role !== "shipper" && params.session.role !== "admin") {
    throw new DomainError("Запрос изменения условий подаёт заказчик", 403, "FORBIDDEN");
  }

  if (!["permanent", "temporary", "deferment", "one_off"].includes(params.type)) {
    throw new DomainError("Неизвестный тип запроса", 400, "INVALID_TYPE");
  }

  const orderIds = Array.from(new Set((params.orderIds || []).filter(Boolean)));
  if (params.type === "one_off") {
    if (!orderIds.length) {
      throw new DomainError("Разовое превышение нужно привязать к конкретным заявкам", 400, "ORDERS_REQUIRED");
    }
    const orders = await prisma.order.findMany({
      where: { id: { in: orderIds }, shipperCompanyId: params.companyId, orderSource: "platform" },
      select: { id: true },
    });
    if (orders.length !== orderIds.length) {
      throw new DomainError("Можно указывать только свои площадочные заявки", 400, "FOREIGN_ORDER");
    }
  }
  if ((params.type === "temporary" || params.type === "one_off") && !params.validUntil) {
    throw new DomainError("Для временного увеличения и разового превышения укажите срок", 400, "TERM_REQUIRED");
  }
  if (params.type === "deferment") {
    if (
      params.requestedDefermentDays == null ||
      !Number.isInteger(params.requestedDefermentDays) ||
      params.requestedDefermentDays < 0
    ) {
      throw new DomainError("Укажите запрашиваемую отсрочку в днях", 400, "INVALID_DEFERMENT");
    }
  }
  if (params.type !== "deferment") {
    if (params.increaseAmount == null || !Number.isFinite(params.increaseAmount) || params.increaseAmount <= 0) {
      throw new DomainError("Укажите сумму увеличения или разового превышения", 400, "INVALID_AMOUNT");
    }
  }

  const letter = params.letter ? await saveGuaranteeLetter(params.letter) : {};

  const created = await prisma.limitChangeRequest.create({
    data: {
      companyId: params.companyId,
      type: params.type,
      increaseAmount: params.type === "deferment" ? null : params.increaseAmount,
      requestedDefermentDays: params.type === "deferment" ? params.requestedDefermentDays : null,
      validUntil: params.type === "permanent" || params.type === "deferment" ? null : params.validUntil || null,
      orderIds,
      requesterNote: params.requesterNote?.trim() || null,
      requestedByUserId: params.session.id,
      ...letter,
    },
  });

  await writePlatformActionLog(prisma, {
    companyId: params.companyId,
    userId: params.session.id,
    action: "shipper_credit_request",
    entityType: "limit_change_request",
    entityId: created.id,
    summary: `${params.session.fullName} запросил: ${LIMIT_CHANGE_TYPE_LABELS[params.type]}`,
    payload: {
      type: params.type,
      increaseAmount: params.increaseAmount ?? null,
      orderIds,
      hasLetter: Boolean(created.letterFilePath),
    },
  });

  const company = await prisma.company.findUnique({
    where: { id: params.companyId },
    select: { companyName: true },
  });
  const notifyBody = `${company?.companyName || "Заказчик"}: ${LIMIT_CHANGE_TYPE_LABELS[params.type]}`;
  await Promise.all([
    prisma.notification.create({
      data: {
        role: "dispatcher",
        type: "credit_request",
        title: "Запрос изменения условий заказчика",
        body: notifyBody,
        link: `/admin/shipper-terms/${params.companyId}`,
      },
    }).catch(() => undefined),
    prisma.notification.create({
      data: {
        role: "admin",
        type: "credit_request",
        title: "Запрос изменения условий заказчика",
        body: notifyBody,
        link: `/admin/shipper-terms/${params.companyId}`,
      },
    }).catch(() => undefined),
  ]);

  return created;
}

export async function decideLimitChangeRequest(params: {
  session: SessionUser;
  requestId: string;
  approve: boolean;
  decisionReason?: string | null;
}) {
  const request = await prisma.limitChangeRequest.findUnique({
    where: { id: params.requestId },
    include: { company: { select: { companyName: true } } },
  });
  if (!request) throw new DomainError("Запрос не найден", 404, "NOT_FOUND");
  if (request.status !== "pending") {
    throw new DomainError("Запрос уже рассмотрен", 409, "ALREADY_DECIDED");
  }

  const reason = String(params.decisionReason || "").trim();
  if (!params.approve && reason.length < 4) {
    throw new DomainError("Укажите причину отклонения", 400, "REASON_REQUIRED");
  }

  await assertCanDecideCredit(params.session, request.increaseAmount == null ? 0 : money(request.increaseAmount));

  if (!params.approve) {
    const rejected = await prisma.limitChangeRequest.update({
      where: { id: request.id },
      data: {
        status: "rejected",
        decisionReason: reason,
        decidedByUserId: params.session.id,
        decidedAt: new Date(),
      },
    });
    await writePlatformActionLog(prisma, {
      companyId: request.companyId,
      userId: params.session.id,
      action: "shipper_credit_rejected",
      entityType: "limit_change_request",
      entityId: request.id,
      summary: `${params.session.fullName} отклонил запрос условий «${request.company.companyName}»`,
      payload: { reason },
    });
    await prisma.notification.create({
      data: {
        companyId: request.companyId,
        type: "credit_request_rejected",
        title: "Запрос по лимиту отклонён",
        body: reason,
        link: "/shipper/credit",
      },
    }).catch(() => undefined);
    return rejected;
  }

  await applyApprovedRequest(request.id, params.session, reason || "Одобрено");
  await retryAwaitingOrders(request.companyId);
  return prisma.limitChangeRequest.findUnique({ where: { id: request.id } });
}

async function applyApprovedRequest(requestId: string, session: SessionUser, reason: string) {
  await prisma.$transaction(async (tx) => {
    const request = await tx.limitChangeRequest.findUnique({ where: { id: requestId } });
    if (!request || request.status !== "pending") {
      throw new DomainError("Запрос уже рассмотрен", 409, "ALREADY_DECIDED");
    }

    let terms = await tx.shipperCreditTerms.findUnique({ where: { companyId: request.companyId } });
    if (!terms && request.type !== "one_off") {
      terms = await tx.shipperCreditTerms.create({
        data: {
          companyId: request.companyId,
          limitAmount: 0,
          defermentDays: 0,
          status: "active",
        },
      });
    }

    if (request.type === "permanent" && terms) {
      await tx.shipperCreditTerms.update({
        where: { id: terms.id },
        data: { limitAmount: money(terms.limitAmount) + money(request.increaseAmount), status: "active" },
      });
    }
    if (request.type === "temporary") {
      const until = request.validUntil;
      if (!until) throw new DomainError("У временного увеличения нет срока", 400, "TERM_REQUIRED");
      if (!terms) throw new DomainError("Сначала задайте базовые условия заказчика", 400, "NO_TERMS");
      await tx.shipperCreditTerms.update({
        where: { id: terms.id },
        data: {
          temporaryIncreaseAmount: money(terms.temporaryIncreaseAmount) + money(request.increaseAmount),
          temporaryIncreaseUntil: until,
          status: "active",
        },
      });
    }
    if (request.type === "deferment" && request.requestedDefermentDays != null) {
      if (!terms) throw new DomainError("Сначала задайте базовые условия заказчика", 400, "NO_TERMS");
      await tx.shipperCreditTerms.update({
        where: { id: terms.id },
        data: { defermentDays: request.requestedDefermentDays, status: "active" },
      });
    }

    await tx.limitChangeRequest.update({
      where: { id: request.id },
      data: {
        status: "approved",
        decisionReason: reason,
        decidedByUserId: session.id,
        decidedAt: new Date(),
      },
    });

    await writePlatformActionLog(tx, {
      companyId: request.companyId,
      userId: session.id,
      action: "shipper_credit_approved",
      entityType: "limit_change_request",
      entityId: request.id,
      summary: `${session.fullName} одобрил запрос условий`,
      payload: { type: request.type, increaseAmount: request.increaseAmount, orderIds: request.orderIds },
    });
  });

  const request = await prisma.limitChangeRequest.findUnique({ where: { id: requestId } });
  await prisma.notification.create({
    data: {
      companyId: request?.companyId,
      type: "credit_request_approved",
      title: "Запрос по лимиту одобрен",
      body: "Условия обновлены. Заявки, которые теперь проходят по лимиту, допускаются автоматически.",
      link: "/shipper/credit",
    },
  }).catch(() => undefined);
}

export async function cancelLimitChangeRequest(params: { session: SessionUser; requestId: string }) {
  const request = await prisma.limitChangeRequest.findUnique({ where: { id: params.requestId } });
  if (!request) throw new DomainError("Запрос не найден", 404, "NOT_FOUND");
  if (request.status !== "pending") throw new DomainError("Запрос уже рассмотрен", 409, "ALREADY_DECIDED");
  if (params.session.role === "shipper" && request.companyId !== params.session.companyId) {
    throw new DomainError("Доступ запрещён", 403, "FORBIDDEN");
  }
  if (params.session.role !== "shipper" && params.session.role !== "admin") {
    throw new DomainError("Доступ запрещён", 403, "FORBIDDEN");
  }
  if (params.session.role === "shipper" && request.requestedByUserId !== params.session.id) {
    const flags = await loadFinanceFlags(params.session.id);
    if (!flags.canManageFinance) {
      throw new DomainError("Отзывать можно только свой запрос", 403, "FORBIDDEN");
    }
  }
  return prisma.limitChangeRequest.update({
    where: { id: request.id },
    data: { status: "cancelled", decidedByUserId: params.session.id, decidedAt: new Date() },
  });
}

export async function retryAwaitingOrders(companyId: string) {
  const orders = await prisma.order.findMany({
    where: {
      shipperCompanyId: companyId,
      orderSource: "platform",
      markedForDeletion: false,
      OR: [{ status: "awaiting_financial_decision" }, { financialAdmission: "awaiting_decision" }],
    },
    select: { id: true },
  });
  for (const order of orders) {
    await applyFinancialAdmission(order.id);
  }
}

export async function applyFinancialAdmission(orderId: string) {
  const previous = await prisma.order.findUnique({
    where: { id: orderId },
    select: { financialAdmission: true },
  });
  const result = await applyFinancialAdmissionCore(orderId);
  if (result.financialAdmission === "admitted" && result.orderSource !== "carrier_own") {
    const { assignOpsOwnerIfEmpty } = await import("@/lib/ops-team");
    await assignOpsOwnerIfEmpty(orderId).catch(() => undefined);
    const { recordAutomation, AUTOMATION_KINDS } = await import("@/lib/automations");
    await recordAutomation({
      kind: AUTOMATION_KINDS.financial_admission,
      sourceType: "order",
      sourceId: orderId,
      targetType: "order",
      targetId: orderId,
      summary: `Заявка ${result.orderNumber} допущена в рабочий поток`,
      meta: { status: result.status },
    });
    if (previous?.financialAdmission !== "admitted") {
      const { queueShipperWebhook } = await import("@/lib/shipper-webhooks");
      queueShipperWebhook({
        companyId: result.shipperCompanyId,
        event: "order.admitted",
        orderId: orderId,
        orderNumber: result.orderNumber,
      });
    }
  }
  return result;
}

async function applyFinancialAdmissionCore(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { limitReservation: true },
  });
  if (!order) throw new DomainError("Заявка не найдена", 404, "ORDER_NOT_FOUND");

  if (order.orderSource === "carrier_own") {
    if (order.financialAdmission !== "admitted") {
      return prisma.order.update({
        where: { id: orderId },
        data: { financialAdmission: "admitted" },
      });
    }
    return order;
  }

  if (order.financialAdmission === "admitted" && order.limitReservation?.status === "reserved") {
    return order;
  }

  const terms = await prisma.shipperCreditTerms.findUnique({
    where: { companyId: order.shipperCompanyId },
  });

  if (!isPostpayTerms(terms)) {
    return prisma.order.update({
      where: { id: orderId },
      data: {
        financialAdmission: "admitted",
        ...(order.status === "awaiting_financial_decision" ? { status: "published" } : {}),
      },
    });
  }

  const amount = money(order.ratePrice);
  if (amount <= 0) {
    return prisma.order.update({
      where: { id: orderId },
      data: {
        financialAdmission: "admitted",
        ...(order.status === "awaiting_financial_decision" ? { status: "published" } : {}),
      },
    });
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM shipper_credit_terms WHERE id = ${terms!.id} FOR UPDATE`;
    const locked = await tx.shipperCreditTerms.findUnique({ where: { id: terms!.id } });
    if (!locked || !isPostpayTerms(locked)) {
      return tx.order.update({
        where: { id: orderId },
        data: { financialAdmission: "admitted" },
      });
    }

    const existing = await tx.limitReservation.findUnique({ where: { orderId } });
    if (existing?.status === "reserved") {
      return tx.order.update({
        where: { id: orderId },
        data: {
          financialAdmission: "admitted",
          ...(order.status === "awaiting_financial_decision" ? { status: "published" } : {}),
        },
      });
    }

    const used = await reservedSum(tx, locked.id);
    const extra = await oneOffExtraForOrder(tx, order.shipperCompanyId, orderId);
    const available = effectiveLimitAmount(locked) - used + extra;
    const inExecution = ["assigned", "in_progress", "completed", "docs_pending", "closed"].includes(order.status);
    if (available + 0.009 < amount && !inExecution) {
      return markAwaiting(orderId, tx);
    }

    if (existing) {
      await tx.limitReservation.update({
        where: { id: existing.id },
        data: {
          amount,
          status: "reserved",
          termsId: locked.id,
          releasedAt: null,
          consumedAt: null,
        },
      });
    } else {
      await tx.limitReservation.create({
        data: {
          orderId,
          companyId: order.shipperCompanyId,
          termsId: locked.id,
          amount,
          status: "reserved",
          idempotencyKey: `order:${orderId}:admit`,
        },
      });
    }

    await syncUsedAmount(tx, locked.id);

    return tx.order.update({
      where: { id: orderId },
      data: {
        financialAdmission: "admitted",
        ...(order.status === "awaiting_financial_decision" || order.status === "draft"
          ? { status: "published" }
          : {}),
      },
    });
  });
}

async function markAwaiting(orderId: string, db: Db = prisma) {
  return db.order.update({
    where: { id: orderId },
    data: {
      financialAdmission: "awaiting_decision",
      status: "awaiting_financial_decision",
    },
  });
}

export async function releaseLimitReservation(
  orderId: string,
  reason: "paid" | "cancelled" = "cancelled",
  db: Db = prisma
) {
  const reservation = await db.limitReservation.findUnique({ where: { orderId } });
  if (!reservation || reservation.status !== "reserved") return;

  await db.limitReservation.update({
    where: { id: reservation.id },
    data: {
      status: reason === "paid" ? "consumed" : "released",
      releasedAt: reason === "cancelled" ? new Date() : reservation.releasedAt,
      consumedAt: reason === "paid" ? new Date() : null,
    },
  });

  if (reservation.termsId) {
    await syncUsedAmount(db, reservation.termsId);
  }

  if (reason === "paid") {
    const { recordAutomation, AUTOMATION_KINDS } = await import("@/lib/automations");
    await recordAutomation(
      {
        kind: AUTOMATION_KINDS.payment_to_limit,
        sourceType: "order",
        sourceId: orderId,
        targetType: "limit_reservation",
        targetId: reservation.id,
        summary: "Лимит освобождён по оплате без повторного эффекта",
      },
      db
    );
  }
}

export async function onTripPaymentStatusChanged(tripId: string, paymentStatus: string) {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    select: { orderId: true, order: { select: { orderSource: true } } },
  });
  if (!trip || trip.order.orderSource !== "platform") return;
  if (paymentStatus === "paid") {
    await releaseLimitReservation(trip.orderId, "paid");
    return;
  }
  const reservation = await prisma.limitReservation.findUnique({ where: { orderId: trip.orderId } });
  if (reservation?.status === "consumed") {
    await applyFinancialAdmission(trip.orderId);
  }
}

export function isAdmittedForMarketplace(order: {
  status: string;
  financialAdmission?: string | null;
  orderSource?: string | null;
}) {
  if (order.orderSource === "carrier_own") return false;
  return order.status === "published" && order.financialAdmission === "admitted";
}

export async function invoiceDueDateForShipper(companyId: string, from = new Date()) {
  const terms = await prisma.shipperCreditTerms.findUnique({ where: { companyId } });
  const days = isPostpayTerms(terms) ? terms!.defermentDays : 14;
  return new Date(from.getTime() + days * 86400000);
}
