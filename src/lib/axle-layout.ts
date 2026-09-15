import {
  TRAILER_3AXLE_POSITIONS,
  TRUCK_6X4_POSITIONS,
  positionByCode,
  type WheelPosition,
} from "@/lib/tire-options";

export type AxleWheelKind = "single" | "dual";

export type AxleLayout = {
  axleCount: number;
  spare: boolean;
  axles: AxleWheelKind[];
};

export function defaultAxleLayout(kind?: string | null): AxleLayout {
  if (kind === "trailer") {
    return { axleCount: 3, spare: false, axles: ["dual", "dual", "dual"] };
  }
  return { axleCount: 3, spare: true, axles: ["single", "dual", "dual"] };
}

export function parseAxleLayout(raw: unknown, kind?: string | null): AxleLayout {
  const fallback = defaultAxleLayout(kind);
  if (!raw || typeof raw !== "object") return fallback;
  const obj = raw as Record<string, unknown>;
  const count = Math.min(8, Math.max(1, Number(obj.axleCount) || fallback.axleCount));
  const rawAxles = Array.isArray(obj.axles) ? obj.axles : [];
  const axles: AxleWheelKind[] = Array.from({ length: count }, (_, i) => {
    const v = rawAxles[i] ?? (kind === "trailer" || i > 0 ? "dual" : "single");
    return v === "single" ? "single" : "dual";
  });
  return { axleCount: count, spare: Boolean(obj.spare ?? fallback.spare), axles };
}

export function isDefaultTruckLayout(layout: AxleLayout) {
  return (
    layout.axleCount === 3 &&
    layout.spare &&
    layout.axles[0] === "single" &&
    layout.axles[1] === "dual" &&
    layout.axles[2] === "dual"
  );
}

export function isDefaultTrailerLayout(layout: AxleLayout) {
  return layout.axleCount === 3 && !layout.spare && layout.axles.every((a) => a === "dual");
}

function dualPair(
  prefix: string,
  axleIndex: number,
  axleLabel: string
): WheelPosition[] {
  const leftOuter = `${prefix}_L_O`;
  const leftInner = `${prefix}_L_I`;
  const rightInner = `${prefix}_R_I`;
  const rightOuter = `${prefix}_R_O`;
  return [
    { code: leftOuter, label: `${axleLabel} левая наружная`, short: `${axleIndex + 1} ЛН`, axleIndex, axleLabel, side: "L", dual: "outer", pairCode: leftInner },
    { code: leftInner, label: `${axleLabel} левая внутренняя`, short: `${axleIndex + 1} ЛВ`, axleIndex, axleLabel, side: "L", dual: "inner", pairCode: leftOuter },
    { code: rightInner, label: `${axleLabel} правая внутренняя`, short: `${axleIndex + 1} ПВ`, axleIndex, axleLabel, side: "R", dual: "inner", pairCode: rightOuter },
    { code: rightOuter, label: `${axleLabel} правая наружная`, short: `${axleIndex + 1} ПН`, axleIndex, axleLabel, side: "R", dual: "outer", pairCode: rightInner },
  ];
}

function singlePair(prefix: string, axleIndex: number, axleLabel: string): WheelPosition[] {
  return [
    { code: `${prefix}_L`, label: `${axleLabel} левая`, short: `${axleIndex + 1} Л`, axleIndex, axleLabel, side: "L", dual: "single" },
    { code: `${prefix}_R`, label: `${axleLabel} правая`, short: `${axleIndex + 1} П`, axleIndex, axleLabel, side: "R", dual: "single" },
  ];
}

/**
 * Собирает позиции колёс по карточке ТС.
 * Для стандартных 6×4 / 3-осного полуприцепа сохраняет прежние коды (STEER_*, D1_*, T1_*),
 * чтобы уже установленные шины не «отвалились».
 */
export function positionsFromLayout(
  kind: string | null | undefined,
  layout: AxleLayout | null | undefined,
  defaults: { truck: WheelPosition[]; trailer: WheelPosition[] }
): WheelPosition[] {
  const parsed = parseAxleLayout(layout, kind);
  if (kind === "trailer" && isDefaultTrailerLayout(parsed)) return defaults.trailer;
  if (kind !== "trailer" && isDefaultTruckLayout(parsed)) return defaults.truck;

  const isTrailer = kind === "trailer";
  const positions: WheelPosition[] = [];
  parsed.axles.forEach((wheelKind, i) => {
    const axleLabel = isTrailer
      ? `Ось ${i + 1}`
      : i === 0
        ? wheelKind === "single"
          ? "Рулевая"
          : "Ось 1"
        : `Ось ${i + 1}`;
    if (!isTrailer && i === 0 && wheelKind === "single") {
      positions.push(
        { code: "STEER_L", label: "Передняя левая", short: "ПЛ", axleIndex: 0, axleLabel, side: "L", dual: "single" },
        { code: "STEER_R", label: "Передняя правая", short: "ПП", axleIndex: 0, axleLabel, side: "R", dual: "single" }
      );
      return;
    }
    const prefix = isTrailer ? `T${i + 1}` : `A${i + 1}`;
    positions.push(...(wheelKind === "dual" ? dualPair(prefix, i, axleLabel) : singlePair(prefix, i, axleLabel)));
  });
  if (parsed.spare) {
    positions.push({
      code: "SPARE",
      label: "Запаска",
      short: "Зап.",
      axleIndex: 9,
      axleLabel: "Запаска",
      side: "R",
      dual: "single",
    });
  }
  return positions;
}

/** Позиции колёс по карточке ТС: из схемы осей или стандарт 6×4 / 3 оси. */
export function positionsForVehicle(kind?: string | null, layout?: unknown): WheelPosition[] {
  return positionsFromLayout(kind, parseAxleLayout(layout, kind), {
    truck: TRUCK_6X4_POSITIONS,
    trailer: TRAILER_3AXLE_POSITIONS,
  });
}

export function resolveWheelPosition(
  code?: string | null,
  kind?: string | null,
  layout?: unknown
): WheelPosition | null {
  if (!code) return null;
  return positionsForVehicle(kind, layout).find((p) => p.code === code) || positionByCode(code);
}
