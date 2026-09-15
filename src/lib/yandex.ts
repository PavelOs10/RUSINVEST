import { getValhallaRoute, downsamplePolyline } from "@/lib/route-cost/valhalla";

/**
 * Обёртки над API Яндекс Карт (модуль 16.1).
 *
 * Все функции работают на сервере, ключи берутся из переменных окружения и
 * НИКОГДА не попадают в браузер (кроме публичного JS API-ключа, который отдаётся
 * отдельно через getYandexJsApiKey и ограничивается по HTTP Referer в кабинете).
 *
 * Любая функция безопасна: при отсутствии ключа, сетевой ошибке или неверном
 * ответе возвращается null — вызывающий код должен иметь fallback.
 */

export type LatLng = [number, number]; // [широта, долгота]

export interface GeoPoint {
  lat: number;
  lng: number;
  label: string;
  locality?: string;
  province?: string;
  street?: string;
  house?: string;
  kind?: string;
}

export interface RouteResult {
  distanceKm: number;
  durationMin: number;
  /** Геометрия маршрута в порядке [широта, долгота] */
  polyline: LatLng[];
  /** Есть ли платные участки (Yandex route.flags.hasTolls / Valhalla has_toll). */
  hasTolls?: boolean;
  source?: "yandex" | "osm";
}

export type RouteMode = "driving" | "truck";

const GEOCODER_URL = "https://geocode-maps.yandex.ru/1.x/";
const ROUTER_URL = "https://api.routing.yandex.net/v2/route";
const LOCATOR_URL = "https://locator.api.maps.yandex.ru/v1/locate";

// --- Простой in-memory кэш с TTL, чтобы не бить по лимитам API ---
const CACHE_TTL_MS = 1000 * 60 * 60 * 12; // 12 часов
const cache = new Map<string, { value: unknown; expires: number }>();

function cacheGet<T>(key: string): T | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expires < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit.value as T;
}

function cacheSet(key: string, value: unknown) {
  // Ограничиваем размер кэша, чтобы не течь по памяти
  if (cache.size > 5000) cache.clear();
  cache.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
}

export function getGeocoderKey() {
  return process.env.YANDEX_GEOCODER_KEY || process.env.YANDEX_MAPS_API_KEY || "";
}

export function getRouterKey() {
  return process.env.YANDEX_ROUTER_KEY || "";
}

export function getLocatorKey() {
  return process.env.YANDEX_LOCATOR_KEY || "";
}

/** Публичный ключ JS API — отдаётся в браузер (ограничен по Referer). */
export function getYandexJsApiKey() {
  return process.env.YANDEX_JS_API_KEY || "";
}

async function fetchJson(url: string, init?: RequestInit): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      ...init,
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** Роутер не кэшируем через Next fetch — просроченный 401 иначе жил бы час. */
async function fetchRouterJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

interface GeocoderResponse {
  response?: {
    GeoObjectCollection?: {
      featureMember?: Array<{
        GeoObject?: {
          name?: string;
          Point?: { pos?: string };
          metaDataProperty?: {
            GeocoderMetaData?: {
              text?: string;
              Address?: { formatted?: string; Components?: Array<{ kind: string; name: string }> };
            };
          };
        };
      }>;
    };
  };
}

function componentMap(components?: Array<{ kind: string; name: string }>) {
  const map: Record<string, string> = {};
  const provinces: string[] = [];
  for (const c of components || []) {
    if (!c?.kind || !c.name) continue;
    if (c.kind === "province") {
      provinces.push(c.name);
      continue;
    }
    if (!map[c.kind]) map[c.kind] = c.name;
  }
  const krai = [...provinces].reverse().find((p) => !/округ$/i.test(p)) || provinces.at(-1);
  if (krai) map.province = krai;
  return map;
}

