import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import {
  ensureTripMoneySettings,
  getTripMoneySettings,
  serializeRequest,
  writeTripMoneyAudit,
} from "@/lib/trip-money-service";
import { DEFAULT_TRIP_MONEY_ELIGIBLE_STATUSES, DEFAULT_TRIP_MONEY_RESERVE_STATUSES } from "@/lib/trip-money";

const STAFF: UserRole[] = ["admin", "dispatcher"];

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(STAFF);
    await ensureTripMoneySettings();
    const sp = new URL(request.url).searchParams;
    const status = sp.get("status");
    const search = sp.get("search")?.trim() || "";
    const companyId = sp.get("companyId") || "";

    const where = {
      ...(status ? { status } : {}),
      ...(companyId ? { companyId } : {}),
      ...(search
        ? {
            OR: [
              { number: { contains: search, mode: "insensitive" as const } },
              { supplierName: { contains: search, mode: "insensitive" as const } },
              { trip: { order: { orderNumber: { contains: search, mode: "insensitive" as const } } } },
            ],
          }
        : {}),
    };

    const [requests, settings, pendingCount] = await Promise.all([
      prisma.tripMoneyRequest.findMany({
        where,
        include: {
          createdBy: { select: { fullName: true } },
          payment: { include: { confirmedBy: { select: { fullName: true } } } },
          company: { select: { companyName: true } },
          trip: {
            select: {
              id: true,
              status: true,
              startCity: true,
              endCity: true,
              carrierCompanyId: true,
              order: { select: { orderNumber: true, ratePrice: true } },
              tripMoneyLimit: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      getTripMoneySettings(),
      prisma.tripMoneyRequest.count({ where: { status: { in: ["pending_review", "needs_data", "to_pay"] } } }),
    ]);

    return apiSuccess({
      settings,
      pendingCount,
      requests: requests.map((r) => ({
        ...serializeRequest(r),
        companyName: r.company.companyName,
        tripNumber: r.trip.order.orderNumber,
        tripStatus: r.trip.status,
        route: `${r.trip.startCity} → ${r.trip.endCity}`,
        tripLimit: r.trip.tripMoneyLimit ? decimalToNumber(r.trip.tripMoneyLimit.approvedAmount) : null,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireSession(["admin"] as UserRole[]);
    const body = await request.json();
    await ensureTripMoneySettings();

    const reserveStatuses = Array.isArray(body.reserveStatuses)
      ? body.reserveStatuses.map(String)
      : DEFAULT_TRIP_MONEY_RESERVE_STATUSES;
    const eligibleTripStatuses = Array.isArray(body.eligibleTripStatuses)
      ? body.eligibleTripStatuses.map(String)
      : [...DEFAULT_TRIP_MONEY_ELIGIBLE_STATUSES];

    const updated = await prisma.tripMoneySettings.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        reserveStatuses,
        eligibleTripStatuses,
        allowOverLimitApproval: Boolean(body.allowOverLimitApproval),
        maxLimitPercentOfRate:
          body.maxLimitPercentOfRate === "" || body.maxLimitPercentOfRate == null
            ? null
            : Number(body.maxLimitPercentOfRate),
        payerLegalName: body.payerLegalName?.trim() || null,
        payerInn: body.payerInn?.trim() || null,
        updatedByUserId: session.id,
      },
      update: {
        reserveStatuses,
        eligibleTripStatuses,
        allowOverLimitApproval: Boolean(body.allowOverLimitApproval),
        maxLimitPercentOfRate:
          body.maxLimitPercentOfRate === "" || body.maxLimitPercentOfRate == null
            ? null
            : Number(body.maxLimitPercentOfRate),
        payerLegalName: body.payerLegalName?.trim() || null,
        payerInn: body.payerInn?.trim() || null,
        updatedByUserId: session.id,
      },
    });

    await writeTripMoneyAudit(prisma, {
      actorId: session.id,
      action: "settings_updated",
      payload: body,
    });

    return apiSuccess({
      settings: await getTripMoneySettings(),
      updatedAt: updated.updatedAt.toISOString(),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
