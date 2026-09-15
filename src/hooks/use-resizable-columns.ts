"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useResizableColumns(
  tableId: string,
  defaults: Record<string, number>,
  options?: { storageVersion?: number }
) {
  // storageVersion позволяет «уронить» сохранённые ширины, когда меняются дефолты колонок.
  const version = options?.storageVersion ?? 1;
  const storageKey = `rusinvest-table-cols-${tableId}${version > 1 ? `-v${version}` : ""}`;

  const [widths, setWidths] = useState<Record<string, number>>(() => {
    if (typeof window === "undefined") return defaults;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return { ...defaults, ...JSON.parse(saved) };
    } catch {
      /* ignore */
    }
    return defaults;
  });

  const widthsRef = useRef(widths);
  widthsRef.current = widths;

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(widths));
    } catch {
      /* ignore */
    }
  }, [widths, storageKey]);

  const startResize = useCallback(
    (key: string, startX: number) => {
      const startWidth = widthsRef.current[key] ?? defaults[key] ?? 10;

      function onMove(e: MouseEvent) {
        const delta = e.clientX - startX;
        const table = document.querySelector(`[data-table-id="${tableId}"]`);
        const tableWidth = table?.clientWidth || 1000;
        const deltaPct = (delta / tableWidth) * 100;
        setWidths((w) => ({
          ...w,
          [key]: Math.max(4, Math.min(40, startWidth + deltaPct)),
        }));
      }

      function onUp() {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
      }

      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    },
    [tableId, defaults]
  );

  return { widths, startResize };
}
