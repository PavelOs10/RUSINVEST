"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Clock,
  Cog,
  Container,
  Ellipsis,
  Package,
  Wrench,
} from "lucide-react";
import { Button, EmptyState, Input, Select } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { cn, formatDate } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import { FLEET_IDLE_REASONS, type FleetIdleReason } from "@/lib/fleet-idle-reasons";
import type { Delta, FleetIdleEvent, FleetSummaryPayload } from "@/lib/fleet-summary-service";
import { formatPeriodRange } from "@/components/features/fleet-period-chips";

function fmtHours(n: number) {
  if (!Number.isFinite(n) || n === 0) return "0 ч";
  return `${n.toLocaleString("ru-RU", { maximumFractionDigits: 1 })} ч`;
}

function DeltaLine({ delta }: { delta: Delta | null | undefined }) {
  if (!delta) return <span className="text-xs text-muted-foreground">—</span>;
  if (delta.abs === 0) return <span className="text-xs text-muted-foreground">0%</span>;
  const good = delta.abs < 0;
  const text =
    delta.pct != null
      ? `${delta.abs > 0 ? "+" : ""}${delta.pct.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%`
      : `${delta.abs > 0 ? "+" : ""}${delta.abs.toLocaleString("ru-RU")} ч`;
  return <span className={cn("text-xs font-medium", good ? "text-emerald-600" : "text-red-600")}>{text}</span>;
}

const IDLE_ICONS: Record<FleetIdleReason, ReactNode> = {
  loading: <Package size={16} />,
  waitingTrip: <Clock size={16} />,
  repair: <Wrench size={16} />,
  technical: <Cog size={16} />,
  other: <Ellipsis size={16} />,
  commercial: <Container size={16} />,
};

