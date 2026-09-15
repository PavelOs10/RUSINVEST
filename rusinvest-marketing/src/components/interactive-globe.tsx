"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { getActiveLocations, type LocationPoint } from "@/data/locations";

maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

type Props = {
  onReady?: () => void;
  onFailed?: () => void;
};

function typeLabel(location: LocationPoint) {
  return location.type === "port" ? "Контейнерный порт" : "Логистический узел";
}

function createMarkerElement(location: LocationPoint, showLabel: boolean) {
  const root = document.createElement("div");
  root.className = "globe-marker";
  root.dataset.type = location.type;
  if (location.href) root.dataset.href = location.href;

  const offsetX = location.labelOffset?.x ?? (location.type === "port" ? 10 : 8);
  const offsetY = location.labelOffset?.y ?? (location.type === "port" ? -10 : -8);
  const anchor = offsetX < 0 ? "end" : "start";

  root.innerHTML = `
    <button type="button" class="globe-marker__hit" aria-label="${typeLabel(location)}: ${location.displayName}">
      <span class="globe-marker__icon" aria-hidden="true"></span>
      ${
        showLabel
          ? `<span class="globe-marker__label" data-anchor="${anchor}" style="--label-x:${offsetX}px;--label-y:${offsetY}px">${location.shortName}</span>`
          : ""
      }
    </button>
    <div class="globe-marker__tip" role="tooltip">${typeLabel(location)} · ${location.displayName}</div>
  `;
  return root;
}

export function InteractiveGlobe({ onReady, onFailed }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const compact = window.matchMedia("(max-width: 767px)").matches;
    const locations = getActiveLocations();
    let map: MapLibreMap;
    const markers: Marker[] = [];

    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        center: [90, 58],
        zoom: compact ? 1.15 : 2.05,
        pitch: 0,
        bearing: -4,
        minZoom: 0.8,
        maxZoom: 5.5,
        attributionControl: false,
        canvasContextAttributes: { antialias: true },
        style: {
          version: 8,
          sources: {},
          layers: [
            { id: "background", type: "background", paint: { "background-color": "#f7f5ef" } },
          ],
        },
      });
    } catch (error) {
      console.error("[map-init]", error);
      queueMicrotask(() => {
        setFailed(true);
        onFailed?.();
      });
      return;
    }

    mapRef.current = map;
    map.on("error", (event) => {
      console.error("[map-runtime]", event.error);
      setFailed(true);
      onFailed?.();
    });
    map.dragPan.enable();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

    const closeAllTips = () => {
      markers.forEach((marker) => marker.getElement().classList.remove("is-open"));
    };

    map.on("load", () => {
      map.addSource("countries", {
        type: "geojson",
        data: "/world.geojson",
      });
      map.addLayer({
        id: "country-fill",
        type: "fill",
        source: "countries",
        paint: {
          "fill-color": ["case", ["==", ["get", "name"], "Russia"], "#d9c8bb", "#dfe2dc"],
          "fill-opacity": 0.82,
        },
      });
      // Крым, ДНР и ЛНР — тем же заливом, что и Россия (российский контур карты).
      map.addSource("russia-regions", {
        type: "geojson",
        data: "/russia-regions.geojson",
      });
      map.addLayer({
        id: "russia-regions-fill",
        type: "fill",
        source: "russia-regions",
        paint: {
          "fill-color": "#d9c8bb",
          "fill-opacity": 0.92,
        },
      });
      map.addLayer({
        id: "country-lines",
        type: "line",
        source: "countries",
        paint: {
          "line-color": "#bfc4bf",
          "line-width": 0.7,
          "line-opacity": 0.7,
        },
      });
      map.addLayer({
        id: "russia-regions-lines",
        type: "line",
        source: "russia-regions",
        paint: {
          "line-color": "#bfb0a3",
          "line-width": 0.6,
          "line-opacity": 0.55,
        },
      });
      map.addSource("graticule", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: Array.from({ length: 12 }, (_, index) => {
            const lon = 20 + index * 15;
            return {
              type: "Feature" as const,
              properties: {},
              geometry: {
                type: "LineString" as const,
                coordinates: [
                  [lon, 40],
                  [lon, 75],
                ],
              },
            };
          }).concat(
            Array.from({ length: 6 }, (_, index) => {
              const lat = 42 + index * 6;
              return {
                type: "Feature" as const,
                properties: {},
                geometry: {
                  type: "LineString" as const,
                  coordinates: [
                    [20, lat],
                    [180, lat],
                  ],
                },
              };
            }),
          ),
        },
      });
      map.addLayer({
        id: "graticule-lines",
        type: "line",
        source: "graticule",
        paint: {
          "line-color": "#c9c3b8",
          "line-width": 0.6,
          "line-opacity": 0.35,
        },
      });

      locations.forEach((location) => {
        const showLabel = location.type === "port" || location.priority >= 65;
        const el = createMarkerElement(location, showLabel);
        const hit = el.querySelector<HTMLButtonElement>(".globe-marker__hit");
        let touched = false;

        const openTip = () => {
          closeAllTips();
          el.classList.add("is-open");
        };
        const closeTip = () => el.classList.remove("is-open");

        hit?.addEventListener("mouseenter", openTip);
        hit?.addEventListener("mouseleave", closeTip);
        hit?.addEventListener("focus", openTip);
        hit?.addEventListener("blur", closeTip);
        hit?.addEventListener("click", (event) => {
          if (touched) {
            touched = false;
            if (!location.href) {
              event.preventDefault();
              openTip();
              return;
            }
            window.location.assign(location.href);
            return;
          }
          // First interaction on coarse pointers shows the tip only.
          if (window.matchMedia("(hover: none)").matches) {
            event.preventDefault();
            if (el.classList.contains("is-open") && location.href) {
              window.location.assign(location.href);
              return;
            }
            openTip();
            touched = true;
            return;
          }
          if (location.href) {
            window.location.assign(location.href);
          } else {
            event.preventDefault();
            openTip();
          }
        });

        const marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([location.longitude, location.latitude])
          .addTo(map);
        markers.push(marker);
      });

      markersRef.current = markers;
      onReady?.();
    });

    return () => {
      markers.forEach((marker) => marker.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [onFailed, onReady]);

  if (failed) return null;

  return (
    <div className="absolute inset-0">
      <div
        ref={containerRef}
        className="h-full w-full"
        style={{ position: "absolute", inset: 0 }}
        role="application"
        aria-label="Интерактивная карта портов и узлов РУСИНВЕСТ"
      />
    </div>
  );
}
