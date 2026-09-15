import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { calculateRouteCosts, hashRouteRequest, parseVehicleCostProfile } from "@/lib/route-cost/engine";
import { alternativeToSelection, type RouteAlternativeKind, type RouteCostPoint } from "@/lib/route-cost/types";
import { ensureRouteCostTariffsSeeded } from "@/lib/route-cost/seed-tolls";

function asPoints(raw: unknown): RouteCostPoint[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((p) => {
    const row = p && typeof p === "object" ? (p as Record<string, unknown>) : {};
    const lat = typeof row.lat === "number" ? row.lat : Number(row.lat);
    const lng = typeof row.lng === "number" ? row.lng : Number(row.lng);
    return {
      city: row.city != null ? String(row.city) : undefined,
      address: row.address != null ? String(row.address) : undefined,
      label: row.label != null ? String(row.label) : undefined,
      pointType: row.pointType != null ? String(row.pointType) : undefined,
      lat: Number.isFinite(lat) ? lat : undefined,
      lng: Number.isFinite(lng) ? lng : undefined,
    };
  });
}

async function assertTripAccess(tripId: string, session: { role: string; companyId: string }) {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    select: {
      id: true,
      carrierCompanyId: true,
      assignedVehicleId: true,
      plannedDepartureAt: true,
      orderId: true,
      order: { select: { ownerCarrierCompanyId: true, shipperCompanyId: true } },
    },
  });
  if (!trip) return { error: apiError("Рейс не найден", 404), trip: null };
  if (session.role === "carrier_owner") {
    const own =
      trip.carrierCompanyId === session.companyId || trip.order.ownerCarrierCompanyId === session.companyId;
    if (!own) return { error: apiError("Доступ запрещён", 403), trip: null };
  }
  return { error: null, trip };
}

