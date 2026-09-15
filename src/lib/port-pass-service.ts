import { Prisma, type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { decimalToNumber } from "@/lib/utils";
import { resolveSessionDriver } from "@/lib/inspection-service";
import { getOrCreateNominalAccount, recordLedgerEvent, recomputeAccountBalances } from "@/lib/nominal-account";
import {
  ACTIVE_PASS_STATUSES,
  HISTORY_PASS_STATUSES,
  OPEN_PASS_STATUSES,
  PORT_PASS_PAYMENT_STATUSES,
  PORT_PASS_STATUSES,
  catalogPrice,
  daysUntil,
  isPassExpired,
  isPassExpiring,
  objectsForPassType,
  passObjectLabel,
  requiredDocsForPass,
  tripLooksLikePortAccess,
  type PortPassRequiredDoc,
} from "@/lib/port-pass-options";

export const PASS_INCLUDE = {
  vehicle: {
    select: {
      id: true,
      truckNumber: true,
      displayName: true,
      vin: true,
      makeModel: true,
      make: true,
      model: true,
      stsSeries: true,
      stsNumber: true,
      assignedTrailerId: true,
      assignedTrailer: { select: { id: true, truckNumber: true, trailerNumber: true, displayName: true, vin: true } },
      driver: { select: { id: true, fullName: true } },
    },
  },
  trailer: {
    select: { id: true, truckNumber: true, trailerNumber: true, displayName: true, vin: true, stsSeries: true, stsNumber: true },
  },
  driver: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      licenseNumber: true,
      phones: { select: { phone: true }, take: 2 },
      identityDocuments: true,
      assignedVehicleId: true,
    },
  },
  trip: {
    select: {
      id: true,
      status: true,
      startCity: true,
      endCity: true,
      order: { select: { orderNumber: true, carrierInternalNumber: true, pickupType: true, pickupCity: true } },
    },
  },
  statusLog: { orderBy: { createdAt: "asc" as const } },
  comments: { orderBy: { createdAt: "asc" as const } },
  payments: { orderBy: { createdAt: "asc" as const } },
  company: { select: { id: true, companyName: true } },
} satisfies Prisma.PortPassInclude;

export type PassWithRelations = Prisma.PortPassGetPayload<{ include: typeof PASS_INCLUDE }>;

export type DocCheck = PortPassRequiredDoc & {
  ready: boolean;
  state: "ready" | "expiring" | "expired" | "missing";
  detail: string;
  expiryDate?: string | null;
};

export type StoredPassFile = {
  fileName: string;
  filePath: string;
  fileSize: number;
  mimeType?: string;
  kind?: string;
  uploadedAt?: string;
};

function asDate(v?: string | Date | null) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isExpired(d?: Date | string | null) {
  const dt = asDate(d);
  if (!dt) return false;
  return dt.getTime() < Date.now();
}

function docStateFromExpiry(expiry?: Date | string | null): { state: "ready" | "expiring" | "expired"; detail: string } {
  const dt = asDate(expiry);
  if (!dt) return { state: "ready", detail: "Актуален" };
  const left = daysUntil(dt);
  if (left != null && left < 0) return { state: "expired", detail: "Просрочен" };
  if (left != null && left <= 30) return { state: "expiring", detail: `Истекает через ${left} дн.` };
  return { state: "ready", detail: "Актуален" };
}

export function serializePass(p: PassWithRelations, extras?: { docs?: DocCheck[]; duplicateOf?: { id: string; passNumber: string } | null }) {
  const amount = p.amount != null ? decimalToNumber(p.amount) : null;
  const amountPaid = p.amountPaid != null ? decimalToNumber(p.amountPaid) : 0;
  const expired = isPassExpired(p.validTo, p.status);
  const daysLeft = daysUntil(p.validTo);
  const expiring = isPassExpiring(p.validTo, 30, p.status) && !expired;
  const docs = extras?.docs;
  return {
    ...p,
    amount,
    amountPaid,
    remaining: amount != null ? Math.max(0, Math.round((amount - amountPaid) * 100) / 100) : null,
    daysLeft,
    expired,
    expiring,
    tripNumber: p.trip?.order?.carrierInternalNumber || p.trip?.order?.orderNumber || null,
    payments: p.payments.map((pay) => ({
      ...pay,
      amount: decimalToNumber(pay.amount),
      refundAmount: pay.refundAmount != null ? decimalToNumber(pay.refundAmount) : null,
    })),
    docsReady: docs ? docs.filter((d) => d.ready).length : null,
    docsTotal: docs ? docs.length : null,
    docs,
    duplicateOf: extras?.duplicateOf ?? null,
  };
}

