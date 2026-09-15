"use client";

import { useEffect } from "react";
import { AccidentDetailPanel, type AccidentItem } from "@/components/features/accident-detail-panel";
import type { AccidentCtx } from "@/components/features/accident-wizard";

export type { AccidentItem };

export function AccidentDetailModal({
  open,
  accident,
  ctx,
  onClose,
  onChange,
}: {
  open: boolean;
  accident: AccidentItem | null;
  ctx: AccidentCtx | null;
  onClose: () => void;
  onChange: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !accident) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-0 backdrop-blur-md sm:p-3" onClick={onClose}>
      <div
        className="relative flex h-[100dvh] w-full max-h-[100dvh] flex-col overflow-hidden bg-surface shadow-2xl sm:h-[88vh] sm:max-h-[90vh] sm:w-[88vw] sm:max-w-[1480px] sm:rounded-2xl sm:border sm:border-border"
        onClick={(e) => e.stopPropagation()}
      >
        <AccidentDetailPanel accident={accident} ctx={ctx} onChange={onChange} onClose={onClose} />
      </div>
    </div>
  );
}
