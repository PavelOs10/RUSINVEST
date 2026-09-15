"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import type { WheelPosition } from "@/lib/tire-options";

export type SchemeTire = {
  id: string;
  number: string;
  manufacturer: string | null;
  model: string | null;
  status: string;
  needsAttention: boolean;
  needsReplace: boolean;
  currentTreadMm: number | null;
  mileage: number;
  condition: string | null;
  positionCode: string | null;
};

export type SchemeWheel = WheelPosition & { tire: SchemeTire | null };

const W = 280;
const CX = 140;
const LO = 40;
const LI = 62;
const RI = 218;
const RO = 240;

const STEER_Y = 86;
const DRIVE_GAP = 44;
const DRIVE1_Y = 138;
const TRAILER_AXLE_GAP = 42;

function groupByAxle(wheels: SchemeWheel[]) {
  const map = new Map<number, { label: string; wheels: SchemeWheel[] }>();
  for (const w of wheels) {
    if (w.code === "SPARE") continue;
    const cur = map.get(w.axleIndex) || { label: w.axleLabel, wheels: [] };
    cur.wheels.push(w);
    map.set(w.axleIndex, cur);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]);
}

function sideOf(wheels: SchemeWheel[], side: "L" | "R") {
  const group = wheels.filter((w) => w.side === side);
  return {
    outer: group.find((w) => w.dual === "outer") || group.find((w) => w.dual === "single") || null,
    inner: group.find((w) => w.dual === "inner") || null,
    dual: group.some((w) => w.dual !== "single"),
  };
}

function wheelTone(w: SchemeWheel, selectedId?: string | null) {
  if (w.tire && selectedId && w.tire.id === selectedId) {
    return { fill: "#8b1e1e", stroke: "#6b1515", ring: true };
  }
  if (!w.tire) return { fill: "#f8fafc", stroke: "#94a3b8", dashed: true };
  if (w.tire.status === "repair") return { fill: "#ea580c", stroke: "#c2410c" };
  if (w.tire.needsReplace) return { fill: "#dc2626", stroke: "#b91c1c" };
  if (w.tire.needsAttention) return { fill: "#d97706", stroke: "#b45309" };
  return { fill: "#64748b", stroke: "#475569" };
}

function TireMark({
  x,
  y,
  wheel,
  dual,
  selectedId,
  onSelect,
  onOpen,
  onHover,
}: {
  x: number;
  y: number;
  wheel: SchemeWheel;
  dual?: boolean;
  selectedId?: string | null;
  onSelect: (tireId: string | null, code: string) => void;
  onOpen?: (tireId: string) => void;
  onHover: (wheel: SchemeWheel | null) => void;
}) {
  const selected = !!(wheel.tire && wheel.tire.id === selectedId);
  const tone = wheelTone(wheel, selectedId);
  const tw = dual ? 16 : 22;
  const th = dual ? 34 : 38;
  return (
    <g
      className="cursor-pointer"
      role="button"
      tabIndex={0}
      onClick={() => onSelect(wheel.tire?.id || null, wheel.code)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (wheel.tire?.id) onOpen?.(wheel.tire.id);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (wheel.tire?.id) onOpen?.(wheel.tire.id);
          else onSelect(null, wheel.code);
        }
      }}
      onMouseEnter={() => onHover(wheel)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(wheel)}
      onBlur={() => onHover(null)}
    >
      {tone.ring && (
        <rect
          x={x - tw / 2 - 4}
          y={y - th / 2 - 4}
          width={tw + 8}
          height={th + 8}
          rx={10}
          fill="none"
          stroke="#8b1e1e"
          strokeWidth={2.25}
        />
      )}
      <rect
        x={x - tw / 2}
        y={y - th / 2}
        width={tw}
        height={th}
        rx={dual ? 6 : 8}
        fill={tone.fill}
        stroke={tone.stroke}
        strokeWidth={selected ? 1.5 : 1.15}
        strokeDasharray={tone.dashed ? "3.5 2.5" : undefined}
      />
      {wheel.tire && (
        <rect
          x={x - tw / 2 + 3}
          y={y - th / 2 + 5}
          width={tw - 6}
          height={th - 10}
          rx={4}
          fill="white"
          opacity={0.14}
        />
      )}
      {wheel.tire?.needsAttention && !selected && (
        <circle cx={x + tw / 2 - 1} cy={y - th / 2 + 2} r={3.2} fill="#fbbf24" stroke="#fff" strokeWidth={1} />
      )}
      <title>
        {wheel.label}
        {wheel.tire ? ` · ${wheel.tire.number}` : " · свободно"}
        {wheel.tire?.currentTreadMm != null ? ` · ${wheel.tire.currentTreadMm} мм` : ""}
      </title>
    </g>
  );
}

