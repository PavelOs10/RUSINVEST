import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { decimalToNumber, rublesToKopecks } from "@/lib/utils";
import { recomputeFinancePaymentStatus } from "@/lib/services";
import {
  computeTripMoneyBalance,
  DEFAULT_TRIP_MONEY_ELIGIBLE_STATUSES,
  DEFAULT_TRIP_MONEY_RESERVE_STATUSES,
  defaultPaymentSourceForCategory,
  effectiveReserveStatuses,
  formatContainerLabel,
  formatTrailerLabel,
  formatVehicleLabel,
  isTripMoneyCategory,
  roundMoney,
  TRIP_MONEY_SETTLEMENT_METHOD,
  type TripMoneyBalance,
  type TripMoneyPaymentDto,
  type TripMoneyRequestDto,
  type TripMoneyRowDto,
  type TripMoneySettingsDto,
  type TripMoneySettlementDto,
  type TripMoneySupplierDto,
} from "@/lib/trip-money";

type DbClient = Prisma.TransactionClient | typeof prisma;

function moneyOf(value: unknown) {
  return decimalToNumber(value as number | { toNumber?: () => number } | null);
}

export type TripMoneyFile = {
  filePath: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
};

const tripInclude = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      orderSource: true,
      pickupCity: true,
      dropoffCity: true,
      readyDate: true,
      containerNumbers: true,
      containerTypeDetailed: true,
      ratePrice: true,
    },
  },
  assignedVehicle: {
    select: {
      id: true,
      makeModel: true,
      displayName: true,
      truckNumber: true,
      assignedTrailer: {
        select: { trailerNumber: true, truckNumber: true, displayName: true, makeModel: true },
      },
    },
  },
  financeRecord: { select: { id: true, revenueAmount: true } },
  tripMoneyLimit: true,
  tripMoneyRequests: {
    include: {
      createdBy: { select: { fullName: true } },
      payment: { include: { confirmedBy: { select: { fullName: true } } } },
    },
    orderBy: { createdAt: "desc" as const },
  },
} satisfies Prisma.TripInclude;

export type TripMoneyLoadedTrip = Prisma.TripGetPayload<{ include: typeof tripInclude }>;

export async function getTripMoneySettings(db: DbClient = prisma): Promise<TripMoneySettingsDto> {
  const row = await db.tripMoneySettings.findUnique({ where: { id: "default" } });
  const eligible = row?.eligibleTripStatuses?.length
    ? row.eligibleTripStatuses
    : [...DEFAULT_TRIP_MONEY_ELIGIBLE_STATUSES];
  const reserve = row?.reserveStatuses?.length
    ? row.reserveStatuses
    : [...DEFAULT_TRIP_MONEY_RESERVE_STATUSES];
  return {
    reserveStatuses: reserve,
    maxLimitPercentOfRate: row?.maxLimitPercentOfRate != null ? moneyOf(row.maxLimitPercentOfRate) : null,
    allowOverLimitApproval: row?.allowOverLimitApproval ?? false,
    payerLegalName: row?.payerLegalName ?? null,
    payerInn: row?.payerInn ?? null,
    eligibleTripStatuses: eligible,
  };
}

export async function ensureTripMoneySettings(db: DbClient = prisma) {
  const existing = await db.tripMoneySettings.findUnique({ where: { id: "default" } });
  if (existing) return existing;
  const platform =
    (await db.company.findFirst({
      where: { companyType: "platform_operator", companyName: { contains: "РУСИНВЕСТ", mode: "insensitive" } },
      select: { companyName: true, inn: true },
    })) ||
    (await db.company.findFirst({
      where: { companyType: "platform_operator" },
      select: { companyName: true, inn: true },
    }));
  return db.tripMoneySettings.create({
    data: {
      id: "default",
      reserveStatuses: [...DEFAULT_TRIP_MONEY_RESERVE_STATUSES],
      eligibleTripStatuses: [...DEFAULT_TRIP_MONEY_ELIGIBLE_STATUSES],
      payerLegalName: platform?.companyName ?? null,
      payerInn: platform?.inn ?? null,
    },
  });
}

export async function writeTripMoneyAudit(
  db: DbClient,
  input: {
    actorId: string;
    action: string;
    tripId?: string | null;
    requestId?: string | null;
    paymentId?: string | null;
    payload?: unknown;
  }
) {
  await db.tripMoneyAudit.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      tripId: input.tripId ?? null,
      requestId: input.requestId ?? null,
      paymentId: input.paymentId ?? null,
      payload: input.payload == null ? undefined : (input.payload as Prisma.InputJsonValue),
    },
  });
}

