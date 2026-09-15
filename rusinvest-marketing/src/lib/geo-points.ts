/** Shared map projection — keep in sync with scripts/build-russia-outline.mjs */

export const MAP_VIEWPORT = {
  lonMin: 17,
  lonMax: 192,
  latMin: 36,
  latMax: 80,
  width: 1000,
  height: 577,
} as const;

const mercator = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

const MERC_MIN = mercator(MAP_VIEWPORT.latMin);
const MERC_MAX = mercator(MAP_VIEWPORT.latMax);

export function projectLonLat(longitude: number, latitude: number): [number, number] {
  const normalized = longitude < 0 ? longitude + 360 : longitude;
  const x =
    ((normalized - MAP_VIEWPORT.lonMin) / (MAP_VIEWPORT.lonMax - MAP_VIEWPORT.lonMin)) *
    MAP_VIEWPORT.width;
  const clamped = Math.max(Math.min(latitude, 85), -85);
  const y = ((MERC_MAX - mercator(clamped)) / (MERC_MAX - MERC_MIN)) * MAP_VIEWPORT.height;
  return [x, y];
}
