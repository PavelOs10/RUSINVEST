import { NextRequest } from "next/server";
import { Prisma, type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import {
  FINE_STATUSES,
  computeFineKpis,
  getFineAppealStatus,
  getFineLifecycleStatus,
  getFinePaymentStatus,
  getFineSyncStatus,
  internalFineNo,
  matchesFineKpi,
  matchesFineTab,
  type FineAppealStatus,
  type FineAttentionReason,
  type FineKpiKey,
  type FineLifecycleStatus,
  type FinePaymentStatus,
  type FineTab,
} from "@/lib/fine-options";

const fineInclude = {
  vehicle: { select: { id: true, truckNumber: true, displayName: true } },
  driver: { select: { id: true, fullName: true } },
} satisfies Prisma.FineInclude;

type FineWithRelations = Prisma.FineGetPayload<{ include: typeof fineInclude }>;

function serializeFine(fine: FineWithRelations) {
  const amount = decimalToNumber(fine.amount);
  const base = {
    id: fine.id,
    internalNo: internalFineNo(fine.id),
    fineNumber: fine.fineNumber,
    article: fine.article,
    violationDate: fine.violationDate,
    location: fine.location,
    amount,
    discountAmount: fine.discountAmount != null ? decimalToNumber(fine.discountAmount) : null,
    dueDate: fine.dueDate,
    status: fine.status,
    paidAt: fine.paidAt,
    source: fine.source,
    createdAt: fine.createdAt,
    vehicleId: fine.vehicleId,
    driverId: fine.driverId,
    vehicle: fine.vehicle,
    driver: fine.driver,
  };
  return {
    ...base,
    lifecycleStatus: getFineLifecycleStatus(base),
    paymentStatus: getFinePaymentStatus(base),
    appealStatus: getFineAppealStatus(base),
    syncStatus: getFineSyncStatus(base),
  };
}

export type FineDto = ReturnType<typeof serializeFine>;

function matchesSearch(fine: FineDto, q: string): boolean {
  const needle = q.trim().toLowerCase().replace(",", ".");
  if (!needle) return true;
  const plate = fine.vehicle?.truckNumber || "";
  const name = fine.vehicle?.displayName || "";
  const hay = [
    fine.internalNo,
    fine.id,
    fine.fineNumber,
    fine.article || "",
    fine.location || "",
    plate,
    name,
    fine.driver?.fullName || "",
    String(fine.amount),
    String(fine.amount).replace(".", ","),
    fine.source || "",
  ]
    .join(" ")
    .toLowerCase();
  if (hay.includes(needle)) return true;
  const asNum = Number(needle.replace(/\s/g, ""));
  return Number.isFinite(asNum) && Math.abs(fine.amount - asNum) < 0.005;
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim() || "";
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const recordStatus = searchParams.get("status");
    const driverId = searchParams.get("driverId");
    const vehicleId = searchParams.get("vehicleId");
    const article = searchParams.get("article");
    const source = searchParams.get("source");
    const lifecycle = searchParams.get("lifecycle") as FineLifecycleStatus | "";
    const paymentStatus = searchParams.get("paymentStatus") as FinePaymentStatus | "";
    const appealStatus = searchParams.get("appealStatus") as FineAppealStatus | "";
    const attention = searchParams.get("attention") as FineAttentionReason | "";
    const tab = (searchParams.get("tab") || "all") as FineTab;
    const kpi = (searchParams.get("kpi") || "") as FineKpiKey | "";

    const where: Prisma.FineWhereInput = { companyId: session.companyId };

    if (recordStatus && FINE_STATUSES.includes(recordStatus as (typeof FINE_STATUSES)[number])) {
      where.status = recordStatus;
    }
    if (driverId === "none") where.driverId = null;
    else if (driverId) where.driverId = driverId;
    if (vehicleId === "none") where.vehicleId = null;
    else if (vehicleId) where.vehicleId = vehicleId;
    if (article) where.article = article;
    if (source) where.source = source;

    if (from || to) {
      const violationDate: Prisma.DateTimeFilter = {};
      if (from) violationDate.gte = new Date(`${from}T00:00:00+03:00`);
      if (to) violationDate.lte = new Date(`${to}T23:59:59.999+03:00`);
      where.violationDate = violationDate;
    }

    const [rows, totalCount, lastFine, distinct] = await Promise.all([
      prisma.fine.findMany({
        where,
        include: fineInclude,
        orderBy: [{ violationDate: "desc" }, { createdAt: "desc" }],
      }),
      prisma.fine.count({ where: { companyId: session.companyId } }),
      prisma.fine.findFirst({
        where: { companyId: session.companyId },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true, source: true },
      }),
      prisma.fine.findMany({
        where: { companyId: session.companyId },
        select: { article: true, source: true, createdAt: true, fineNumber: true, status: true, id: true },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const serialized = rows.map(serializeFine).filter((fine) => matchesSearch(fine, q));

    const contextList = serialized.filter((fine) => {
      if (lifecycle && getFineLifecycleStatus(fine) !== lifecycle) return false;
      if (paymentStatus && getFinePaymentStatus(fine) !== paymentStatus) return false;
      if (appealStatus && getFineAppealStatus(fine) !== appealStatus) return false;
      if (attention === "no_driver" && fine.driverId) return false;
      if (attention === "overdue" && getFinePaymentStatus(fine) !== "overdue") return false;
      if (attention === "integration_error" && getFineSyncStatus(fine) !== "error") return false;
      if (attention === "needs_check" && fine.vehicleId) return false;
      return true;
    });

    const kpis = computeFineKpis(contextList);
    const fines = contextList.filter((fine) => matchesFineTab(fine, tab) && matchesFineKpi(fine, kpi));

    const articles = [...new Set(distinct.map((f) => f.article).filter(Boolean))] as string[];
    const sources = [...new Set(distinct.map((f) => f.source).filter(Boolean))] as string[];
    const syncLog = distinct.slice(0, 20).map((f) => ({
      id: f.id,
      at: f.createdAt,
      source: f.source || "manual",
      fineNumber: f.fineNumber,
      status: f.status,
    }));

    const integrationState =
      sources.some((s) => s && s !== "manual")
        ? { label: "Источники подключены", detail: sources.filter((s) => s !== "manual").join(", ") || "актуально" }
        : { label: "Синхронизация не настроена", detail: "записи добавляются вручную" };

    return apiSuccess({
      fines,
      totalCount,
      lastUpdated: lastFine?.createdAt || null,
      kpis,
      articles,
      sources,
      syncLog,
      integrationState,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const body = await request.json();

    const fineNumber = String(body.fineNumber || "").trim();
    if (!fineNumber) return apiError("Укажите номер постановления");

    const amountRaw = body.amount;
    const amount = typeof amountRaw === "string" ? parseFloat(amountRaw) : Number(amountRaw);
    if (!Number.isFinite(amount) || amount <= 0) return apiError("Укажите корректную сумму штрафа");

    const status = FINE_STATUSES.includes(body.status) ? (body.status as string) : "unpaid";

    let vehicleId: string | null = null;
    if (body.vehicleId) {
      const vehicle = await prisma.vehicle.findFirst({
        where: { id: body.vehicleId, companyId: session.companyId },
        select: { id: true },
      });
      if (!vehicle) return apiError("Транспортное средство не найдено");
      vehicleId = vehicle.id;
    }

    let driverId: string | null = null;
    if (body.driverId) {
      const driver = await prisma.driver.findFirst({
        where: { id: body.driverId, companyId: session.companyId },
        select: { id: true },
      });
      if (!driver) return apiError("Водитель не найден");
      driverId = driver.id;
    }

    const discountRaw = body.discountAmount;
    const discountAmount =
      discountRaw === "" || discountRaw == null
        ? null
        : new Prisma.Decimal(typeof discountRaw === "string" ? parseFloat(discountRaw) : Number(discountRaw));

    const fine = await prisma.fine.create({
      data: {
        companyId: session.companyId,
        vehicleId,
        driverId,
        fineNumber,
        article: body.article?.trim() || null,
        violationDate: body.violationDate ? new Date(body.violationDate) : null,
        location: body.location?.trim() || null,
        amount: new Prisma.Decimal(amount),
        discountAmount,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        status,
        paidAt: status === "paid" ? new Date() : null,
        source: body.source?.trim() || "manual",
      },
      include: fineInclude,
    });

    return apiSuccess(serializeFine(fine), 201);
  } catch (error) {
    return handleApiError(error);
  }
}