function accruedOf(trip: {
  revenue?: unknown;
  financeRecord?: { revenueAmount?: unknown } | null;
  order?: { ratePrice?: unknown } | null;
}) {
  return Math.max(
    0,
    moneyOf(trip.financeRecord?.revenueAmount ?? trip.revenue ?? trip.order?.ratePrice ?? 0)
  );
}

export function tripMoneyBalanceFromRequests(
  approved: number,
  requests: Array<{ amount: unknown; status: string; payment?: { status: string } | null }>,
  reserveStatuses: string[]
): TripMoneyBalance {
  let paid = 0;
  let reserved = 0;
  for (const req of requests) {
    const amount = moneyOf(req.amount);
    if (req.status === "paid" && req.payment?.status === "paid") {
      paid += amount;
      continue;
    }
    if (req.status === "paid" && !req.payment) {
      paid += amount;
      continue;
    }
    if (effectiveReserveStatuses(reserveStatuses).includes(req.status)) reserved += amount;
  }
  return computeTripMoneyBalance({ approved, paid, reserved });
}

export async function listTripMoneySuppliers(category?: string): Promise<TripMoneySupplierDto[]> {
  const rows = await prisma.tripMoneySupplier.findMany({
    where: {
      isActive: true,
      ...(category ? { category } : {}),
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return rows.map((s) => ({
    id: s.id,
    category: s.category,
    name: s.name,
    inn: s.inn,
    paymentPurposeTemplate: s.paymentPurposeTemplate,
    isRusinvestPartner: s.isRusinvestPartner,
    sortOrder: s.sortOrder,
  }));
}

export function resolveApprovedLimit(
  trip: {
    tripMoneyLimit?: { approvedAmount: unknown; enabled: boolean } | null;
    revenue?: unknown;
    financeRecord?: { revenueAmount?: unknown } | null;
    order?: { ratePrice?: unknown } | null;
  },
  settings: TripMoneySettingsDto
) {
  if (trip.tripMoneyLimit) {
    return Math.max(0, moneyOf(trip.tripMoneyLimit.approvedAmount));
  }
  if (settings.maxLimitPercentOfRate != null && settings.maxLimitPercentOfRate > 0) {
    return roundMoney((accruedOf(trip) * settings.maxLimitPercentOfRate) / 100);
  }
  return 0;
}

export function serviceAvailability(input: {
  trip: {
    carrierCompanyId?: string | null;
    status: string;
    order?: { orderSource?: string | null } | null;
    tripMoneyLimit?: { enabled: boolean; unavailableReason?: string | null } | null;
    tripMoneyRequests?: Array<{ id: string }>;
  };
  companyId: string;
  settings: TripMoneySettingsDto;
  approved: number;
}): { available: boolean; reason: string | null } {
  if (input.trip.carrierCompanyId !== input.companyId) {
    return { available: false, reason: "Рейс не относится к вашей компании." };
  }
  if (input.trip.order?.orderSource === "carrier_own") {
    return { available: false, reason: "Сервис доступен только для рейсов РУСИНВЕСТ, а не для заявок вне платформы." };
  }
  if (input.trip.tripMoneyLimit && !input.trip.tripMoneyLimit.enabled) {
    return {
      available: false,
      reason: input.trip.tripMoneyLimit.unavailableReason || "Сервис по этому рейсу отключён РУСИНВЕСТ.",
    };
  }
  const hasHistory = (input.trip.tripMoneyRequests?.length ?? 0) > 0;
  const statusOk = input.settings.eligibleTripStatuses.includes(input.trip.status);
  if (!statusOk && !hasHistory) {
    return { available: false, reason: `Сервис недоступен для текущего статуса рейса.` };
  }
  if (approvedIsMissing(input.approved) && !hasHistory) {
    return { available: false, reason: "Лимит по рейсу ещё не установлен РУСИНВЕСТ." };
  }
  return { available: true, reason: null };
}

function approvedIsMissing(approved: number) {
  return !Number.isFinite(approved) || approved <= 0;
}

export function serializePayment(
  payment: {
    id: string;
    requestId: string;
    amount: unknown;
    recipientName: string;
    recipientInn: string | null;
    purpose: string;
    paidAt: Date;
    status: string;
    paymentSource: string;
    paymentDocName: string | null;
    paymentDocNumber: string | null;
    paymentDocPath: string | null;
    payerLegalName: string | null;
    payerInn: string | null;
    confirmedBy?: { fullName: string } | null;
    externalId: string | null;
    externalSyncStatus: string | null;
  } | null
): TripMoneyPaymentDto | null {
  if (!payment) return null;
  return {
    id: payment.id,
    requestId: payment.requestId,
    amount: moneyOf(payment.amount),
    recipientName: payment.recipientName,
    recipientInn: payment.recipientInn,
    purpose: payment.purpose,
    paidAt: payment.paidAt.toISOString(),
    status: payment.status,
    paymentSource: payment.paymentSource,
    paymentDocName: payment.paymentDocName,
    paymentDocNumber: payment.paymentDocNumber,
    hasPaymentDoc: Boolean(payment.paymentDocPath),
    payerLegalName: payment.payerLegalName,
    payerInn: payment.payerInn,
    confirmedByName: payment.confirmedBy?.fullName ?? null,
    externalId: payment.externalId,
    externalSyncStatus: payment.externalSyncStatus,
  };
}

export function serializeRequest(req: {
  id: string;
  number: string;
  tripId: string;
  companyId: string;
  vehicleId: string | null;
  category: string;
  amount: unknown;
  supplierName: string;
  supplierInn: string | null;
  paymentPurpose: string;
  comment: string | null;
  relatedWorks: string | null;
  basisFileName: string | null;
  basisFilePath: string | null;
  basisUrl: string | null;
  status: string;
  rejectionReason: string | null;
  needsDataComment: string | null;
  overLimitRequested: boolean;
  createdAt: Date;
  submittedAt: Date | null;
  createdBy?: { fullName: string } | null;
  payment?: Parameters<typeof serializePayment>[0];
}): TripMoneyRequestDto {
  return {
    id: req.id,
    number: req.number,
    tripId: req.tripId,
    companyId: req.companyId,
    vehicleId: req.vehicleId,
    category: req.category,
    amount: moneyOf(req.amount),
    supplierName: req.supplierName,
    supplierInn: req.supplierInn,
    paymentPurpose: req.paymentPurpose,
    comment: req.comment,
    relatedWorks: req.relatedWorks,
    basisFileName: req.basisFileName,
    basisUrl: req.basisUrl,
    hasBasisFile: Boolean(req.basisFilePath),
    status: req.status,
    rejectionReason: req.rejectionReason,
    needsDataComment: req.needsDataComment,
    overLimitRequested: req.overLimitRequested,
    createdAt: req.createdAt.toISOString(),
    submittedAt: req.submittedAt?.toISOString() ?? null,
    createdByName: req.createdBy?.fullName ?? null,
    payment: serializePayment(req.payment ?? null),
  };
}

export function serializeTripRow(
  trip: TripMoneyLoadedTrip,
  settings: TripMoneySettingsDto,
  companyId: string
): TripMoneyRowDto {
  const approved = resolveApprovedLimit(trip, settings);
  const balance = tripMoneyBalanceFromRequests(approved, trip.tripMoneyRequests, settings.reserveStatuses);
  const availability = serviceAvailability({ trip, companyId, settings, approved: balance.approved });
  return {
    tripId: trip.id,
    orderNumber: trip.order.orderNumber,
    route: `${trip.startCity} → ${trip.endCity}`,
    startCity: trip.startCity,
    endCity: trip.endCity,
    container: formatContainerLabel(trip.order),
    vehicleLabel: formatVehicleLabel(trip.assignedVehicle),
    trailerLabel: formatTrailerLabel(trip.assignedVehicle),
    vehicleId: trip.assignedVehicleId,
    tripStatus: trip.status,
    loadingDate: trip.order.readyDate ? trip.order.readyDate.toISOString() : null,
    approved: balance.approved,
    paid: balance.paid,
    reserved: balance.reserved,
    remaining: balance.remaining,
    available: balance.available,
    usedPercent: balance.usedPercent,
    availableForService: availability.available,
    unavailableReason: availability.reason,
    hasHistory: trip.tripMoneyRequests.length > 0,
    accrued: accruedOf(trip),
  };
}

export function settlementOf(
  trip: TripMoneyLoadedTrip,
  paidByRusinvest: number,
  otherPaidRubles: number
): TripMoneySettlementDto {
  const accrued = accruedOf(trip);
  // ТЗ: к выплате = ставка − оплаченные РУСИНВЕСТ расходы. Прочие выплаты показываем отдельно.
  const due = roundMoney(Math.max(0, accrued - paidByRusinvest));
  return { accrued, paidByRusinvest, otherPaid: otherPaidRubles, due };
}

export async function loadCarrierTripMoneyTrips(companyId: string) {
  await ensureTripMoneySettings();
  const settings = await getTripMoneySettings();
  const trips = await prisma.trip.findMany({
    where: {
      carrierCompanyId: companyId,
      order: { orderSource: "platform" },
    },
    include: tripInclude,
    orderBy: { createdAt: "desc" },
  });
  const rows = trips
    .map((trip) => serializeTripRow(trip, settings, companyId))
    .filter((row) => row.availableForService || row.hasHistory);
  return { settings, trips, rows };
}

export async function loadTripMoneyTrip(tripId: string) {
  return prisma.trip.findUnique({ where: { id: tripId }, include: tripInclude });
}

async function nextRequestNumber(db: DbClient) {
  const year = new Date().getFullYear();
  const prefix = `TM-${year}-`;
  const last = await db.tripMoneyRequest.findFirst({
    where: { number: { startsWith: prefix } },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  const seq = last ? Number(last.number.slice(prefix.length)) || 0 : 0;
  return `${prefix}${String(seq + 1).padStart(4, "0")}`;
}

export async function assertCanUseTrip(tripId: string, companyId: string) {
  const trip = await loadTripMoneyTrip(tripId);
  if (!trip) throw new Error("Рейс не найден");
  if (trip.carrierCompanyId !== companyId) throw new Error("Нет доступа к рейсу");
  return trip;
}

type CreateRequestInput = {
  tripId: string;
  companyId: string;
  userId: string;
  category: string;
  amount: number;
  supplierName: string;
  supplierInn?: string | null;
  paymentPurpose: string;
  comment?: string | null;
  relatedWorks?: string | null;
  basisUrl?: string | null;
  basisFile?: TripMoneyFile | null;
  submit: boolean;
};

export async function createTripMoneyRequest(input: CreateRequestInput) {
  if (!isTripMoneyCategory(input.category)) throw new Error("Укажите категорию расхода");
  const amount = roundMoney(input.amount);
  if (!(amount > 0)) throw new Error("Укажите сумму расхода");
  if (!input.supplierName.trim()) throw new Error("Укажите поставщика / получателя");
  if (!input.paymentPurpose.trim()) throw new Error("Укажите назначение платежа");
  const hasBasis = Boolean(input.basisFile) || Boolean(input.basisUrl?.trim());
  if (input.submit && !hasBasis) throw new Error("Приложите документ-основание (файл или ссылку)");

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM trips WHERE id = ${input.tripId} FOR UPDATE`;
    const trip = await tx.trip.findUnique({
      where: { id: input.tripId },
      include: tripInclude,
    });
    if (!trip) throw new Error("Рейс не найден");
    if (trip.carrierCompanyId !== input.companyId) throw new Error("Нет доступа к рейсу");

    const settings = await getTripMoneySettings(tx);
    const approved = resolveApprovedLimit(trip, settings);
    const availability = serviceAvailability({ trip, companyId: input.companyId, settings, approved });
    if (!availability.available) throw new Error(availability.reason || "Сервис по рейсу недоступен");

    const balance = tripMoneyBalanceFromRequests(approved, trip.tripMoneyRequests, settings.reserveStatuses);
    const remaining = balance.remaining;
    let overLimit = false;
    if (!input.submit) {
      if (amount > remaining + 0.009) {
        throw new Error(
          `Сумма черновика не может превышать остаток после оплат ${remaining.toLocaleString("ru-RU")} ₽.`
        );
      }
    } else {
      const willReserve = effectiveReserveStatuses(settings.reserveStatuses).includes("pending_review");
      overLimit = willReserve && amount > balance.available + 0.009;
      if (overLimit && !settings.allowOverLimitApproval) {
        throw new Error(
          `Сумма превышает доступный остаток ${balance.available.toLocaleString("ru-RU")} ₽. Уменьшите сумму или дождитесь решения по активным заявкам.`
        );
      }
    }

    const created = await tx.tripMoneyRequest.create({
      data: {
        number: await nextRequestNumber(tx),
        tripId: trip.id,
        companyId: input.companyId,
        vehicleId: trip.assignedVehicleId,
        category: input.category,
        amount,
        supplierName: input.supplierName.trim(),
        supplierInn: input.supplierInn?.trim() || null,
        paymentPurpose: input.paymentPurpose.trim(),
        comment: input.comment?.trim() || null,
        relatedWorks: input.relatedWorks?.trim() || null,
        basisUrl: input.basisUrl?.trim() || null,
        basisFilePath: input.basisFile?.filePath,
        basisFileName: input.basisFile?.fileName,
        basisFileSize: input.basisFile?.fileSize,
        basisMimeType: input.basisFile?.mimeType,
        status: input.submit ? "pending_review" : "draft",
        overLimitRequested: Boolean(overLimit && settings.allowOverLimitApproval),
        createdByUserId: input.userId,
        submittedAt: input.submit ? new Date() : null,
      },
      include: {
        createdBy: { select: { fullName: true } },
        payment: { include: { confirmedBy: { select: { fullName: true } } } },
      },
    });

    await writeTripMoneyAudit(tx, {
      actorId: input.userId,
      action: input.submit ? "request_submitted" : "request_drafted",
      tripId: trip.id,
      requestId: created.id,
      payload: { amount, category: input.category, overLimitRequested: created.overLimitRequested },
    });

    return created;
  });
}

export async function updateTripMoneyRequest(input: {
  requestId: string;
  companyId: string;
  userId: string;
  action: "submit" | "cancel" | "update_draft";
  category?: string;
  amount?: number;
  supplierName?: string;
  supplierInn?: string | null;
  paymentPurpose?: string;
  comment?: string | null;
  relatedWorks?: string | null;
  basisUrl?: string | null;
  basisFile?: TripMoneyFile | null;
}) {
  return prisma.$transaction(async (tx) => {
    const req = await tx.tripMoneyRequest.findUnique({
      where: { id: input.requestId },
      include: { trip: { include: tripInclude }, payment: true },
    });
    if (!req || req.companyId !== input.companyId) throw new Error("Заявка не найдена");

    if (input.action === "cancel") {
      if (req.status === "paid") throw new Error("Оплаченную заявку нельзя отменить");
      if (req.status === "cancelled") return req;
      const updated = await tx.tripMoneyRequest.update({
        where: { id: req.id },
        data: { status: "cancelled", cancelledAt: new Date() },
        include: {
          createdBy: { select: { fullName: true } },
          payment: { include: { confirmedBy: { select: { fullName: true } } } },
        },
      });
      await writeTripMoneyAudit(tx, {
        actorId: input.userId,
        action: "request_cancelled",
        tripId: req.tripId,
        requestId: req.id,
      });
      return updated;
    }

    const editable = req.status === "draft" || req.status === "needs_data";
    if (!editable) throw new Error("Заявку в текущем статусе нельзя изменить");

    const category = input.category ?? req.category;
    if (!isTripMoneyCategory(category)) throw new Error("Укажите категорию расхода");
    const amount = roundMoney(input.amount ?? decimalToNumber(req.amount));
    if (!(amount > 0)) throw new Error("Укажите сумму расхода");

    const submit = input.action === "submit" || req.status === "needs_data";
    if (submit) {
      const hasBasis =
        Boolean(input.basisFile) ||
        Boolean(input.basisUrl?.trim() || req.basisUrl) ||
        Boolean(req.basisFilePath);
      if (!hasBasis) throw new Error("Приложите документ-основание (файл или ссылку)");
    }

    await tx.$queryRaw`SELECT id FROM trips WHERE id = ${req.tripId} FOR UPDATE`;
    const trip = await tx.trip.findUnique({ where: { id: req.tripId }, include: tripInclude });
    if (!trip) throw new Error("Рейс не найден");
    const settings = await getTripMoneySettings(tx);
    const approved = resolveApprovedLimit(trip, settings);
    const others = trip.tripMoneyRequests.filter((r) => r.id !== req.id);
    const balance = tripMoneyBalanceFromRequests(approved, others, settings.reserveStatuses);
    const nextStatus = submit ? "pending_review" : "draft";
    const remaining = balance.remaining;
    let over = false;
    if (!submit) {
      if (amount > remaining + 0.009) {
        throw new Error(
          `Сумма черновика не может превышать остаток после оплат ${remaining.toLocaleString("ru-RU")} ₽.`
        );
      }
    } else {
      const willReserve = effectiveReserveStatuses(settings.reserveStatuses).includes(nextStatus);
      over = willReserve && amount > balance.available + 0.009;
      if (over && !settings.allowOverLimitApproval) {
        throw new Error(
          `Сумма превышает доступный остаток ${balance.available.toLocaleString("ru-RU")} ₽.`
        );
      }
    }

    const updated = await tx.tripMoneyRequest.update({
      where: { id: req.id },
      data: {
        category,
        amount,
        supplierName: (input.supplierName ?? req.supplierName).trim(),
        supplierInn: input.supplierInn !== undefined ? input.supplierInn?.trim() || null : req.supplierInn,
        paymentPurpose: (input.paymentPurpose ?? req.paymentPurpose).trim(),
        comment: input.comment !== undefined ? input.comment?.trim() || null : req.comment,
        relatedWorks: input.relatedWorks !== undefined ? input.relatedWorks?.trim() || null : req.relatedWorks,
        basisUrl: input.basisUrl !== undefined ? input.basisUrl?.trim() || null : req.basisUrl,
        ...(input.basisFile
          ? {
              basisFilePath: input.basisFile.filePath,
              basisFileName: input.basisFile.fileName,
              basisFileSize: input.basisFile.fileSize,
              basisMimeType: input.basisFile.mimeType,
            }
          : {}),
        status: nextStatus,
        overLimitRequested: Boolean(over && settings.allowOverLimitApproval),
        submittedAt: submit ? new Date() : req.submittedAt,
        needsDataComment: submit ? null : req.needsDataComment,
      },
      include: {
        createdBy: { select: { fullName: true } },
        payment: { include: { confirmedBy: { select: { fullName: true } } } },
      },
    });

    await writeTripMoneyAudit(tx, {
      actorId: input.userId,
      action: submit ? "request_submitted" : "request_updated",
      tripId: req.tripId,
      requestId: req.id,
      payload: { amount, status: nextStatus },
    });

    return updated;
  });
}

export async function reviewTripMoneyRequest(input: {
  requestId: string;
  actorId: string;
  action: "approve" | "needs_data" | "reject";
  comment?: string | null;
}) {
  const req = await prisma.tripMoneyRequest.findUnique({ where: { id: input.requestId } });
  if (!req) throw new Error("Заявка не найдена");
  if (!["pending_review", "needs_data", "to_pay"].includes(req.status)) {
    throw new Error("Заявку в текущем статусе нельзя согласовать");
  }
  if (input.action === "reject" && !input.comment?.trim()) {
    throw new Error("Укажите причину отклонения");
  }
  if (input.action === "needs_data" && !input.comment?.trim()) {
    throw new Error("Укажите, какие данные нужны");
  }

  const status = input.action === "approve" ? "to_pay" : input.action === "needs_data" ? "needs_data" : "rejected";
  const updated = await prisma.tripMoneyRequest.update({
    where: { id: req.id },
    data: {
      status,
      reviewedByUserId: input.actorId,
      reviewedAt: new Date(),
      rejectionReason: status === "rejected" ? input.comment!.trim() : null,
      needsDataComment: status === "needs_data" ? input.comment!.trim() : null,
    },
    include: {
      createdBy: { select: { fullName: true } },
      payment: { include: { confirmedBy: { select: { fullName: true } } } },
      trip: { select: { order: { select: { orderNumber: true } } } },
    },
  });

  await writeTripMoneyAudit(prisma, {
    actorId: input.actorId,
    action: `request_${input.action}`,
    tripId: req.tripId,
    requestId: req.id,
    payload: { comment: input.comment ?? null, status },
  });

  const titles = {
    approve: "Расход одобрен к оплате",
    needs_data: "Нужны данные по расходу",
    reject: "Расход не согласован",
  } as const;

  await prisma.notification.create({
    data: {
      companyId: req.companyId,
      type: "trip_money",
      title: titles[input.action],
      body: `Заявка ${req.number} по рейсу ${updated.trip.order.orderNumber}`,
      link: `/carrier/financing/express?tripId=${req.tripId}&requestId=${req.id}`,
    },
  });

  return updated;
}

export async function payTripMoneyRequest(input: {
  requestId: string;
  actorId: string;
  paymentSource?: string;
  paymentDocNumber?: string | null;
  paymentFile?: TripMoneyFile | null;
  generatedDoc?: TripMoneyFile | null;
  externalId?: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    const req = await tx.tripMoneyRequest.findUnique({
      where: { id: input.requestId },
      include: { payment: true, trip: { include: { financeRecord: true, order: true } } },
    });
    if (!req) throw new Error("Заявка не найдена");
    if (req.payment && req.payment.status === "paid") throw new Error("Расход уже оплачен");
    if (!["to_pay", "pending_review"].includes(req.status)) {
      throw new Error("Оплатить можно только согласованный расход");
    }

    await tx.$queryRaw`SELECT id FROM trips WHERE id = ${req.tripId} FOR UPDATE`;

    await ensureTripMoneySettings(tx);
    const settings = await getTripMoneySettings(tx);
    let finance = req.trip.financeRecord;
    if (!finance) {
      const revenue = decimalToNumber(req.trip.revenue ?? req.trip.order.ratePrice ?? 0);
      finance = await tx.financeRecord.create({
        data: {
          tripId: req.tripId,
          revenueAmount: revenue,
          paymentStatus: "unpaid",
        },
      });
    }

    const amountKopecks = rublesToKopecks(decimalToNumber(req.amount));
    const settlement = await tx.payment.create({
      data: {
        financeRecordId: finance.id,
        tripId: req.tripId,
        amountKopecks,
        method: TRIP_MONEY_SETTLEMENT_METHOD,
        paidAt: new Date(),
        createdByUserId: input.actorId,
        payerName: settings.payerLegalName,
        documentNumber: input.paymentDocNumber || req.number,
        comment: `Оплата расхода поставщику ${req.supplierName} · ${req.paymentPurpose} (зачёт по рейсу)`,
      },
    });

    const file = input.paymentFile || input.generatedDoc || null;
    const payment = await tx.tripMoneyPayment.create({
      data: {
        requestId: req.id,
        tripId: req.tripId,
        vehicleId: req.vehicleId,
        companyId: req.companyId,
        amount: req.amount,
        recipientName: req.supplierName,
        recipientInn: req.supplierInn,
        purpose: req.paymentPurpose,
        status: "paid",
        paymentSource: input.paymentSource || defaultPaymentSourceForCategory(req.category),
        paymentDocPath: file?.filePath,
        paymentDocName: file?.fileName,
        paymentDocSize: file?.fileSize,
        paymentDocMime: file?.mimeType,
        paymentDocNumber: input.paymentDocNumber || req.number,
        payerLegalName: settings.payerLegalName,
        payerInn: settings.payerInn,
        confirmedByUserId: input.actorId,
        externalId: input.externalId ?? null,
        externalSyncStatus: input.externalId ? "synced" : null,
        settlementPaymentId: settlement.id,
      },
      include: { confirmedBy: { select: { fullName: true } } },
    });

    const updated = await tx.tripMoneyRequest.update({
      where: { id: req.id },
      data: {
        status: "paid",
        reviewedByUserId: input.actorId,
        reviewedAt: new Date(),
      },
      include: {
        createdBy: { select: { fullName: true } },
        payment: { include: { confirmedBy: { select: { fullName: true } } } },
      },
    });

    await writeTripMoneyAudit(tx, {
      actorId: input.actorId,
      action: "request_paid",
      tripId: req.tripId,
      requestId: req.id,
      paymentId: payment.id,
      payload: {
        amount: decimalToNumber(req.amount),
        recipient: req.supplierName,
        settlementPaymentId: settlement.id,
      },
    });

    await tx.notification.create({
      data: {
        companyId: req.companyId,
        type: "trip_money",
        title: "Расход оплачен поставщику",
        body: `${req.number}: ${req.supplierName}, ${decimalToNumber(req.amount).toLocaleString("ru-RU")} ₽`,
        link: `/carrier/financing/express?tripId=${req.tripId}&requestId=${req.id}`,
      },
    });

    return { request: updated, payment, settlementPaymentId: settlement.id, tripId: req.tripId };
  }).then(async (result) => {
    await recomputeFinancePaymentStatus(result.tripId);
    const { syncNominalAccountFromModules } = await import("@/lib/nominal-account");
    const req = await prisma.tripMoneyRequest.findUnique({ where: { id: result.request.id }, select: { companyId: true } });
    if (req?.companyId) await syncNominalAccountFromModules(req.companyId);
    if (result.request.category === "gsm" && result.request.vehicleId) {
      const { ingestFuelFromTripMoney } = await import("@/lib/fuel-control-service");
      await ingestFuelFromTripMoney({
        companyId: result.request.companyId,
        actor: { id: input.actorId, name: result.payment.confirmedBy?.fullName || "РУСИНВЕСТ" },
        paymentId: result.payment.id,
        request: {
          category: result.request.category,
          amount: result.request.amount,
          supplierName: result.request.supplierName,
          paymentPurpose: result.request.paymentPurpose,
          vehicleId: result.request.vehicleId,
          tripId: result.request.tripId,
        },
      }).catch(() => undefined);
    }
    return result;
  });
}

export async function refundTripMoneyPayment(input: {
  requestId: string;
  actorId: string;
  reason?: string | null;
}) {
  const result = await prisma.$transaction(async (tx) => {
    const req = await tx.tripMoneyRequest.findUnique({
      where: { id: input.requestId },
      include: { payment: true },
    });
    if (!req?.payment || req.payment.status !== "paid") throw new Error("Оплаченный расход не найден");

    if (req.payment.settlementPaymentId) {
      await tx.paymentChange.create({
        data: {
          tripId: req.tripId,
          paymentId: req.payment.settlementPaymentId,
          actorId: input.actorId,
          action: "trip_money_refund",
          payload: JSON.stringify({ requestId: req.id, reason: input.reason ?? null }),
        },
      });
      await tx.payment.delete({ where: { id: req.payment.settlementPaymentId } });
    }

    const payment = await tx.tripMoneyPayment.update({
      where: { id: req.payment.id },
      data: {
        status: "refunded",
        refundedAt: new Date(),
        refundReason: input.reason?.trim() || null,
        settlementPaymentId: null,
      },
    });

    await tx.tripMoneyRequest.update({
      where: { id: req.id },
      data: { status: "cancelled", cancelledAt: new Date() },
    });

    await writeTripMoneyAudit(tx, {
      actorId: input.actorId,
      action: "payment_refunded",
      tripId: req.tripId,
      requestId: req.id,
      paymentId: payment.id,
      payload: { reason: input.reason ?? null },
    });

    return { tripId: req.tripId, payment };
  });

  await recomputeFinancePaymentStatus(result.tripId);
  const { syncNominalAccountFromModules } = await import("@/lib/nominal-account");
  const req = await prisma.tripMoneyRequest.findUnique({ where: { id: input.requestId }, select: { companyId: true } });
  if (req?.companyId) await syncNominalAccountFromModules(req.companyId);
  return result;
}

export async function upsertTripMoneyLimit(input: {
  tripId: string;
  actorId: string;
  approvedAmount: number;
  enabled?: boolean;
  unavailableReason?: string | null;
}) {
  const amount = roundMoney(input.approvedAmount);
  if (!(amount >= 0)) throw new Error("Укажите одобренный лимит");
  const trip = await prisma.trip.findUnique({
    where: { id: input.tripId },
    select: { id: true, carrierCompanyId: true },
  });
  if (!trip?.carrierCompanyId) throw new Error("Рейс не найден или не назначен перевозчику");

  const limit = await prisma.tripMoneyLimit.upsert({
    where: { tripId: trip.id },
    create: {
      tripId: trip.id,
      companyId: trip.carrierCompanyId,
      approvedAmount: amount,
      enabled: input.enabled ?? true,
      unavailableReason: input.unavailableReason?.trim() || null,
      createdByUserId: input.actorId,
    },
    update: {
      approvedAmount: amount,
      enabled: input.enabled ?? true,
      unavailableReason: input.unavailableReason?.trim() || null,
    },
  });

  await writeTripMoneyAudit(prisma, {
    actorId: input.actorId,
    action: "limit_updated",
    tripId: trip.id,
    payload: { approvedAmount: amount, enabled: limit.enabled, unavailableReason: limit.unavailableReason },
  });

  return limit;
}

export type CompanyTripMoneyFinancing = {
  limit: number;
  used: number;
  reserved: number;
  available: number;
  paid: number;
};

/** Компания: лимит «деньги на рейс», оплачено, резерв и доступный остаток. */
export async function companyTripMoneyFinancing(companyId: string): Promise<CompanyTripMoneyFinancing> {
  const settings = await getTripMoneySettings();
  const reserve = effectiveReserveStatuses(settings.reserveStatuses);
  const [limitAgg, paidAgg, reservedAgg] = await Promise.all([
    prisma.tripMoneyLimit.aggregate({
      where: { companyId },
      _sum: { approvedAmount: true },
    }),
    prisma.tripMoneyPayment.aggregate({
      where: { companyId, status: "paid" },
      _sum: { amount: true },
    }),
    prisma.tripMoneyRequest.aggregate({
      where: { companyId, status: { in: reserve } },
      _sum: { amount: true },
    }),
  ]);
  const limit = roundMoney(moneyOf(limitAgg._sum.approvedAmount));
  const paid = roundMoney(moneyOf(paidAgg._sum.amount));
  const reserved = roundMoney(moneyOf(reservedAgg._sum.amount));
  const used = roundMoney(paid + reserved);
  const available = limit > 0 ? roundMoney(Math.max(0, limit - used)) : 0;
  return { limit, used, reserved, available, paid };
}

export async function vehicleTripMoneyCosts(companyId: string) {
  const payments = await prisma.tripMoneyPayment.findMany({
    where: { companyId, status: "paid", vehicleId: { not: null } },
    select: {
      vehicleId: true,
      amount: true,
      request: { select: { category: true } },
    },
  });
  const byVehicle = new Map<string, { total: number; byCategory: Record<string, number> }>();
  for (const p of payments) {
    if (!p.vehicleId) continue;
    const cur = byVehicle.get(p.vehicleId) || { total: 0, byCategory: {} };
    const amount = decimalToNumber(p.amount);
    cur.total = roundMoney(cur.total + amount);
    const cat = p.request.category;
    cur.byCategory[cat] = roundMoney((cur.byCategory[cat] || 0) + amount);
    byVehicle.set(p.vehicleId, cur);
  }
  return byVehicle;
}
