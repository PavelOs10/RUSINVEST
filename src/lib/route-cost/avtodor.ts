import prisma from "@/lib/prisma";
import { decimalToNumber } from "@/lib/utils";
import {
  roundRub,
  toDateOnly,
  type AvtodorCostResult,
  type AvtodorSegment,
  type CostQuality,
  type RouteCostPoint,
  type VehicleCostProfile,
} from "./types";

export const AVTODOR_CATALOG_VERSION = "avtodor-cat-iv-2026-01";
/** validFrom каталога (не путать с тарифом Платона). */
export const AVTODOR_CATALOG_VALID_FROM = "2026-01-01";
/**
 * Источник ориентира: публичные тарифы ГК «Автодор» / калькулятор avtodor-tr.ru
 * (категория IV, базовый тариф, 2025–2026). Цены округлены вверх — консервативно.
 */
export const AVTODOR_CATALOG_SOURCE_URL = "https://www.avtodor-tr.ru";

export const AVTODOR_VEHICLE_CATEGORY = "IV";

type Station = { code: string; index: number };

type Corridor = {
  roadRef: string;
  roadName: string;
  stations: Record<string, Station>;
};

function normCity(raw?: string | null) {
  return String(raw || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .trim();
}

function cityTokens(point: RouteCostPoint) {
  return normCity([point.city, point.address, point.label].filter(Boolean).join(" "));
}

const M4: Corridor = {
  roadRef: "M-4",
  roadName: "М-4 «Дон»",
  stations: {
    новороссийск: { code: "NVR", index: 0 },
    анапа: { code: "NVR", index: 0 },
    геленджик: { code: "NVR", index: 0 },
    крымск: { code: "NVR", index: 0 },
    краснодар: { code: "KRD", index: 1 },
    кропоткин: { code: "KRD", index: 1 },
    тимашевск: { code: "KRD", index: 1 },
    павловская: { code: "KRD", index: 1 },
    джубга: { code: "KRD", index: 1 },
    ростов: { code: "ROSTOV", index: 2 },
    "ростов на дону": { code: "ROSTOV", index: 2 },
    азов: { code: "ROSTOV", index: 2 },
    батайск: { code: "ROSTOV", index: 2 },
    новочеркасск: { code: "ROSTOV", index: 2 },
    шахты: { code: "ROSTOV", index: 2 },
    миллерово: { code: "ROSTOV", index: 2 },
    воронеж: { code: "VRN", index: 3 },
    елец: { code: "VRN", index: 3 },
    задонск: { code: "VRN", index: 3 },
    москва: { code: "MSK", index: 4 },
    тула: { code: "MSK", index: 4 },
    кашира: { code: "MSK", index: 4 },
    ступино: { code: "MSK", index: 4 },
    чехов: { code: "MSK", index: 4 },
    подольск: { code: "MSK", index: 4 },
    домодедово: { code: "MSK", index: 4 },
    серпухов: { code: "MSK", index: 4 },
    видное: { code: "MSK", index: 4 },
  },
};

const M11: Corridor = {
  roadRef: "M-11",
  roadName: "М-11 «Нева»",
  stations: {
    москва: { code: "MSK", index: 0 },
    зеленоград: { code: "MSK", index: 0 },
    клин: { code: "MSK", index: 0 },
    солнечногорск: { code: "MSK", index: 0 },
    твер: { code: "TVER", index: 1 },
    торжок: { code: "TVER", index: 1 },
    "вышний волочек": { code: "TVER", index: 1 },
    "санкт петербург": { code: "SPB", index: 2 },
    петербург: { code: "SPB", index: 2 },
    спб: { code: "SPB", index: 2 },
    тосно: { code: "SPB", index: 2 },
    "великий новгород": { code: "SPB", index: 2 },
    новгород: { code: "SPB", index: 2 },
  },
};

const M12: Corridor = {
  roadRef: "M-12",
  roadName: "М-12 «Восток»",
  stations: {
    москва: { code: "MSK", index: 0 },
    электросталь: { code: "MSK", index: 0 },
    ногинск: { code: "MSK", index: 0 },
    владимир: { code: "NNOV", index: 1 },
    муром: { code: "NNOV", index: 1 },
    "нижний новгород": { code: "NNOV", index: 1 },
    нижегород: { code: "NNOV", index: 1 },
    казань: { code: "KZN", index: 2 },
    чебоксары: { code: "KZN", index: 2 },
  },
};

const CORRIDORS = [M4, M11, M12];

export type CatalogTollRate = {
  operatorCode: "AVTODOR";
  roadRef: string;
  roadName: string;
  entryCode: string;
  exitCode: string;
  vehicleCategory: typeof AVTODOR_VEHICLE_CATEGORY;
  priceRub: number;
  validFrom: string;
  sourceUrl: string;
};

function cat(roadRef: string, roadName: string, a: string, b: string, priceRub: number): CatalogTollRate {
  return {
    operatorCode: "AVTODOR",
    roadRef,
    roadName,
    entryCode: a,
    exitCode: b,
    vehicleCategory: AVTODOR_VEHICLE_CATEGORY,
    priceRub,
    validFrom: AVTODOR_CATALOG_VALID_FROM,
    sourceUrl: AVTODOR_CATALOG_SOURCE_URL,
  };
}

/**
 * Консервативный каталог типичных цен въезд–выезд, категория IV.
 * validFrom: 2026-01-01. source: avtodor-tr.ru / ГК «Автодор» (ориентир, округлено вверх).
 * Если в TollRate нет строки — качество ESTIMATED. Не km * ставка.
 */
export const AVTODOR_CATALOG_RATES: CatalogTollRate[] = [
  cat("M-4", "М-4 «Дон»", "MSK", "VRN", 5200),
  cat("M-4", "М-4 «Дон»", "MSK", "ROSTOV", 9800),
  cat("M-4", "М-4 «Дон»", "MSK", "KRD", 13500),
  cat("M-4", "М-4 «Дон»", "MSK", "NVR", 13500),
  cat("M-4", "М-4 «Дон»", "VRN", "ROSTOV", 4900),
  cat("M-4", "М-4 «Дон»", "VRN", "KRD", 8400),
  cat("M-4", "М-4 «Дон»", "VRN", "NVR", 8400),
  cat("M-4", "М-4 «Дон»", "ROSTOV", "KRD", 3600),
  cat("M-4", "М-4 «Дон»", "ROSTOV", "NVR", 3600),
  cat("M-11", "М-11 «Нева»", "MSK", "TVER", 2100),
  cat("M-11", "М-11 «Нева»", "MSK", "SPB", 7800),
  cat("M-11", "М-11 «Нева»", "TVER", "SPB", 5800),
  cat("M-12", "М-12 «Восток»", "MSK", "NNOV", 4500),
  cat("M-12", "М-12 «Восток»", "MSK", "KZN", 8900),
  cat("M-12", "М-12 «Восток»", "NNOV", "KZN", 4600),
];

function pairKey(entry: string, exit: string) {
  return `${entry}>${exit}`;
}

const CATALOG_INDEX = new Map<string, CatalogTollRate>();
for (const row of AVTODOR_CATALOG_RATES) {
  CATALOG_INDEX.set(`${row.roadRef}:${pairKey(row.entryCode, row.exitCode)}`, row);
  CATALOG_INDEX.set(`${row.roadRef}:${pairKey(row.exitCode, row.entryCode)}`, row);
}

function matchStation(corridor: Corridor, text: string): Station | null {
  let best: Station | null = null;
  let bestLen = 0;
  for (const [name, station] of Object.entries(corridor.stations)) {
    if (text.includes(name) && name.length > bestLen) {
      best = station;
      bestLen = name.length;
    }
  }
  return best;
}

export function detectCorridorSpans(points: RouteCostPoint[]): Array<{
  roadRef: string;
  roadName: string;
  entryCode: string;
  exitCode: string;
}> {
  const texts = points.map(cityTokens).filter(Boolean);
  const spans: Array<{ roadRef: string; roadName: string; entryCode: string; exitCode: string }> = [];
  for (const corridor of CORRIDORS) {
    const hits: Station[] = [];
    for (const text of texts) {
      const st = matchStation(corridor, text);
      if (st) hits.push(st);
    }
    if (hits.length < 2) continue;
    const min = hits.reduce((a, b) => (a.index <= b.index ? a : b));
    const max = hits.reduce((a, b) => (a.index >= b.index ? a : b));
    if (min.code === max.code) continue;
    spans.push({
      roadRef: corridor.roadRef,
      roadName: corridor.roadName,
      entryCode: min.code,
      exitCode: max.code,
    });
  }
  return spans;
}

async function loadDbRate(params: {
  roadRef: string;
  entryCode: string;
  exitCode: string;
  day: Date;
}): Promise<number | null> {
  const row = await prisma.tollRate.findFirst({
    where: {
      status: "PUBLISHED",
      roadRef: params.roadRef,
      vehicleCategory: AVTODOR_VEHICLE_CATEGORY,
      validFrom: { lte: params.day },
      OR: [{ validTo: null }, { validTo: { gte: params.day } }],
      AND: [
        {
          OR: [
            { entryCode: params.entryCode, exitCode: params.exitCode },
            { entryCode: params.exitCode, exitCode: params.entryCode },
          ],
        },
      ],
    },
    orderBy: { validFrom: "desc" },
  });
  if (!row) return null;
  const n = decimalToNumber(row.priceRub);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function catalogPrice(roadRef: string, entry: string, exit: string): CatalogTollRate | null {
  return CATALOG_INDEX.get(`${roadRef}:${pairKey(entry, exit)}`) || null;
}

export async function estimateAvtodorCost(params: {
  points: RouteCostPoint[];
  avoidTolls: boolean;
  hasTolls?: boolean;
  vehicle?: VehicleCostProfile | null;
  departureAt?: Date | string | null;
}): Promise<AvtodorCostResult> {
  void params.vehicle;
  if (params.avoidTolls) {
    if (params.hasTolls) {
      return {
        amountRub: null,
        quality: "NEEDS_REVIEW",
        segments: [],
        note: "Платный участок неизбежен. Сумму Автодора не подставляем как 0 — нужна проверка.",
      };
    }
    return {
      amountRub: null,
      quality: "NOT_APPLICABLE",
      segments: [],
      note: "Маршрут без платных дорог — Автодор не взимается",
    };
  }

  const spans = detectCorridorSpans(params.points);
  if (!spans.length) {
    return {
      amountRub: null,
      quality: "NEEDS_REVIEW",
      segments: [],
      note: "Коридор М-4 / М-11 / М-12 не определён по городам — Автодор не показываем как 0",
    };
  }

  const day = toDateOnly(params.departureAt);
  const segments: AvtodorSegment[] = [];

  for (const span of spans) {
    const dbPrice = await loadDbRate({
      roadRef: span.roadRef,
      entryCode: span.entryCode,
      exitCode: span.exitCode,
      day,
    });
    if (dbPrice != null) {
      segments.push({
        roadRef: span.roadRef,
        roadName: span.roadName,
        entryCode: span.entryCode,
        exitCode: span.exitCode,
        priceRub: roundRub(dbPrice),
        quality: "CONFIRMED",
        source: "db",
      });
      continue;
    }
    const catRow = catalogPrice(span.roadRef, span.entryCode, span.exitCode);
    if (catRow) {
      segments.push({
        roadRef: span.roadRef,
        roadName: span.roadName,
        entryCode: span.entryCode,
        exitCode: span.exitCode,
        priceRub: roundRub(catRow.priceRub),
        quality: "ESTIMATED",
        source: "catalog",
      });
      continue;
    }
    segments.push({
      roadRef: span.roadRef,
      roadName: span.roadName,
      entryCode: span.entryCode,
      exitCode: span.exitCode,
      priceRub: null,
      quality: "NEEDS_REVIEW",
      source: "none",
    });
  }

  const unknown = segments.filter((s) => s.priceRub == null);
  if (unknown.length && unknown.length === segments.length) {
    return {
      amountRub: null,
      quality: "NEEDS_REVIEW",
      roadRef: segments[0]?.roadRef,
      roadName: segments[0]?.roadName,
      segments,
      note: "Нет тарифа Автодора на участок — сумму не подставляем как 0",
    };
  }

  const amount = roundRub(segments.reduce((s, seg) => s + (seg.priceRub || 0), 0));
  const allDb = segments.every((s) => s.source === "db");
  const quality: CostQuality = unknown.length ? "NEEDS_REVIEW" : allDb ? "CONFIRMED" : "ESTIMATED";

  return {
    amountRub: unknown.length ? null : amount,
    quality,
    roadRef: segments.map((s) => s.roadRef).join(", "),
    roadName: segments.map((s) => s.roadName).filter(Boolean).join(", "),
    segments,
    note: unknown.length
      ? "Часть участков Автодора без цены — итого не показываем"
      : allDb
        ? "Цена из таблицы TollRate"
        : "Цена из консервативного каталога (категория IV). Сверьте с TollRate.",
  };
}
