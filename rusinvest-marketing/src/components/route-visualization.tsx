"use client";

import dynamic from "next/dynamic";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { RussiaPortsMap } from "@/components/russia-ports-map";

const InteractiveGlobe = dynamic(
  () => import("@/components/interactive-globe").then((module) => module.InteractiveGlobe),
  { ssr: false },
);

class MapErrorBoundary extends React.Component<
  { children: React.ReactNode; onError: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("[map-render]", error);
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function RouteVisualization() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [supported, setSupported] = useState<boolean | null>(null);
  const [interactiveReady, setInteractiveReady] = useState(false);
  const [interactiveFailed, setInteractiveFailed] = useState(false);

  const markFailed = useCallback(() => {
    setInteractiveFailed(true);
    setInteractiveReady(false);
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const canvas = document.createElement("canvas");
        setSupported(Boolean(canvas.getContext("webgl2")));
      } catch {
        setSupported(false);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const showInteractive = visible && supported === true && !interactiveFailed;

  return (
    <div ref={rootRef} className="absolute inset-0">
      <RussiaPortsMap
        interactive={!interactiveReady}
        className={`h-full w-full transition-opacity duration-500 ${
          interactiveReady ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
      />
      {showInteractive ? (
        <div
          className={`absolute inset-0 transition-opacity duration-500 ${
            interactiveReady ? "opacity-100" : "opacity-0"
          }`}
        >
          <MapErrorBoundary onError={markFailed}>
            <InteractiveGlobe onReady={() => setInteractiveReady(true)} onFailed={markFailed} />
          </MapErrorBoundary>
        </div>
      ) : null}
    </div>
  );
}
