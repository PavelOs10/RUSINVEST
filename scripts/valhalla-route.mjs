#!/usr/bin/env node
/**
 * Отдельный процесс: Next.js патчит fetch/https в route handler,
 * а subprocess ходит в OSM Valhalla как обычный Node.
 */
const DEFAULT_URL = "https://valhalla1.openstreetmap.de";

function decodePolyline6(encoded) {
  const coords = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const factor = 1e6;
  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let b;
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

function downsample(points, max = 360) {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  const out = [];
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]);
  return out;
}

const fromLat = Number(process.argv[2]);
const fromLng = Number(process.argv[3]);
const toLat = Number(process.argv[4]);
const toLng = Number(process.argv[5]);
const avoidTolls = process.argv[6] === "1";
const costing = process.argv[7] === "auto" ? "auto" : "truck";
const base = (process.env.VALHALLA_URL || DEFAULT_URL).replace(/\/$/, "");

const truck = { use_tolls: avoidTolls ? 0 : 0.5 };
if (avoidTolls) truck.toll_booth_penalty = 10000;

const body = {
  locations: [
    { lat: fromLat, lon: fromLng, type: "break" },
    { lat: toLat, lon: toLng, type: "break" },
  ],
  costing,
  costing_options: costing === "truck" ? { truck } : { auto: { use_tolls: avoidTolls ? 0 : 0.5 } },
  directions_options: { units: "kilometers" },
};

const res = await fetch(`${base}/route`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Accept: "application/json" },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(25_000),
});
if (!res.ok) {
  process.stderr.write(`valhalla status ${res.status}\n`);
  process.exit(2);
}
const json = await res.json();
const km = Number(json?.trip?.summary?.length);
const sec = Number(json?.trip?.summary?.time);
if (!Number.isFinite(km) || km <= 0) process.exit(3);
const shapes = (json.trip.legs || []).map((l) => l.shape).filter(Boolean);
const polyline = downsample(shapes.flatMap((s) => decodePolyline6(s)));
process.stdout.write(
  JSON.stringify({
    distanceKm: Math.round(km * 10) / 10,
    durationMin: Math.round((Number.isFinite(sec) ? sec : 0) / 60),
    polyline,
    hasTolls: Boolean(json.trip.summary?.has_toll),
  })
);