export async function generatePassNumber() {
  const last = await prisma.portPass.findFirst({
    where: { passNumber: { startsWith: "PASS-" } },
    orderBy: { passNumber: "desc" },
    select: { passNumber: true },
  });
  const n = last?.passNumber?.match(/PASS-(\d+)/)?.[1];
  const next = (n ? Number(n) : 0) + 1;
  return `PASS-${String(next).padStart(6, "0")}`;
}

export async function resolvePassScope(session: SessionUser) {
  const driver = await resolveSessionDriver(session);
  return {
    isAdmin: session.role === "admin",
    isDriver: session.role === "driver_light",
    driverId: driver?.id || null,
    assignedVehicleId: driver?.assignedVehicleId || null,
  };
}

export function canWritePass(session: SessionUser) {
  return (["carrier_owner", "admin", "driver_light"] as UserRole[]).includes(session.role);
}

export function canManageCompanyPasses(session: SessionUser) {
  return session.role === "carrier_owner" || session.role === "admin";
}

export async function assertPassAccess(session: SessionUser, pass: { companyId: string; driverId: string | null; vehicleId: string | null }) {
  const scope = await resolvePassScope(session);
  if (scope.isAdmin) return scope;
  if (pass.companyId !== session.companyId) throw new Error("FORBIDDEN");
  if (scope.isDriver) {
    const own =
      (pass.driverId && pass.driverId === scope.driverId) ||
      (pass.vehicleId && pass.vehicleId === scope.assignedVehicleId);
    if (!own) throw new Error("FORBIDDEN");
  }
  return scope;
}

export async function companyPassWhere(session: SessionUser, adminAll = false): Promise<Prisma.PortPassWhereInput> {
  const scope = await resolvePassScope(session);
  if (scope.isAdmin && adminAll) return {};
  const where: Prisma.PortPassWhereInput = { companyId: session.companyId };
  if (scope.isDriver) {
    where.OR = [
      scope.driverId ? { driverId: scope.driverId } : undefined,
      scope.assignedVehicleId ? { vehicleId: scope.assignedVehicleId } : undefined,
    ].filter(Boolean) as Prisma.PortPassWhereInput[];
    if (!where.OR?.length) where.id = "__none__";
  }
  return where;
}

