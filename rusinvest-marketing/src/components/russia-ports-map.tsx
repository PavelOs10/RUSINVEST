import { getActiveLocations, type LocationPoint } from "@/data/locations";
import { MAP_VIEWPORT, projectLonLat } from "@/lib/geo-points";
import { RUSSIA_OUTLINE_PATH } from "@/lib/russia-outline";

type Props = {
  interactive?: boolean;
  className?: string;
};

function typeLabel(location: LocationPoint) {
  return location.type === "port" ? "Контейнерный порт" : "Логистический узел";
}

function MarkerShape({ location }: { location: LocationPoint }) {
  if (location.type === "port") {
    return (
      <g>
        <circle r={7} fill="#9b201c" stroke="#fffaf2" strokeWidth={1.6} />
        <path
          d="M-2.2 1.6 V-2.4 H1.4 V-0.8 H-0.6 V1.6 Z M-2.8 2.4 H2.6"
          fill="none"
          stroke="#fffaf2"
          strokeWidth={1.1}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    );
  }
  return (
    <g>
      <rect x={-4.5} y={-4.5} width={9} height={9} rx={1.2} fill="#c46b56" stroke="#fffaf2" strokeWidth={1.4} />
      <circle r={1.4} fill="#fffaf2" />
    </g>
  );
}

function LocationNode({
  location,
  interactive,
}: {
  location: LocationPoint;
  interactive: boolean;
}) {
  const [x, y] = projectLonLat(location.longitude, location.latitude);
  const offset = location.labelOffset ?? { x: 10, y: -8 };
  const showLabel = location.type === "port" || location.priority >= 65;
  const title = `${typeLabel(location)}: ${location.displayName}`;
  const body = (
    <g transform={`translate(${x} ${y})`}>
      <MarkerShape location={location} />
      {showLabel ? (
        <text
          x={offset.x}
          y={offset.y}
          className="russia-map__label"
          fill="#171918"
          fontSize={location.type === "port" ? 11 : 10}
          fontWeight={location.type === "port" ? 700 : 600}
          textAnchor={offset.x < 0 ? "end" : "start"}
          dominantBaseline={offset.y > 0 ? "hanging" : "auto"}
        >
          {location.shortName}
        </text>
      ) : null}
      <title>{title}</title>
    </g>
  );

  if (interactive && location.href) {
    return (
      <a href={location.href} aria-label={`${title}. Открыть грузы из точки`} className="russia-map__point">
        {body}
      </a>
    );
  }

  return (
    <g
      tabIndex={interactive ? 0 : undefined}
      role={interactive ? "img" : undefined}
      aria-label={interactive ? title : undefined}
      className={interactive ? "russia-map__point" : undefined}
    >
      {body}
    </g>
  );
}

/** SSR-friendly static map used as primary visual and interactive fallback. */
export function RussiaPortsMap({ interactive = true, className }: Props) {
  const locations = getActiveLocations();
  const { width, height } = MAP_VIEWPORT;

  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Карта контейнерных портов и логистических узлов РУСИНВЕСТ"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <pattern id="russia-grid" width="36" height="36" patternUnits="userSpaceOnUse">
          <path d="M36 0H0V36" fill="none" stroke="#d7d2c8" strokeWidth="0.6" />
        </pattern>
        <radialGradient id="russia-wash" cx="55%" cy="45%" r="70%">
          <stop offset="0%" stopColor="#ead9cc" />
          <stop offset="55%" stopColor="#f7f5ef" />
          <stop offset="100%" stopColor="#f3efe8" />
        </radialGradient>
      </defs>
      <rect width={width} height={height} fill="url(#russia-wash)" />
      <rect width={width} height={height} fill="url(#russia-grid)" opacity={0.55} />
      <path d={RUSSIA_OUTLINE_PATH} fill="#d9c8bb" fillOpacity={0.92} stroke="#bfb0a3" strokeWidth={1.1} />
      {locations.map((location) => (
        <LocationNode key={location.id} location={location} interactive={interactive} />
      ))}
    </svg>
  );
}
