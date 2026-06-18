"use client";

import { useCallback, useEffect, useState } from "react";

const MIN_FONT = 9;
const MAX_FONT = 16;

const listeners = new Map<string, Set<() => void>>();

function storageKey(tableId: string) {
  return `rusinvest-table-font-${tableId}`;
}

function loadFontSize(tableId: string, defaultSize: number) {
  if (typeof window === "undefined") return defaultSize;
  try {
    const saved = localStorage.getItem(storageKey(tableId));
    if (saved) {
      const n = Number(saved);
      if (!Number.isNaN(n)) return Math.min(MAX_FONT, Math.max(MIN_FONT, n));
    }
  } catch {
    /* ignore */
  }
  return defaultSize;
}

function saveFontSize(tableId: string, size: number) {
  try {
    localStorage.setItem(storageKey(tableId), String(size));
  } catch {
    /* ignore */
  }
}

function notify(tableId: string) {
  listeners.get(tableId)?.forEach((fn) => fn());
}

export function useTableFontSize(tableId: string, defaultSize = 12) {
  const [fontSizePx, setFontSizePx] = useState(() => loadFontSize(tableId, defaultSize));

  useEffect(() => {
    const sync = () => setFontSizePx(loadFontSize(tableId, defaultSize));
    if (!listeners.has(tableId)) listeners.set(tableId, new Set());
    listeners.get(tableId)!.add(sync);
    return () => {
      listeners.get(tableId)?.delete(sync);
    };
  }, [tableId, defaultSize]);

  const setSize = useCallback(
    (size: number) => {
      const clamped = Math.min(MAX_FONT, Math.max(MIN_FONT, size));
      saveFontSize(tableId, clamped);
      setFontSizePx(clamped);
      notify(tableId);
    },
    [tableId]
  );

  const increase = useCallback(() => setSize(fontSizePx + 1), [fontSizePx, setSize]);
  const decrease = useCallback(() => setSize(fontSizePx - 1), [fontSizePx, setSize]);
  const reset = useCallback(() => setSize(defaultSize), [defaultSize, setSize]);

  return { fontSizePx, setSize, increase, decrease, reset, min: MIN_FONT, max: MAX_FONT };
}
