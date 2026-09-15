import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";

/** Агрегат расходов для вкладки «Экономика рейса»: топливо + ремонты по ТС. */
export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    const { searchParams } = new URL(request.url);
    const vehicleId = searchParams.get("vehicleId");
    const tripId = searchParams.get("tripId");

    let resolvedVehicleId = vehicleId;
    if (!resolvedVehicleId && tripId) {
      const trip = await prisma.trip.findFirst({
        where: { id: tripId, carrierCompanyId: session.companyId },
        select: { assignedVehicleId: true },
      });
      resolvedVehicleId = trip?.assignedVehicleId || null;
    }

    if (!resolvedVehicleId) {
      return apiSuccess({
        economy: { fuel: 0, repair: 0, platon: null, avtodor: null, perDiem: null, driverPay: null },
      });
    }

    const vehicle = await prisma.vehicle.findFirst({
      where: { id: resolvedVehicleId, companyId: session.companyId },
      select: { id: true },
    });
    if (!vehicle) return apiError("ТС не найдено", 404);

    const since = new Date();
    since.setDate(since.getDate() - 90);

    const [refuels, workOrders, finance] = await Promise.all([
      prisma.fuelRefuel.findMany({
        where: tripId
          ? {
              companyId: session.companyId,
              tripId,
              status: "confirmed",
              kind: { in: ["refuel", "detected_refuel"] },
            }
          : {
              companyId: session.companyId,
              vehicleId: resolvedVehicleId,
              refueledAt: { gte: since },
              status: { not: "cancelled" },
              kind: { in: ["refuel", "detected_refuel"] },
            },
        select: { totalAmount: true },
      }),
      prisma.workOrder.findMany({
        where: {
          companyId: session.companyId,
          vehicleId: resolvedVehicleId,
          status: { in: ["done", "in_progress", "start"] },
          createdAt: { gte: since },
        },
        select: { cost: true },
      }),
      tripId
        ? prisma.financeRecord.findUnique({
            where: { tripId },
            select: {
              platonCost: true,
              avtodorCost: true,
              perDiemCost: true,
              driverPayment: true,
            },
          })
        : Promise.resolve(null),
    ]);

    const fuel = refuels.reduce((s, r) => s + (r.totalAmount != null ? decimalToNumber(r.totalAmount) : 0), 0);
    const repair = workOrders.reduce((s, w) => s + (w.cost != null ? decimalToNumber(w.cost) : 0), 0);

    return apiSuccess({
      economy: {
        fuel: Math.round(fuel),
        repair: Math.round(repair),
        platon: finance?.platonCost != null ? decimalToNumber(finance.platonCost) : null,
        avtodor: finance?.avtodorCost != null ? decimalToNumber(finance.avtodorCost) : null,
        perDiem: finance?.perDiemCost != null ? decimalToNumber(finance.perDiemCost) : null,
        driverPay: finance?.driverPayment != null ? decimalToNumber(finance.driverPayment) : null,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
