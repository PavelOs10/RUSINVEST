import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";

export async function GET() {
  try {
    await requireSession(["admin", "dispatcher"] as import("@prisma/client").UserRole[]);

    const [
      totalOrders,
      activeTrips,
      completedTrips,
      issueTrips,
      backhaulAccepted,
      backhaulTotal,
      financeRecords,
      trips,
    ] = await Promise.all([
      prisma.order.count(),
      prisma.trip.count({
        where: { status: { in: ["accepted", "en_route", "at_pickup", "loaded", "at_dropoff", "unloaded", "returned"] } },
      }),
      prisma.trip.count({ where: { status: "completed" } }),
      prisma.trip.count({ where: { issueFlag: true } }),
      prisma.backhaulSuggestion.count({ where: { status: "accepted" } }),
      prisma.backhaulSuggestion.count(),
      prisma.financeRecord.findMany(),
      prisma.trip.findMany({ select: { emptyMilesBefore: true, emptyMilesAfter: true, loadedMiles: true, status: true } }),
    ]);

    const totalRevenue = financeRecords.reduce((s, f) => s + decimalToNumber(f.revenueAmount), 0);
    const totalMargin = financeRecords.reduce((s, f) => s + decimalToNumber(f.marginFact), 0);

    const emptyMiles = trips.reduce(
      (s, t) => s + (t.emptyMilesBefore || 0) + (t.emptyMilesAfter || 0),
      0
    );
    const loadedMiles = trips.reduce((s, t) => s + (t.loadedMiles || 0), 0);
    const emptyMileRatio = loadedMiles > 0 ? Math.round((emptyMiles / (emptyMiles + loadedMiles)) * 100) : 0;
    const backhaulRate = backhaulTotal > 0 ? Math.round((backhaulAccepted / backhaulTotal) * 100) : 0;

    const ordersByStatus = await prisma.order.groupBy({
      by: ["status"],
      _count: true,
    });

    const tripsByMonth = await prisma.trip.findMany({
      where: { status: "completed" },
      select: { createdAt: true, revenue: true },
      orderBy: { createdAt: "asc" },
    });

    const monthlyData: Record<string, { count: number; revenue: number }> = {};
    for (const t of tripsByMonth) {
      const key = `${t.createdAt.getFullYear()}-${String(t.createdAt.getMonth() + 1).padStart(2, "0")}`;
      if (!monthlyData[key]) monthlyData[key] = { count: 0, revenue: 0 };
      monthlyData[key].count++;
      monthlyData[key].revenue += decimalToNumber(t.revenue);
    }

    return apiSuccess({
      kpis: {
        totalOrders,
        activeTrips,
        completedTrips,
        issueTrips,
        totalRevenue,
        totalMargin,
        emptyMileRatio,
        backhaulRate,
      },
      ordersByStatus,
      monthlyData: Object.entries(monthlyData).map(([month, data]) => ({ month, ...data })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
