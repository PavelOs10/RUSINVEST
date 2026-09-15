import { NextRequest } from "next/server";
import { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { geocode, locateByIp } from "@/lib/yandex";

function clientIp(request: NextRequest): string | undefined {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return request.headers.get("x-real-ip") || undefined;
}

/**
 * Фиксирует геопозицию рейса (модуль 16.1, Локатор).
 * Приоритет: координаты из браузера (GPS) → API Локатора Яндекса по IP.
 * Пишет событие location_update и обновляет текущее местоположение водителя.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["driver_light", "dispatcher", "admin", "carrier_owner"] as UserRole[]);
    const body = await request.json().catch(() => ({}));
    const tripId = body.tripId as string | undefined;
    if (!tripId) return apiError("Не указан рейс");

    const trip = await prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) return apiError("Рейс не найден", 404);

    if (session.role === "driver_light") {
      const driver = await prisma.driver.findFirst({
        where: { phone: session.phone, companyId: session.companyId },
        select: { id: true },
      });
      if (!driver || trip.assignedDriverId !== driver.id) return apiError("Доступ запрещён", 403);
    }
    if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
      return apiError("Доступ запрещён", 403);
    }

    let lat = Number(body.lat);
    let lng = Number(body.lng);

    // Fallback: определяем позицию по IP через Локатор Яндекса
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      const located = await locateByIp(clientIp(request));
      if (!located) return apiError("Не удалось определить местоположение", 422);
      lat = located.lat;
      lng = located.lng;
    }

    // Обратное геокодирование для человекочитаемого адреса (best-effort)
    let label = "";
    try {
      const rev = await geocode(`${lng},${lat}`);
      if (rev) label = rev.label;
    } catch {
      /* адрес не критичен */
    }

    const manual = Boolean(body.manual);
    const note = body.comment ? String(body.comment).trim() : "";
    const comment = manual
      ? `Ручная подтверждённая точка${note ? `: ${note}` : label ? ` · ${label}` : ""}`
      : label || note || null;
    const source =
      manual
        ? "manual"
        : session.role === "driver_light"
          ? "driver"
          : session.role === "carrier_owner"
            ? "carrier"
            : "dispatcher";

    await prisma.tripEvent.create({
      data: {
        tripId,
        eventType: "location_update",
        geoLat: lat,
        geoLng: lng,
        comment,
        createdByUserId: session.id,
        source,
      },
    });

    if (trip.assignedDriverId && label) {
      await prisma.driver
        .update({ where: { id: trip.assignedDriverId }, data: { currentLocation: label } })
        .catch(() => undefined);
    }

    return apiSuccess({ lat, lng, label });
  } catch (error) {
    return handleApiError(error);
  }
}