export function FleetIdleStructure({
  data,
  onOpen,
  onReason,
}: {
  data: FleetSummaryPayload;
  onOpen: (reason?: FleetIdleReason) => void;
  onReason?: (reason: FleetIdleReason) => void;
}) {
  const total =
    data.idle.total ??
    data.idle.loading + data.idle.repair + data.idle.waitingTrip + data.idle.technical + data.idle.other + data.idle.commercial;
  const pie = FLEET_IDLE_REASONS.map((r) => ({
    key: r.key,
    name: r.label,
    value: Math.max(0, data.idle[r.key]),
    color: r.color,
  })).filter((d) => d.value > 0);
  return (
    <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Структура простоев</p>
          <p className="text-xs text-muted-foreground">Где парк теряет время за выбранный период</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => onOpen()}>
          Подробнее →
        </Button>
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <button type="button" onClick={() => onOpen()} className="relative mx-auto h-[140px] w-[140px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={pie.length ? pie : [{ name: "Нет", value: 1, color: "#e2e8f0" }]} dataKey="value" innerRadius={42} outerRadius={64} strokeWidth={0}>
                {(pie.length ? pie : [{ color: "#e2e8f0" }]).map((d, i) => (
                  <Cell key={i} fill={d.color} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <p className="text-lg font-bold tabular-nums leading-none">{fmtHours(total).replace(" ч", "")}</p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">всего, ч</p>
          </div>
        </button>
        <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {FLEET_IDLE_REASONS.map((r) => {
            const hours = data.idle[r.key];
            const pct = total > 0 ? Math.round((hours / total) * 1000) / 10 : 0;
            return (
              <button
                key={r.key}
                type="button"
                onClick={() => {
                  onReason?.(r.key);
                  onOpen(r.key);
                }}
                className="flex items-start gap-2.5 rounded-xl border border-border px-3 py-2.5 text-left hover:border-brand/40"
              >
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ background: `${r.color}22`, color: r.color }}>
                  {IDLE_ICONS[r.key]}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">{r.label}</p>
                  <p className="text-sm font-semibold tabular-nums">
                    {fmtHours(hours)}
                    <span className="ml-1 text-[11px] font-medium text-muted-foreground">{pct.toLocaleString("ru-RU")}%</span>
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-2">
        <DeltaLine delta={data.idle.totalDelta} />
      </div>
    </div>
  );
}

export function FleetIdleDetailModal({
  open,
  onClose,
  data,
  initialReason,
}: {
  open: boolean;
  onClose: () => void;
  data: FleetSummaryPayload;
  initialReason?: FleetIdleReason | "";
}) {
  const [tab, setTab] = useState<"events" | "vehicles" | "reasons">("events");
  const [reason, setReason] = useState<FleetIdleReason | "">(initialReason || "");
  const [vehicleId, setVehicleId] = useState("");
  const [location, setLocation] = useState("");
  const [q, setQ] = useState("");
  const [showAll, setShowAll] = useState(false);

  const events = useMemo(() => {
    const query = q.trim().toLowerCase();
    return (data.idle.events || []).filter((e) => {
      if (reason && e.reason !== reason) return false;
      if (vehicleId && e.vehicleId !== vehicleId) return false;
      if (location && (e.location || "") !== location) return false;
      if (!query) return true;
      const hay = `${e.vehicleLabel} ${e.plate} ${e.location || ""} ${e.comment || ""}`.toLowerCase();
      return hay.includes(query);
    });
  }, [data.idle.events, reason, vehicleId, location, q]);
  const locations = useMemo(
    () =>
      [...new Set((data.idle.events || []).map((e) => e.location).filter((x): x is string => Boolean(x)))].sort((a, b) =>
        a.localeCompare(b, "ru")
      ),
    [data.idle.events]
  );

  const hours = events.reduce((s, e) => s + e.hours, 0);
  const vehiclesN = new Set(events.map((e) => e.vehicleId)).size;
  const avg = vehiclesN ? hours / vehiclesN : 0;
  const visible = showAll ? events : events.slice(0, 10);
  const pie = FLEET_IDLE_REASONS.map((r) => ({
    name: r.label,
    key: r.key,
    value: round1(events.filter((e) => e.reason === r.key).reduce((s, e) => s + e.hours, 0)),
    color: r.color,
  })).filter((d) => d.value > 0);
  const byVehicle = useMemo(() => {
    const map = new Map<string, { label: string; hours: number; events: number; last: string; reason: FleetIdleReason }>();
    for (const e of events) {
      const row = map.get(e.vehicleId) || { label: e.vehicleLabel, hours: 0, events: 0, last: e.startAt, reason: e.reason };
      row.hours += e.hours;
      row.events += 1;
      if (e.startAt > row.last) {
        row.last = e.startAt;
        row.reason = e.reason;
      }
      map.set(e.vehicleId, row);
    }
    return [...map.entries()].sort((a, b) => b[1].hours - a[1].hours);
  }, [events]);
  const byReason = FLEET_IDLE_REASONS.map((r) => {
    const list = events.filter((e) => e.reason === r.key);
    return { ...r, hours: round1(list.reduce((s, e) => s + e.hours, 0)), events: list.length };
  }).filter((r) => r.hours > 0 || r.events > 0);

  const dayChart = useMemo(() => {
    const filtered = Boolean(reason || vehicleId || location || q.trim());
    if (!filtered) return data.idle.byDay || [];
    const map = new Map<string, { day: string; loading: number; waitingTrip: number; repair: number; technical: number; other: number; commercial: number }>();
    for (const e of events) {
      const day = e.startAt.slice(0, 10);
      const row = map.get(day) || { day, loading: 0, waitingTrip: 0, repair: 0, technical: 0, other: 0, commercial: 0 };
      row[e.reason] += e.hours;
      map.set(day, row);
    }
    return [...map.values()].sort((a, b) => a.day.localeCompare(b.day));
  }, [data.idle.byDay, events, reason, vehicleId, location, q]);

  function exportCsv() {
    const lines = [
      `Период;${data.period.from};${data.period.to}`,
      `Всего часов;${round1(hours)}`,
      "Дата;ТС;Госномер;Причина;Локация;Начало;Конец;Часы;Комментарий",
      ...events.map((e) =>
        [
          e.startAt.slice(0, 10),
          e.vehicleLabel,
          e.plate,
          FLEET_IDLE_REASONS.find((r) => r.key === e.reason)?.label || e.reason,
          e.location || "",
          e.startAt,
          e.endAt,
          String(e.hours).replace(".", ","),
          e.comment || "",
        ].join(";")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `prostoi-${data.period.from}_${data.period.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <DialogModal
      open={open}
      onClose={onClose}
      title="Подробнее по простоям"
      width={980}
      className="max-h-[min(94vh,960px)]"
    >
      <p className="mb-3 text-xs text-muted-foreground">Период: {formatPeriodRange(data.period.from, data.period.to)}</p>
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <Kpi label="Всего простоя" value={fmtHours(hours)} extra={<DeltaLine delta={data.idle.totalDelta} />} />
        <Kpi label="ТС с простоями" value={String(vehiclesN)} />
        <Kpi label="Средний простой на ТС" value={fmtHours(avg)} />
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <Select
          options={[{ value: "", label: "Все причины" }, ...FLEET_IDLE_REASONS.map((r) => ({ value: r.key, label: r.label }))]}
          value={reason}
          onChange={(e) => setReason(e.target.value as FleetIdleReason | "")}
          className="w-[180px]"
        />
        <Select
          options={[
            { value: "", label: "Все ТС" },
            ...[...new Map((data.idle.events || []).map((e) => [e.vehicleId, e.vehicleLabel])).entries()].map(([id, label]) => ({
              value: id,
              label,
            })),
          ]}
          value={vehicleId}
          onChange={(e) => setVehicleId(e.target.value)}
          className="w-[180px]"
        />
        {locations.length > 0 && (
          <Select
            options={[{ value: "", label: "Все локации" }, ...locations.map((loc) => ({ value: loc, label: loc }))]}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="w-[180px]"
          />
        )}
        <div className="min-w-[180px] flex-1">
          <Input placeholder="Поиск: госномер, локация, комментарий" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Button size="sm" variant="secondary" onClick={exportCsv}>
          CSV
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            const href = `/api/fleet/analytics/export?period=${encodeURIComponent(data.period.key)}&from=${encodeURIComponent(data.period.from)}&to=${encodeURIComponent(data.period.to)}`;
            window.location.href = href;
          }}
        >
          Excel
        </Button>
      </div>
      {hours <= 0 ? (
        <EmptyState title="Простоев за выбранный период нет" />
      ) : (
        <>
          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-border p-3">
              <p className="mb-2 text-sm font-semibold">Структура по причинам</p>
              <div className="flex items-center gap-4">
                <div className="h-40 w-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pie}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={42}
                        outerRadius={64}
                        onClick={(_, i) => {
                          const row = pie[i];
                          if (row) setReason(row.key as FleetIdleReason);
                        }}
                      >
                        {pie.map((d) => (
                          <Cell key={d.key} fill={d.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => fmtHours(Number(v))} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="min-w-0 flex-1 space-y-1 text-xs">
                  {pie.map((d) => (
                    <li key={d.key}>
                      <button type="button" className="flex w-full items-center justify-between gap-2" onClick={() => setReason(d.key as FleetIdleReason)}>
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <i className="h-2 w-2 rounded-full" style={{ background: d.color }} />
                          {d.name}
                        </span>
                        <span className="tabular-nums">
                          {fmtHours(d.value)} · {hours ? Math.round((d.value / hours) * 1000) / 10 : 0}%
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="rounded-xl border border-border p-3">
              <p className="mb-2 text-sm font-semibold">Динамика простоев</p>
              <div className="h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dayChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="day" tickFormatter={(v) => String(v).slice(8)} tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} width={32} />
                    <Tooltip />
                    {FLEET_IDLE_REASONS.map((r) => (
                      <Bar key={r.key} dataKey={r.key} name={r.label} stackId="a" fill={r.color} maxBarSize={18} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
          <div className="mb-2 flex gap-1 rounded-full border border-border p-1">
            {(
              [
                ["events", "Все события"],
                ["vehicles", "По ТС"],
                ["reasons", "По причинам"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={cn(
                  "rounded-full px-3 py-1 text-sm",
                  tab === id ? "bg-brand text-white" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === "events" && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="text-left text-[11px] text-muted-foreground">
                    <th className="py-2">Дата</th>
                    <th className="py-2">ТС</th>
                    <th className="py-2">Причина</th>
                    <th className="py-2">Локация</th>
                    <th className="py-2">Начало</th>
                    <th className="py-2">Конец</th>
                    <th className="py-2">Длительность</th>
                    <th className="py-2">Комментарий</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((e) => (
                    <EventRow key={e.id} e={e} onVehicle={() => { setVehicleId(e.vehicleId); setTab("events"); }} />
                  ))}
                </tbody>
              </table>
              {!showAll && events.length > 10 && (
                <button type="button" className="mt-2 text-sm font-medium text-brand" onClick={() => setShowAll(true)}>
                  Показать все события ({events.length})
                </button>
              )}
            </div>
          )}
          {tab === "vehicles" && (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] text-muted-foreground">
                  <th className="py-2">ТС</th>
                  <th className="py-2">Всего</th>
                  <th className="py-2">Событий</th>
                  <th className="py-2">Основная причина</th>
                  <th className="py-2">Доля</th>
                </tr>
              </thead>
              <tbody>
                {byVehicle.map(([id, row]) => (
                  <tr key={id} className="cursor-pointer border-t border-border/60 hover:bg-surface-hover" onClick={() => { setVehicleId(id); setTab("events"); }}>
                    <td className="py-2">{row.label}</td>
                    <td className="py-2 tabular-nums">{fmtHours(row.hours)}</td>
                    <td className="py-2">{row.events}</td>
                    <td className="py-2">{FLEET_IDLE_REASONS.find((r) => r.key === row.reason)?.label}</td>
                    <td className="py-2">{hours ? `${Math.round((row.hours / hours) * 1000) / 10}%` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === "reasons" && (
            <ul className="space-y-1">
              {byReason.map((r) => (
                <li key={r.key}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-xl border border-border px-3 py-2 text-sm hover:border-brand/40"
                    onClick={() => { setReason(r.key); setTab("events"); }}
                  >
                    <span className="inline-flex items-center gap-2">
                      <i className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} />
                      {r.label}
                    </span>
                    <span className="tabular-nums">
                      {fmtHours(r.hours)} · {r.events} соб. · {hours ? Math.round((r.hours / hours) * 1000) / 10 : 0}%
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </DialogModal>
  );
}

function EventRow({ e, onVehicle }: { e: FleetIdleEvent; onVehicle: () => void }) {
  return (
    <tr className="border-t border-border/60">
      <td className="py-1.5">{formatDate(e.startAt)}</td>
      <td className="py-1.5">
        <button type="button" className="text-left hover:text-brand" onClick={onVehicle}>
          {e.vehicleLabel}
          <span className="block text-[11px] text-muted-foreground">{maskPlateRu(e.plate)}</span>
        </button>
      </td>
      <td className="py-1.5">{FLEET_IDLE_REASONS.find((r) => r.key === e.reason)?.label || e.reason}</td>
      <td className="py-1.5">{e.location || "—"}</td>
      <td className="py-1.5 text-xs">{new Date(e.startAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}</td>
      <td className="py-1.5 text-xs">{new Date(e.endAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}</td>
      <td className="py-1.5 tabular-nums">{fmtHours(e.hours)}</td>
      <td className="py-1.5 text-xs text-muted-foreground">{e.comment || "—"}</td>
    </tr>
  );
}

function Kpi({ label, value, extra }: { label: string; value: string; extra?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface-hover/40 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="text-lg font-bold tabular-nums">{value}</p>
      {extra}
    </div>
  );
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}