function parseGeoObjects(data: GeocoderResponse | null): GeoPoint[] {
  const members = data?.response?.GeoObjectCollection?.featureMember || [];
  const out: GeoPoint[] = [];
  for (const m of members) {
    const go = m.GeoObject;
    const pos = go?.Point?.pos; // "долгота широта"
    if (!pos) continue;
    const [lngStr, latStr] = pos.split(" ");
    const lng = Number(lngStr);
    const lat = Number(latStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const meta = go?.metaDataProperty?.GeocoderMetaData;
    const comps = componentMap(meta?.Address?.Components);
    const locality = comps.locality || comps.area || go?.name || "";
    const province = comps.province || "";
    const street = comps.street || "";
    const house = comps.house || "";
    const last = meta?.Address?.Components;
    const kind = last && last.length ? last[last.length - 1]?.kind : house ? "house" : street ? "street" : "locality";
    const label =
      meta?.text ||
      meta?.Address?.formatted ||
      go?.name ||
      "";
    out.push({ lat, lng, label, locality, province, street, house, kind });
  }
  return out;
}

export function formatCitySuggestion(point: GeoPoint) {
  const city = point.locality || point.label.split(",").filter(Boolean).at(-1)?.trim() || point.label;
  const region = point.province && point.province !== city ? point.province : "";
  if (!city) return point.label;
  if (!region || city.includes(region)) return city;
  return `${city}, ${region}`;
}

export function formatStreetSuggestion(point: GeoPoint) {
  const street = [point.street, point.house].filter(Boolean).join(", ");
  if (street) {
    const city = point.locality ? `${point.locality}, ` : "";
    return `${city}${street}`;
  }
  return point.label
    .replace(/^Россия,\s*/i, "")
    .replace(/^РФ,\s*/i, "")
    .trim();
}

async function fallbackCityPoint(query: string): Promise<GeoPoint | null> {
  try {
    const { lookupCityCoords } = await import("@/lib/distances");
    const hit = lookupCityCoords(query);
    if (!hit) return null;
    return { lat: hit.lat, lng: hit.lng, label: hit.label };
  } catch {
    return null;
  }
}

/** Геокодирование: адрес/город → координаты. Возвращает лучший результат или null. */
export async function geocode(query: string): Promise<GeoPoint | null> {
  const q = query?.trim();
  if (!q || q.length < 2) return null;

  const cacheKey = `geo:${q.toLowerCase()}`;
  const cached = cacheGet<GeoPoint | null>(cacheKey);
  if (cached !== undefined) return cached;

  const apikey = getGeocoderKey();
  let result: GeoPoint | null = null;
  if (apikey) {
    const url = `${GEOCODER_URL}?apikey=${apikey}&format=json&results=1&lang=ru_RU&geocode=${encodeURIComponent(q)}`;
    const data = (await fetchJson(url)) as GeocoderResponse | null;
    result = parseGeoObjects(data)[0] || null;
  }
  if (!result) {
    try {
      const { geocodeDaData } = await import("@/lib/dadata");
      const hit = await geocodeDaData(q);
      if (hit) result = { lat: hit.lat, lng: hit.lng, label: hit.label };
    } catch {
      result = null;
    }
  }
  if (!result) result = await fallbackCityPoint(q);
  cacheSet(cacheKey, result);
  return result;
}

/** Обратное геокодирование: координаты → адрес (АЗС, населённый пункт). */
export async function reverseGeocode(lat: number, lng: number): Promise<GeoPoint | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return geocode(`${lng},${lat}`);
}

/** Подсказки адресов/городов по строке (на базе геокодера). */
export async function suggestAddresses(
  query: string,
  opts: { results?: number; localityOnly?: boolean } = {}
): Promise<GeoPoint[]> {
  const q = query?.trim();
  if (!q || q.length < 2) return [];
  const apikey = getGeocoderKey();
  if (!apikey) {
    const fb = await fallbackCityPoint(q);
    return fb ? [fb] : [];
  }

  const results = Math.min(Math.max(opts.results ?? 8, 1), 15);
  const cacheKey = `sugg:${opts.localityOnly ? "loc:" : ""}${results}:${q.toLowerCase()}`;
  const cached = cacheGet<GeoPoint[]>(cacheKey);
  if (cached !== undefined) return cached;

  const kindParam = opts.localityOnly ? "&kind=locality" : "";
  const url = `${GEOCODER_URL}?apikey=${apikey}&format=json&results=${results}&lang=ru_RU${kindParam}&geocode=${encodeURIComponent(q)}`;
  const data = (await fetchJson(url)) as GeocoderResponse | null;
  let list = parseGeoObjects(data);
  if (!list.length) {
    const fb = await fallbackCityPoint(q);
    if (fb) list = [fb];
  }
  cacheSet(cacheKey, list);
  return list;
}

