"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Download,
  Maximize2,
  Navigation,
  Settings2,
  Star,
  Users,
  UserX,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button, Card, EmptyState, LoadingSpinner, Select } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { Pagination } from "@/components/ui/pagination";
import { cn, formatCurrency, formatLastUpdated } from "@/lib/utils";
import { formatExpenseShare, marginDisplay } from "@/lib/margin-display";
import { SparseSeriesGuard, SinglePointCard } from "@/components/ui/adaptive-chart";
import { ConnectedIntegrationsBanner } from "@/components/features/connected-integrations-banner";
import { FleetPeriodChips, formatPeriodRange } from "@/components/features/fleet-period-chips";
import { VisualKpiCard } from "@/components/ui/visual-kpi";
import { type FleetSummaryPeriodKey } from "@/lib/fleet-summary-period";
import {
  DRIVER_SUMMARY_STATUSES,
  DRIVER_TRIP_TYPE_FILTERS,
} from "@/lib/driver-summary-options";
import type {
  DriverSummaryAttention,
  DriverSummaryDetail,
  DriverSummaryPayload,
  DriverSummaryRow,
} from "@/lib/driver-summary-service";
import { TRIP_STATUS_LABELS } from "@/lib/constants";
import { getFineStatusLabel } from "@/lib/fine-options";
import { getAccidentStatusLabel } from "@/lib/accident-options";

const C = {
  brand: "#8b1e1e",
  loaded: "#8b1e1e",
  empty: "#94a3b8",
  onLine: "#16a34a",
  free: "#38bdf8",
  dayOff: "#94a3b8",
  noVehicle: "#f59e0b",
  revenue: "#8b1e1e",
  expenses: "#64748b",
  margin: "#16a34a",
  fuel: "#8b1e1e",
  norm: "#94a3b8",
  trips: "#8b1e1e",
  km: "#111827",
};

type SortKey =
  | "name"
  | "tripsCompleted"
  | "km"
  | "loadedKm"
  | "emptyKm"
  | "hoursWorked"
  | "revenue"
  | "expenses"
  | "margin"
  | "fuelPer100"
  | "hoursIdleOn"
  | "violations"
  | "accidents"
  | "rating"
  | "statusLabel";

function compactMoney(n: number) {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} млн ₽`;
  if (abs >= 10_000) return `${Math.round(n / 1000).toLocaleString("ru-RU")} тыс. ₽`;
  return formatCurrency(n);
}

function round1ui(n: number) {
  return Math.round(n * 10) / 10;
}

function dashZero(n: number, formatted: string) {
  return n === 0 ? "—" : formatted;
}

function fmtKm(n: number) {
  return `${Math.round(n).toLocaleString("ru-RU")} км`;
}

function periodCaption(from: string, to: string) {
  const a = from.split("-");
  const b = to.split("-");
  const fa = `${a[2]}.${a[1]}`;
  const fb = `${b[2]}.${b[1]}`;
  return fa === fb ? fa : `${fa} — ${fb}`;
}

function fmtNum(n: number | null | undefined, suffix = "") {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${n.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}${suffix}`;
}

function dayTick(iso: string) {
  const [, m, d] = iso.split("-");
  return `${d}.${m}`;
}

function DeltaText({
  delta,
  invert,
}: {
  delta: { abs: number; pct: number | null } | null | undefined;
  invert?: boolean;
}) {
  if (!delta || (delta.abs === 0 && (delta.pct == null || delta.pct === 0))) return null;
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

function ChartTip({
  active,
  payload,
  label,
  format,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number | null; color?: string; stroke?: string; fill?: string }>;
  label?: string;
  format?: (n: number) => string;
}) {
  if (!active || !payload?.length) return null;
  const rows = payload.filter((p) => p.value != null && Number.isFinite(Number(p.value)));
  if (!rows.length) return null;
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-md">
      <p className="mb-1 text-muted-foreground">{label ? dayTick(String(label)) : ""}</p>
      {rows.map((p) => (
        <p key={p.name} className="font-medium" style={{ color: p.color || p.stroke || p.fill }}>
          {p.name}: {format ? format(Number(p.value || 0)) : Number(p.value || 0).toLocaleString("ru-RU")}
        </p>
      ))}
    </div>
  );
}

function DaysAxis({ count, expanded }: { count: number; expanded?: boolean }) {
  return (
    <XAxis
      dataKey="day"
      tickFormatter={dayTick}
      tick={{ fontSize: expanded ? 12 : 10 }}
      interval={expanded ? (count > 40 ? Math.floor(count / 14) : 0) : count > 16 ? Math.max(0, Math.floor(count / 7) - 1) : 0}
      minTickGap={expanded ? 6 : 10}
    />
  );
}

function statusClass(status: string) {
  switch (status) {
    case "on_trip":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "free":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "attention":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "day_off":
      return "bg-slate-50 text-slate-600 border-slate-200";
    case "no_vehicle":
      return "bg-orange-50 text-orange-700 border-orange-200";
    default:
      return "bg-slate-50 text-slate-600 border-slate-200";
  }
}

function statusDot(status: string) {
  switch (status) {
    case "on_trip":
      return "bg-emerald-500";
    case "free":
      return "bg-sky-500";
    case "attention":
      return "bg-amber-400";
    case "day_off":
      return "bg-slate-400";
    case "no_vehicle":
      return "bg-orange-500";
    default:
      return "bg-slate-400";
  }
}

function attentionTone(kind: DriverSummaryAttention["severity"]) {
  if (kind === "critical") return "border-red-200 bg-red-50/80";
  if (kind === "warning") return "border-amber-200 bg-amber-50/80";
  return "border-border bg-surface";
}

