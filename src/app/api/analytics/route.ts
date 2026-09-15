import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { tripFinancials } from "@/lib/services";
import type { Prisma } from "@prisma/client";

function platformCommissionRate(): number | null {
  const raw = process.env.PLATFORM_COMMISSION_RATE;
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 1) return null;
  return n;
}

const ACTIVE_TRIP_STATUSES = [
  "accepted",
  "en_route",
  "at_pickup",
  "loaded",
  "at_dropoff",
  "unloaded",
  "returned",
] as const;

function periodStart(period: string) {
  const now = new Date();
  if (period === "year") return new Date(now.getFullYear(), 0, 1);
  if (period === "quarter") {
    const q = Math.floor(now.getMonth() / 3) * 3;
    return new Date(now.getFullYear(), q, 1);
  }
  if (period === "all") return new Date(0);
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

const moneyTripSelect = {
  id: true,
  createdAt: true,
  revenue: true,
  order: { select: { id: true, orderNumber: true, ratePrice: true } },
  financeRecord: {
    select: {
      revenueAmount: true,
      fuelCostEstimate: true,
      driverPayment: true,
      tollCostEstimate: true,
      extraCosts: true,
      downtimeCost: true,
      repairCost: true,
    },
  },
} satisfies Prisma.TripSelect;

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "dispatcher", "carrier_owner"]);
    const period = new URL(request.url).searchParams.get("period") || "month";
    const start = periodStart(period);

    // Platform (admin/dispatcher) sees the whole marketplace + its commission.
    // A carrier sees only its own trips and its own margin.
    const scope = session.role === "carrier_owner" ? "carrier" : "platform";
    const isCarrier = scope === "carrier";

    const tripWhere: Prisma.TripWhereInput = {
      createdAt: { gte: start },
      ...(isCarrier ? { carrierCompanyId: session.companyId } : {}),
    };
    const orderWhere: Prisma.OrderWhereInput = {
      createdAt: { gte: start },
      ...(isCarrier ? { trips: { some: { carrierCompanyId: session.companyId } } } : {}),
    };

    const [
      totalOrders,
      activeTrips,
      completedTrips,
      issueTrips,
      backhaulAccepted,
      backhaulTotal,
      mileTrips,
      moneyTrips,
      ordersByStatus,
    ] = await Promise.all([
      prisma.order.count({ where: orderWhere }),
      prisma.trip.count({ where: { ...tripWhere, status: { in: [...ACTIVE_TRIP_STATUSES] } } }),
      prisma.trip.count({ where: { ...tripWhere, status: "completed" } }),
      prisma.trip.count({ where: { ...tripWhere, issueFlag: true } }),
      isCarrier ? Promise.resolve(0) : prisma.backhaulSuggestion.count({ where: { status: "accepted" } }),
      isCarrier ? Promise.resolve(0) : prisma.backhaulSuggestion.count(),
      prisma.trip.findMany({
        where: tripWhere,
        select: { emptyMilesBefore: true, emptyMilesAfter: true, loadedMiles: true },
      }),
      prisma.trip.findMany({
        where: { ...tripWhere, status: "completed" },
        select: moneyTripSelect,
        orderBy: { createdAt: "asc" },
      }),
      prisma.order.groupBy({ by: ["status"], _count: true, where: orderWhere }),
    ]);

    // Money side — one canonical rule everywhere: маржа = выручка − расходы.
    let totalRevenue = 0;
    let totalCosts = 0;
    let totalMargin = 0;
    const monthlyData: Record<string, { count: number; revenue: number }> = {};
    // Для платформы (admin/dispatcher) это НЕ маржа перевозчика — это оборот и
    // комиссия платформы с рейса. Для перевозчика (isCarrier) это его реальная
    // маржа (выручка − его расходы). Считаем оба поля, чтобы UI не путал понятия.
    const commissionRate = platformCommissionRate();
    const perTrip: Array<{
    name: string;
    orderId: string;
    tripId: string;
    revenue: number;
    costs: number;
    margin: number;
    costsEntered: boolean;
    commission: number | null;
  }> = [];

  for (const t of moneyTrips) {
    const f = tripFinancials(t);
    totalRevenue += f.revenue;
    totalCosts += f.costs;
    totalMargin += f.margin;

    const key = `${t.createdAt.getFullYear()}-${String(t.createdAt.getMonth() + 1).padStart(2, "0")}`;
    if (!monthlyData[key]) monthlyData[key] = { count: 0, revenue: 0 };
    monthlyData[key].count++;
    monthlyData[key].revenue += f.revenue;

    perTrip.push({
      name: t.order.orderNumber,
      orderId: t.order.id,
      tripId: t.id,
      revenue: f.revenue,
      costs: f.costs,
      margin: f.margin,
      costsEntered: f.costsEntered,
      commission: commissionRate == null ? null : Math.round(f.revenue * commissionRate),
    });
  }

    const platformCommission =
      isCarrier || commissionRate == null ? 0 : Math.round(totalRevenue * commissionRate);

    const emptyMiles = mileTrips.reduce((s, t) => s + (t.emptyMilesBefore || 0) + (t.emptyMilesAfter || 0), 0);
    const loadedMiles = mileTrips.reduce((s, t) => s + (t.loadedMiles || 0), 0);
    const emptyMileRatio =
      emptyMiles + loadedMiles > 0 ? Math.round((emptyMiles / (emptyMiles + loadedMiles)) * 100) : 0;
    const backhaulRate = backhaulTotal > 0 ? Math.round((backhaulAccepted / backhaulTotal) * 100) : 0;

    // Для перевозчика — топ рейсов по вкладу в его маржу (пункт 9.4). Для платформы —
    // топ рейсов по вкладу в комиссию платформы (оборот платформы, а не маржа
    // перевозчика — это разные величины, платформа не несёт расходов перевозчика).
    const marginBreakdown = isCarrier
      ? [...perTrip].sort((a, b) => Math.abs(b.margin) - Math.abs(a.margin)).slice(0, 8)
      : [...perTrip].sort((a, b) => (b.commission || 0) - (a.commission || 0)).slice(0, 8);

    return apiSuccess({
      scope,
      period,
      generatedAt: new Date().toISOString(),
      commissionRate,
      kpis: {
        totalOrders,
        activeTrips,
        completedTrips,
        issueTrips,
        totalRevenue,
        totalCosts,
        totalMargin,
        platformCommission,
        emptyMileRatio,
        backhaulRate,
      },
      ordersByStatus,
      monthlyData: Object.entries(monthlyData).map(([month, data]) => ({ month, ...data })),
      marginBreakdown,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