function Axle({
  y,
  label,
  wheels,
  selectedId,
  onSelect,
  onOpen,
  onHover,
}: {
  y: number;
  label: string;
  wheels: SchemeWheel[];
  selectedId?: string | null;
  onSelect: (tireId: string | null, code: string) => void;
  onOpen?: (tireId: string) => void;
  onHover: (wheel: SchemeWheel | null) => void;
}) {
  const left = sideOf(wheels, "L");
  const right = sideOf(wheels, "R");
  const dual = left.dual || right.dual;
  const barL = dual ? LO - 10 : LO - 6;
  const barR = dual ? RO + 10 : RO + 6;
  return (
    <g>
      <line x1={barL} y1={y} x2={barR} y2={y} className="stroke-slate-300 dark:stroke-slate-600" strokeWidth={5} strokeLinecap="round" />
      <line x1={barL + 8} y1={y} x2={barR - 8} y2={y} className="stroke-slate-400/80 dark:stroke-slate-500" strokeWidth={1.5} />
      <rect x={CX - 36} y={y - 8} width={72} height={16} rx={8} className="fill-slate-50/95 dark:fill-slate-800/95" />
      <text x={CX} y={y + 3.5} textAnchor="middle" className="fill-slate-500 dark:fill-slate-300" fontSize="8" fontWeight="600">
        {label}
      </text>
      {left.outer && (
        <TireMark x={LO} y={y} wheel={left.outer} dual={left.dual} selectedId={selectedId} onSelect={onSelect} onOpen={onOpen} onHover={onHover} />
      )}
      {left.inner && (
        <TireMark x={LI} y={y} wheel={left.inner} dual selectedId={selectedId} onSelect={onSelect} onOpen={onOpen} onHover={onHover} />
      )}
      {right.inner && (
        <TireMark x={RI} y={y} wheel={right.inner} dual selectedId={selectedId} onSelect={onSelect} onOpen={onOpen} onHover={onHover} />
      )}
      {right.outer && (
        <TireMark x={RO} y={y} wheel={right.outer} dual={right.dual} selectedId={selectedId} onSelect={onSelect} onOpen={onOpen} onHover={onHover} />
      )}
    </g>
  );
}