export function DriverSummaryDashboard({ title = "Сводка по водителям" }: { title?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [data, setData] = useState<DriverSummaryPayload | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<FleetSummaryPeriodKey>((searchParams.get("period") as FleetSummaryPeriodKey) || "7d");
  const [from, setFrom] = useState(searchParams.get("from") || "");
  const [to, setTo] = useState(searchParams.get("to") || "");
  const [driverId, setDriverId] = useState(searchParams.get("filterDriver") || "");
  const [vehicleId, setVehicleId] = useState(searchParams.get("vehicleId") || "");
  const [group, setGroup] = useState(searchParams.get("group") || "");
  const [status, setStatus] = useState(searchParams.get("status") || "");
  const [tripType, setTripType] = useState(searchParams.get("tripType") || "");
  const [hasViolations, setHasViolations] = useState(searchParams.get("hasViolations") === "1");
  const [hasAccident, setHasAccident] = useState(searchParams.get("hasAccident") === "1");
  const [hasFuelDeviation, setHasFuelDeviation] = useState(searchParams.get("hasFuelDeviation") === "1");
  const [sortKey, setSortKey] = useState<SortKey>("margin");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(searchParams.get("driverId") || "");
  const [detail, setDetail] = useState<DriverSummaryDetail | null>(null);
  const [problemsOpen, setProblemsOpen] = useState(searchParams.get("problems") === "1");
  const [weightsOpen, setWeightsOpen] = useState(false);
  const [weights, setWeights] = useState({ safetyWeight: 40, economyWeight: 25, disciplineWeight: 20, fulfillmentWeight: 15, speedLimitKmh: 90 });
  const [savingWeights, setSavingWeights] = useState(false);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    p.set("period", period);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (driverId) p.set("driverId", driverId);
    if (vehicleId) p.set("vehicleId", vehicleId);
    if (group) p.set("group", group);
    if (status) p.set("status", status);
    if (tripType) p.set("tripType", tripType);
    if (hasViolations) p.set("hasViolations", "1");
    if (hasAccident) p.set("hasAccident", "1");
    if (hasFuelDeviation) p.set("hasFuelDeviation", "1");
    return p;
  }, [period, from, to, driverId, vehicleId, group, status, tripType, hasViolations, hasAccident, hasFuelDeviation]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/fleet/driver-summary?${query}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Ошибка загрузки");
      setData(json);
      setError("");
      if (json.weights) {
        setWeights({
          safetyWeight: Math.round(json.weights.safetyWeight * 100),
          economyWeight: Math.round(json.weights.economyWeight * 100),
          disciplineWeight: Math.round(json.weights.disciplineWeight * 100),
          fulfillmentWeight: Math.round(json.weights.fulfillmentWeight * 100),
          speedLimitKmh: json.weights.speedLimitKmh || 90,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [sortKey, sortDir, query]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    fetch(`/api/fleet/driver-summary/${selectedId}?${query}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.driver) setDetail(j);
      })
      .catch(() => undefined);
  }, [selectedId, query]);

  const ranking = useMemo(() => {
    if (!data) return [];
    const dir = sortDir === "asc" ? 1 : -1;
    return [...data.ranking].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === "string") return av.localeCompare(String(bv), "ru") * dir;
      return ((av as number) - (bv as number)) * dir;
    });
  }, [data, sortKey, sortDir]);

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(ranking.length / pageSize));
  const slice = ranking.slice((page - 1) * pageSize, page * pageSize);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "name" || key === "statusLabel" ? "asc" : "desc");
    }
  }

  function openDriver(id: string) {
    setSelectedId(id);
    const next = new URLSearchParams(searchParams.toString());
    next.set("driverId", id);
    router.replace(`/carrier/analytics?${next}`, { scroll: false });
  }

  function closeDriver() {
    setSelectedId("");
    setDetail(null);
    const next = new URLSearchParams(searchParams.toString());
    next.delete("driverId");
    router.replace(`/carrier/analytics?${next}`, { scroll: false });
  }

  function clearFilters() {
    setDriverId("");
    setVehicleId("");
    setGroup("");
    setStatus("");
    setTripType("");
    setHasViolations(false);
    setHasAccident(false);
    setHasFuelDeviation(false);
  }

  async function saveWeights() {
    setSavingWeights(true);
    try {
      await fetch("/api/fleet/driver-summary/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          safetyWeight: weights.safetyWeight / 100,
          economyWeight: weights.economyWeight / 100,
          disciplineWeight: weights.disciplineWeight / 100,
          fulfillmentWeight: weights.fulfillmentWeight / 100,
          speedLimitKmh: weights.speedLimitKmh,
        }),
      });
      setWeightsOpen(false);
      load();
    } finally {
      setSavingWeights(false);
    }
  }

  const filtersOn = Boolean(driverId || vehicleId || group || status || tripType || hasViolations || hasAccident || hasFuelDeviation);

  if (error) return <p className="text-sm text-red-500">{error}</p>;
  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-muted-foreground">
        <LoadingSpinner />
      </div>
    );
  }
  if (!data) {
    return <EmptyState title="Нет данных" description="Сводка появится, когда в компании будут водители и рейсы" icon={<Users className="h-10 w-10 text-brand/50" />} />;
  }

  const { staff, kpis, charts, loadSplit } = data;
  const selected = ranking.find((r) => r.id === selectedId) || data.ranking.find((r) => r.id === selectedId) || detail?.driver;
  const pieData = [
    { name: "Гружёный", value: loadSplit.loaded, color: C.loaded },
    { name: "Порожний", value: loadSplit.empty, color: C.empty },
  ].filter((d) => d.value > 0);
  const splitKm = loadSplit.loaded + loadSplit.empty;
  const loadedPct = splitKm > 0 ? Math.round((loadSplit.loaded / splitKm) * 1000) / 10 : 0;
  const emptyPct = splitKm > 0 ? Math.round((loadSplit.empty / splitKm) * 1000) / 10 : 0;
  const catBars = [
    { label: "Безопасность", value: data.categoryAvg.safety, max: 5 },
    { label: "Экономичность", value: data.categoryAvg.economy, max: 5 },
    { label: "Дисциплина", value: data.categoryAvg.discipline, max: 5 },
    { label: "Выполнение рейсов", value: data.categoryAvg.fulfillment, max: 5 },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Эффективность водителей по фактическим данным платформы: рейсы, пробег, топливо, простои, финансовый результат
            рейсов компании, нарушения и дисциплина. Рейтинг прозрачный и не штрафует за то, что водитель не контролирует.
          </p>
          {data.generatedAt && (
            <p className="mt-1 text-xs text-muted-foreground">{formatLastUpdated(data.generatedAt)}</p>
          )}
          <ConnectedIntegrationsBanner providers={["glonass", "wialon"]} className="mt-2" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/api/fleet/driver-summary/export?${query}`}>
            <Button variant="secondary" size="sm">
              <Download size={15} /> Экспорт
            </Button>
          </a>
          <Button variant="primary" size="sm" onClick={() => setWeightsOpen(true)}>
            <Settings2 size={15} /> Формула рейтинга
          </Button>
        </div>
      </div>

      <Card compact className="!p-3">
        <div className="flex flex-wrap items-center gap-2">
          <FleetPeriodChips
            period={period}
            from={from || data.period.from}
            to={to || data.period.to}
            onChange={(next) => {
              setPeriod(next.period);
              setFrom(next.from);
              setTo(next.to);
            }}
          />
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
          <Select className="!py-1.5 !px-3" options={[{ value: "", label: "Водитель" }, ...data.filters.drivers.map((d) => ({ value: d.id, label: d.name }))]} value={driverId} onChange={(e) => setDriverId(e.target.value)} />
          <Select className="!py-1.5 !px-3" options={[{ value: "", label: "ТС" }, ...data.filters.vehicles.map((v) => ({ value: v.id, label: v.label }))]} value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} />
          <Select className="!py-1.5 !px-3" options={[{ value: "", label: "Подразделение" }, ...data.filters.groups.map((g) => ({ value: g, label: g }))]} value={group} onChange={(e) => setGroup(e.target.value)} />
          <Select className="!py-1.5 !px-3" options={[{ value: "", label: "Статус" }, ...DRIVER_SUMMARY_STATUSES.map((s) => ({ value: s.value, label: s.label }))]} value={status} onChange={(e) => setStatus(e.target.value)} />
          <Select className="!py-1.5 !px-3" options={[{ value: "", label: "Тип рейса" }, ...DRIVER_TRIP_TYPE_FILTERS]} value={tripType} onChange={(e) => setTripType(e.target.value)} />
          <Select className="!py-1.5 !px-3" options={[{ value: "", label: "Нарушения: все" }, { value: "1", label: "Есть нарушения" }]} value={hasViolations ? "1" : ""} onChange={(e) => setHasViolations(e.target.value === "1")} />
          <Select className="!py-1.5 !px-3" options={[{ value: "", label: "ДТП: все" }, { value: "1", label: "Были ДТП" }]} value={hasAccident ? "1" : ""} onChange={(e) => setHasAccident(e.target.value === "1")} />
          <Select className="!py-1.5 !px-3" options={[{ value: "", label: "Топливо: все" }, { value: "1", label: "Есть отклонения" }]} value={hasFuelDeviation ? "1" : ""} onChange={(e) => setHasFuelDeviation(e.target.value === "1")} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-[11px] text-muted-foreground">
            Показатели за {data.period.label.toLowerCase()} ({periodCaption(data.period.from, data.period.to)}). Выручка — финансовый результат рейсов компании, не доход водителя. Порожний пробег не считается виной водителя, если маршрут назначил логист.
          </p>
          {filtersOn && (
            <button type="button" onClick={clearFilters} className="shrink-0 text-xs font-medium text-brand hover:underline">
              Сбросить фильтры
            </button>
          )}
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <VisualKpiCard label="Активных водителей" value={`${staff.active}`} hint={`из ${staff.total}`} delta={staff.activeDelta} tone="green" icon={<Users size={18} />} onClick={() => setStatus("")} active={!status} />
        <VisualKpiCard label="Сейчас в рейсе" value={staff.onTrip} hint={staff.active ? `${Math.round((staff.onTrip / Math.max(1, staff.active)) * 100)}% активных` : undefined} delta={staff.onTripDelta} tone="green" icon={<Navigation size={18} />} onClick={() => setStatus(status === "on_trip" ? "" : "on_trip")} active={status === "on_trip"} />
        <VisualKpiCard label="Без назначенного ТС" value={staff.noVehicle} hint={`из ${staff.total}`} delta={staff.noVehicleDelta} tone="sky" icon={<UserX size={18} />} onClick={() => setStatus(status === "no_vehicle" ? "" : "no_vehicle")} active={status === "no_vehicle"} />
        <VisualKpiCard label="Требуют внимания" value={staff.attention} hint={staff.total ? `${Math.round((staff.attention / staff.total) * 100)}%` : undefined} delta={staff.attentionDelta} invertDelta tone="orange" icon={<AlertTriangle size={18} />} onClick={() => setStatus(status === "attention" ? "" : "attention")} active={status === "attention"} />
        <VisualKpiCard label="Средний рейтинг" value={staff.avgRating == null ? "—" : staff.avgRating.toFixed(2)} hint="из 5 · безопасность · дисциплина · экономия" delta={staff.ratingDelta} icon={<Star size={18} />} />
      </div>

      <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-4">
        <ChartCard
          title="Рейсы и пробег"
          stats={`${kpis.trips} рейсов · ${fmtKm(kpis.km)}`}
          hint="Столбцы — число рейсов за день, линия — пробег ГЛОНАСС по ТС, на которых работали водители."
          legend={<Legend items={[{ label: "Рейсы", color: C.trips }, { label: "Пробег", color: C.km }]} />}
          details={
            <DayValues
              rows={charts.tripsMileage}
              cols={[
                { key: "trips", label: "Рейсы" },
                { key: "km", label: "Пробег, км", format: (n) => Math.round(n).toLocaleString("ru-RU") },
              ]}
            />
          }
        >
          {(expanded) => (
            <div className={expanded ? "h-[420px]" : "h-[180px]"}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={charts.tripsMileage} margin={{ top: 12, right: expanded ? 16 : 8, left: 0, bottom: expanded ? 8 : 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <DaysAxis count={charts.tripsMileage.length} expanded={expanded} />
                  <YAxis yAxisId="t" tick={{ fontSize: expanded ? 12 : 10 }} width={expanded ? 36 : 28} />
                  <YAxis yAxisId="k" orientation="right" tick={{ fontSize: expanded ? 12 : 10 }} width={expanded ? 48 : 36} />
                  <Tooltip content={<ChartTip />} />
                  <Bar yAxisId="t" dataKey="trips" name="Рейсы" fill={C.trips} radius={[3, 3, 0, 0]} maxBarSize={expanded ? 36 : 18} />
                  <Line yAxisId="k" type="monotone" dataKey="km" name="Пробег, км" stroke={C.km} strokeWidth={expanded ? 3 : 2} dot={{ r: expanded ? 4 : 2 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
        <ChartCard
          title="Гружёный / порожний"
          stats={`${fmtKm(loadSplit.loaded)} / ${fmtKm(loadSplit.empty)} · порожний ${emptyPct}%`}
          hint="Доля порожнего пробега нужна для анализа маршрута. Если рейс назначил логист, это не вина водителя."
        >
          {(expanded) => (
            <div className={cn("flex items-center gap-3", expanded ? "h-[380px] gap-8" : "h-[180px]")}>
              <div className={expanded ? "h-full w-[58%]" : "h-full w-[55%]"}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData.length ? pieData : [{ name: "Нет данных", value: 1, color: "#e2e8f0" }]}
                      dataKey="value"
                      innerRadius={expanded ? 88 : 48}
                      outerRadius={expanded ? 132 : 70}
                      paddingAngle={2}
                    >
                      {(pieData.length ? pieData : [{ color: "#e2e8f0" }]).map((d, i) => (
                        <Cell key={i} fill={d.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => fmtKm(Number(v))} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className={expanded ? "text-base" : "text-sm"}>
                <p className={cn("font-bold tabular-nums", expanded ? "text-3xl" : "text-lg")}>{fmtKm(loadSplit.km)}</p>
                <p className="text-[11px] text-muted-foreground">пробег ГЛОНАСС</p>
                <p className="mt-2 text-xs">
                  <span className="inline-block h-2 w-2 rounded-full align-middle" style={{ background: C.loaded }} /> Гружёный {loadedPct}%
                  {expanded ? ` · ${fmtKm(loadSplit.loaded)}` : ""}
                </p>
                <p className="text-xs text-muted-foreground">
                  <span className="inline-block h-2 w-2 rounded-full align-middle" style={{ background: C.empty }} /> Порожний {emptyPct}%
                  {expanded ? ` · ${fmtKm(loadSplit.empty)}` : ""}
                </p>
                <p className="mt-1 text-[10px] text-muted-foreground">Доля порожнего — анализ маршрута, не вина водителя.</p>
              </div>
            </div>
          )}
        </ChartCard>
        <ChartCard
          title="Средний расход топлива"
          stats={kpis.fuelPer100 != null ? `${kpis.fuelPer100} л/100 км${kpis.fuelNorm != null ? ` · норма ${kpis.fuelNorm}` : ""}` : "Нет данных"}
          hint="Расход водителя сравнивается с нормой конкретного ТС. Отклонение — сигнал для проверки, не автоматическое обвинение."
          legend={
            <Legend
              items={[
                { label: kpis.fuelPer100 != null ? `${kpis.fuelPer100} л/100 км` : "Расход", color: C.fuel },
                {
                  label:
                    kpis.fuelNorm != null
                      ? kpis.fuelPer100 != null && kpis.fuelPer100 > kpis.fuelNorm
                        ? `Норма ${kpis.fuelNorm} · выше на ${round1ui(kpis.fuelPer100 - kpis.fuelNorm)}`
                        : `Норма ${kpis.fuelNorm}`
                      : "Норма ТС",
                  color: C.norm,
                },
              ]}
            />
          }
          details={
            <DayValues
              rows={charts.fuel}
              cols={[
                { key: "consumption", label: "Расход, л/100", format: (n) => n.toLocaleString("ru-RU") },
                { key: "norm", label: "Норма", format: (n) => n.toLocaleString("ru-RU") },
              ]}
            />
          }
        >
          {(expanded) => {
            const fuelPoints = charts.fuel.filter((p) => p.consumption != null);
            const point = fuelPoints[0];
            return (
              <SparseSeriesGuard
                points={fuelPoints.length}
                emptyText="Недостаточно данных по расходу за период"
                single={
                  point ? (
                    <SinglePointCard
                      items={[
                        { label: "Расход", value: `${Number(point.consumption).toLocaleString("ru-RU")} л/100` },
                        { label: "Норма", value: point.norm != null ? `${Number(point.norm).toLocaleString("ru-RU")}` : "—" },
                      ]}
                    />
                  ) : null
                }
              >
            <div className={expanded ? "h-[420px]" : "h-[180px]"}>
              <ResponsiveContainer width="100%" height="100%">
                {fuelPoints.length <= 6 ? (
                  <BarChart data={fuelPoints} margin={{ top: 12, right: expanded ? 16 : 8, left: 0, bottom: expanded ? 8 : 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <DaysAxis count={fuelPoints.length} expanded={expanded} />
                    <YAxis tick={{ fontSize: expanded ? 12 : 10 }} width={expanded ? 44 : 36} />
                    <Tooltip content={<ChartTip format={(n) => `${n} л/100`} />} />
                    <Bar dataKey="consumption" name="Расход" fill={C.fuel} maxBarSize={expanded ? 28 : 18} radius={[3, 3, 0, 0]} />
                  </BarChart>
                ) : (
                <LineChart data={charts.fuel} margin={{ top: 12, right: expanded ? 16 : 8, left: 0, bottom: expanded ? 8 : 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <DaysAxis count={charts.fuel.length} expanded={expanded} />
                  <YAxis tick={{ fontSize: expanded ? 12 : 10 }} width={expanded ? 44 : 36} />
                  <Tooltip content={<ChartTip format={(n) => `${n} л/100`} />} />
                  {kpis.fuelNorm != null && <ReferenceLine y={kpis.fuelNorm} stroke={C.norm} strokeDasharray="4 4" />}
                  <Line type="monotone" dataKey="consumption" name="Расход" stroke={C.fuel} strokeWidth={expanded ? 3 : 2} dot={{ r: expanded ? 4 : 2 }} connectNulls />
                </LineChart>
                )}
              </ResponsiveContainer>
            </div>
              </SparseSeriesGuard>
            );
          }}
        </ChartCard>
        <ChartCard
          title="Водители в работе по дням"
          stats={charts.work.length ? `в рейсе ${charts.work[charts.work.length - 1]?.onTrip ?? 0} · свободно ${charts.work[charts.work.length - 1]?.free ?? 0}` : undefined}
          hint="Снимок состава: сколько водителей в рейсе, свободно, в выходном и без закреплённого ТС."
          legend={
            <Legend
              items={[
                { label: "В рейсе", color: C.onLine },
                { label: "Свободно", color: C.free },
                { label: "Выходной", color: C.dayOff },
                { label: "Без ТС", color: C.noVehicle },
              ]}
            />
          }
          details={
            <DayValues
              rows={charts.work}
              cols={[
                { key: "onTrip", label: "В рейсе" },
                { key: "free", label: "Свободно" },
                { key: "dayOff", label: "Выходной" },
                { key: "noVehicle", label: "Без ТС" },
              ]}
            />
          }
        >
          {(expanded) => (
            <div className={expanded ? "h-[420px]" : "h-[180px]"}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.work} margin={{ top: 12, right: expanded ? 16 : 8, left: 0, bottom: expanded ? 8 : 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <DaysAxis count={charts.work.length} expanded={expanded} />
                  <YAxis tick={{ fontSize: expanded ? 12 : 10 }} width={expanded ? 36 : 28} allowDecimals={false} />
                  <Tooltip content={<ChartTip />} />
                  <Bar dataKey="onTrip" name="В рейсе" stackId="a" fill={C.onLine} maxBarSize={expanded ? 36 : 18} />
                  <Bar dataKey="free" name="Свободно" stackId="a" fill={C.free} maxBarSize={expanded ? 36 : 18} />
                  <Bar dataKey="dayOff" name="Выходной" stackId="a" fill={C.dayOff} maxBarSize={expanded ? 36 : 18} />
                  <Bar dataKey="noVehicle" name="Без ТС" stackId="a" fill={C.noVehicle} maxBarSize={expanded ? 36 : 18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4">
          <div className="grid gap-3 lg:grid-cols-3">
            <Card compact>
              <p className="mb-2 text-sm font-semibold">ТОП водителей по марже рейсов</p>
              <ul className="space-y-1 text-sm">
                {data.topMargin.map((r, i) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => openDriver(r.id)} className="flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-surface-hover/60">
                      <span className="flex min-w-0 items-center gap-2 truncate">
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[11px] font-semibold text-brand">{i + 1}</span>
                        {r.name}
                      </span>
                      <span className={cn("tabular-nums font-medium", r.margin >= 0 ? "text-emerald-700" : "text-red-600")}>
                        {compactMoney(r.margin)}
                        {r.marginPct != null ? <span className="ml-1 text-[11px] font-normal text-muted-foreground">{r.marginPct}%</span> : null}
                      </span>
                    </button>
                  </li>
                ))}
                {!data.topMargin.length && <li className="text-sm text-muted-foreground">Нет данных за период</li>}
              </ul>
            </Card>
            <Card compact>
              <p className="mb-2 text-sm font-semibold">Водители с отклонениями</p>
              <ul className="space-y-1 text-sm">
                {data.deviations.slice(0, 6).map((d, i) => (
                  <li key={`${d.driverId}-${d.kind}`}>
                    <Link href={d.href} className="flex items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-surface-hover/60">
                      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-50 text-[11px] font-semibold text-amber-800">{i + 1}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{d.driverName}</span>
                        <span className="block text-[11px] text-muted-foreground">{d.kind}: {d.value} · норма {d.norm}</span>
                      </span>
                    </Link>
                  </li>
                ))}
                {!data.deviations.length && <li className="text-sm text-muted-foreground">Отклонений нет</li>}
              </ul>
            </Card>
            <Card compact>
              <p className="mb-2 text-sm font-semibold">Требуют внимания</p>
              <ul className="space-y-1 text-sm">
                {data.attention.slice(0, 6).map((a, i) => (
                  <li key={a.id}>
                    <Link href={a.href} className={cn("flex items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-surface-hover/60", attentionTone(a.severity))}>
                      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface text-[11px] font-semibold">{i + 1}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{a.title}</span>
                        <span className="block text-[11px] text-muted-foreground">{a.driverName} · {a.subtitle}</span>
                      </span>
                    </Link>
                  </li>
                ))}
                {!data.attention.length && <li className="text-sm text-muted-foreground">Сигналов нет</li>}
              </ul>
            </Card>
          </div>

          <Card title="Водители" noPadding>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <SortTh k="name" label="Водитель" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                    <th className="px-3 py-2 font-medium">ТС</th>
                    <SortTh k="tripsCompleted" label="Рейсы" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh k="km" label="Пробег" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh k="loadedKm" label="Груж." sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh k="emptyKm" label="Порож." sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh k="hoursWorked" label="Часы" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh k="revenue" label="Выручка" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh k="expenses" label="Расходы" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh k="margin" label="Маржа" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh k="fuelPer100" label="Расход" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh k="hoursIdleOn" label="Простои" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh k="violations" label="Наруш." sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh k="accidents" label="ДТП" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh k="rating" label="Рейтинг" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh k="statusLabel" label="Статус" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                  </tr>
                </thead>
                <tbody>
                  {slice.map((r, idx) => (
                    <tr
                      key={r.id}
                      onClick={() => openDriver(r.id)}
                      className={cn(
                        "cursor-pointer border-b border-border/50 hover:bg-surface-hover/60",
                        idx % 2 === 1 && "bg-surface-hover/25",
                        selectedId === r.id && "bg-brand/[0.04]"
                      )}
                    >
                      <td className="px-3 py-1.5">
                        <span className="inline-flex items-center gap-2 font-medium">
                          <i className={cn("h-2 w-2 rounded-full", statusDot(r.status))} />
                          {r.name}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-muted-foreground">{r.vehicleLabel}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{dashZero(r.tripsCompleted, String(r.tripsCompleted))}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{dashZero(r.km, fmtKm(r.km))}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{dashZero(r.loadedKm, String(Math.round(r.loadedKm)))}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{dashZero(r.emptyKm, String(Math.round(r.emptyKm)))}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{dashZero(r.hoursWorked, fmtNum(r.hoursWorked))}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{dashZero(r.revenue, compactMoney(r.revenue))}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{dashZero(r.expenses, formatExpenseShare(r.expenses, r.revenue))}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums font-medium">
                        {(() => {
                          const m = marginDisplay({ revenue: r.revenue, profit: r.margin });
                          return (
                            <span className={m.className}>
                              {dashZero(r.margin, compactMoney(r.margin))}
                              {r.margin !== 0 ? <span className="ml-1 text-[11px] font-normal">· {m.text}</span> : null}
                            </span>
                          );
                        })()}
                      </td>
                      <td className={cn("px-3 py-1.5 text-right tabular-nums", r.fuelOver && "font-semibold text-red-600")}>{r.fuelPer100 == null ? "—" : `${r.fuelPer100}`}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{dashZero(r.hoursIdleOn, fmtNum(r.hoursIdleOn, " ч"))}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{dashZero(r.violations, String(r.violations))}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{dashZero(r.accidents, String(r.accidents))}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums font-medium">{r.rating.toFixed(2)}</td>
                      <td className="px-3 py-1.5">
                        <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium", statusClass(r.status))}>{r.statusLabel}</span>
                      </td>
                    </tr>
                  ))}
                  {!slice.length && (
                    <tr>
                      <td colSpan={16} className="px-3 py-8 text-center text-muted-foreground">Нет водителей по выбранным фильтрам</td>
                    </tr>
                  )}
                </tbody>
                {ranking.length > 0 && (
                  <tfoot>
                    <tr className="border-t border-border bg-surface-elevated text-sm font-semibold">
                      <td className="px-3 py-2" colSpan={2}>Всего {ranking.length} вод.</td>
                      <td className="px-3 py-2 text-right tabular-nums">{ranking.reduce((s, r) => s + r.tripsCompleted, 0)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmtKm(ranking.reduce((s, r) => s + r.km, 0))}</td>
                      <td className="px-3 py-2 text-right" colSpan={3} />
                      <td className="px-3 py-2 text-right tabular-nums">{compactMoney(ranking.reduce((s, r) => s + r.revenue, 0))}</td>
                      <td className="px-3 py-2 text-right" />
                      <td className="px-3 py-2 text-right tabular-nums">{compactMoney(ranking.reduce((s, r) => s + r.margin, 0))}</td>
                      <td className="px-3 py-2" colSpan={6} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            {totalPages > 1 && (
              <div className="border-t border-border px-3 py-2">
                <Pagination page={page} totalPages={totalPages} onPage={setPage} totalItems={ranking.length} compact />
              </div>
            )}
          </Card>
        </div>

        <aside className="space-y-3 xl:sticky xl:top-4 xl:self-start">
          {selected ? (
            <DriverPanel
              row={selected}
              detail={detail}
              periodFrom={data.period.from}
              periodTo={data.period.to}
              onClose={closeDriver}
              onProblems={() => setProblemsOpen(true)}
            />
          ) : (
            <>
              <div className="rounded-2xl border border-border bg-surface p-4">
                <p className="text-sm font-semibold">Сравнение по категориям</p>
                <ul className="mt-3 space-y-2">
                  {catBars.map((c) => (
                    <li key={c.label}>
                      <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
                        <span>{c.label}</span>
                        <span className="tabular-nums text-foreground">{c.value.toFixed(2)}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-surface-hover">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${(c.value / c.max) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[10px] text-muted-foreground">0–5, веса настраиваются. Не входят ставки заказчиков, назначенный маршрут и простой склада.</p>
              </div>
              <SideList
                title="Документы водителей"
                empty="Сроки в порядке"
                items={data.documents.map((d) => ({
                  key: `${d.driverId}-${d.type}`,
                  href: d.href,
                  title: d.label,
                  subtitle: `${d.driverName} · до ${d.expiry.split("-").reverse().join(".")}`,
                  tone: d.daysLeft < 0 ? "critical" : "warning",
                }))}
              />
              <button type="button" onClick={() => setProblemsOpen(true)} className="w-full rounded-2xl border border-border bg-surface p-4 text-left hover:border-brand/40">
                <p className="text-sm font-semibold">Проблемные рейсы</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{data.problematicTrips.length}</p>
                <p className="text-[11px] text-muted-foreground">Клик — список конкретных рейсов. Внешние задержки отдельно.</p>
              </button>
            </>
          )}
        </aside>
      </div>

      <DialogModal open={problemsOpen} onClose={() => setProblemsOpen(false)} title="Проблемные рейсы" width={720}>
        <ul className="divide-y divide-border text-sm">
          {(selectedId ? data.problematicTrips.filter((t) => t.driverId === selectedId) : data.problematicTrips).map((t) => (
            <li key={t.id} className="py-2">
              <Link href={t.href} className="hover:text-brand">
                <span className="font-medium">{t.driverName}</span>
                <span className="mt-0.5 block text-muted-foreground">{t.route} · {t.reason}</span>
              </Link>
            </li>
          ))}
          {!data.problematicTrips.length && <li className="py-6 text-center text-muted-foreground">Проблемных рейсов за период нет</li>}
        </ul>
      </DialogModal>

      <DialogModal open={weightsOpen} onClose={() => setWeightsOpen(false)} title="Формула рейтинга" width={520}>
        <p className="mb-3 text-sm text-muted-foreground">
          Рейтинг 0–5 складывается из четырёх категорий. Не входят ставки заказчиков, назначенные маршруты и простой по вине склада.
          Возможный слив топлива — сигнал «требует проверки», а не автоматическое обвинение.
        </p>
        {[
          { key: "safetyWeight", label: "Безопасность" },
          { key: "economyWeight", label: "Экономичность" },
          { key: "disciplineWeight", label: "Дисциплина" },
          { key: "fulfillmentWeight", label: "Выполнение рейсов" },
        ].map((f) => (
          <label key={f.key} className="mb-2 flex items-center justify-between gap-3 text-sm">
            <span>{f.label}</span>
            <input
              type="number"
              min={0}
              max={100}
              className="w-20 rounded-lg border border-border px-2 py-1 text-right"
              value={weights[f.key as keyof typeof weights]}
              onChange={(e) => setWeights((w) => ({ ...w, [f.key]: Number(e.target.value) }))}
            />
          </label>
        ))}
        <label className="mb-4 flex items-center justify-between gap-3 text-sm">
          <span>Порог скорости ГЛОНАСС, км/ч</span>
          <input
            type="number"
            min={40}
            max={140}
            className="w-20 rounded-lg border border-border px-2 py-1 text-right"
            value={weights.speedLimitKmh}
            onChange={(e) => setWeights((w) => ({ ...w, speedLimitKmh: Number(e.target.value) }))}
          />
        </label>
        <Button onClick={saveWeights} disabled={savingWeights}>{savingWeights ? "Сохранение…" : "Сохранить веса"}</Button>
      </DialogModal>
    </div>
  );
}

function SortTh({
  k,
  label,
  sortKey,
  sortDir,
  onSort,
  right,
}: {
  k: SortKey;
  label: string;
  sortKey: SortKey;
  sortDir: "asc" | "desc";
  onSort: (k: SortKey) => void;
  right?: boolean;
}) {
  return (
    <th className={cn("px-3 py-2 font-medium", right && "text-right")}>
      <button type="button" onClick={() => onSort(k)} className="inline-flex items-center gap-1 hover:text-foreground">
        {label}
        {sortKey === k && <span className="text-[10px]">{sortDir === "asc" ? "↑" : "↓"}</span>}
      </button>
    </th>
  );
}

function ChartCard({
  title,
  hint,
  legend,
  details,
  stats,
  children,
}: {
  title: string;
  hint?: string;
  legend?: React.ReactNode;
  details?: React.ReactNode;
  stats?: React.ReactNode;
  children: (expanded: boolean) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Card
        compact
        className="cursor-zoom-in transition hover:border-brand/40 hover:shadow-md"
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mb-2 flex w-full items-start justify-between gap-2 text-left"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold">{title}</p>
            {stats ? <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">{stats}</p> : null}
          </div>
          <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground">
            <Maximize2 size={13} />
            Крупнее
          </span>
        </button>
        <div
          role="button"
          tabIndex={0}
          onClick={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setOpen(true);
            }
          }}
        >
          {children(false)}
          {legend}
        </div>
      </Card>
      <DialogModal open={open} onClose={() => setOpen(false)} title={title} width={980} className="max-h-[min(94vh,960px)]">
        {hint && <p className="mb-3 text-sm text-muted-foreground">{hint}</p>}
        {children(true)}
        {legend}
        {details}
        <p className="mt-3 text-[11px] text-muted-foreground">Наведите на столбец или точку, чтобы увидеть точное значение. Esc или клик вне окна — закрыть.</p>
      </DialogModal>
    </>
  );
}

function DayValues({
  rows,
  cols,
}: {
  rows: Array<Record<string, string | number | null | undefined>>;
  cols: Array<{ key: string; label: string; format?: (n: number) => string }>;
}) {
  if (!rows.length) return null;
  return (
    <div className="mt-4 max-h-56 overflow-auto rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-surface">
          <tr className="border-b border-border text-left text-[11px] text-muted-foreground">
            <th className="px-3 py-2 font-medium">Дата</th>
            {cols.map((c) => (
              <th key={c.key} className="px-3 py-2 text-right font-medium">{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={String(r.day)} className="border-b border-border/50">
              <td className="px-3 py-1.5">{dayTick(String(r.day || ""))}</td>
              {cols.map((c) => {
                const v = r[c.key];
                const n = typeof v === "number" ? v : Number(v);
                return (
                  <td key={c.key} className="px-3 py-1.5 text-right tabular-nums">
                    {v == null || !Number.isFinite(n) ? "—" : c.format ? c.format(n) : n.toLocaleString("ru-RU")}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Legend({ items }: { items: Array<{ label: string; color: string }> }) {
  return (
    <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1">
          <i className="h-2 w-2 rounded-full" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

function SideList({
  title,
  empty,
  items,
}: {
  title: string;
  empty: string;
  items: Array<{ key: string; href: string; title: string; subtitle: string; tone?: string }>;
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <p className="text-sm font-semibold">{title}</p>
      <ul className="mt-2 space-y-2">
        {items.map((a) => (
          <li key={a.key}>
            <Link href={a.href} className={cn("block rounded-xl border px-3 py-2 text-sm hover:border-brand/40", attentionTone((a.tone as DriverSummaryAttention["severity"]) || "info"))}>
              <p className="font-medium">{a.title}</p>
              <p className="text-[11px] text-muted-foreground">{a.subtitle}</p>
            </Link>
          </li>
        ))}
        {!items.length && <li className="text-sm text-muted-foreground">{empty}</li>}
      </ul>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] text-muted-foreground">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  );
}

function DriverPanel({
  row,
  detail,
  periodFrom,
  periodTo,
  onClose,
  onProblems,
}: {
  row: DriverSummaryRow;
  detail: DriverSummaryDetail | null;
  periodFrom: string;
  periodTo: string;
  onClose: () => void;
  onProblems: () => void;
}) {
  const periodQ = `from=${periodFrom}&to=${periodTo}`;
  const [monthOpen, setMonthOpen] = useState(false);
  return (
    <div className="rounded-2xl border border-brand/30 bg-surface p-4 shadow-sm">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{row.name}</p>
          <p className="text-xs text-muted-foreground">{row.vehicleLabel}</p>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg p-1 text-muted-foreground hover:bg-surface-hover">
          <X size={16} />
        </button>
      </div>
      <div className="mb-3 flex items-center gap-2">
        <span className="text-lg font-bold tabular-nums">{row.rating.toFixed(2)}</span>
        <span className="text-[11px] text-muted-foreground">
          из 5 · без.{row.ratingSafety.toFixed(1)} · эк.{row.ratingEconomy.toFixed(1)} · дисц.{row.ratingDiscipline.toFixed(1)} · рейсы {row.ratingFulfillment.toFixed(1)}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <Mini label="Рейсы" value={`${row.tripsCompleted}${row.tripsActive ? ` · ${row.tripsActive} акт.` : ""}${row.tripsIssue ? ` · ${row.tripsIssue} проблем.` : ""}`} />
        <Mini label="Пробег" value={fmtKm(row.km)} />
        <Mini label="Маржа рейсов" value={compactMoney(row.margin)} />
        <Mini label="Расход" value={row.fuelPer100 == null ? "—" : `${row.fuelPer100} л/100${row.fuelNorm != null ? ` / ${row.fuelNorm}` : ""}`} />
      </div>
      <p className="mt-3 text-[10px] text-muted-foreground">Выручка и маржа — результат рейсов компании, не зарплата водителя. Порожний пробег {row.emptyShare == null ? "—" : `${row.emptyShare}%`} не считается виной, если маршрут назначил логист.</p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
        <Mini label="Движение" value={fmtNum(row.hoursMoving, " ч")} />
        <Mini label="Стоянка с двигателем" value={fmtNum(row.hoursIdleOn, " ч")} />
        <Mini label="Клиент / склад" value={fmtNum(row.idle.client, " ч")} />
        <Mini label="Технический простой" value={fmtNum(row.idle.technical, " ч")} />
        <Mini label="Водитель" value={fmtNum(row.idle.driver, " ч")} />
        <Mini label="Дорога / терминал" value={fmtNum(row.idle.road, " ч")} />
        <Mini label="Маржа / км" value={row.perKmMargin == null ? "—" : `${row.perKmMargin} ₽`} />
        <Mini label="Ср. длительность рейса" value={row.avgTripHours == null ? "—" : `${row.avgTripHours} ч${row.avgTripHoursDelta != null ? ` (${row.avgTripHoursDelta > 0 ? "+" : ""}${row.avgTripHoursDelta})` : ""}`} />
        <Mini label="Дисциплина статусов" value={row.disciplinePct == null ? "—" : `${row.disciplinePct}%`} />
        <Mini label="Контрольные точки" value={row.checkpointPct == null ? "—" : `${row.checkpointPct}% вовремя${row.checkpointLate ? ` · ${row.checkpointLate} откл.` : ""}`} />
      </div>
      {row.openVehicleProblems > 0 && row.vehicleHref ? (
        <Link href={row.vehicleHref} className="mt-2 block text-[11px] text-amber-700 hover:underline">
          Открытые проблемы закреплённого ТС: {row.openVehicleProblems}
        </Link>
      ) : null}
      {row.harshAvailable ? null : <p className="mt-2 text-[10px] text-muted-foreground">Резкие ускорения и торможения не считаются: телематика не передаёт достаточно точные данные. Часы труда по тахографу — в следующих версиях.</p>}
      {detail?.monthly?.length ? (
        <div className="mt-3">
          <button type="button" onClick={() => setMonthOpen(true)} className="mb-1 flex w-full items-center justify-between text-left">
            <p className="text-xs font-semibold text-muted-foreground">Динамика по месяцам</p>
            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
              <Maximize2 size={12} /> Крупнее
            </span>
          </button>
          <div
            role="button"
            tabIndex={0}
            className="h-28 w-full cursor-zoom-in"
            onClick={() => setMonthOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setMonthOpen(true);
              }
            }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={detail.monthly} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                <Tooltip />
                <Line type="monotone" dataKey="trips" name="Рейсы" stroke={C.trips} strokeWidth={1.5} dot={{ r: 2 }} />
                <Line type="monotone" dataKey="km" name="Пробег" stroke={C.km} strokeWidth={1.5} dot={{ r: 2 }} />
                <Line type="monotone" dataKey="margin" name="Маржа" stroke={C.margin} strokeWidth={1.5} dot={{ r: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <table className="mt-1 w-full text-[10px] text-muted-foreground">
            <thead>
              <tr>
                <th className="text-left font-medium">Мес.</th>
                <th className="text-right font-medium">Рейсы</th>
                <th className="text-right font-medium">Км</th>
                <th className="text-right font-medium">л/100</th>
                <th className="text-right font-medium">Маржа</th>
                <th className="text-right font-medium">Наруш.</th>
              </tr>
            </thead>
            <tbody>
              {detail.monthly.map((m) => (
                <tr key={m.month}>
                  <td>{m.month}</td>
                  <td className="text-right tabular-nums">{m.trips}</td>
                  <td className="text-right tabular-nums">{Math.round(m.km)}</td>
                  <td className="text-right tabular-nums">{m.fuelPer100 ?? "—"}</td>
                  <td className="text-right tabular-nums">{compactMoney(m.margin)}</td>
                  <td className="text-right tabular-nums">{m.violations}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <DialogModal open={monthOpen} onClose={() => setMonthOpen(false)} title={`Динамика: ${row.name}`} width={920} className="max-h-[min(94vh,960px)]">
            <p className="mb-3 text-sm text-muted-foreground">Рейсы, пробег и маржа рейсов компании по месяцам. Расход и нарушения — в таблице ниже.</p>
            <div className="h-[380px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={detail.monthly} margin={{ top: 12, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} width={44} />
                  <Tooltip />
                  <Line type="monotone" dataKey="trips" name="Рейсы" stroke={C.trips} strokeWidth={2.5} dot={{ r: 4 }} />
                  <Line type="monotone" dataKey="km" name="Пробег" stroke={C.km} strokeWidth={2.5} dot={{ r: 4 }} />
                  <Line type="monotone" dataKey="margin" name="Маржа" stroke={C.margin} strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <Legend items={[{ label: "Рейсы", color: C.trips }, { label: "Пробег", color: C.km }, { label: "Маржа", color: C.margin }]} />
            <div className="mt-4 overflow-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Месяц</th>
                    <th className="px-3 py-2 text-right font-medium">Рейсы</th>
                    <th className="px-3 py-2 text-right font-medium">Пробег, км</th>
                    <th className="px-3 py-2 text-right font-medium">л/100</th>
                    <th className="px-3 py-2 text-right font-medium">Маржа</th>
                    <th className="px-3 py-2 text-right font-medium">Нарушения</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.monthly.map((m) => (
                    <tr key={m.month} className="border-b border-border/50">
                      <td className="px-3 py-1.5">{m.month}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{m.trips}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{Math.round(m.km).toLocaleString("ru-RU")}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{m.fuelPer100 ?? "—"}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{compactMoney(m.margin)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{m.violations}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DialogModal>
        </div>
      ) : null}
      {detail?.attention?.length ? (
        <ul className="mt-3 space-y-1">
          {detail.attention.slice(0, 4).map((a) => (
            <li key={a.id}>
              <Link href={a.href} className="flex items-start gap-1 text-[11px] hover:text-brand">
                <AlertTriangle size={12} className="mt-0.5 shrink-0 text-amber-600" />
                <span>{a.title}: {a.subtitle}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <Link href={`/carrier/fleet?tab=drivers&driverId=${row.id}`} className="font-medium text-brand hover:underline">Карточка водителя</Link>
        {row.vehicleHref && <Link href={row.vehicleHref} className="text-brand hover:underline">Карточка ТС</Link>}
        <Link href={`/carrier/fleet/fuel?driverId=${row.id}&${periodQ}`} className="text-brand hover:underline">Топливо</Link>
        <Link href={`/carrier/fleet/fines?driverId=${row.id}&${periodQ}`} className="text-brand hover:underline">Штрафы</Link>
        <Link href={`/carrier/fleet/accidents?driverId=${row.id}`} className="text-brand hover:underline">ДТП</Link>
        <Link href={`/carrier/fleet/driver-inspections?driverId=${row.id}&${periodQ}`} className="text-brand hover:underline">Осмотры</Link>
        <button type="button" onClick={onProblems} className="text-brand hover:underline">Проблемные рейсы ({row.tripsIssue})</button>
      </div>
      {detail?.vehicles?.length ? (
        <div className="mt-3 border-t border-border pt-2">
          <p className="mb-1 text-xs font-semibold text-muted-foreground">История ТС и связка водитель + ТС</p>
          <ul className="space-y-1 text-[11px]">
            {detail.vehicles.map((v) => (
              <li key={v.vehicleId}>
                <Link href={v.href} className="hover:text-brand">{v.label} · {v.from} — {v.to} · {v.trips} рейс. · {fmtKm(v.km)} · маржа {compactMoney(v.margin)}</Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {detail?.fines?.length ? (
        <ul className="mt-2 space-y-1 text-[11px]">
          {detail.fines.map((f) => (
            <li key={f.id}>
              <Link href={`${f.href}&${periodQ}`} className="hover:text-brand">{f.article} · {formatCurrency(f.amount)} · {getFineStatusLabel(f.status)}</Link>
            </li>
          ))}
        </ul>
      ) : null}
      {detail?.accidents?.length ? (
        <ul className="mt-2 space-y-1 text-[11px]">
          {detail.accidents.map((a) => (
            <li key={a.id}>
              <Link href={a.href} className="hover:text-brand">ДТП · {getAccidentStatusLabel(a.status)} · {a.faultLabel}</Link>
            </li>
          ))}
        </ul>
      ) : null}
      {detail?.trips?.length ? (
        <ul className="mt-3 space-y-1 border-t border-border pt-2 text-[11px]">
          {detail.trips.slice(0, 5).map((t) => (
            <li key={t.id}>
              <Link href={t.href} className="hover:text-brand">
                {t.route} · {TRIP_STATUS_LABELS[t.status] || t.status}
                {t.checkpoint ? ` · ${t.checkpoint}` : ""}
                {t.issue ? t.externalDelay ? " · внешняя задержка" : " · отклонение" : ""}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
