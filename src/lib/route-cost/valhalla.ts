import type { LatLng, RouteResult } from "@/lib/yandex";

function nodeChildProcess() {
  const proc = process as typeof process & {
    getBuiltinModule?: (id: string) => typeof import("node:child_process");
  };
  if (typeof proc.getBuiltinModule === "function") return proc.getBuiltinModule("node:child_process");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("node:child_process") as typeof import("node:child_process");
}

function nodePath() {
  const proc = process as typeof process & {
    getBuiltinModule?: (id: string) => typeof import("node:path");
  };
  if (typeof proc.getBuiltinModule === "function") return proc.getBuiltinModule("node:path");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("node:path") as typeof import("node:path");
}

const CACHE_TTL_MS = 1000 * 60 * 60 * 12;
const cache = new Map<string, { value: RouteResult | null; expires: number }>();

function cacheGet(key: string): RouteResult | null | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expires < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit.value;
}

function cacheSet(key: string, value: RouteResult | null) {
  if (cache.size > 2000) cache.clear();
  cache.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
}

/** Valhalla shape — polyline с точностью 6. */
export function decodePolyline6(encoded: string): LatLng[] {
  const coords: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const factor = 1e6;
  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;
    result = 0;
    shift = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;
    coords.push([lat / factor, lng / factor]);
  }
  return coords;
}

export function downsamplePolyline(points: LatLng[], max = 360): LatLng[] {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  const out: LatLng[] = [];
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]);
  return out;
}

/**
 * Грузовой маршрут по OSM (Valhalla). Без ключей Яндекса.
 * Публичный инстанс по умолчанию; свой URL — VALHALLA_URL.
 */
export async function getValhallaRoute(
  from: LatLng,
  to: LatLng,
  opts: {
    mode?: "truck" | "driving";
    avoidTolls?: boolean;
    heightM?: number | null;
    widthM?: number | null;
    lengthM?: number | null;
    weightT?: number | null;
    axleCount?: number | null;
  } = {}
): Promise<RouteResult | null> {
  if (!from || !to) return null;
  const avoidTolls = Boolean(opts.avoidTolls);
  const costing = opts.mode === "driving" ? "auto" : "truck";
  const cacheKey = `valhalla:${costing}:${avoidTolls ? "notoll" : "fast"}:${from[0]},${from[1]}|${to[0]},${to[1]}`;
  const cached = cacheGet(cacheKey);
  if (cached !== undefined) return cached;

  try {
    const script = nodePath().join(process.cwd(), "scripts/valhalla-route.mjs");
    const result = await new Promise<RouteResult | null>((resolve) => {
      nodeChildProcess().execFile(
        process.execPath,
        [
          script,
          String(from[0]),
          String(from[1]),
          String(to[0]),
          String(to[1]),
          avoidTolls ? "1" : "0",
          costing,
        ],
        { timeout: 26_000, maxBuffer: 2_000_000, env: process.env },
        (err, stdout) => {
          if (err) {
            console.error("[valhalla]", err.message);
            resolve(null);
            return;
          }
          try {
            const parsed = JSON.parse(String(stdout)) as RouteResult;
            if (!parsed?.distanceKm || parsed.distanceKm <= 0) {
              resolve(null);
              return;
            }
            resolve({
              distanceKm: parsed.distanceKm,
              durationMin: parsed.durationMin || 0,
              polyline: Array.isArray(parsed.polyline) ? parsed.polyline : [],
              hasTolls: Boolean(parsed.hasTolls),
            });
          } catch {
            resolve(null);
          }
        }
      );
    });
    cacheSet(cacheKey, result);
    return result;
  } catch (err) {
    console.error("[valhalla]", err instanceof Error ? err.message : err);
    cacheSet(cacheKey, null);
    return null;
  }
}
