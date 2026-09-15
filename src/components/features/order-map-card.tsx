import { Card } from "@/components/ui";
import { RouteMap, type MapPoint } from "@/components/features/route-map";
import { getYandexJsApiKey, getRouterKey, geocode, getRoute } from "@/lib/yandex";

interface OrderLike {
  pickupCity?: string | null;
  pickupAddress?: string | null;
  pickupCoordinates?: string | null;
  dropoffCity?: string | null;
  dropoffAddress?: string | null;
  dropoffCoordinates?: string | null;
  distanceKm?: number | null;
}

function parse(coords?: string | null): [number, number] | null {
  if (!coords) return null;
  const [a, b] = coords.split(",");
  const lat = Number(a);
  const lng = Number(b);
  return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
}

function fmtDuration(min: number | null) {
  if (!min || min <= 0) return null;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h > 0) return `${h} ч ${m} мин`;
  return `${m} мин`;
}

/**
 * Серверный компонент: карточка «Маршрут на карте» с интерактивной картой Яндекса.
 * Координаты берутся из заявки (заполнены геокодером при создании), при отсутствии —
 * догеокодируются на лету (с кэшем). Если ключей нет — показывается ссылка на Яндекс.Карты.
 */
export async function OrderMapCard({
  order,
  title = "Маршрут на карте",
  extraPoints = [],
  className,
  mapHeight = 340,
}: {
  order: OrderLike;
  title?: string;
  extraPoints?: MapPoint[];
  className?: string;
  mapHeight?: number | string;
}) {
  const apiKey = getYandexJsApiKey();

  const pickupLabel = [order.pickupCity, order.pickupAddress].filter(Boolean).join(", ") || "Погрузка";
  const dropoffLabel = [order.dropoffCity, order.dropoffAddress].filter(Boolean).join(", ") || "Выгрузка";

  let pickup = parse(order.pickupCoordinates);
  let dropoff = parse(order.dropoffCoordinates);

  // Догеокодируем недостающие координаты (для старых заявок). Кэшируется в lib/yandex.
  if (!pickup && pickupLabel !== "Погрузка") {
    const g = await geocode(pickupLabel);
    if (g) pickup = [g.lat, g.lng];
  }
  if (!dropoff && dropoffLabel !== "Выгрузка") {
    const g = await geocode(dropoffLabel);
    if (g) dropoff = [g.lat, g.lng];
  }

  const points: MapPoint[] = [];
  if (pickup) points.push({ coords: `${pickup[0]},${pickup[1]}`, label: pickupLabel, kind: "pickup" });
  if (dropoff) points.push({ coords: `${dropoff[0]},${dropoff[1]}`, label: dropoffLabel, kind: "dropoff" });
  for (const ep of extraPoints) {
    if (ep.coords) points.push(ep);
  }

  // Не показываем карточку, если совсем нет геоданных и нет ключа JS API
  if (!points.length && !apiKey) return null;

  let polyline: [number, number][] | undefined;
  let durationMin: number | null = null;
  if (pickup && dropoff && getRouterKey()) {
    const route = await getRoute(pickup, dropoff, { mode: "truck" });
    if (route) {
      polyline = route.polyline;
      durationMin = route.durationMin;
    }
  }

  const distance =
    order.distanceKm && Number(order.distanceKm) > 0
      ? `${Math.round(Number(order.distanceKm))} км`
      : null;
  const duration = fmtDuration(durationMin);
  const heightPx = typeof mapHeight === "number" ? mapHeight : undefined;

  return (
    <Card
      title={title}
      className={className}
      action={
        (distance || duration) && (
          <span className="text-sm text-muted-foreground">
            {[distance, duration].filter(Boolean).join(" · ")}
          </span>
        )
      }
    >
      <RouteMap
        apiKey={apiKey}
        points={points}
        polyline={polyline}
        height={heightPx ?? (typeof mapHeight === "string" ? 340 : mapHeight)}
      />
    </Card>
  );
}