interface RouterResponse {
  route?: {
    flags?: { hasTolls?: boolean; hasNonTransactionalTolls?: boolean };
    legs?: Array<{
      steps?: Array<{
        length?: number;
        duration?: number;
        polyline?: { points?: Array<[number, number]> };
      }>;
    }>;
  };
}

/**
 * Детали маршрута между двумя точками: расстояние (км), время (мин) и геометрия.
 * mode: "truck" учитывает грузовые ограничения; "driving" — легковой автомобиль.
 */
export async function getRoute(
  from: LatLng,
  to: LatLng,
  opts: { mode?: RouteMode; avoidTolls?: boolean } = {}
): Promise<RouteResult | null> {
  if (!from || !to) return null;

  const mode = opts.mode || "driving";
  const avoidTolls = Boolean(opts.avoidTolls);
  const waypoints = `${from[0]},${from[1]}|${to[0]},${to[1]}`;
  const cacheKey = `route:${mode}:${avoidTolls ? "notoll:" : ""}${waypoints}`;
  const cached = cacheGet<RouteResult | null>(cacheKey);
  if (cached !== undefined) return cached;

  const apikey = getRouterKey();
  if (apikey) {
    const avoid = avoidTolls ? "&avoid_tolls=true" : "";
    const tryModes = mode === "truck" ? (["truck", "driving"] as const) : ([mode] as const);
    let data: RouterResponse | null = null;
    for (const tryMode of tryModes) {
      const url = `${ROUTER_URL}?apikey=${apikey}&mode=${tryMode}&waypoints=${encodeURIComponent(waypoints)}${avoid}`;
      data = (await fetchRouterJson(url)) as RouterResponse | null;
      if (data?.route?.legs?.length) break;
    }

    const legs = data?.route?.legs;
    if (legs?.length) {
      let meters = 0;
      let seconds = 0;
      const polyline: LatLng[] = [];
      for (const leg of legs) {
        for (const step of leg.steps || []) {
          meters += step.length || 0;
          seconds += step.duration || 0;
          for (const p of step.polyline?.points || []) {
            if (Array.isArray(p) && p.length === 2) polyline.push([p[0], p[1]]);
          }
        }
      }
      if (meters > 0) {
        const result: RouteResult = {
          distanceKm: Math.round((meters / 1000) * 10) / 10,
          durationMin: Math.round(seconds / 60),
          polyline: downsamplePolyline(polyline),
          hasTolls: Boolean(data?.route?.flags?.hasTolls),
          source: "yandex",
        };
        cacheSet(cacheKey, result);
        return result;
      }
    }
  }

  const osm = await getValhallaRoute(from, to, { mode, avoidTolls });
  if (osm) {
    const result: RouteResult = { ...osm, source: "osm" };
    cacheSet(cacheKey, result);
    return result;
  }

  cacheSet(cacheKey, null);
  return null;
}

/** Расстояние по дорогам между двумя адресами/городами (геокод + маршрут). */
export async function getRouteByAddresses(
  fromAddress: string,
  toAddress: string,
  opts: { mode?: RouteMode } = {}
): Promise<(RouteResult & { from: GeoPoint; to: GeoPoint }) | null> {
  const [from, to] = await Promise.all([geocode(fromAddress), geocode(toAddress)]);
  if (!from || !to) return null;
  const route = await getRoute([from.lat, from.lng], [to.lat, to.lng], opts);
  if (!route) return null;
  return { ...route, from, to };
}

/** Определение местоположения по IP через API Локатора (fallback для водителей без GPS). */
export async function locateByIp(ip?: string): Promise<GeoPoint | null> {
  const apikey = getLocatorKey();
  if (!apikey) return null;

  if (!ip) return null;

  try {
    const res = await fetch(`${LOCATOR_URL}?apikey=${apikey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip: [{ address: ip }] }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      location?: { point?: { lat?: number; lon?: number } };
    };
    const lat = data?.location?.point?.lat;
    const lng = data?.location?.point?.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat: lat as number, lng: lng as number, label: "" };
  } catch {
    return null;
  }
}