async function assertOrderAccess(orderId: string, session: { role: string; companyId: string }) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, ownerCarrierCompanyId: true, shipperCompanyId: true },
  });
  if (!order) return { error: apiError("Заявка не найдена", 404), order: null };
  if (session.role === "carrier_owner") {
    const own = order.ownerCarrierCompanyId === session.companyId || order.shipperCompanyId === session.companyId;
    if (!own) return { error: apiError("Доступ запрещён", 403), order: null };
  }
  return { error: null, order };
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    const { searchParams } = new URL(request.url);
    const tripId = searchParams.get("tripId") || undefined;
    const orderId = searchParams.get("orderId") || undefined;
    const latest = searchParams.get("latest") === "1" || searchParams.get("latest") === "true";

    if (!tripId && !orderId) return apiError("Укажите tripId или orderId", 422);

    if (tripId) {
      const access = await assertTripAccess(tripId, session);
      if (access.error) return access.error;
    }
    if (orderId) {
      const access = await assertOrderAccess(orderId, session);
      if (access.error) return access.error;
    }

    const where = {
      ...(tripId ? { tripId } : {}),
      ...(orderId ? { orderId } : {}),
    };

    const confirmed = await prisma.routeCalculation.findFirst({
      where: { ...where, status: "CONFIRMED" },
      orderBy: { createdAt: "desc" },
    });
    const last = await prisma.routeCalculation.findFirst({
      where,
      orderBy: { createdAt: "desc" },
    });

    if (latest) {
      return apiSuccess({ latest: confirmed || last, confirmed: confirmed || null });
    }

    const items = await prisma.routeCalculation.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return apiSuccess({ items, latest: confirmed || last });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession();
    await ensureRouteCostTariffsSeeded();
    const body = await request.json();
    const points = asPoints(body.points);
    const filled = points.filter(
      (p) => (p.city && p.city.length > 1) || (p.address && p.address.length > 1) || (p.lat != null && p.lng != null)
    );
    if (filled.length < 2) {
      return apiError("Для расчёта маршрута укажите минимум две точки с адресами", 422);
    }

    const tripId = body.tripId ? String(body.tripId) : undefined;
    const orderId = body.orderId ? String(body.orderId) : undefined;
    const vehicleId = body.vehicleId ? String(body.vehicleId) : undefined;
    const avoidTolls = Boolean(body.avoidTolls);
    const confirm = Boolean(body.confirm);
    const fuelPrice = body.fuelPrice != null ? Number(body.fuelPrice) : null;
    const departureRaw = body.departureAt ? new Date(body.departureAt) : null;
    const selectedRoute = (
      body.selectedRoute === "AVOID_TOLLS" || avoidTolls ? "AVOID_TOLLS" : "FAST"
    ) as RouteAlternativeKind;

    let tripOrderId = orderId;
    let resolvedVehicleId = vehicleId;
    let resolvedDeparture =
      departureRaw && !Number.isNaN(departureRaw.getTime()) ? departureRaw : new Date();

    if (tripId) {
      const access = await assertTripAccess(tripId, session);
      if (access.error) return access.error;
      tripOrderId = tripOrderId || access.trip?.orderId;
      resolvedVehicleId = resolvedVehicleId || access.trip?.assignedVehicleId || undefined;
      if (access.trip?.plannedDepartureAt && (!departureRaw || Number.isNaN(departureRaw.getTime()))) {
        resolvedDeparture = access.trip.plannedDepartureAt;
      }
    }
    if (orderId) {
      const access = await assertOrderAccess(orderId, session);
      if (access.error) return access.error;
    }

    let vehicle = parseVehicleCostProfile(null, { id: resolvedVehicleId });
    if (resolvedVehicleId) {
      const row = await prisma.vehicle.findFirst({
        where: {
          id: resolvedVehicleId,
          ...(session.role === "carrier_owner" ? { companyId: session.companyId } : {}),
        },
        select: { id: true, fuelSettings: true, payloadTons: true },
      });
      if (row) {
        vehicle = parseVehicleCostProfile(row.fuelSettings, {
          id: row.id,
          payloadTons: row.payloadTons != null ? Number(row.payloadTons) : null,
        });
      }
    }
    if (body.vehicle && typeof body.vehicle === "object") {
      const overlay = parseVehicleCostProfile(body.vehicle, { id: vehicle.id });
      vehicle = {
        ...vehicle,
        ...Object.fromEntries(
          Object.entries(overlay).filter(([, v]) => v != null && v !== false && v !== "")
        ),
      };
    }

    const hash = hashRouteRequest({
      points: filled,
      departureAt: resolvedDeparture,
      vehicle,
      fuelPrice: fuelPrice != null && Number.isFinite(fuelPrice) ? fuelPrice : null,
      vehicleId: resolvedVehicleId,
    });

    const confirmedWhere: Prisma.RouteCalculationWhereInput = {
      requestHash: hash,
      status: "CONFIRMED",
      ...(tripId ? { tripId } : {}),
      ...(tripOrderId ? { orderId: tripOrderId } : {}),
    };
    const existingConfirmed =
      tripId || tripOrderId
        ? await prisma.routeCalculation.findFirst({
            where: confirmedWhere,
            orderBy: { createdAt: "desc" },
          })
        : await prisma.routeCalculation.findFirst({
            where: { requestHash: hash, status: "CONFIRMED" },
            orderBy: { createdAt: "desc" },
          });

    if (existingConfirmed && confirm) {
      return apiSuccess({
        id: existingConfirmed.id,
        status: existingConfirmed.status,
        selectedRoute: existingConfirmed.selectedRoute,
        avoidTolls: existingConfirmed.avoidTolls,
        locked: true,
        message: "Подтверждённый снимок не перезаписывается",
        ...(existingConfirmed.snapshot as object),
      });
    }

    const result = await calculateRouteCosts({
      points: filled,
      vehicle,
      departureAt: resolvedDeparture,
      fuelPrice: fuelPrice != null && Number.isFinite(fuelPrice) && fuelPrice > 0 ? fuelPrice : null,
      selected: selectedRoute,
    });

    const status = confirm ? "CONFIRMED" : "READY";
    const created = await prisma.routeCalculation.create({
      data: {
        orderId: tripOrderId || null,
        tripId: tripId || null,
        status,
        selectedRoute: result.selected,
        avoidTolls,
        requestHash: hash,
        snapshot: result as unknown as Prisma.InputJsonValue,
        dataVersions: result.data_versions as unknown as Prisma.InputJsonValue,
        createdByUserId: session.id,
      },
    });

    const selected = result.alternatives[result.selected];
    return apiSuccess({
      id: created.id,
      status: created.status,
      selectedRoute: created.selectedRoute,
      avoidTolls: created.avoidTolls,
      locked: false,
      selection: alternativeToSelection(selected),
      ...result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
