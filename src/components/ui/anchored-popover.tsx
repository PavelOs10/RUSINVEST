"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

const GAP = 4;
const EDGE = 8;

/**
 * Выпадающее окно, отрисованное в body: не обрезается прокручиваемыми
 * контейнерами таблиц. Позиция пересчитывается при скролле и ресайзе.
 */
export function AnchoredPopover({
  anchorRef,
  open,
  onClose,
  children,
  className,
  minWidth,
  matchAnchorWidth = true,
}: {
  anchorRef: React.RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  minWidth?: number;
  matchAnchorWidth?: boolean;
}) {
  const popRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<React.CSSProperties | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const height = popRef.current?.offsetHeight || 0;
      const width = Math.max(popRef.current?.offsetWidth || 0, minWidth || 0, matchAnchorWidth ? rect.width : 0);
      const openUp = height > 0 && rect.bottom + GAP + height > window.innerHeight - EDGE;
      const top = openUp ? Math.max(EDGE, rect.top - GAP - height) : rect.bottom + GAP;
      const left = Math.min(Math.max(EDGE, rect.left), Math.max(EDGE, window.innerWidth - width - EDGE));
      setStyle({
        position: "fixed",
        top,
        left,
        minWidth: Math.max(minWidth || 0, matchAnchorWidth ? rect.width : 0),
      });
    }
    place();
    // Второй проход после отрисовки — уже с известной высотой окна.
    const raf = requestAnimationFrame(place);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, anchorRef, minWidth, matchAnchorWidth]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      const target = e.target as Node;
      if (popRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest?.("[data-anchored-popover]")) return;
      onClose();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose, anchorRef]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={popRef}
      style={{ ...(style || { position: "fixed", top: -9999, left: -9999 }) }}
      data-anchored-popover=""
      className={cn(
        "z-[70] overflow-hidden rounded-[11px] border border-slate-200 bg-white text-[13px] text-slate-900 shadow-[0_8px_24px_rgba(15,23,42,0.12)]",
        className
      )}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body
  );
}
