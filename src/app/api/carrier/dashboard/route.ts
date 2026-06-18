import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import { TRIP_STATUS_LABELS } from "@/lib/constants";

function periodStart(period: string) {
  const now = new Date();
  if (period === "year") return new Date(now.getFullYear(), 0, 1);
  if (period === "quarter") {
    const q = Math.floor(now.getMonth() / 3) * 3;
    return new Date(now.getFullYear(), q, 1);
  }
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

function previousPeriodStart(period: string, start: Date) {
  if (period === "year") return new Date(start.getFullYear() - 1, 0, 1);
  if (period === "quarter") return new Date(start.getFullYear(), start.getMonth() - 3, 1);
  return new Date(start.getFullYear(), start.getMonth() - 1, 1);
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner"]);
    const period = new URL(request.url).searchParams.get("period") || "month";
    const start = periodStart(period);
    const prevStart = previousPeriodStart(period, start);

    const trips = await prisma.trip.findMany({
      where: {
        carrierCompanyId: session.companyId,
        order: { orderSource: "platform" },
        createdAt: { gte: prevStart },
      },
      include: {
        order: { select: { orderNumber: true, ratePrice: true } },
        financeRecord: true,
      },
    });

    const inPeriod = trips.filter((t) => t.createdAt >= start);
    const prevPeriod = trips.filter((t) => t.createdAt >= prevStart && t.createdAt < start);

    function sumRevenue(list: typeof trips) {
      return list.reduce(
        (sum, t) => sum + decimalToNumber(t.financeRecord?.revenueAmount ?? t.revenue ?? t.order.ratePrice ?? 0),
        0
      );
    }

    function sumMargin(list: typeof trips) {
      return list.reduce((sum, t) => {
        const margin = decimalToNumber(t.financeRecord?.marginFact ?? t.marginEstimate ?? 0);
        if (margin !== 0) return sum + margin;
        const revenue = decimalToNumber(t.financeRecord?.revenueAmount ?? t.revenue ?? t.order.ratePrice ?? 0);
        const costs =
          decimalToNumber(t.financeRecord?.fuelCostEstimate) +
          decimalToNumber(t.financeRecord?.driverPayment) +
          decimalToNumber(t.financeRecord?.tollCostEstimate) +
          decimalToNumber(t.financeRecord?.extraCosts) +
          decimalToNumber(t.financeRecord?.downtimeCost);
        return sum + (revenue - costs);
      }, 0);
    }

    const revenue = sumRevenue(inPeriod.filter((t) => t.status === "completed"));
    const prevRevenue = sumRevenue(prevPeriod.filter((t) => t.status === "completed"));
    const margin = sumMargin(inPeriod.filter((t) => t.status === "completed"));
    const prevMargin = sumMargin(prevPeriod.filter((t) => t.status === "completed"));

    const revenueChange = prevRevenue > 0 ? Math.round(((revenue - prevRevenue) / prevRevenue) * 100) : revenue > 0 ? 100 : 0;
    const marginChange = prevMargin > 0 ? Math.round(((margin - prevMargin) / prevMargin) * 100) : margin > 0 ? 100 : 0;

    const monthlyMap = new Map<string, number>();
    for (const t of inPeriod.filter((x) => x.status === "completed")) {
      const key = `${t.createdAt.getFullYear()}-${String(t.createdAt.getMonth() + 1).padStart(2, "0")}`;
      const rev = decimalToNumber(t.financeRecord?.revenueAmount ?? t.revenue ?? t.order.ratePrice ?? 0);
      monthlyMap.set(key, (monthlyMap.get(key) || 0) + rev);
    }
    const revenueByMonth = [...monthlyMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amount]) => ({ month, amount }));

    const statusCounts: Record<string, number> = {};
    for (const t of inPeriod) {
      const label = TRIP_STATUS_LABELS[t.status] || t.status;
      statusCounts[label] = (statusCounts[label] || 0) + 1;
    }
    const tripsByStatus = Object.entries(statusCounts).map(([name, value]) => ({ name, value }));

    const marginByTrip = inPeriod
      .filter((t) => t.status === "completed")
      .slice(0, 8)
      .map((t) => ({
        name: t.order.orderNumber,
        margin: sumMargin([t]),
        revenue: decimalToNumber(t.financeRecord?.revenueAmount ?? t.revenue ?? t.order.ratePrice ?? 0),
      }));

    const activeTrips = inPeriod.filter((t) => !["completed", "issue"].includes(t.status)).length;
    const completedTrips = inPeriod.filter((t) => t.status === "completed").length;
    const pendingPayment = inPeriod
      .filter((t) => t.financeRecord && ["pending", "partial"].includes(t.financeRecord.paymentStatus))
      .reduce((sum, t) => sum + decimalToNumber(t.financeRecord!.revenueAmount), 0);

    const totalCosts = inPeriod
      .filter((t) => t.status === "completed")
      .reduce((sum, t) => {
        const fr = t.financeRecord;
        if (!fr) return sum;
        return (
          sum +
          decimalToNumber(fr.fuelCostEstimate) +
          decimalToNumber(fr.driverPayment) +
          decimalToNumber(fr.tollCostEstimate) +
          decimalToNumber(fr.extraCosts) +
          decimalToNumber(fr.downtimeCost)
        );
      }, 0);

    const profitability = revenue > 0 ? Math.round((margin / revenue) * 100) : 0;

    return apiSuccess({
      period,
      stats: {
        activeTrips,
        completedTrips,
        totalRevenue: revenue,
        totalMargin: margin,
        totalCosts,
        pendingPayment,
        profitability,
        revenueChange,
        marginChange,
      },
      revenueByMonth,
      tripsByStatus,
      marginByTrip,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