export function TireAxleDiagram({
  truckWheels,
  trailerWheels,
  selectedId,
  onSelect,
  onOpen,
  truckLabel,
  trailerLabel,
  className,
}: {
  truckWheels: SchemeWheel[];
  trailerWheels: SchemeWheel[];
  selectedId?: string | null;
  onSelect: (tireId: string | null, code: string) => void;
  onOpen?: (tireId: string) => void;
  truckLabel?: string | null;
  trailerLabel?: string | null;
  className?: string;
}) {
  const [hover, setHover] = useState<SchemeWheel | null>(null);
  const truckAxles = useMemo(() => groupByAxle(truckWheels), [truckWheels]);
  const trailerAxles = useMemo(() => groupByAxle(trailerWheels), [trailerWheels]);
  const steerAxle = truckAxles.find(([idx]) => idx === 0);
  const driveAxles = truckAxles.filter(([idx]) => idx !== 0);
  const spare = truckWheels.find((w) => w.code === "SPARE") || null;
  const hasTrailer = trailerAxles.length > 0;

  const lastDriveY = driveAxles.length ? DRIVE1_Y + (driveAxles.length - 1) * DRIVE_GAP : STEER_Y;
  const spareY = lastDriveY + 56;
  const trailerTop = (spare ? spareY + 42 : lastDriveY + 40);
  const trailerAxleYs = trailerAxles.map((_, i) => trailerTop + 56 + i * TRAILER_AXLE_GAP);
  const trailerH = hasTrailer ? 48 + trailerAxles.length * TRAILER_AXLE_GAP + 18 : 0;
  const height = (hasTrailer ? trailerTop + trailerH + 10 : spareY + 40) + 8;

  const hint = hover || truckWheels.concat(trailerWheels).find((w) => w.tire && w.tire.id === selectedId) || null;

  return (
    <div className={cn("space-y-2", className)}>
      <svg viewBox={`0 0 ${W} ${height}`} className="w-full overflow-visible" role="img" aria-label="Схема осей тягача и прицепа">
        <rect x="0" y="0" width={W} height={height} rx="16" className="fill-slate-50 dark:fill-slate-900/50" />
        <text x="22" y="18" className="fill-slate-400" fontSize="9" fontWeight="700">
          Л
        </text>
        <text x={W - 22} y="18" textAnchor="end" className="fill-slate-400" fontSize="9" fontWeight="700">
          П
        </text>

        {/* Truck chassis */}
        <rect x="88" y="62" width="104" height={Math.max(48, lastDriveY - 44)} rx="10" className="fill-slate-200 dark:fill-slate-800" />
        <rect x="108" y="70" width="64" height={Math.max(32, lastDriveY - 72)} rx="6" className="fill-slate-300/70 dark:fill-slate-700" />

        {/* Cab — top-down */}
        <path
          d="M118 8 H162 C186 8 198 20 202 38 L206 64 C206 74 196 78 186 78 H94 C84 78 74 74 74 64 L78 38 C82 20 94 8 118 8 Z"
          className="fill-slate-800 dark:fill-slate-200"
        />
        <rect x="108" y="16" width="64" height="18" rx="6" fill="#64748b" opacity={0.45} />
        <rect x="72" y="40" width="10" height="16" rx="3" className="fill-slate-700 dark:fill-slate-300" />
        <rect x="198" y="40" width="10" height="16" rx="3" className="fill-slate-700 dark:fill-slate-300" />
        <text x={CX} y="48" textAnchor="middle" className="fill-white dark:fill-slate-800" fontSize="9" fontWeight="700">
          Тягач
        </text>
        {truckLabel && (
          <text x={CX} y="61" textAnchor="middle" className="fill-slate-300 dark:fill-slate-600" fontSize="7">
            {truckLabel.length > 28 ? `${truckLabel.slice(0, 26)}…` : truckLabel}
          </text>
        )}

        {steerAxle && (
          <Axle
            y={STEER_Y}
            label={steerAxle[1].label}
            wheels={steerAxle[1].wheels}
            selectedId={selectedId}
            onSelect={onSelect}
            onOpen={onOpen}
            onHover={setHover}
          />
        )}
        {driveAxles.map(([, axle], i) => (
          <Axle
            key={`d-${axle.label}-${i}`}
            y={DRIVE1_Y + i * DRIVE_GAP}
            label={axle.label}
            wheels={axle.wheels}
            selectedId={selectedId}
            onSelect={onSelect}
            onOpen={onOpen}
            onHover={setHover}
          />
        ))}

        {spare && (
          <>
            <text x={RO} y={spareY + 28} textAnchor="middle" className="fill-slate-400" fontSize="7" fontWeight="600">
              Запаска
            </text>
            <TireMark x={RO} y={spareY} wheel={spare} selectedId={selectedId} onSelect={onSelect} onOpen={onOpen} onHover={setHover} />
          </>
        )}

        {hasTrailer && (
          <>
            <rect x="128" y={lastDriveY + 22} width="24" height="12" rx="3" className="fill-slate-400 dark:fill-slate-500" />
            <line
              x1={CX}
              y1={lastDriveY + 34}
              x2={CX}
              y2={trailerTop}
              className="stroke-slate-300 dark:stroke-slate-600"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <rect
              x="78"
              y={trailerTop}
              width="124"
              height={trailerH}
              rx="12"
              className="fill-slate-100 dark:fill-slate-800/80"
              stroke="#cbd5e1"
              strokeWidth="1.25"
            />
            <text x={CX} y={trailerTop + 16} textAnchor="middle" className="fill-slate-500" fontSize="9" fontWeight="700">
              Прицеп
            </text>
            {trailerLabel && (
              <text x={CX} y={trailerTop + 28} textAnchor="middle" className="fill-slate-400" fontSize="7">
                {trailerLabel.length > 28 ? `${trailerLabel.slice(0, 26)}…` : trailerLabel}
              </text>
            )}
            {trailerAxles.map(([idx, axle], i) => (
              <Axle
                key={`r-${idx}`}
                y={trailerAxleYs[i]}
                label={axle.label}
                wheels={axle.wheels}
                selectedId={selectedId}
                onSelect={onSelect}
                onOpen={onOpen}
                onHover={setHover}
              />
            ))}
          </>
        )}
      </svg>

      <div className="min-h-[2.25rem] rounded-xl border border-border bg-surface-hover/50 px-3 py-1.5 text-xs">
        {hint ? (
          <p className="text-foreground">
            <span className="font-semibold">{hint.short}</span>
            <span className="text-muted-foreground"> · {hint.label}</span>
            {hint.tire ? (
              <>
                <span className="font-medium"> · {hint.tire.number}</span>
                {hint.tire.currentTreadMm != null && (
                  <span className="text-muted-foreground"> · {hint.tire.currentTreadMm.toLocaleString("ru-RU")} мм</span>
                )}
              </>
            ) : (
              <span className="text-muted-foreground"> · позиция свободна</span>
            )}
          </p>
        ) : (
          <p className="text-muted-foreground">Наведите или нажмите на колесо — откроется карточка шины.</p>
        )}
      </div>
    </div>
  );
}

export function TireSchemeLegend() {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-[11px] text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-3.5 rounded-sm bg-slate-500" /> В норме
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-3.5 rounded-sm bg-amber-600" /> Внимание
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-3.5 rounded-sm bg-red-600" /> Замена
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-3.5 rounded-sm bg-orange-600" /> Ремонт
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-3.5 rounded-sm bg-brand" /> Выбрана
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-3.5 rounded-sm border border-dashed border-slate-400 bg-slate-50" /> Пусто
      </span>
    </div>
  );
}