export async function checkRequiredDocs(input: {
  passType: string;
  objectType: string;
  driverId?: string | null;
  vehicleId?: string | null;
  trailerId?: string | null;
  extraFiles?: StoredPassFile[];
}): Promise<DocCheck[]> {
  const required = requiredDocsForPass({
    passType: input.passType,
    objectType: input.objectType,
    hasTrailer: Boolean(input.trailerId) || input.objectType === "truck_trailer",
  });

  const [driver, vehicle, trailer, vehicleDocs, trailerDocs, driverDocs] = await Promise.all([
    input.driverId
      ? prisma.driver.findFirst({
          where: { id: input.driverId },
          include: { identityDocuments: true },
        })
      : Promise.resolve(null),
    input.vehicleId ? prisma.vehicle.findFirst({ where: { id: input.vehicleId } }) : Promise.resolve(null),
    input.trailerId ? prisma.vehicle.findFirst({ where: { id: input.trailerId } }) : Promise.resolve(null),
    input.vehicleId
      ? prisma.document.findMany({
          where: { entityId: input.vehicleId, documentType: { in: ["vehicle_sts", "vehicle_pts", "osago"] } },
          orderBy: { uploadedAt: "desc" },
        })
      : Promise.resolve([]),
    input.trailerId
      ? prisma.document.findMany({
          where: { entityId: input.trailerId, documentType: { in: ["vehicle_sts", "vehicle_pts"] } },
          orderBy: { uploadedAt: "desc" },
        })
      : Promise.resolve([]),
    input.driverId
      ? prisma.document.findMany({
          where: {
            entityId: input.driverId,
            documentType: { in: ["identity_scan", "power_of_attorney"] },
          },
          orderBy: { uploadedAt: "desc" },
        })
      : Promise.resolve([]),
  ]);

  const extra = input.extraFiles || [];

  return required.map((req) => {
    const extraHit = extra.find((f) => f.kind === req.key);
    if (req.kind === "identity" && driver) {
      const ident = driver.identityDocuments.find((d) => d.documentType === req.identityType);
      const scanFile = driverDocs.find((d) => {
        if (d.documentType !== (req.documentType || "identity_scan")) return false;
        if (d.copyKind && d.copyKind !== req.key) return false;
        return true;
      });
      if (ident?.number && !isExpired(ident.expiryDate)) {
        const st = docStateFromExpiry(ident.expiryDate);
        return {
          ...req,
          ready: true,
          state: st.state,
          detail: st.detail,
          expiryDate: ident.expiryDate ? ident.expiryDate.toISOString() : null,
        };
      }
      if (ident?.number && isExpired(ident.expiryDate)) {
        return {
          ...req,
          ready: false,
          state: "expired" as const,
          detail: "Срок действия истёк — загрузите актуальный документ",
          expiryDate: ident.expiryDate ? ident.expiryDate.toISOString() : null,
        };
      }
      if (scanFile && !isExpired(scanFile.expiryDate)) {
        const st = docStateFromExpiry(scanFile.expiryDate);
        return {
          ...req,
          ready: true,
          state: st.state,
          detail: st.detail,
          expiryDate: scanFile.expiryDate ? scanFile.expiryDate.toISOString() : null,
        };
      }
    }

    if (req.entity === "vehicle" && vehicle) {
      const stsFilled = Boolean(vehicle.stsSeries || vehicle.stsNumber);
      const file = vehicleDocs.find((d) => d.documentType === req.documentType);
      if ((stsFilled || file) && !isExpired(file?.expiryDate)) {
        const st = docStateFromExpiry(file?.expiryDate);
        return {
          ...req,
          ready: true,
          state: st.state,
          detail: file ? st.detail : "Реквизиты СТС есть в карточке ТС",
          expiryDate: file?.expiryDate ? file.expiryDate.toISOString() : null,
        };
      }
      if (file && isExpired(file.expiryDate)) {
        return {
          ...req,
          ready: false,
          state: "expired" as const,
          detail: "Срок действия истёк — загрузите актуальный документ",
          expiryDate: file.expiryDate ? file.expiryDate.toISOString() : null,
        };
      }
    }

    if (req.entity === "trailer" && trailer) {
      const stsFilled = Boolean(trailer.stsSeries || trailer.stsNumber);
      const file = trailerDocs.find((d) => d.documentType === req.documentType);
      if ((stsFilled || file) && !isExpired(file?.expiryDate)) {
        return {
          ...req,
          ready: true,
          state: "ready" as const,
          detail: file ? "Документ найден — загружен и актуален" : "Реквизиты СТС есть в карточке прицепа",
        };
      }
    }

    if (req.documentType === "power_of_attorney") {
      const file = driverDocs.find((d) => d.documentType === "power_of_attorney") || extraHit;
      if (file) {
        return { ...req, ready: true, state: "ready" as const, detail: "Загружен" };
      }
    }

    if (extraHit) {
      return { ...req, ready: true, state: "ready" as const, detail: "Загружен" };
    }

    return { ...req, ready: false, state: "missing" as const, detail: "Не найден — загрузите документ" };
  });
}

export async function findDuplicatePass(input: {
  companyId: string;
  passType: string;
  portObject?: string | null;
  driverId?: string | null;
  vehicleId?: string | null;
  trailerId?: string | null;
  validFrom: Date;
  validTo: Date;
  excludeId?: string;
}) {
  const or: Prisma.PortPassWhereInput[] = [];
  if (input.vehicleId) or.push({ vehicleId: input.vehicleId });
  if (input.driverId) or.push({ driverId: input.driverId });
  if (input.trailerId) or.push({ trailerId: input.trailerId });
  if (!or.length) return null;

  return prisma.portPass.findFirst({
    where: {
      companyId: input.companyId,
      passType: input.passType,
      portObject: input.portObject || undefined,
      status: { in: [...OPEN_PASS_STATUSES] },
      validTo: { gte: input.validFrom },
      validFrom: { lte: input.validTo },
      ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
      OR: or,
    },
    select: { id: true, passNumber: true, validFrom: true, validTo: true, status: true },
    orderBy: { validTo: "desc" },
  });
}

export async function notifyCompanyOwners(input: {
  companyId: string;
  type: string;
  title: string;
  body: string;
  link: string;
  extraUserIds?: string[];
}) {
  const users = await prisma.user.findMany({
    where: { companyId: input.companyId, status: "active", role: { in: ["carrier_owner", "driver_light"] } },
    select: { id: true, role: true },
  });
  const ids = new Set(users.filter((u) => u.role === "carrier_owner").map((u) => u.id));
  for (const extra of input.extraUserIds || []) ids.add(extra);
  if (!ids.size) return;
  await prisma.notification.createMany({
    data: [...ids].map((userId) => ({
      userId,
      companyId: input.companyId,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link,
    })),
  });
}

