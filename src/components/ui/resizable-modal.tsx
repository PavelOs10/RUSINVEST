"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { X, Minus, Maximize2, Minimize2 } from "lucide-react";

type SizeState = { width: number; height: number };

const MIN_WIDTH = 520;
const MIN_HEIGHT = 360;

/**
 * Модальное окно с изменяемым размером и запоминанием размеров.
 * По умолчанию ~1/2 экрана. Можно развернуть на весь экран и свернуть.
 * Правки: 3.1 (водитель), 4.1 (ТС), 6.1 (заявка клиента).
 */
export function ResizableModal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  toolbar,
  storageKey,
  headerAccent,
  headerRight,
  defaultWidthRatio = 0.5,
  defaultHeightRatio = 0.85,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  toolbar?: ReactNode;
  storageKey?: string;
  headerAccent?: ReactNode;
  headerRight?: ReactNode;
  /** Доля ширины/высоты экрана для начального размера окна (0..1). По умолчанию ~1/2 экрана. */
  defaultWidthRatio?: number;
  defaultHeightRatio?: number;
}) {
  const [size, setSize] = useState<SizeState | null>(null);
  const [maximized, setMaximized] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; startW: number; startH: number } | null>(null);

  // Загрузка сохранённого размера / дефолт задаётся вызывающим компонентом
  useEffect(() => {
    if (!open) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let initial: SizeState = {
      width: Math.round(Math.min(Math.max(vw * defaultWidthRatio, MIN_WIDTH), vw - 48)),
      height: Math.round(Math.min(vh * defaultHeightRatio, vh - 48)),
    };
    if (storageKey) {
      try {
        const saved = localStorage.getItem(`modal-size:${storageKey}`);
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<SizeState>;
          if (parsed.width && parsed.height) {
            initial = {
              width: Math.min(Math.max(parsed.width, MIN_WIDTH), vw - 48),
              height: Math.min(Math.max(parsed.height, MIN_HEIGHT), vh - 48),
            };
          }
        }
      } catch {
        /* ignore */
      }
    }
    setSize(initial);
    setCollapsed(false);
  }, [open, storageKey, defaultWidthRatio, defaultHeightRatio]);

  const persist = useCallback(
    (s: SizeState) => {
      if (storageKey) {
        try {
          localStorage.setItem(`modal-size:${storageKey}`, JSON.stringify(s));
        } catch {
          /* ignore */
        }
      }
    },
    [storageKey]
  );

  const onResizeStart = (e: React.MouseEvent) => {
    if (!size || maximized) return;
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startY: e.clientY, startW: size.width, startH: size.height };
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const dw = ev.clientX - dragRef.current.startX;
      const dh = ev.clientY - dragRef.current.startY;
      setSize({
        width: Math.min(Math.max(dragRef.current.startW + dw, MIN_WIDTH), window.innerWidth - 24),
        height: Math.min(Math.max(dragRef.current.startH + dh, MIN_HEIGHT), window.innerHeight - 24),
      });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      setSize((cur) => {
        if (cur) persist(cur);
        return cur;
      });
      dragRef.current = null;
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !size) return null;

  const style: React.CSSProperties = maximized
    ? { width: "calc(100vw - 24px)", height: "calc(100vh - 24px)" }
    : collapsed
    ? { width: size.width, height: "auto" }
    : { width: size.width, height: size.height };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 backdrop-blur-md">
      <div
        className="relative flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
        style={style}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-3 bg-surface">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-bold text-foreground">{title}</h2>
              {headerAccent}
            </div>
            {subtitle ? <div className="mt-0.5 text-xs text-muted-foreground">{subtitle}</div> : null}
          </div>
          <div className="flex shrink-0 items-start gap-1">
            {headerRight}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
              title={collapsed ? "Развернуть" : "Свернуть"}
            >
              <Minus size={16} />
            </button>
            <button
              type="button"
              onClick={() => setMaximized((m) => !m)}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
              title={maximized ? "Уменьшить" : "На весь экран"}
            >
              {maximized ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600"
              title="Закрыть"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {!collapsed && (
          <>
            {toolbar}
            <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer && (
              <div className="flex w-full items-center justify-end gap-2 border-t border-border px-5 py-3 bg-surface">
                {footer}
              </div>
            )}
            {!maximized && (
              <div
                onMouseDown={onResizeStart}
                className="absolute bottom-0 right-0 h-4 w-4 cursor-se-resize"
                title="Потяните, чтобы изменить размер"
              >
                <svg viewBox="0 0 10 10" className="h-full w-full text-muted-foreground/50">
                  <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1" fill="none" />
                </svg>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
