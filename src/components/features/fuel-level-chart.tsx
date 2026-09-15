"use client";

import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatDateTime } from "@/lib/utils";

type Point = { t: string; level: number; source?: string; moving?: boolean | null; ignition?: boolean | null };
type Event = { id: string; t: string; kind: string; volume?: number | null; level?: number | null; status?: string };

function dayLabel(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
}

export function FuelLevelChart({
  points,
  events,
  height = 180,
  lastReading,
}: {
  points: Point[];
  events?: Event[];
  height?: number;
  lastReading?: {
    liters: number | null;
    source: string | null;
    at: string | null;
    staleHours?: number | null;
  } | null;
}) {
  const data = useMemo(() => {
    return points.map((p) => ({
      ...p,
      ts: new Date(p.t).getTime(),
      label: dayLabel(p.t),
    }));
  }, [points]);

  const markers = useMemo(() => {
    if (!events?.length || !data.length) return [];
    return events
      .map((e) => {
        const ts = new Date(e.t).getTime();
        let nearest = data[0];
        let best = Infinity;
        for (const p of data) {
          const d = Math.abs(p.ts - ts);
          if (d < best) {
            best = d;
            nearest = p;
          }
        }
        return { ...e, x: nearest.ts, y: e.level ?? nearest.level };
      })
      .filter((m) => Number.isFinite(m.y));
  }, [events, data]);

  if (!data.length) {
    const stamp = lastReading?.at
      ? new Date(lastReading.at).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
      : null;
    const reading =
      lastReading?.liters != null
        ? `${Math.round(lastReading.liters)} л${lastReading.source ? ` · ${(lastReading.source === "dut" ? "ДУТ" : lastReading.source === "can" ? "CAN" : lastReading.source).toUpperCase()}` : ""}${stamp ? ` · ${stamp}` : ""}`
        : null;
    return (
      <div className="flex h-[180px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border px-4 text-center text-xs text-muted-foreground">
        <p>Нет данных уровня топлива за период</p>
        {reading && <p className="font-medium text-foreground">Последнее показание: {reading}</p>}
        {lastReading?.staleHours != null && (
          <p className="text-amber-700">Данные устарели: нет обновлений {lastReading.staleHours} ч</p>
        )}
      </div>
    );
  }

  return (
    <div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="fuelFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#8b1e1e" stopOpacity={0.28} />
                <stop offset="100%" stopColor="#8b1e1e" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="ts"
              type="number"
              domain={["dataMin", "dataMax"]}
              tickFormatter={(v) => dayLabel(new Date(Number(v)).toISOString())}
              tick={{ fontSize: 10 }}
              interval="preserveStartEnd"
            />
            <YAxis tick={{ fontSize: 10 }} width={36} unit=" л" />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.[0]) return null;
                const p = payload[0].payload as Point & { t: string };
                return (
                  <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-md">
                    <p className="text-muted-foreground">{formatDateTime(p.t)}</p>
                    <p className="mt-0.5 font-semibold">{p.level} л · {p.source === "calculated" ? "расчётный" : (p.source || "ДУТ").toUpperCase()}</p>
                  </div>
                );
              }}
            />
            <Area type="monotone" dataKey="level" stroke="#8b1e1e" strokeWidth={2} fill="url(#fuelFill)" name="Уровень" />
            {markers.map((m) => (
              <ReferenceDot
                key={m.id}
                x={m.x}
                y={m.y}
                r={m.kind === "drain_suspect" ? 5 : 4}
                fill={m.kind === "drain_suspect" ? "#dc2626" : m.kind === "detected_refuel" || m.kind === "refuel" ? "#16a34a" : "#2563eb"}
                stroke="#fff"
                strokeWidth={1}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-500" /> Заправка</span>
        <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-blue-600" /> Стоянка</span>
        <span className="inline-flex items-center gap-1"><i className="h-0 w-0 border-x-4 border-x-transparent border-b-[7px] border-b-red-600" /> Возможный слив</span>
      </div>
    </div>
  );
}
