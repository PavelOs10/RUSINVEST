"use client";

import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Delta } from "@/lib/fleet-summary-service";

export function KpiDelta({
  delta,
  invert,
}: {
  delta: Delta | null | undefined;
  invert?: boolean;
}) {
  if (!delta) return <span className="text-[11px] text-muted-foreground">—</span>;
  if (delta.abs === 0 && (delta.pct == null || delta.pct === 0)) {
    return <span className="text-[11px] text-muted-foreground">0%</span>;
  }
  const good = invert ? delta.abs < 0 : delta.abs > 0;
  const Sign = delta.abs > 0 ? ArrowUpRight : ArrowDownRight;
  const text =
    delta.pct != null
      ? `${delta.abs > 0 ? "+" : ""}${delta.pct.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%`
      : `${delta.abs > 0 ? "+" : ""}${delta.abs.toLocaleString("ru-RU")}`;
  return (
    <span className={cn("inline-flex items-center text-[11px] font-medium", good ? "text-emerald-600" : "text-red-600")}>
      <Sign size={12} />
      {text}
    </span>
  );
}

export function MiniSparkline({
  values,
  color = "#8b1e1e",
  className,
}: {
  values?: number[] | null;
  color?: string;
  className?: string;
}) {
  const series = (values || []).filter((n) => Number.isFinite(n));
  if (series.length < 2) return null;
  const w = 88;
  const h = 28;
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min || 1;
  const pts = series.map((v, i) => {
    const x = (i / (series.length - 1)) * w;
    const y = h - ((v - min) / span) * (h - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const last = series[series.length - 1];
  const up = last >= series[0];
  const stroke = color;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={cn("h-7 w-[88px] shrink-0", className)} aria-hidden>
      <polygon points={`0,${h} ${pts.join(" ")} ${w},${h}`} fill={stroke} opacity="0.12" />
      <polyline
        points={pts.join(" ")}
        fill="none"
        stroke={stroke}
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle
        cx={pts[pts.length - 1].split(",")[0]}
        cy={pts[pts.length - 1].split(",")[1]}
        r="2.1"
        fill={up ? stroke : stroke}
      />
    </svg>
  );
}

export function VisualKpiCard({
  label,
  value,
  hint,
  icon,
  tone,
  delta,
  invertDelta,
  spark,
  sparkColor,
  active,
  onClick,
  href,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  tone?: "neutral" | "green" | "sky" | "orange" | "red" | "brand" | "violet";
  delta?: Delta | null;
  invertDelta?: boolean;
  spark?: number[] | null;
  sparkColor?: string;
  active?: boolean;
  onClick?: () => void;
  href?: string;
  className?: string;
}) {
  const iconWrap =
    tone === "green"
      ? "bg-emerald-50 text-emerald-700"
      : tone === "sky"
        ? "bg-sky-50 text-sky-700"
        : tone === "orange"
          ? "bg-amber-50 text-amber-700"
          : tone === "red"
            ? "bg-red-50 text-red-600"
            : tone === "violet"
              ? "bg-violet-50 text-violet-700"
              : tone === "brand"
                ? "bg-brand/10 text-brand"
                : "bg-surface-hover text-muted-foreground";
  const valueTone =
    tone === "green"
      ? "text-emerald-700"
      : tone === "red"
        ? "text-red-600"
        : tone === "orange"
          ? "text-amber-700"
          : tone === "sky"
            ? "text-sky-700"
            : tone === "brand"
              ? "text-brand"
              : "text-foreground";
  const sparkTone =
    sparkColor ||
    (tone === "green"
      ? "#16a34a"
      : tone === "red"
        ? "#dc2626"
        : tone === "orange"
          ? "#d97706"
          : tone === "sky"
            ? "#0284c7"
            : "#8b1e1e");
  const inner = (
    <div
      className={cn(
        "flex h-full min-h-[92px] flex-col rounded-2xl border bg-surface px-3 py-3 shadow-sm transition",
        active ? "border-brand ring-1 ring-brand/25" : "border-border",
        onClick || href ? "cursor-pointer hover:border-brand/40" : "",
        className
      )}
    >
      <div className="flex items-start gap-2.5">
        {icon && (
          <span className={cn("inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", iconWrap)}>
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium leading-tight text-muted-foreground">{label}</p>
          <p className={cn("mt-0.5 text-xl font-bold tabular-nums leading-tight", valueTone)}>{value}</p>
        </div>
        <MiniSparkline values={spark} color={sparkTone} />
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
        {delta ? <KpiDelta delta={delta} invert={invertDelta} /> : <span />}
        {hint && <p className="truncate text-[10px] text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
  if (href) {
    return (
      <a href={href} className="block h-full">
        {inner}
      </a>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="block h-full w-full text-left">
        {inner}
      </button>
    );
  }
  return inner;
}
