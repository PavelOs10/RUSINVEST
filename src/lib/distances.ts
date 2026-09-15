const CITY_COORDS: Record<string, [number, number]> = {
  Москва: [55.7558, 37.6173],
  "Санкт-Петербург": [59.9343, 30.3351],
  Новороссийск: [44.7235, 37.7686],
  Краснодар: [45.0355, 38.9753],
  "Ростов-на-Дону": [47.2357, 39.7015],
  Ростов: [47.2357, 39.7015],
  Воронеж: [51.6720, 39.1843],
  Волгоград: [48.7080, 44.5133],
  Владивосток: [43.1155, 131.8855],
  Екатеринбург: [56.8389, 60.6057],
  Казань: [55.7887, 49.1221],
  Самара: [53.1959, 50.1002],
  "Нижний Новгород": [56.2965, 43.9361],
  Челябинск: [55.1644, 61.4368],
  Тюмень: [57.1522, 65.5272],
  Липецк: [52.6031, 39.5708],
  Тула: [54.1961, 37.6182],
  Белгород: [50.5956, 36.5873],
  Сочи: [43.6028, 39.7342],
  Ставрополь: [45.0428, 41.9734],
  Архангельск: [64.5399, 40.5158],
  Мурманск: [68.9585, 33.0827],
  Астрахань: [46.3479, 48.0336],
  Пятигорск: [44.0486, 43.0594],
  Таганрог: [47.2362, 38.8969],
  Анапа: [44.8950, 37.3167],
  Геленджик: [44.5622, 38.0767],
  Тимашёвск: [45.6169, 38.9436],
  Тимашевск: [45.6169, 38.9436],
  Железноводск: [44.1394, 43.0172],
  "Минеральные Воды": [44.2103, 43.1353],
  Армавир: [44.9892, 41.1234],
  Майкоп: [44.6078, 40.1058],
  Пермь: [58.0105, 56.2502],
  Уфа: [54.7388, 55.9721],
  Омск: [54.9885, 73.3242],
  Новосибирск: [55.0084, 82.9357],
  Красноярск: [56.0153, 92.8932],
  Иркутск: [52.2864, 104.2807],
  Хабаровск: [48.4827, 135.0840],
  Калуга: [54.5138, 36.2613],
  Брянск: [53.2521, 34.3717],
  Домодедово: [55.4368, 37.7665],
  Чехов: [55.1477, 37.4773],
  Жемчужный: [45.0355, 38.9753],
  Курганинск: [44.8872, 40.5912],
  Краснодарский: [45.0355, 38.9753],
};

/** Координаты города по строке («Новороссийск», «Новороссийск, порт»). */
export function lookupCityCoords(query: string): { lat: number; lng: number; label: string } | null {
  const raw = String(query || "").trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const entries = Object.entries(CITY_COORDS).sort((a, b) => b[0].length - a[0].length);
  for (const [name, coords] of entries) {
    const n = name.toLowerCase();
    if (lower === n || lower.startsWith(`${n},`) || lower.startsWith(`${n} `) || lower.includes(`, ${n}`)) {
      return { lat: coords[0], lng: coords[1], label: name };
    }
  }
  return null;
}

export function estimateCoordsDistanceKm(from: [number, number], to: [number, number]) {
  return Math.round(haversineKm(from[0], from[1], to[0], to[1]) * ROAD_FACTOR);
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Коэффициент извилистости дорог (реальная дорога длиннее прямой ~в 1.3 раза).
// Используется только как fallback, когда недоступен API Яндекс.Маршрутов.
const ROAD_FACTOR = 1.3;

/**
 * Быстрая офлайн-оценка расстояния между городами (без обращений к сети).
 * Используется как fallback и для мгновенных расчётов на клиенте.
 */
export function estimateCityDistance(cityA: string, cityB: string) {
  if (!cityA || !cityB || cityA.trim() === cityB.trim()) return 0;
  const a = CITY_COORDS[cityA.trim()];
  const b = CITY_COORDS[cityB.trim()];
  if (!a || !b) {
    // Неизвестный город: не подставляем вымышленное расстояние.
    return 0;
  }
  return Math.round(haversineKm(a[0], a[1], b[0], b[1]) * ROAD_FACTOR);
}

/**
 * Точное расстояние по дорогам через API Яндекс.Маршрутов (модуль 16.1).
 * Возвращает { km, durationMin, source }. При недоступности маршрутизаторов
 * возвращает km=0 и source="unavailable", не подставляя расчётное расстояние.
 *
 * Работает ТОЛЬКО на сервере (использует серверные ключи Яндекса).
 */
export async function resolveRouteDistance(
  from: string,
  to: string,
  opts: { mode?: "driving" | "truck" } = {}
): Promise<{ km: number; durationMin: number | null; source: "yandex" | "osm" | "unavailable" }> {
  if (!from || !to) return { km: 0, durationMin: null, source: "unavailable" };

  try {
    const { getRouteByAddresses } = await import("@/lib/yandex");
    const route = await getRouteByAddresses(from, to, { mode: opts.mode || "truck" });
    if (route && route.distanceKm > 0) {
      return {
        km: route.distanceKm,
        durationMin: route.durationMin,
        source: route.source === "osm" ? "osm" : "yandex",
      };
    }
  } catch {
    // Вызывающий код получает явное отсутствие маршрута без вымышленного значения.
  }

  return { km: 0, durationMin: null, source: "unavailable" };
}

function stopLabel(stop: { city?: string | null; address?: string | null }) {
  return [stop.city, stop.address].map((v) => String(v || "").trim()).filter(Boolean).join(", ");
}

/** Плановый пробег по точкам маршрута (офлайн-оценка по городам). */
export function estimateStopsDistanceKm(stops: Array<{ city?: string | null; address?: string | null }>): number {
  const cities = stops.map((s) => String(s.city || "").trim()).filter(Boolean);
  let km = 0;
  for (let i = 0; i < cities.length - 1; i++) {
    if (cities[i].toLowerCase() === cities[i + 1].toLowerCase()) continue;
    const a = CITY_COORDS[cities[i]];
    const b = CITY_COORDS[cities[i + 1]];
    if (!a || !b) continue;
    km += estimateCityDistance(cities[i], cities[i + 1]);
  }
  return km;
}

/** Плановый пробег по точкам маршрута через серверные маршрутизаторы. */
export async function resolveStopsDistanceKm(
  stops: Array<{ city?: string | null; address?: string | null }>
): Promise<number> {
  const labels = stops.map(stopLabel).filter(Boolean);
  let km = 0;
  for (let i = 0; i < labels.length - 1; i++) {
    if (labels[i] === labels[i + 1]) continue;
    const route = await resolveRouteDistance(labels[i], labels[i + 1], { mode: "truck" });
    km += route.km;
  }
  return km;
}
