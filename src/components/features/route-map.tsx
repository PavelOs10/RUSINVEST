"use client";

import { useEffect, useRef } from "react";

export interface MapPoint {
  /** "широта,долгота" */
  coords?: string | null;
  label: string;
  kind?: "pickup" | "dropoff" | "point";
}

interface RouteMapProps {
  apiKey?: string;
  points: MapPoint[];
  /** Геометрия маршрута в порядке [широта, долгота] */
  polyline?: [number, number][];
  height?: number;
  className?: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */

let ymapsPromise: Promise<any> | null = null;
let leafletPromise: Promise<any> | null = null;

function loadYandex(apiKey: string): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  const w = window as any;
  if (w.ymaps?.Map) {
    return new Promise((resolve) => w.ymaps.ready(() => resolve(w.ymaps)));
  }
  if (ymapsPromise) return ymapsPromise;
  ymapsPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>("script[data-yandex-maps]");
    const ready = () => {
      if (!w.ymaps) {
        reject(new Error("ymaps not available"));
        return;
      }
      w.ymaps.ready(() => resolve(w.ymaps));
    };
    if (existing) {
      existing.addEventListener("load", ready);
      existing.addEventListener("error", () => reject(new Error("yandex maps load error")));
      if (w.ymaps) ready();
      return;
    }
    const script = document.createElement("script");
    script.src = `https://api-maps.yandex.ru/2.1/?apikey=${encodeURIComponent(apiKey)}&lang=ru_RU`;
    script.async = true;
    script.dataset.yandexMaps = "1";
    script.onload = ready;
    script.onerror = () => {
      ymapsPromise = null;
      reject(new Error("Не удалось загрузить Яндекс.Карты"));
    };
    document.head.appendChild(script);
  });
  return ymapsPromise;
}

function loadLeaflet(): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  const w = window as any;
  if (w.L?.map) return Promise.resolve(w.L);
  if (leafletPromise) return leafletPromise;
  leafletPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLLinkElement>("link[data-leaflet]");
    if (!existing) {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      css.dataset.leaflet = "1";
      document.head.appendChild(css);
    }
    const finish = () => {
      if (w.L?.map) resolve(w.L);
      else reject(new Error("leaflet not available"));
    };
    const prev = document.querySelector<HTMLScriptElement>("script[data-leaflet]");
    if (prev) {
      prev.addEventListener("load", finish);
      prev.addEventListener("error", () => reject(new Error("leaflet load error")));
      if (w.L?.map) finish();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.async = true;
    script.dataset.leaflet = "1";
    script.onload = finish;
    script.onerror = () => reject(new Error("Не удалось загрузить карту"));
    document.head.appendChild(script);
  });
  return leafletPromise;
}

function parseCoords(coords?: string | null): [number, number] | null {
  if (!coords) return null;
  const [latStr, lngStr] = coords.split(",");
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return [lat, lng];
}

const MARKER_COLOR: Record<string, string> = {
  pickup: "#16a34a",
  dropoff: "#9B1F22",
  point: "#2563eb",
};

function yandexPreset(kind?: string) {
  if (kind === "pickup") return "islands#greenDotIcon";
  if (kind === "dropoff") return "islands#redDotIcon";
  return "islands#blueDotIcon";
}

export function RouteMap({ apiKey, points, polyline, height = 320, className }: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const parsed = points
    .map((p) => ({ ...p, ll: parseCoords(p.coords) }))
    .filter((p): p is typeof p & { ll: [number, number] } => !!p.ll);

  const yandexUrl =
    parsed.length >= 2
      ? `https://yandex.ru/maps/?rtext=${encodeURIComponent(parsed.map((p) => `${p.ll[0]},${p.ll[1]}`).join("~"))}&rtt=auto`
      : parsed[0]
        ? `https://yandex.ru/maps/?pt=${parsed[0].ll[1]},${parsed[0].ll[0]}&z=12`
        : "https://yandex.ru/maps";

  useEffect(() => {
    if (!containerRef.current || parsed.length === 0) return;
    let destroyed = false;
    let ymap: any = null;
    let lmap: any = null;

    const drawLeaflet = () =>
      loadLeaflet().then((L) => {
        if (destroyed || !containerRef.current) return;
        lmap = L.map(containerRef.current, { scrollWheelZoom: false }).setView(parsed[0].ll, 6);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          maxZoom: 18,
        }).addTo(lmap);
        const bounds: [number, number][] = [];
        if (polyline && polyline.length > 1) {
          L.polyline(polyline, { color: "#9B1F22", weight: 4, opacity: 0.9 }).addTo(lmap);
          for (const pt of polyline) bounds.push(pt);
        }
        for (const p of parsed) {
          bounds.push(p.ll);
          const color = MARKER_COLOR[p.kind || "point"] || "#2563eb";
          L.circleMarker(p.ll, { radius: 7, color, fillColor: color, fillOpacity: 1, weight: 2 })
            .addTo(lmap)
            .bindPopup(p.label);
        }
        if (bounds.length) lmap.fitBounds(bounds, { padding: [28, 28] });
      });

    const start = apiKey
      ? loadYandex(apiKey)
          .then((ymaps) => {
            if (destroyed || !containerRef.current) return;
            ymap = new ymaps.Map(containerRef.current, {
              center: parsed[0].ll,
              zoom: 6,
              controls: ["zoomControl", "fullscreenControl"],
            });
            const objects: any[] = [];
            if (polyline && polyline.length > 1) {
              objects.push(
                new ymaps.Polyline(polyline, {}, { strokeColor: "#9B1F22", strokeWidth: 4, strokeOpacity: 0.9 })
              );
            }
            for (const p of parsed) {
              objects.push(
                new ymaps.Placemark(p.ll, { balloonContent: p.label, iconCaption: p.label }, { preset: yandexPreset(p.kind) })
              );
            }
            for (const obj of objects) ymap.geoObjects.add(obj);
            const bounds = ymap.geoObjects.getBounds();
            if (bounds) ymap.setBounds(bounds, { checkZoomRange: true, zoomMargin: 28 });
          })
          .catch(() => drawLeaflet())
      : drawLeaflet();

    start.catch(() => {
      /* ссылка на карты остаётся */
    });

    return () => {
      destroyed = true;
      try {
        ymap?.destroy();
      } catch {
        /* noop */
      }
      try {
        lmap?.remove();
      } catch {
        /* noop */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, JSON.stringify(points), JSON.stringify(polyline)]);

  if (parsed.length === 0) {
    return (
      <div className={className} style={{ height }}>
        <div className="flex h-full w-full items-center justify-center rounded-xl border border-dashed border-border bg-surface-hover text-sm text-muted-foreground">
          Укажите точки маршрута, чтобы увидеть карту
        </div>
      </div>
    );
  }

  return (
    <div className={className} style={{ position: "relative" }}>
      <div ref={containerRef} style={{ height, width: "100%", borderRadius: 12, overflow: "hidden" }} />
      <a
        href={yandexUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="absolute bottom-2 right-2 z-[400] rounded-lg bg-surface/90 px-2.5 py-1 text-xs text-muted-foreground shadow hover:text-brand"
      >
        Открыть на карте
      </a>
    </div>
  );
}
