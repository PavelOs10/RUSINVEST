import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { geocode, getRoute, getYandexJsApiKey } from "@/lib/yandex";

export async function POST(request: NextRequest) {
  try {
    await requireSession();
    const body = await request.json();
    const rawPoints = Array.isArray(body.points) ? body.points : [];
    const labels = rawPoints
      .map((p: { city?: string; address?: string; label?: string; pointType?: string }) => {
        const text = [p.city, p.address].filter(Boolean).join(", ") || String(p.label || "").trim();
        return { text, pointType: String(p.pointType || ""), label: String(p.label || text) };
      })
      .filter((p: { text: string }) => p.text.length > 1);

    if (labels.length < 2) {
      return apiError("Для построения маршрута укажите минимум две точки с адресами", 422);
    }

    const geocoded: Array<{
      lat: number;
      lng: number;
      label: string;
      pointType: string;
      coords: string;
    }> = [];
    const failed: number[] = [];
    for (let i = 0; i < labels.length; i++) {
      const raw = labels[i].text;
      const queries = [
        raw,
        /россия/i.test(raw) ? "" : `${raw}, Россия`,
        raw.split(",")[0]?.trim() || "",
      ].filter((q, idx, arr) => q.length > 1 && arr.indexOf(q) === idx);
      let g = null;
      for (const q of queries) {
        g = await geocode(q);
        if (g) break;
      }
      if (!g) {
        failed.push(i + 1);
        continue;
      }
      geocoded.push({
        lat: g.lat,
        lng: g.lng,
        label: labels[i].label,
        pointType: labels[i].pointType,
        coords: `${g.lat},${g.lng}`,
      });
    }

    if (geocoded.length < 2) {
      return apiSuccess({
        ok: false,
        error: failed.length
          ? `Не удалось определить точку № ${failed[0]}. Выберите город и адрес из списка.`
          : "Для построения маршрута укажите минимум две точки с адресами",
        points: geocoded,
      });
    }

    const polyline: [number, number][] = [];
    let distanceKm = 0;
    let durationMin = 0;
    let routeUnavailable = false;
    for (let i = 0; i < geocoded.length - 1; i++) {
      const a = geocoded[i];
      const b = geocoded[i + 1];
      const route = await getRoute([a.lat, a.lng], [b.lat, b.lng], { mode: "truck" });
      if (route) {
        distanceKm += route.distanceKm;
        durationMin += route.durationMin;
        for (const pt of route.polyline) polyline.push(pt);
      } else {
        polyline.push([a.lat, a.lng], [b.lat, b.lng]);
        routeUnavailable = true;
      }
    }

    return apiSuccess({
      ok: failed.length === 0,
      error: failed.length ? `Не удалось определить точку № ${failed[0]}. Выберите город и адрес из списка.` : undefined,
      jsApiKey: getYandexJsApiKey() || "",
      points: geocoded,
      polyline,
      distanceKm: routeUnavailable ? null : Math.round(distanceKm),
      durationMin: routeUnavailable ? null : Math.round(durationMin),
      distanceSource: routeUnavailable ? "unavailable" : "router",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
