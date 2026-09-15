import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { upsertTripMoneyLimit } from "@/lib/trip-money-service";
import { decimalToNumber } from "@/lib/utils";
import { formatContainerLabel, formatVehicleLabel } from "@/lib/trip-money";

const STAFF: UserRole[] = ["admin", "dispatcher"];

export async function GET(request: NextRequest) {
  try {
    await requireSession(STAFF);
    const search = new URL(request.url).searchParams.get("search")?.trim() || "";
    const trips = await prisma.trip.findMany({
      where: {
        carrierCompanyId: { not: null },
        order: {
          orderSource: "platform",
          ...(search
            ? {
                OR: [
                  { orderNumber: { contains: search, mode: "insensitive" } },
                  { pickupCity: { contains: search, mode: "insensitive" } },
                  { dropoffCity: { contains: search, mode: "insensitive" } },
                ],
              }
            : {}),
        },
      },
      include: {
        order: { select: { orderNumber: true, ratePrice: true, containerNumbers: true, containerTypeDetailed: true } },
        assignedVehicle: { select: { makeModel: true, displayName: true, truckNumber: true } },
        carrierCompany: { select: { companyName: true } },
        tripMoneyLimit: true,
        financeRecord: { select: { revenueAmount: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 40,
    });
    return apiSuccess({
      trips: trips.map((t) => ({
        tripId: t.id,
        orderNumber: t.order.orderNumber,
        companyName: t.carrierCompany?.companyName || "—",
        route: `${t.startCity} → ${t.endCity}`,
        status: t.status,
        container: formatContainerLabel(t.order),
        vehicle: formatVehicleLabel(t.assignedVehicle),
        accrued: decimalToNumber(t.financeRecord?.revenueAmount ?? t.revenue ?? t.order.ratePrice),
        approved: t.tripMoneyLimit ? decimalToNumber(t.tripMoneyLimit.approvedAmount) : null,
        enabled: t.tripMoneyLimit?.enabled ?? true,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(STAFF);
    const body = await request.json();
    const limit = await upsertTripMoneyLimit({
      tripId: String(body.tripId || ""),
      actorId: session.id,
      approvedAmount: Number(body.approvedAmount),
      enabled: body.enabled !== false,
      unavailableReason: body.unavailableReason != null ? String(body.unavailableReason) : null,
    });
    return apiSuccess({
      limit: {
        tripId: limit.tripId,
        approvedAmount: decimalToNumber(limit.approvedAmount),
        enabled: limit.enabled,
        unavailableReason: limit.unavailableReason,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
