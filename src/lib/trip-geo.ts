import type { MapPoint } from "@/components/features/route-map";

interface GeoEvent {
  geoLat?: number | null;
  geoLng?: number | null;
  eventTime?: Date | string | null;
  source?: string | null;
  eventType?: string | null;
  comment?: string | null;
}

export type LastKnownPosition = {
  lat: number;
  lng: number;
  at: Date;
  source: string;
  sourceLabel: string;
  ageMinutes: number;
  /** Только подпись: не выдаём точку как «текущую», если сигнал не свежий. Не SLA. */
  isCurrent: boolean;
  label: string;
  point: MapPoint;
};

function sourceLabel(source: string | null | undefined, comment?: string | null) {
  if (source === "manual" || comment?.startsWith("Ручная")) return "ручная подтверждённая";
  if (source === "driver") return "телематика / водитель";
  if (source === "carrier") return "перевозчик";
  if (source === "dispatcher") return "диспетчер";
  if (source === "system") return "система";
  return source || "неизвестно";
}

function ageMinutes(at: Date, now = new Date()) {
  return Math.max(0, Math.round((now.getTime() - at.getTime()) / 60000));
}

function formatAge(minutes: number) {
  if (minutes < 1) return "только что";
  if (minutes < 60) return `${minutes} мин назад`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} ч назад`;
  return `${Math.round(hours / 24)} дн. назад`;
}

/**
 * Последняя известная позиция. При устаревшем сигнале не называется «текущей».
 */
export function lastKnownPosition(
  events: GeoEvent[] | null | undefined,
  now = new Date()
): LastKnownPosition | null {
  if (!events?.length) return null;
  const withGeo = events.filter(
    (e) => e.geoLat != null && e.geoLng != null && Number.isFinite(e.geoLat) && Number.isFinite(e.geoLng)
  );
  if (!withGeo.length) return null;
  const last = withGeo[withGeo.length - 1];
  const at = last.eventTime ? new Date(last.eventTime) : now;
  const minutes = ageMinutes(at, now);
  const freshMinutes = Number(process.env.TELEMATICS_FRESH_MINUTES);
  const isCurrent = Number.isFinite(freshMinutes) && freshMinutes > 0 ? minutes < freshMinutes : false;
  const src = sourceLabel(last.source, last.comment);
  const label = isCurrent
    ? `Позиция · ${src}`
    : `Последняя известная позиция · ${src} · ${formatAge(minutes)}`;
  return {
    lat: last.geoLat as number,
    lng: last.geoLng as number,
    at,
    source: last.source || "unknown",
    sourceLabel: src,
    ageMinutes: minutes,
    isCurrent,
    label,
    point: { coords: `${last.geoLat},${last.geoLng}`, label, kind: "point" },
  };
}

export function serializeLastKnownPosition(
  events: GeoEvent[] | null | undefined,
  now = new Date()
) {
  const pos = lastKnownPosition(events, now);
  if (!pos) return null;
  return {
    lat: pos.lat,
    lng: pos.lng,
    at: pos.at.toISOString(),
    sourceLabel: pos.sourceLabel,
    ageMinutes: pos.ageMinutes,
    isCurrent: pos.isCurrent,
    label: pos.label,
  };
}

/**
 * Последняя известная геопозиция рейса как точка для карты.
 */
export function lastGeoPoint(events: GeoEvent[] | null | undefined): MapPoint[] {
  const pos = lastKnownPosition(events);
  return pos ? [pos.point] : [];
}