export async function findDriverUserIds(companyId: string, driverId?: string | null) {
  if (!driverId) return [];
  const driver = await prisma.driver.findFirst({
    where: { id: driverId, companyId },
    select: { phone: true },
  });
  if (!driver?.phone) return [];
  const users = await prisma.user.findMany({
    where: { companyId, role: "driver_light", status: "active", phone: driver.phone },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

export async function notifyPassStakeholders(input: {
  companyId: string;
  passId: string;
  passNumber: string;
  driverId?: string | null;
  type: string;
  title: string;
  body: string;
}) {
  const owners = await prisma.user.findMany({
    where: { companyId: input.companyId, status: "active", role: "carrier_owner" },
    select: { id: true },
  });
  const driverIds = await findDriverUserIds(input.companyId, input.driverId);
  const rows = [
    ...owners.map((u) => ({
      userId: u.id,
      companyId: input.companyId,
      type: input.type,
      title: input.title,
      body: input.body,
      link: `/carrier/fleet/port-pass?id=${input.passId}`,
    })),
    ...driverIds.map((userId) => ({
      userId,
      companyId: input.companyId,
      type: input.type,
      title: input.title,
      body: input.body,
      link: `/driver/port-pass?id=${input.passId}`,
    })),
  ];
  if (rows.length) await prisma.notification.createMany({ data: rows });
}

export async function notifyAdmins(input: { type: string; title: string; body: string; link: string }) {
  const admins = await prisma.user.findMany({
    where: { role: "admin", status: "active" },
    select: { id: true },
  });
  if (!admins.length) return;
  await prisma.notification.createMany({
    data: admins.map((u) => ({
      userId: u.id,
      role: "admin",
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link,
    })),
  });
}

export async function attachPassExpense(pass: {
  id: string;
  companyId: string;
  passNumber: string;
  amount: Prisma.Decimal | number | null;
  vehicleId: string | null;
  tripId: string | null;
  vehicleExpenseId: string | null;
}) {
  const amount = pass.amount == null ? 0 : typeof pass.amount === "number" ? pass.amount : decimalToNumber(pass.amount);
  if (amount <= 0) return null;

  const firstTime = !pass.vehicleExpenseId;

  if (pass.tripId && firstTime) {
    const trip = await prisma.trip.findUnique({
      where: { id: pass.tripId },
      include: { financeRecord: true, order: { select: { ratePrice: true } } },
    });
    if (trip) {
      const prev = trip.financeRecord?.extraCosts ? decimalToNumber(trip.financeRecord.extraCosts) : 0;
      await prisma.financeRecord.upsert({
        where: { tripId: trip.id },
        create: {
          tripId: trip.id,
          revenueAmount: trip.revenue ?? trip.order.ratePrice ?? 0,
          extraCosts: amount,
          paymentStatus: "unpaid",
        },
        update: { extraCosts: prev + amount },
      });
    }
  }

  if (!pass.vehicleId) return null;
  if (pass.vehicleExpenseId) {
    await prisma.vehicleExpense.update({
      where: { id: pass.vehicleExpenseId },
      data: { amount, tripId: pass.tripId },
    });
    return pass.vehicleExpenseId;
  }
  const expense = await prisma.vehicleExpense.create({
    data: {
      companyId: pass.companyId,
      vehicleId: pass.vehicleId,
      tripId: pass.tripId,
      category: "port_pass",
      title: `Пропуск ${pass.passNumber}`,
      amount,
      occurredAt: new Date(),
    },
  });
  await prisma.portPass.update({ where: { id: pass.id }, data: { vehicleExpenseId: expense.id } });
  return expense.id;
}

export async function reversePassExpense(pass: {
  id: string;
  amount: Prisma.Decimal | number | null;
  tripId: string | null;
  vehicleExpenseId: string | null;
  refundAmount: number;
}) {
  if (pass.vehicleExpenseId && pass.refundAmount > 0) {
    const exp = await prisma.vehicleExpense.findUnique({ where: { id: pass.vehicleExpenseId } });
    if (exp) {
      const next = Math.max(0, decimalToNumber(exp.amount) - pass.refundAmount);
      await prisma.vehicleExpense.update({ where: { id: exp.id }, data: { amount: next } });
    }
  }
  if (pass.tripId && pass.refundAmount > 0) {
    const fr = await prisma.financeRecord.findUnique({ where: { tripId: pass.tripId } });
    if (fr?.extraCosts) {
      const next = Math.max(0, decimalToNumber(fr.extraCosts) - pass.refundAmount);
      await prisma.financeRecord.update({ where: { tripId: pass.tripId }, data: { extraCosts: next } });
    }
  }
}

export async function payPassFromNominal(input: {
  session: SessionUser;
  passId: string;
  amount?: number;
}) {
  const pass = await prisma.portPass.findFirst({ where: { id: input.passId }, include: PASS_INCLUDE });
  if (!pass) throw new Error("Пропуск не найден");
  await assertPassAccess(input.session, pass);
  if (!canManageCompanyPasses(input.session)) throw new Error("FORBIDDEN");
  if (pass.amount == null) throw new Error("Стоимость ещё не рассчитана");

  const amount = decimalToNumber(pass.amount);
  const paid = pass.amountPaid != null ? decimalToNumber(pass.amountPaid) : 0;
  const remaining = Math.max(0, Math.round((amount - paid) * 100) / 100);
  const payAmt = input.amount != null ? Math.min(remaining, input.amount) : remaining;
  if (payAmt <= 0) throw new Error("Оплачивать нечего");

  const account = await getOrCreateNominalAccount(pass.companyId);
  await recomputeAccountBalances(account.id);
  const fresh = await prisma.bankAccount.findUniqueOrThrow({ where: { id: account.id } });
  const available = decimalToNumber(fresh.availableForTransfer);
  if (payAmt > available) throw new Error("Недостаточно средств на номинальном счёте РУСИНВЕСТ");

  const tx = await recordLedgerEvent({
    companyId: pass.companyId,
    type: "commission",
    amount: payAmt,
    occurredAt: new Date(),
    counterparty: "РУСИНВЕСТ",
    tripId: pass.tripId,
    tripNumber: pass.trip?.order?.orderNumber || pass.passNumber,
    vehicleLabel: pass.vehicle?.truckNumber || null,
    purpose: `Оплата пропуска ${pass.passNumber}`,
    status: "executed",
    source: "port_pass",
    sourceId: `${pass.id}:pay:${Date.now()}`,
    sourceUrl: `/carrier/fleet/port-pass?id=${pass.id}`,
  });

  const payment = await prisma.portPassPayment.create({
    data: {
      passId: pass.id,
      amount: new Prisma.Decimal(payAmt),
      method: "rusinvest_account",
      operationRef: tx.operationNumber,
      note: "Оплата со счёта РУСИНВЕСТ",
    },
  });

  const payments = await prisma.portPassPayment.findMany({ where: { passId: pass.id } });
  const totalPaid = payments.reduce((sum, p) => sum + decimalToNumber(p.amount) - decimalToNumber(p.refundAmount || 0), 0);
  let paymentStatus = "unpaid";
  if (totalPaid >= amount && amount > 0) paymentStatus = "paid";
  else if (totalPaid > 0) paymentStatus = "partial";

  const updated = await prisma.portPass.update({
    where: { id: pass.id },
    data: {
      amountPaid: new Prisma.Decimal(totalPaid),
      paymentStatus,
      ledgerTxId: tx.id,
      statusLog: {
        create: {
          status: pass.status,
          event: `Оплата ${payAmt.toLocaleString("ru-RU")} ₽ со счёта РУСИНВЕСТ (${tx.operationNumber})`,
          createdBy: input.session.fullName || input.session.email,
        },
      },
    },
    include: PASS_INCLUDE,
  });

  if (paymentStatus === "paid") {
    await attachPassExpense(updated);
  }

  return { pass: updated, payment, operationNumber: tx.operationNumber };
}

export async function refundPassPayment(input: {
  session: SessionUser;
  pass: PassWithRelations;
  scenario: "none" | "partial" | "full";
  refundAmount?: number;
}) {
  const paid = input.pass.amountPaid != null ? decimalToNumber(input.pass.amountPaid) : 0;
  if (input.scenario === "none" || paid <= 0) {
    return { refunded: 0, paymentStatus: paid > 0 ? input.pass.paymentStatus : "unpaid" };
  }
  const amount = input.pass.amount != null ? decimalToNumber(input.pass.amount) : paid;
  const refundAmt =
    input.scenario === "full" ? paid : Math.min(paid, input.refundAmount != null ? input.refundAmount : Math.round(paid / 2));
  if (refundAmt <= 0) return { refunded: 0, paymentStatus: input.pass.paymentStatus };

  if (input.pass.ledgerTxId) {
    await recordLedgerEvent({
      companyId: input.pass.companyId,
      type: "topup",
      amount: refundAmt,
      occurredAt: new Date(),
      counterparty: "РУСИНВЕСТ",
      tripId: input.pass.tripId,
      purpose: `Возврат по пропуску ${input.pass.passNumber}`,
      status: "executed",
      source: "port_pass_refund",
      sourceId: `${input.pass.id}:refund:${Date.now()}`,
      isReversal: true,
      reversesId: input.pass.ledgerTxId,
    });
  }

  await prisma.portPassPayment.create({
    data: {
      passId: input.pass.id,
      amount: new Prisma.Decimal(0),
      refundAmount: new Prisma.Decimal(refundAmt),
      method: input.pass.ledgerTxId ? "rusinvest_account" : "external",
      note: input.scenario === "full" ? "Полный возврат при аннулировании" : "Частичный возврат при аннулировании",
    },
  });

  await reversePassExpense({
    id: input.pass.id,
    amount: input.pass.amount,
    tripId: input.pass.tripId,
    vehicleExpenseId: input.pass.vehicleExpenseId,
    refundAmount: refundAmt,
  });

  const left = Math.max(0, paid - refundAmt);
  const paymentStatus = left <= 0 ? "refunded" : "refund";
  return { refunded: refundAmt, paymentStatus, amountPaid: left, amount };
}

export function authorRoleLabel(role: UserRole) {
  if (role === "admin") return "Менеджер РУСИНВЕСТ";
  if (role === "driver_light") return "Водитель";
  return "Перевозчик";
}

export async function loadWizardContext(session: SessionUser, query: {
  vehicleId?: string | null;
  driverId?: string | null;
  trailerId?: string | null;
  tripId?: string | null;
  passType?: string | null;
  objectType?: string | null;
  portObject?: string | null;
}) {
  const scope = await resolvePassScope(session);
  const companyId = session.companyId;
  const driverId = scope.isDriver ? scope.driverId : query.driverId;
  const vehicleId = scope.isDriver && !query.vehicleId ? scope.assignedVehicleId : query.vehicleId;

  const [vehicles, trailers, drivers, trips] = await Promise.all([
    prisma.vehicle.findMany({
      where: { companyId, vehicleKind: { not: "trailer" } },
      select: {
        id: true,
        truckNumber: true,
        displayName: true,
        vin: true,
        makeModel: true,
        stsSeries: true,
        stsNumber: true,
        assignedTrailerId: true,
        driverId: true,
        assignedTrailer: { select: { id: true, truckNumber: true, trailerNumber: true, displayName: true } },
        driver: { select: { id: true, fullName: true } },
      },
      orderBy: { truckNumber: "asc" },
    }),
    prisma.vehicle.findMany({
      where: { companyId, vehicleKind: "trailer" },
      select: { id: true, truckNumber: true, trailerNumber: true, displayName: true, vin: true, stsSeries: true, stsNumber: true },
      orderBy: { truckNumber: "asc" },
    }),
    prisma.driver.findMany({
      where: { companyId },
      select: {
        id: true,
        fullName: true,
        phone: true,
        licenseNumber: true,
        assignedVehicleId: true,
        identityDocuments: true,
        phones: { select: { phone: true }, take: 1 },
      },
      orderBy: { fullName: "asc" },
    }),
    prisma.trip.findMany({
      where: {
        carrierCompanyId: companyId,
        status: { notIn: ["completed"] },
        ...(scope.isDriver && scope.driverId ? { assignedDriverId: scope.driverId } : {}),
      },
      select: {
        id: true,
        status: true,
        startCity: true,
        endCity: true,
        assignedVehicleId: true,
        assignedDriverId: true,
        order: {
          select: {
            orderNumber: true,
            carrierInternalNumber: true,
            pickupType: true,
            pickupCity: true,
            pickupAddress: true,
            pickupPointName: true,
            terminal: true,
            portCode: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
  ]);

  const vehicle = vehicles.find((v) => v.id === vehicleId) || null;
  const suggestedDriverId = driverId || vehicle?.driver?.id || null;
  const suggestedTrailerId = query.trailerId || vehicle?.assignedTrailerId || null;
  const activeTrip =
    (query.tripId && trips.find((t) => t.id === query.tripId)) ||
    trips.find((t) => t.assignedVehicleId === vehicleId) ||
    null;

  const objectType = query.objectType || (suggestedDriverId && vehicleId ? "truck_trailer" : vehicleId ? "vehicle" : "driver");
  const passType = query.passType || (activeTrip && tripLooksLikePortAccess(activeTrip.order) ? "port" : "port");
  const docs = await checkRequiredDocs({
    passType,
    objectType,
    driverId: suggestedDriverId,
    vehicleId,
    trailerId: suggestedTrailerId,
  });

  const duplicate =
    vehicleId || suggestedDriverId
      ? await findDuplicatePass({
          companyId,
          passType,
          portObject: query.portObject,
          driverId: suggestedDriverId,
          vehicleId,
          trailerId: suggestedTrailerId,
          validFrom: new Date(),
          validTo: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        })
      : null;

  const account = canManageCompanyPasses(session) ? await getOrCreateNominalAccount(companyId) : null;

  return {
    vehicles,
    trailers,
    drivers: drivers.map((d) => {
      const passport = d.identityDocuments.find((x) => x.documentType === "passport_rf");
      return {
        id: d.id,
        fullName: d.fullName,
        phone: d.phone,
        licenseNumber: d.licenseNumber,
        assignedVehicleId: d.assignedVehicleId,
        passport: passport ? [passport.series, passport.number].filter(Boolean).join(" ") : null,
      };
    }),
    trips: trips.map((t) => ({
      id: t.id,
      label: `${t.order.carrierInternalNumber || t.order.orderNumber} · ${t.startCity} → ${t.endCity}`,
      assignedVehicleId: t.assignedVehicleId,
      assignedDriverId: t.assignedDriverId,
      needsPass: tripLooksLikePortAccess(t.order),
      pickupType: t.order.pickupType,
    })),
    suggested: {
      driverId: suggestedDriverId,
      vehicleId: vehicleId || null,
      trailerId: suggestedTrailerId,
      tripId: activeTrip?.id || null,
      objectType,
      passType,
    },
    vehicle,
    docs,
    price: catalogPrice(passType, query.portObject),
    objects: objectsForPassType(passType),
    duplicate,
    nominalAvailable: account ? decimalToNumber(account.availableForTransfer) : 0,
    isDriver: scope.isDriver,
  };
}

export async function tripPassHint(session: SessionUser, tripId: string) {
  const trip = await prisma.trip.findFirst({
    where: { id: tripId, carrierCompanyId: session.companyId },
    include: {
      order: {
        select: {
          orderNumber: true,
          carrierInternalNumber: true,
          pickupType: true,
          pickupCity: true,
          pickupAddress: true,
          pickupPointName: true,
          terminal: true,
          portCode: true,
        },
      },
      assignedVehicle: { select: { id: true, truckNumber: true, assignedTrailerId: true } },
      assignedDriver: { select: { id: true, fullName: true } },
    },
  });
  if (!trip) return null;
  const needed = tripLooksLikePortAccess(trip.order);
  if (!needed) return { needed: false as const, tripId };
  const existing = trip.assignedVehicleId
    ? await prisma.portPass.findFirst({
        where: {
          companyId: session.companyId,
          vehicleId: trip.assignedVehicleId,
          passType: "port",
          status: { in: [...OPEN_PASS_STATUSES] },
          validTo: { gte: new Date() },
        },
        select: { id: true, passNumber: true, validTo: true, status: true, portObject: true },
        orderBy: { validTo: "desc" },
      })
    : null;
  return {
    needed: true as const,
    tripId: trip.id,
    tripNumber: trip.order.carrierInternalNumber || trip.order.orderNumber,
    vehicleId: trip.assignedVehicleId,
    vehiclePlate: trip.assignedVehicle?.truckNumber || null,
    driverId: trip.assignedDriverId,
    driverName: trip.assignedDriver?.fullName || null,
    trailerId: trip.assignedVehicle?.assignedTrailerId || null,
    existing,
  };
}

export function tabWhere(tab: string | null, expiringDays: number | null): Prisma.PortPassWhereInput {
  const now = new Date();
  const parts: Prisma.PortPassWhereInput[] = [];
  if (expiringDays) {
    const future = new Date(now.getTime() + expiringDays * 24 * 60 * 60 * 1000);
    parts.push({
      validTo: { gte: now, lte: future },
      status: { notIn: ["cancelled", "rejected"] },
    });
  }
  if (tab === "active") {
    parts.push({ status: { in: [...ACTIVE_PASS_STATUSES] } });
  } else if (tab === "done") {
    parts.push({ status: "done", validTo: { gte: now } });
  } else if (tab === "history") {
    parts.push({
      OR: [{ status: { in: [...HISTORY_PASS_STATUSES] } }, { status: "done", validTo: { lt: now } }],
    });
  }
  if (!parts.length) return {};
  if (parts.length === 1) return parts[0];
  return { AND: parts };
}

export function passListFilters(sp: URLSearchParams): Prisma.PortPassWhereInput {
  const clauses: Prisma.PortPassWhereInput[] = [];
  const tab = sp.get("tab");
  const expiringRaw = sp.get("expiringDays");
  const expiringDays = expiringRaw ? parseInt(expiringRaw, 10) : NaN;
  const tabFilter = tabWhere(tab, Number.isFinite(expiringDays) && expiringDays > 0 ? expiringDays : null);
  if (Object.keys(tabFilter).length) clauses.push(tabFilter);
  const status = sp.get("status");
  if (status) clauses.push({ status });
  const passType = sp.get("passType");
  if (passType) clauses.push({ passType });
  const paymentStatus = sp.get("paymentStatus");
  if (paymentStatus) clauses.push({ paymentStatus });
  const portObject = sp.get("portObject");
  if (portObject) clauses.push({ portObject });
  const driverId = sp.get("driverId");
  if (driverId) clauses.push({ driverId });
  const vehicleId = sp.get("vehicleId");
  if (vehicleId) clauses.push({ vehicleId });
  const from = sp.get("from");
  const to = sp.get("to");
  if (from || to) {
    clauses.push({
      createdAt: {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(`${to}T23:59:59`) } : {}),
      },
    });
  }
  const validity = sp.get("validity");
  if (validity === "valid") {
    clauses.push({ validTo: { gte: new Date() }, status: { notIn: ["cancelled", "rejected"] } });
  } else if (validity === "expired") {
    clauses.push({ validTo: { lt: new Date() } });
  }
  const search = (sp.get("search") || sp.get("q") || "").trim();
  if (search) {
    clauses.push({
      OR: [
        { passNumber: { contains: search, mode: "insensitive" } },
        { objectLabel: { contains: search, mode: "insensitive" } },
        { driver: { fullName: { contains: search, mode: "insensitive" } } },
        { vehicle: { truckNumber: { contains: search, mode: "insensitive" } } },
        { trailer: { truckNumber: { contains: search, mode: "insensitive" } } },
        { trailer: { trailerNumber: { contains: search, mode: "insensitive" } } },
      ],
    });
  }
  if (!clauses.length) return {};
  if (clauses.length === 1) return clauses[0];
  return { AND: clauses };
}

export async function kpiForCompany(where: Prisma.PortPassWhereInput) {
  const now = new Date();
  const in30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const [active, expiring, ready, history, activeRows] = await Promise.all([
    prisma.portPass.count({ where: { ...where, status: { in: [...ACTIVE_PASS_STATUSES] } } }),
    prisma.portPass.count({
      where: {
        ...where,
        status: { notIn: ["cancelled", "rejected"] },
        validTo: { gte: now, lte: in30 },
      },
    }),
    prisma.portPass.count({ where: { ...where, status: "done", validTo: { gte: now } } }),
    prisma.portPass.count({
      where: {
        ...where,
        OR: [{ status: { in: [...HISTORY_PASS_STATUSES] } }, { status: "done", validTo: { lt: now } }],
      },
    }),
    prisma.portPass.findMany({
      where: { ...where, status: { in: [...ACTIVE_PASS_STATUSES] } },
      select: {
        passType: true,
        objectType: true,
        driverId: true,
        vehicleId: true,
        trailerId: true,
        filesJson: true,
      },
    }),
  ]);
  const docChecks = await Promise.all(
    activeRows.map((p) =>
      checkRequiredDocs({
        passType: p.passType,
        objectType: p.objectType,
        driverId: p.driverId,
        vehicleId: p.vehicleId,
        trailerId: p.trailerId,
        extraFiles: Array.isArray(p.filesJson) ? (p.filesJson as never) : [],
      })
    )
  );
  const needsDocs = docChecks.filter((docs) => docs.some((d) => !d.ready)).length;
  return { active, expiring, needsDocs, ready, history };
}

export function objectLabelFromParts(input: {
  passType: string;
  portObject?: string | null;
  customObject?: string | null;
  driverName?: string | null;
  plate?: string | null;
}) {
  if (input.customObject?.trim()) return input.customObject.trim();
  const obj = passObjectLabel(input.passType, input.portObject);
  if (obj && obj !== "—") return obj;
  return input.plate || input.driverName || "Объект";
}

export { catalogPrice };
