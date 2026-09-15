import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import { TRIP_MONEY_SETTLEMENT_METHOD } from "@/lib/trip-money";
import {
  getTripMoneySettings,
  loadTripMoneyTrip,
  serializeRequest,
  serializeTripRow,
  settlementOf,
  tripMoneyBalanceFromRequests,
  resolveApprovedLimit,
} from "@/lib/trip-money-service";

export async function GET(_request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    const { tripId } = await params;
    const trip = await loadTripMoneyTrip(tripId);
    if (!trip) return apiError("Рейс не найден", 404);
    if (trip.order?.orderSource === "carrier_own") {
      return apiError("Деньги на рейс доступны только для заявок РУСИНВЕСТ с платформы", 403);
    }
    if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
      return apiError("Нет доступа к рейсу", 403);
    }

    const settings = await getTripMoneySettings();
    const companyId = trip.carrierCompanyId || session.companyId;
    const row = serializeTripRow(trip, settings, companyId);
    const requests = trip.tripMoneyRequests.map(serializeRequest);
    const expenses = requests.filter((r) =>
      ["paid", "to_pay", "pending_review", "needs_data"].includes(r.status)
    );
    const payments = requests.map((r) => r.payment).filter((p): p is NonNullable<typeof p> => Boolean(p));

    const financePayments = await prisma.payment.findMany({
      where: { tripId: trip.id },
      select: { amountKopecks: true, method: true },
    });
    const otherPaid = financePayments
      .filter((p) => p.method !== TRIP_MONEY_SETTLEMENT_METHOD)
      .reduce((s, p) => s + p.amountKopecks / 100, 0);
    const approved = resolveApprovedLimit(trip, settings);
    const balance = tripMoneyBalanceFromRequests(approved, trip.tripMoneyRequests, settings.reserveStatuses);

    return apiSuccess({
      settings,
      trip: row,
      vehicle: trip.assignedVehicle,
      requests,
      expenses,
      payments,
      settlement: settlementOf(trip, balance.paid, otherPaid),
      audits: session.role === "carrier_owner"
        ? []
        : await prisma.tripMoneyAudit.findMany({
            where: { tripId: trip.id },
            orderBy: { createdAt: "desc" },
            take: 40,
            include: { actor: { select: { fullName: true } } },
          }).then((rows) =>
            rows.map((a) => ({
              id: a.id,
              action: a.action,
              createdAt: a.createdAt.toISOString(),
              actorName: a.actor.fullName,
              payload: a.payload,
            }))
          ),
      revenue: decimalToNumber(trip.financeRecord?.revenueAmount ?? trip.revenue ?? trip.order.ratePrice),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
