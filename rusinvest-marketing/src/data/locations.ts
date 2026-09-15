export type LocationType = "port" | "hub";

export type LocationPoint = {
  id: string;
  type: LocationType;
  displayName: string;
  shortName: string;
  latitude: number;
  longitude: number;
  /** Higher = label drawn first / preferred on map */
  priority: number;
  /** Marquee / ticker cycle order (TZ §5.1) */
  order: number;
  active: boolean;
  /** Value passed to /search?from= */
  searchLocation: string;
  /** Real search filter URL, or null when no working target */
  href: string | null;
  /** Optional label pixel offset on the static/interactive map */
  labelOffset?: { x: number; y: number };
};

function searchHref(from: string): string {
  return `/search?from=${encodeURIComponent(from)}`;
}

/**
 * Единый справочник портов и узлов.
 * Порядок `order` = цикл бегущей строки из ТЗ §5.1.
 */
export const LOCATIONS: LocationPoint[] = [
  {
    id: "novorossiysk",
    type: "port",
    displayName: "Порт Новороссийск",
    shortName: "Новороссийск",
    latitude: 44.7234,
    longitude: 37.7687,
    priority: 100,
    order: 1,
    active: true,
    searchLocation: "Новороссийск",
    href: searchHref("Новороссийск"),
    labelOffset: { x: -12, y: 18 },
  },
  {
    id: "moscow",
    type: "hub",
    displayName: "Москва",
    shortName: "Москва",
    latitude: 55.7558,
    longitude: 37.6173,
    priority: 70,
    order: 2,
    active: true,
    searchLocation: "Москва",
    href: searchHref("Москва"),
    labelOffset: { x: 12, y: -12 },
  },
  {
    id: "saint-petersburg",
    type: "port",
    displayName: "Большой порт Санкт-Петербург",
    shortName: "Санкт-Петербург",
    latitude: 59.9343,
    longitude: 30.3351,
    priority: 95,
    order: 3,
    active: true,
    searchLocation: "Санкт-Петербург",
    href: searchHref("Санкт-Петербург"),
    labelOffset: { x: 12, y: -14 },
  },
  {
    id: "kazan",
    type: "hub",
    displayName: "Казань",
    shortName: "Казань",
    latitude: 55.7961,
    longitude: 49.1064,
    priority: 55,
    order: 4,
    active: true,
    searchLocation: "Казань",
    href: searchHref("Казань"),
  },
  {
    id: "ust-luga",
    type: "port",
    displayName: "Порт Усть-Луга",
    shortName: "Усть-Луга",
    latitude: 59.675,
    longitude: 28.31,
    priority: 90,
    order: 5,
    active: true,
    searchLocation: "Усть-Луга",
    href: searchHref("Усть-Луга"),
    labelOffset: { x: -12, y: 16 },
  },
  {
    id: "yekaterinburg",
    type: "hub",
    displayName: "Екатеринбург",
    shortName: "Екатеринбург",
    latitude: 56.8389,
    longitude: 60.5975,
    priority: 60,
    order: 6,
    active: true,
    searchLocation: "Екатеринбург",
    href: searchHref("Екатеринбург"),
  },
  {
    id: "vladivostok",
    type: "port",
    displayName: "Порт Владивосток",
    shortName: "Владивосток",
    latitude: 43.1155,
    longitude: 131.8855,
    priority: 92,
    order: 7,
    active: true,
    searchLocation: "Владивосток",
    href: searchHref("Владивосток"),
    labelOffset: { x: -14, y: -8 },
  },
  {
    id: "novosibirsk",
    type: "hub",
    displayName: "Новосибирск",
    shortName: "Новосибирск",
    latitude: 55.0302,
    longitude: 82.9204,
    priority: 58,
    order: 8,
    active: true,
    searchLocation: "Новосибирск",
    href: searchHref("Новосибирск"),
  },
  {
    id: "vostochny",
    type: "port",
    displayName: "Порт Восточный",
    shortName: "Восточный",
    latitude: 42.7333,
    longitude: 133.0833,
    priority: 88,
    order: 9,
    active: true,
    searchLocation: "Восточный",
    href: searchHref("Восточный"),
    labelOffset: { x: 12, y: -16 },
  },
  {
    id: "krasnodar",
    type: "hub",
    displayName: "Краснодар",
    shortName: "Краснодар",
    latitude: 45.0355,
    longitude: 38.9753,
    priority: 62,
    order: 10,
    active: true,
    searchLocation: "Краснодар",
    href: searchHref("Краснодар"),
  },
  {
    id: "nakhodka",
    type: "port",
    displayName: "Порт Находка",
    shortName: "Находка",
    latitude: 42.8138,
    longitude: 132.8947,
    priority: 86,
    order: 11,
    active: true,
    searchLocation: "Находка",
    href: searchHref("Находка"),
    labelOffset: { x: 12, y: 18 },
  },
  {
    id: "rostov",
    type: "hub",
    displayName: "Ростов-на-Дону",
    shortName: "Ростов-на-Дону",
    latitude: 47.2357,
    longitude: 39.7015,
    priority: 56,
    order: 12,
    active: true,
    searchLocation: "Ростов-на-Дону",
    href: searchHref("Ростов-на-Дону"),
  },
  {
    id: "kaliningrad",
    type: "port",
    displayName: "Порт Калининград",
    shortName: "Калининград",
    latitude: 54.7104,
    longitude: 20.4522,
    priority: 84,
    order: 13,
    active: true,
    searchLocation: "Калининград",
    href: searchHref("Калининград"),
    labelOffset: { x: -8, y: 16 },
  },
];

export function getActiveLocations(): LocationPoint[] {
  return LOCATIONS.filter((location) => location.active).sort((a, b) => a.order - b.order);
}

/** Cycle for the geography marquee (TZ §5.1 wording). */
export function getMarqueeLocations(): Array<LocationPoint & { marqueeLabel: string }> {
  return getActiveLocations().map((location) => ({
    ...location,
    marqueeLabel: marqueeLabelFor(location),
  }));
}

function marqueeLabelFor(location: LocationPoint): string {
  if (location.id === "saint-petersburg") return "БОЛЬШОЙ ПОРТ САНКТ-ПЕТЕРБУРГ";
  if (location.type === "port") return `ПОРТ ${location.shortName.toUpperCase()}`;
  return location.shortName.toUpperCase();
}
