"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Ban,
  CalendarClock,
  Calculator,
  Check,
  CircleParking,
  Download,
  Flag,
  Fuel,
  Gauge,
  Maximize2,
  Navigation,
  Route,
  Search,
  Settings2,
  Truck,
  UserX,
  Wallet,
  Warehouse,
  Wrench,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button, Card, EmptyState, Input, LoadingSpinner, Select } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { Pagination } from "@/components/ui/pagination";
import { cn, formatCurrency, formatDateTime, formatLastUpdated } from "@/lib/utils";
import { SparseSeriesGuard, SinglePointCard } from "@/components/ui/adaptive-chart";
import { ConnectedIntegrationsBanner } from "@/components/features/connected-integrations-banner";
import { FleetPeriodChips, formatPeriodRange } from "@/components/features/fleet-period-chips";
import { FleetIdleDetailModal, FleetIdleStructure } from "@/components/features/fleet-idle-detail";
import { FleetMarginRanking } from "@/components/features/fleet-margin-ranking";
import { FleetQuickSummary } from "@/components/features/fleet-quick-summary";
import { FleetPeriodKpiCards } from "@/components/features/fleet-kpi-period-cards";
import { maskPlateRu } from "@/lib/formatters";
import { type FleetSummaryPeriodKey } from "@/lib/fleet-summary-period";
import type {
  FleetIdleReason,
  FleetSummaryAttention,
  FleetSummaryPayload,
  FleetSummaryVehicleRow,
  FleetVehicleDetail,
} from "@/lib/fleet-summary-service";
import { TRIP_STATUS_LABELS } from "@/lib/constants";

const C = {
  brand: "#8b1e1e",
  loaded: "#8b1e1e",
  empty: "#94a3b8",
  onLine: "#16a34a",
  free: "#38bdf8",
  repair: "#f59e0b",
  revenue: "#8b1e1e",
  expenses: "#64748b",
  margin: "#16a34a",
  fuel: "#8b1e1e",
  norm: "#94a3b8",
};

type SortKey =
  | "label"
  | "km"
  | "trips"
  | "revenue"
  | "expenses"
  | "margin"
  | "perKmMargin"
  | "emptyShare"
  | "fuelPer100"
  | "statusLabel";

const SORT_COLS: { key: SortKey; label: string }[] = [
  { key: "label", label: "ТС" },
  { key: "km", label: "Пробег" },
  { key: "trips", label: "Рейсы" },
  { key: "revenue", label: "Выручка" },
  { key: "expenses", label: "Расходы" },
  { key: "margin", label: "Маржа" },
  { key: "perKmMargin", label: "Маржа / км" },
  { key: "emptyShare", label: "Порожний" },
  { key: "fuelPer100", label: "ДТ, л/100 км" },
  { key: "statusLabel", label: "Текущий статус" },
];

function compactMoney(n: number) {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} млн ₽`;
  if (abs >= 10_000) return `${Math.round(n / 1000).toLocaleString("ru-RU")} тыс. ₽`;
  return formatCurrency(n);
}

function dashZero(n: number, formatted: string) {
  return n === 0 ? "—" : formatted;
}

function fmtKm(n: number) {
  return `${Math.round(n).toLocaleString("ru-RU")} км`;
}

function periodCaption(from: string, to: string) {
  return formatPeriodRange(from, to);
}

function fmtNum(n: number | null | undefined, suffix = "") {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${n.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}${suffix}`;
}

function dayTick(iso: string) {
  const [, m, d] = iso.split("-");
  return `${d}.${m}`;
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
    case "on_line":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "free":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "repair":
      return "bg-orange-50 text-orange-700 border-orange-200";
    case "maintenance":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "critical":
    case "banned":
      return "bg-red-50 text-red-700 border-red-200";
    default:
      return "bg-slate-50 text-slate-600 border-slate-200";
  }
}

function attentionTone(kind: FleetSummaryAttention["severity"]) {
  if (kind === "critical") return "border-red-200 bg-red-50/80";
  if (kind === "warning") return "border-amber-200 bg-amber-50/80";
  return "border-border bg-surface";
}

function featuredAttention(items: FleetSummaryAttention[], limit = 6) {
  const out: FleetSummaryAttention[] = [];
  const kindCount = new Map<string, number>();
  for (const a of items) {
    const n = kindCount.get(a.kind) || 0;
    if (n >= 2) continue;
    kindCount.set(a.kind, n + 1);
    out.push(a);
    if (out.length >= limit) return out;
  }
  for (const a of items) {
    if (out.some((x) => x.id === a.id)) continue;
    out.push(a);
    if (out.length >= limit) break;
  }
  return out;
}

export function FleetAnalyticsDashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [data, setData] = useState<FleetSummaryPayload | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<FleetSummaryPeriodKey>((searchParams.get("period") as FleetSummaryPeriodKey) || "month");
  const [from, setFrom] = useState(searchParams.get("from") || "");
  const [to, setTo] = useState(searchParams.get("to") || "");
  const [kind, setKind] = useState(searchParams.get("kind") || "all");
  const [make, setMake] = useState(searchParams.get("make") || "");
  const [group, setGroup] = useState(searchParams.get("group") || "");
  const [q, setQ] = useState(searchParams.get("q") || "");
  const [qDebounced, setQDebounced] = useState(q);
  const [statusFilter, setStatusFilter] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("margin");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(searchParams.get("vehicleId") || "");
  const [detail, setDetail] = useState<FleetVehicleDetail | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [telematicsOpen, setTelematicsOpen] = useState(false);
  const [idleOpen, setIdleOpen] = useState(searchParams.get("idle") === "1");
  const [idleReason, setIdleReason] = useState<FleetIdleReason | "">((searchParams.get("idleReason") as FleetIdleReason) || "");
  const [attentionOpen, setAttentionOpen] = useState(false);
  const [attentionGroup, setAttentionGroup] = useState<string>("");
  const [overFuelOpen, setOverFuelOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [showIdle, setShowIdle] = useState(true);
  const [hideIdle, setHideIdle] = useState(true);
  const [showTop, setShowTop] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 280);
    return () => clearTimeout(t);
  }, [q]);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    p.set("period", period);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (kind && kind !== "all") p.set("kind", kind);
    if (make) p.set("make", make);
    if (group) p.set("group", group);
    if (qDebounced) p.set("q", qDebounced);
    return p;
  }, [period, from, to, kind, make, group, qDebounced]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/fleet/analytics?${query}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Ошибка загрузки");
      setData(json);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [sortKey, sortDir, statusFilter, query]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    fetch(`/api/fleet/analytics/vehicle/${selectedId}?${query}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.vehicle) setDetail(j);
      })
      .catch(() => undefined);
  }, [selectedId, query]);

  const ranking = useMemo(() => {
    if (!data) return [];
    let rows = data.ranking;
    if (statusFilter === "no_driver") rows = rows.filter((r) => r.withoutDriver);
    else if (statusFilter) rows = rows.filter((r) => r.status === statusFilter);
    if (hideIdle) rows = rows.filter((r) => r.km > 0 || r.trips > 0);
    const dir = sortDir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const aIdle = a.km === 0 && a.trips === 0 && a.revenue === 0;
      const bIdle = b.km === 0 && b.trips === 0 && b.revenue === 0;
      if (aIdle !== bIdle) return aIdle ? 1 : -1;
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === "string") return av.localeCompare(String(bv), "ru") * dir;
      return ((av as number) - (bv as number)) * dir;
    });
  }, [data, statusFilter, sortKey, sortDir, hideIdle]);

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(ranking.length / pageSize));
  const slice = ranking.slice((page - 1) * pageSize, page * pageSize);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "label" || key === "statusLabel" ? "asc" : "desc");
    }
  }

  function openVehicle(id: string) {
    setSelectedId(id);
    const next = new URLSearchParams(searchParams.toString());
    next.set("vehicleId", id);
    router.replace(`/carrier/fleet/analytics?${next}`, { scroll: false });
  }

  function closeVehicle() {
    setSelectedId("");
    setDetail(null);
    const next = new URLSearchParams(searchParams.toString());
    next.delete("vehicleId");
    router.replace(`/carrier/fleet/analytics?${next}`, { scroll: false });
  }

  function exportHref() {
    return `/api/fleet/analytics/export?${query}`;
  }

  if (error && !data) return <p className="text-sm text-red-500">{error}</p>;
  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-muted-foreground">
        <LoadingSpinner />
      </div>
    );
  }
  if (!data) {
    return <EmptyState title="Нет данных" description="Сводка появится, когда в автопарке будут ТС и рейсы" />;
  }

  const { fleet, kpis, charts } = data;
  const selected = ranking.find((r) => r.id === selectedId) || data.ranking.find((r) => r.id === selectedId) || detail?.vehicle;
  const compareRows = data.ranking.filter((r) => compareIds.includes(r.id));
  const makes = data.filters.makes;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Сводка по ТС</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Управленческая аналитика автопарка: рейсы, пробег, топливо, обслуживание, проблемы, шины и экономика.
            Данные собираются автоматически из модулей платформы.
          </p>
          {data.generatedAt && (
            <p className="mt-1 text-xs text-muted-foreground">{formatLastUpdated(data.generatedAt)}</p>
          )}
          <ConnectedIntegrationsBanner providers={["glonass", "wialon"]} className="mt-2" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={exportHref()}>
            <Button variant="secondary" size="sm">
              <Download size={15} /> Экспорт отчёта
            </Button>
          </a>
          <div className="relative">
            <Button variant="primary" size="sm" onClick={() => setViewOpen((v) => !v)}>
              <Settings2 size={15} /> Настроить вид
            </Button>
            {viewOpen && (
              <div className="absolute right-0 z-20 mt-1 w-56 rounded-xl border border-border bg-surface p-3 text-sm shadow-lg">
                <label className="flex items-center gap-2 py-1">
                  <input type="checkbox" checked={showIdle} onChange={(e) => setShowIdle(e.target.checked)} />
                  Простои
                </label>
                <label className="flex items-center gap-2 py-1">
                  <input type="checkbox" checked={showTop} onChange={(e) => setShowTop(e.target.checked)} />
                  ТОП-5 и внимание
                </label>
              </div>
            )}
          </div>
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
          <div className="flex gap-1 rounded-full border border-border p-1">
            {[
              { id: "all", label: "Все ТС" },
              { id: "truck", label: "Тягачи" },
              { id: "trailer", label: "Прицепы" },
            ].map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => {
                  setKind(k.id);
                  setMake("");
                }}
                className={cn(
                  "rounded-full px-3 py-1.5 text-sm font-medium",
                  kind === k.id ? "bg-brand text-white" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {k.label}
              </button>
            ))}
          </div>
          <Select
            options={[{ value: "", label: "Все марки" }, ...makes.map((m) => ({ value: m, label: m }))]}
            value={make}
            onChange={(e) => setMake(e.target.value)}
            className="w-[150px]"
          />
          {data.filters.groups.length > 0 && (
            <Select
              options={[{ value: "", label: "Все группы" }, ...data.filters.groups.map((g) => ({ value: g, label: g }))]}
              value={group}
              onChange={(e) => setGroup(e.target.value)}
              className="w-[150px]"
            />
          )}
          <div className="relative min-w-[180px] flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Госномер" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </div>
        </div>
        {makes.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {makes.slice(0, 8).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMake(make === m ? "" : m)}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs",
                  make === m ? "border-brand bg-brand text-white" : "border-border text-muted-foreground hover:border-brand/40"
                )}
              >
                {m}
              </button>
            ))}
          </div>
        )}
      </Card>
      <p className="text-xs text-muted-foreground">
        Период: {periodCaption(data.period.from, data.period.to)}. Состояние автопарка сейчас не зависит от периода. KPI, простои и рейтинг — за выбранные даты.
      </p>
      {error && (
        <p className="text-sm text-red-500">{error}</p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-5">
        <StatusKpi
          label={kind === "trailer" ? "Всего прицепов" : kind === "truck" ? "Всего тягачей" : "Всего ТС"}
          value={fleet.total}
          onClick={() => setStatusFilter("")}
          active={!statusFilter}
          icon={<Truck size={18} />}
        />
        <StatusKpi label="В рейсе" value={fleet.onTrip ?? fleet.onLine} tone="green" onClick={() => setStatusFilter("on_line")} active={statusFilter === "on_line"} icon={<Navigation size={18} />} />
        <StatusKpi label="Свободны" value={fleet.free} tone="sky" onClick={() => setStatusFilter("free")} active={statusFilter === "free"} icon={<CircleParking size={18} />} />
        {kind === "trailer" ? (
          <>
            <StatusKpi label="Под контейнером" value={fleet.underContainer ?? 0} tone="green" icon={<Warehouse size={18} />} />
            <StatusKpi label="Пустые" value={fleet.emptyTrailers ?? 0} tone="sky" icon={<CircleParking size={18} />} />
          </>
        ) : (
          <StatusKpi label="На терминале" value={fleet.atTerminal ?? 0} tone="violet" icon={<Warehouse size={18} />} />
        )}
        <StatusKpi label="В ремонте" value={fleet.repair} tone="orange" warn={fleet.repair > 0} onClick={() => setStatusFilter("repair")} active={statusFilter === "repair"} icon={<Wrench size={18} />} />
        <StatusKpi label="На ТО" value={fleet.maintenance} tone="orange" warn={fleet.maintenance > 0} onClick={() => setStatusFilter("maintenance")} active={statusFilter === "maintenance"} icon={<CalendarClock size={18} />} />
        <Link href="/carrier/fleet/maintenance?priority=critical" className="block">
          <StatusKpi label="Критическая неисправность" value={fleet.critical} tone="red" warn={fleet.critical > 0} icon={<AlertTriangle size={18} />} />
        </Link>
        {kind !== "trailer" && (
          <StatusKpi
            label="Без водителя"
            value={fleet.withoutDriver}
            tone={fleet.withoutDriver > 0 ? "orange" : "green"}
            icon={<UserX size={18} />}
            onClick={() => setStatusFilter(statusFilter === "no_driver" ? "" : "no_driver")}
            active={statusFilter === "no_driver"}
          />
        )}
        <StatusKpi
          label="Техготовность"
          value={fleet.total > 0 ? `${fleet.readinessPct}%` : "—"}
          tone={fleet.total === 0 ? undefined : fleet.readinessPct >= 90 ? "green" : fleet.readinessPct >= 75 ? "orange" : "red"}
          icon={fleet.total === 0 ? <Gauge size={18} /> : fleet.readinessPct >= 90 ? <Check size={18} /> : <AlertTriangle size={18} />}
        />
        {kind !== "trailer" && (
          <StatusKpi
            label="Готовы к рейсу"
            value={fleet.readyForTrip ?? 0}
            tone="green"
            hint={fleet.readyForTripPct != null ? `${fleet.readyForTripPct}%` : undefined}
            icon={<Flag size={18} />}
          />
        )}
      </div>

      {loading && (
        <p className="text-[11px] text-muted-foreground">Обновляем показатели за выбранный период…</p>
      )}

      <FleetPeriodKpiCards
        exploitation={[
          { label: "Общий пробег", value: fmtKm(kpis.km), delta: kpis.kmDelta, icon: <Route size={18} />, spark: charts.mileage.map((d) => (d.loaded || 0) + (d.empty || 0) + (d.other || 0)), sparkColor: "#16a34a" },
          { label: "Гружёный", value: fmtKm(kpis.loadedKm), icon: <Truck size={18} />, spark: charts.mileage.map((d) => d.loaded || 0), tone: "green" },
          { label: "Порожний", value: fmtKm(kpis.emptyKm), icon: <Navigation size={18} />, spark: charts.mileage.map((d) => d.empty || 0), sparkColor: "#94a3b8" },
          {
            label: "Доля порожнего",
            value: kpis.emptyShare == null ? "—" : `${kpis.emptyShare.toLocaleString("ru-RU")}%`,
            delta: kpis.emptyShareDelta,
            invertDelta: true,
            icon: <Gauge size={18} />,
            spark: charts.mileage.map((d) => {
              const tot = (d.loaded || 0) + (d.empty || 0);
              return tot > 0 ? (d.empty / tot) * 100 : 0;
            }),
          },
          { label: "Рейсы / перевозки", value: String(kpis.trips), delta: kpis.tripsDelta, icon: <Flag size={18} />, spark: charts.economy.map((d) => d.revenue || 0) },
          {
            label: "Загрузка парка",
            value: kpis.utilizationPct == null ? "—" : `${kpis.utilizationPct}%`,
            hint: `${fmtNum(kpis.hoursOnLine, " ч на линии")}${kpis.tripsPerActive != null ? ` · ${fmtNum(kpis.tripsPerActive)} рейса на активное ТС` : ""}`,
            icon: <Gauge size={18} />,
            spark: charts.load.map((d) => d.onLine || 0),
            tone: "sky",
          },
        ]}
        economy={
          data.economyAvailable === false
            ? []
            : [
                {
                  label: "Выручка",
                  value: compactMoney(kpis.revenue),
                  delta: kpis.revenueDelta,
                  hint: kpis.revenuePerVehicle != null ? `средняя ${compactMoney(kpis.revenuePerVehicle)} на ТС` : undefined,
                  icon: <Wallet size={18} />,
                  spark: charts.economy.map((d) => d.revenue || 0),
                  sparkColor: "#16a34a",
                },
                {
                  label: "Расходы",
                  value: compactMoney(kpis.expenses),
                  delta: kpis.expensesDelta,
                  invertDelta: true,
                  emphasis: true,
                  icon: <Fuel size={18} />,
                  spark: charts.economy.map((d) => d.expenses || 0),
                  sparkColor: "#dc2626",
                  tone: "red",
                },
                {
                  label: "Маржа",
                  value: compactMoney(kpis.margin),
                  delta: kpis.marginDelta,
                  emphasis: true,
                  hint: kpis.marginPct != null ? `${kpis.marginPct}%` : undefined,
                  icon: <Wallet size={18} />,
                  spark: charts.economy.map((d) => d.margin || 0),
                  sparkColor: kpis.margin >= 0 ? "#16a34a" : "#dc2626",
                  tone: kpis.margin >= 0 ? "green" : "red",
                },
                {
                  label: "Маржа / км",
                  value: kpis.perKm == null ? "—" : `${kpis.perKm.toLocaleString("ru-RU")} ₽`,
                  hint: kpis.perKm == null ? "Нет данных о пробеге за выбранный период" : undefined,
                  icon: <Calculator size={18} />,
                  spark: charts.economy.map((d) => d.margin || 0),
                },
              ]
        }
      />
      {data.economyAvailable === false && (
        <p className="text-sm text-muted-foreground">Экономика по прицепам пока не рассчитывается.</p>
      )}

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <ChartCard
          title="Гружёный и порожний пробег"
          hint="Километраж по дням из ГЛОНАСС: гружёный — в рейсе с грузом, порожний — без загрузки. Высокая доля порожнего — анализ маршрута, не вина ТС."
          legend={<Legend items={[{ label: "Гружёный", color: C.loaded }, { label: "Порожний", color: C.empty }]} />}
          details={
            <DayValues
              rows={charts.mileage}
              cols={[
                { key: "loaded", label: "Гружёный, км", format: (n) => Math.round(n).toLocaleString("ru-RU") },
                { key: "empty", label: "Порожний, км", format: (n) => Math.round(n).toLocaleString("ru-RU") },
              ]}
            />
          }
        >
          {(expanded) => {
            const h = expanded ? 420 : 180;
            const tick = expanded ? 12 : 10;
            const yW = expanded ? 52 : 40;
            const bar = expanded ? 40 : 28;
            const gid = expanded ? "lg" : "sm";
            const point = charts.mileage[0];
            return (
              <SparseSeriesGuard
                points={charts.mileage.length}
                single={
                  point ? (
                    <SinglePointCard
                      items={[
                        { label: "Гружёный", value: `${Math.round(point.loaded).toLocaleString("ru-RU")} км` },
                        { label: "Порожний", value: `${Math.round(point.empty).toLocaleString("ru-RU")} км` },
                      ]}
                    />
                  ) : null
                }
              >
              <div style={{ height: h }}>
                <ResponsiveContainer width="100%" height="100%">
                  {charts.mileage.length <= 12 ? (
                    <BarChart data={charts.mileage} barGap={2} margin={{ top: 12, right: expanded ? 12 : 4, left: 0, bottom: expanded ? 8 : 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <DaysAxis count={charts.mileage.length} expanded={expanded} />
                      <YAxis tick={{ fontSize: tick }} width={yW} />
                      <Tooltip content={<ChartTip format={(n) => `${Math.round(n).toLocaleString("ru-RU")} км`} />} />
                      <Bar dataKey="loaded" name="Гружёный" fill={C.loaded} radius={[3, 3, 0, 0]} maxBarSize={bar} />
                      <Bar dataKey="empty" name="Порожний" fill={C.empty} radius={[3, 3, 0, 0]} maxBarSize={bar} />
                    </BarChart>
                  ) : (
                    <AreaChart data={charts.mileage} margin={{ top: 12, right: expanded ? 12 : 4, left: 0, bottom: expanded ? 8 : 0 }}>
                      <defs>
                        <linearGradient id={`fsLoaded-${gid}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={C.loaded} stopOpacity={0.28} />
                          <stop offset="100%" stopColor={C.loaded} stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id={`fsEmpty-${gid}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={C.empty} stopOpacity={0.28} />
                          <stop offset="100%" stopColor={C.empty} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <DaysAxis count={charts.mileage.length} expanded={expanded} />
                      <YAxis tick={{ fontSize: tick }} width={yW} />
                      <Tooltip content={<ChartTip format={(n) => `${Math.round(n).toLocaleString("ru-RU")} км`} />} />
                      <Area type="monotone" dataKey="loaded" name="Гружёный" stroke={C.loaded} fill={`url(#fsLoaded-${gid})`} strokeWidth={expanded ? 3 : 2} dot={{ r: expanded ? 4 : 2, fill: C.loaded }} />
                      <Area type="monotone" dataKey="empty" name="Порожний" stroke={C.empty} fill={`url(#fsEmpty-${gid})`} strokeWidth={expanded ? 3 : 2} dot={{ r: expanded ? 4 : 2, fill: C.empty }} />
                    </AreaChart>
                  )}
                </ResponsiveContainer>
              </div>
              </SparseSeriesGuard>
            );
          }}
        </ChartCard>
        <ChartCard
          title="Загрузка техники по дням"
          hint="Сколько ТС было на линии, свободно и в ремонте / на ТО в каждый день периода."
          legend={<Legend items={[{ label: "На линии", color: C.onLine }, { label: "Свободно", color: C.free }, { label: "Ремонт / ТО", color: C.repair }]} />}
          details={
            <DayValues
              rows={charts.load}
              cols={[
                { key: "onLine", label: "На линии" },
                { key: "free", label: "Свободно" },
                { key: "repair", label: "Ремонт / ТО" },
              ]}
            />
          }
        >
          {(expanded) => (
            <div style={{ height: expanded ? 420 : 180 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.load} margin={{ top: 12, right: expanded ? 12 : 4, left: 0, bottom: expanded ? 8 : 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <DaysAxis count={charts.load.length} expanded={expanded} />
                  <YAxis tick={{ fontSize: expanded ? 12 : 10 }} width={expanded ? 36 : 28} allowDecimals={false} />
                  <Tooltip content={<ChartTip />} />
                  <Bar dataKey="onLine" name="На линии" stackId="a" fill={C.onLine} maxBarSize={expanded ? 36 : 22} />
                  <Bar dataKey="free" name="Свободно" stackId="a" fill={C.free} maxBarSize={expanded ? 36 : 22} />
                  <Bar dataKey="repair" name="Ремонт / ТО" stackId="a" fill={C.repair} radius={[3, 3, 0, 0]} maxBarSize={expanded ? 36 : 22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
        <ChartCard
          title="Экономика"
          hint="Выручка, расходы и маржа рейсов парка по дням. Это финансовый результат перевозок, не доход водителя."
          legend={<Legend items={[{ label: "Выручка", color: C.revenue }, { label: "Расходы", color: C.expenses }, { label: "Маржа", color: C.margin }]} />}
          details={
            <DayValues
              rows={charts.economy}
              cols={[
                { key: "revenue", label: "Выручка", format: (n) => formatCurrency(n) },
                { key: "expenses", label: "Расходы", format: (n) => formatCurrency(n) },
                { key: "margin", label: "Маржа", format: (n) => formatCurrency(n) },
              ]}
            />
          }
        >
          {(expanded) => {
            const h = expanded ? 420 : 180;
            const tick = expanded ? 12 : 10;
            const point = charts.economy[0];
            return (
              <SparseSeriesGuard
                points={charts.economy.length}
                single={
                  point ? (
                    <SinglePointCard
                      items={[
                        { label: "Выручка", value: formatCurrency(point.revenue) },
                        { label: "Расходы", value: formatCurrency(point.expenses) },
                        { label: "Маржа", value: formatCurrency(point.margin) },
                      ]}
                    />
                  ) : null
                }
              >
              <div style={{ height: h }}>
                <ResponsiveContainer width="100%" height="100%">
                  {charts.economy.length <= 12 ? (
                    <BarChart data={charts.economy} barGap={1} margin={{ top: 12, right: expanded ? 12 : 4, left: 0, bottom: expanded ? 8 : 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <DaysAxis count={charts.economy.length} expanded={expanded} />
                      <YAxis tick={{ fontSize: tick }} width={expanded ? 56 : 44} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}к`} />
                      <Tooltip content={<ChartTip format={(n) => formatCurrency(n)} />} />
                      <Bar dataKey="revenue" name="Выручка" fill={C.revenue} maxBarSize={expanded ? 28 : 18} />
                      <Bar dataKey="expenses" name="Расходы" fill={C.expenses} maxBarSize={expanded ? 28 : 18} />
                      <Bar dataKey="margin" name="Маржа" fill={C.margin} maxBarSize={expanded ? 28 : 18} />
                    </BarChart>
                  ) : (
                    <LineChart data={charts.economy} margin={{ top: 12, right: expanded ? 12 : 4, left: 0, bottom: expanded ? 8 : 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <DaysAxis count={charts.economy.length} expanded={expanded} />
                      <YAxis tick={{ fontSize: tick }} width={expanded ? 56 : 44} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}к`} />
                      <Tooltip content={<ChartTip format={(n) => formatCurrency(n)} />} />
                      <Line type="monotone" dataKey="revenue" name="Выручка" stroke={C.revenue} strokeWidth={expanded ? 3 : 2} dot={{ r: expanded ? 4 : 2 }} />
                      <Line type="monotone" dataKey="expenses" name="Расходы" stroke={C.expenses} strokeWidth={expanded ? 3 : 2} dot={{ r: expanded ? 4 : 2 }} />
                      <Line type="monotone" dataKey="margin" name="Маржа" stroke={C.margin} strokeWidth={expanded ? 3 : 2} dot={{ r: expanded ? 4 : 2 }} />
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>
              </SparseSeriesGuard>
            );
          }}
        </ChartCard>
        {kind !== "trailer" && (
        <ChartCard
          title="Расход топлива"
          hint="Фактический расход из контроля топлива против нормы ТС. Отклонение — сигнал к проверке."
          legend={
            <>
              <Legend items={[{ label: "Факт, л/100 км", color: C.fuel }, { label: "Норма", color: C.norm }]} />
              {!charts.fuel.some((p) => p.consumption != null) && (
                <p className="mt-1 text-[11px] text-muted-foreground">За период нет расхода по заправкам и ДУТ — показана только норма.</p>
              )}
            </>
          }
          details={
            <>
              {!charts.fuel.some((p) => p.consumption != null) && (
                <p className="mt-2 text-sm text-muted-foreground">За период нет расхода по заправкам и ДУТ — показана только норма.</p>
              )}
              <DayValues
                rows={charts.fuel}
                cols={[
                  { key: "consumption", label: "Факт, л/100", format: (n) => n.toLocaleString("ru-RU") },
                  { key: "norm", label: "Норма", format: (n) => n.toLocaleString("ru-RU") },
                ]}
              />
            </>
          }
        >
          {(expanded) => {
            const fuelPoints = charts.fuel.filter((p) => p.consumption != null);
            const point = fuelPoints[0];
            return (
              <SparseSeriesGuard
                points={fuelPoints.length}
                emptyText="За период нет расхода по заправкам и ДУТ"
                single={
                  point ? (
                    <SinglePointCard
                      items={[
                        { label: "Факт", value: `${Number(point.consumption).toLocaleString("ru-RU")} л/100` },
                        { label: "Норма", value: point.norm != null ? `${Number(point.norm).toLocaleString("ru-RU")} л/100` : "—" },
                      ]}
                    />
                  ) : null
                }
              >
            <div style={{ height: expanded ? 420 : 180 }}>
              <ResponsiveContainer width="100%" height="100%">
                {fuelPoints.length <= 6 ? (
                  <BarChart data={fuelPoints} margin={{ top: 12, right: expanded ? 16 : 8, left: 0, bottom: expanded ? 8 : 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <DaysAxis count={fuelPoints.length} expanded={expanded} />
                    <YAxis tick={{ fontSize: expanded ? 12 : 10 }} width={expanded ? 48 : 40} />
                    <Tooltip content={<ChartTip format={(n) => `${n.toLocaleString("ru-RU")} л/100 км`} />} />
                    <Bar dataKey="consumption" name="Факт" fill={C.fuel} maxBarSize={expanded ? 28 : 18} radius={[3, 3, 0, 0]} />
                  </BarChart>
                ) : (
                <LineChart data={charts.fuel} margin={{ top: 12, right: expanded ? 16 : 8, left: 0, bottom: expanded ? 8 : 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <DaysAxis count={charts.fuel.length} expanded={expanded} />
                  <YAxis tick={{ fontSize: expanded ? 12 : 10 }} width={expanded ? 48 : 40} />
                  <Tooltip content={<ChartTip format={(n) => `${n.toLocaleString("ru-RU")} л/100 км`} />} />
                  <Line type="monotone" dataKey="consumption" name="Факт" stroke={C.fuel} strokeWidth={expanded ? 3 : 2} dot={{ r: expanded ? 4 : 3, fill: C.fuel }} connectNulls />
                  {charts.fuel[0]?.norm != null && (
                    <ReferenceLine y={charts.fuel[0].norm} stroke={C.norm} strokeDasharray="4 4" />
                  )}
                </LineChart>
                )}
              </ResponsiveContainer>
            </div>
              </SparseSeriesGuard>
            );
          }}
        </ChartCard>
        )}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4" id="ranking">
      {showIdle && (
        <FleetIdleStructure
          data={data}
          onOpen={(reason) => {
            setIdleReason(reason || "");
            setIdleOpen(true);
          }}
        />
      )}

      <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            Требуют внимания
            {data.attention.length > 0 && (
              <span className="ml-1.5 text-muted-foreground">· {data.attention.length}</span>
            )}
          </h2>
          <button type="button" className="text-xs text-brand hover:underline" onClick={() => { setAttentionGroup(""); setAttentionOpen(true); }}>
            Все проблемы →
          </button>
        </div>
        {data.attentionGroups?.length ? (
          <div className="mb-3 grid gap-2 sm:grid-cols-3">
            {data.attentionGroups.map((g) => (
              <button
                key={g.key}
                type="button"
                className="rounded-xl border border-border px-3 py-2 text-left text-xs hover:border-brand/40"
                onClick={() => {
                  setAttentionGroup(g.key);
                  setAttentionOpen(true);
                }}
              >
                <span className="font-semibold">{g.count}</span>{" "}
                <span className="text-muted-foreground">{g.label.toLowerCase()}</span>
              </button>
            ))}
          </div>
        ) : null}
        {data.attention.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            Критических событий нет — парк в рабочем состоянии
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {featuredAttention(data.attention, 4).map((a) => (
              <Link
                key={a.id}
                href={a.href}
                className={cn("rounded-2xl border px-4 py-3 text-left transition hover:shadow-sm", attentionTone(a.severity))}
              >
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {a.severity === "critical" ? "Критично" : a.severity === "warning" ? "Требует внимания" : "Инфо"}
                </p>
                <p className="mt-1 text-sm font-semibold">{a.vehicleLabel}</p>
                <p className="mt-0.5 text-sm">{a.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{a.subtitle}</p>
                {a.since && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">с {formatDateTime(a.since)}</p>
                )}
                <span className="mt-2 inline-block text-xs font-medium text-brand">Открыть →</span>
              </Link>
            ))}
          </div>
        )}
      </div>

          {showTop && (
            <FleetMarginRanking
              top={data.topMargin}
              bottom={data.bottomMargin || []}
              economyAvailable={data.economyAvailable !== false}
              onOpen={openVehicle}
            />
          )}

          <Card title="Рейтинг ТС" noPadding action={
            <div className="flex flex-wrap items-center gap-2 pr-4">
              {compareIds.length >= 2 && (
                <Button size="sm" variant="secondary" onClick={() => setCompareOpen(true)}>
                  Сравнить ({compareIds.length})
                </Button>
              )}
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <input type="checkbox" checked={hideIdle} onChange={(e) => setHideIdle(e.target.checked)} />
                Есть пробег или рейсы
              </label>
              <span className="text-xs text-muted-foreground">
                {periodCaption(data.period.from, data.period.to)} · {ranking.length} ТС
              </span>
            </div>
          }>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="w-8 px-3 py-2" />
                    {SORT_COLS.map((c) => (
                      <th key={c.key} className="px-3 py-2 font-medium">
                        <button type="button" className="hover:text-foreground" onClick={() => toggleSort(c.key)}>
                          {c.label}
                          {sortKey === c.key ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {slice.map((r, idx) => (
                    <tr
                      key={r.id}
                      className={cn(
                        "cursor-pointer border-b border-border/50 hover:bg-surface-hover/60",
                        idx % 2 === 1 && "bg-surface-hover/30",
                        selectedId === r.id && "bg-brand/[0.04]"
                      )}
                      onClick={() => openVehicle(r.id)}
                    >
                      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={compareIds.includes(r.id)}
                          onChange={(e) => {
                            setCompareIds((ids) => (e.target.checked ? [...ids, r.id].slice(0, 5) : ids.filter((x) => x !== r.id)));
                          }}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <p className="font-medium">{r.label}</p>
                        <p className="text-[11px] text-muted-foreground">{maskPlateRu(r.plate)}</p>
                      </td>
                      <td className="px-3 py-2 tabular-nums">{dashZero(r.km, fmtKm(r.km))}</td>
                      <td className="px-3 py-2 tabular-nums">{r.trips || "—"}</td>
                      <td className="px-3 py-2 tabular-nums">{r.kind === "trailer" ? "—" : dashZero(r.revenue, compactMoney(r.revenue))}</td>
                      <td className="px-3 py-2 tabular-nums">{r.kind === "trailer" ? "—" : dashZero(r.expenses, compactMoney(r.expenses))}</td>
                      <td className={cn("px-3 py-2 tabular-nums font-medium", r.kind === "trailer" || !(r.trips || r.revenue || r.km) ? "text-muted-foreground" : r.margin >= 0 ? "text-emerald-700" : "text-red-600")}>
                        {r.kind === "trailer" || !(r.trips || r.revenue || r.km) ? "—" : compactMoney(r.margin)}
                      </td>
                      <td className="px-3 py-2 tabular-nums">{r.perKmMargin == null ? "—" : `${r.perKmMargin} ₽`}</td>
                      <td className="px-3 py-2 tabular-nums">{r.emptyShare == null ? "—" : `${r.emptyShare}%`}</td>
                      <td className={cn("px-3 py-2 tabular-nums", r.fuelOver && "font-semibold text-red-600")}>
                        {r.fuelPer100 == null ? "—" : `${r.fuelPer100}`}
                      </td>
                      <td className="px-3 py-2">
                        <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium", statusClass(r.status))}>
                          {r.statusLabel}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3">
              <Pagination page={page} totalPages={totalPages} onPage={setPage} totalItems={ranking.length} compact />
            </div>
          </Card>
        </div>

        <aside className="xl:sticky xl:top-4 space-y-3">
          <FleetQuickSummary data={data} query={query.toString()} onTelematics={() => setTelematicsOpen(true)} />
        </aside>
      </div>

      <DialogModal
        open={Boolean(selected)}
        onClose={closeVehicle}
        title={selected?.label || "Карточка ТС"}
        width={420}
      >
        {selected && (
          <VehiclePanel
            row={selected}
            detail={detail?.vehicle?.id === selected.id ? detail : null}
            onClose={closeVehicle}
          />
        )}
      </DialogModal>

      <DialogModal open={telematicsOpen} onClose={() => setTelematicsOpen(false)} title="Нет актуальных данных телематики" width={560}>
        {data.telematics.vehicles.length === 0 ? (
          <p className="text-sm text-muted-foreground">Все ТС передают данные.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {data.telematics.vehicles.map((v) => (
              <li key={v.id} className="flex items-start justify-between gap-3 rounded-xl border border-border px-3 py-2">
                <div>
                  <p className="font-medium">{v.label}</p>
                  <p className="text-xs text-muted-foreground">
                    ГЛОНАСС: {v.lastGlonassAt ? new Date(v.lastGlonassAt).toLocaleString("ru-RU") : "нет"} · ДУТ:{" "}
                    {v.lastDutAt ? new Date(v.lastDutAt).toLocaleString("ru-RU") : "нет"} · CAN:{" "}
                    {v.lastCanAt ? new Date(v.lastCanAt).toLocaleString("ru-RU") : "нет"}
                  </p>
                </div>
                <span className="text-xs text-red-600">{v.hours == null ? "нет сигнала" : `${Math.round(v.hours)} ч назад`}</span>
              </li>
            ))}
          </ul>
        )}
      </DialogModal>

      <FleetIdleDetailModal
        key={`${idleReason}-${idleOpen}`}
        open={idleOpen}
        onClose={() => setIdleOpen(false)}
        data={data}
        initialReason={idleReason}
      />

      <DialogModal open={attentionOpen} onClose={() => setAttentionOpen(false)} title="Требуют внимания" width={720}>
        {data.attention.length === 0 ? (
          <p className="text-sm text-muted-foreground">Критических событий нет — парк в рабочем состоянии.</p>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap gap-2">
              <button
                type="button"
                className={cn(
                  "rounded-full border px-3 py-1 text-xs",
                  !attentionGroup ? "border-brand bg-brand text-white" : "border-border text-muted-foreground"
                )}
                onClick={() => setAttentionGroup("")}
              >
                Все ({data.attention.length})
              </button>
              {(data.attentionGroups || []).map((g) => (
                <button
                  key={g.key}
                  type="button"
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs",
                    attentionGroup === g.key ? "border-brand bg-brand text-white" : "border-border text-muted-foreground"
                  )}
                  onClick={() => setAttentionGroup(g.key)}
                >
                  {g.label} ({g.count})
                </button>
              ))}
            </div>
            <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
              {data.attention
                .filter((a) => !attentionGroup || a.group === attentionGroup)
                .map((a) => (
                  <li key={a.id}>
                    <Link
                      href={a.href}
                      className={cn("block rounded-xl border px-3 py-2 text-sm hover:shadow-sm", attentionTone(a.severity))}
                    >
                      <p className="font-medium">{a.vehicleLabel}</p>
                      <p>{a.title}</p>
                      <p className="text-xs text-muted-foreground">{a.subtitle}</p>
                      {a.since && <p className="mt-0.5 text-[11px] text-muted-foreground">с {formatDateTime(a.since)}</p>}
                    </Link>
                  </li>
                ))}
            </ul>
          </>
        )}
      </DialogModal>

      <DialogModal open={overFuelOpen} onClose={() => setOverFuelOpen(false)} title="ТС с перерасходом топлива" width={520}>
        {data.fuel.overVehicles.length === 0 ? (
          <p className="text-sm text-muted-foreground">Перерасхода нет.</p>
        ) : (
          <ul className="space-y-2">
            {data.fuel.overVehicles.map((v) => (
              <li key={v.id}>
                <Link href={`/carrier/fleet/fuel?vehicleId=${v.id}&deviation=1`} className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm hover:border-brand/40">
                  <span className="font-medium">{v.label}</span>
                  <span className="text-red-600">+{v.pct}% · {v.consumption} при норме {v.norm}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </DialogModal>

      <DialogModal open={compareOpen} onClose={() => setCompareOpen(false)} title="Сравнение ТС" width={720}>
        {compareRows.length < 2 ? (
          <p className="text-sm text-muted-foreground">Отметьте в рейтинге два или больше автомобиля.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-2">Показатель</th>
                  {compareRows.map((r) => (
                    <th key={r.id} className="py-2">{r.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  ["Пробег", (r: FleetSummaryVehicleRow) => fmtKm(r.km)],
                  ["Порожний", (r: FleetSummaryVehicleRow) => (r.emptyShare == null ? "—" : `${r.emptyShare}%`)],
                  ["Расход, л/100 км", (r: FleetSummaryVehicleRow) => fmtNum(r.fuelPer100)],
                  ["₽/км", (r: FleetSummaryVehicleRow) => (r.perKmMargin == null ? "—" : `${r.perKmMargin} ₽`)],
                  ["Ремонты", (r: FleetSummaryVehicleRow) => compactMoney(r.expense.repair)],
                  ["ДТП, шт.", (r: FleetSummaryVehicleRow) => String(r.accidents || 0)],
                  ["Ущерб по ДТП", (r: FleetSummaryVehicleRow) => compactMoney(r.accidentDamage || 0)],
                  ["Простой, ч", (r: FleetSummaryVehicleRow) => fmtNum(r.idle.commercial)],
                  ["Выручка", (r: FleetSummaryVehicleRow) => compactMoney(r.revenue)],
                  ["Маржа", (r: FleetSummaryVehicleRow) => compactMoney(r.margin)],
                ].map(([label, fn]) => (
                  <tr key={String(label)} className="border-t border-border/60">
                    <td className="py-2 text-muted-foreground">{label as string}</td>
                    {compareRows.map((r) => (
                      <td key={r.id} className="py-2 font-medium">{(fn as (r: FleetSummaryVehicleRow) => string)(r)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogModal>
    </div>
  );
}

function StatusKpi({
  label,
  value,
  tone,
  warn,
  onClick,
  active,
  icon,
  hint,
}: {
  label: string;
  value: number | string;
  tone?: "green" | "sky" | "orange" | "red" | "violet";
  warn?: boolean;
  onClick?: () => void;
  active?: boolean;
  icon?: React.ReactNode;
  hint?: string;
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
              : "bg-surface-hover text-muted-foreground";
  const toneClass =
    tone === "green"
      ? "text-emerald-700"
      : tone === "sky"
        ? "text-sky-700"
        : tone === "orange"
          ? "text-orange-700"
          : tone === "red"
            ? "text-red-600"
            : tone === "violet"
              ? "text-violet-700"
              : "text-foreground";
  const inner = (
    <div
      className={cn(
        "rounded-2xl border bg-surface px-3 py-3 shadow-sm",
        active ? "border-brand ring-1 ring-brand/30" : "border-border",
        onClick && "cursor-pointer hover:border-brand/40"
      )}
    >
      <div className="flex items-start gap-2.5">
        {icon && (
          <span className={cn("inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", iconWrap)}>
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
          <p className={cn("mt-0.5 text-2xl font-bold tabular-nums leading-tight", warn ? "text-red-600" : toneClass)}>
            {value}
          </p>
          {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
        </div>
      </div>
    </div>
  );
  if (!onClick) return inner;
  return (
    <button type="button" onClick={onClick} className="h-full w-full text-left">
      {inner}
    </button>
  );
}

function ChartCard({
  title,
  hint,
  legend,
  details,
  children,
}: {
  title: string;
  hint?: string;
  legend?: React.ReactNode;
  details?: React.ReactNode;
  children: (expanded: boolean) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Card compact className="cursor-zoom-in transition hover:border-brand/40 hover:shadow-md">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mb-2 flex w-full items-start justify-between gap-2 text-left"
        >
          <p className="text-sm font-semibold">{title}</p>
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

function VehiclePanel({
  row,
  detail,
  onClose,
}: {
  row: FleetSummaryVehicleRow;
  detail: FleetVehicleDetail | null;
  onClose: () => void;
}) {
  const [monthOpen, setMonthOpen] = useState(false);
  const exp = row.expense;
  const totalExp = exp.fuel + exp.platon + exp.avtodor + exp.repair + exp.tires + exp.other || 1;
  const bars: Array<{ label: string; value: number; color: string }> = [
    { label: "ГСМ", value: exp.fuel, color: "#8b1e1e" },
    { label: "Платон", value: exp.platon, color: "#2563eb" },
    { label: "Автодор", value: exp.avtodor, color: "#7c3aed" },
    { label: "Ремонт / ТО", value: exp.repair, color: "#f59e0b" },
    { label: "Шины", value: exp.tires, color: "#0f766e" },
    { label: "Прочее", value: exp.other, color: "#64748b" },
  ];
  return (
    <div className="rounded-2xl border border-brand/30 bg-surface p-4 shadow-sm">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{row.label}</p>
          <p className="text-xs text-muted-foreground">{maskPlateRu(row.plate)} · {row.driverName || "без водителя"}</p>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg p-1 text-muted-foreground hover:bg-surface-hover">
          <X size={16} />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <Mini label="Пробег" value={fmtKm(row.km)} />
        <Mini label="Рейсы" value={String(row.trips)} />
        <Mini label="Маржа" value={compactMoney(row.margin)} />
        <Mini label="Расход" value={row.fuelPer100 == null ? "—" : `${row.fuelPer100} л/100`} />
      </div>
      <p className="mt-3 text-xs font-semibold text-muted-foreground">Структура расходов</p>
      <div className="mt-1 flex h-3 overflow-hidden rounded-full">
        {bars.map((b) => (
          <div key={b.label} style={{ width: `${(b.value / totalExp) * 100}%`, background: b.color }} title={`${b.label}: ${formatCurrency(b.value)}`} />
        ))}
      </div>
      <ul className="mt-2 space-y-0.5 text-[11px] text-muted-foreground">
        {bars.map((b) => (
          <li key={b.label} className="flex justify-between">
            <span className="inline-flex items-center gap-1">
              <i className="h-2 w-2 rounded-full" style={{ background: b.color }} />
              {b.label}
            </span>
            <span>{formatCurrency(b.value)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
        <Mini label="Выручка / км" value={row.perKmRevenue == null ? "—" : `${row.perKmRevenue} ₽`} />
        <Mini label="Расходы / км" value={row.perKmExpenses == null ? "—" : `${row.perKmExpenses} ₽`} />
        <Mini label="Движение" value={fmtNum(row.hoursMoving, " ч")} />
        <Mini label="Стоянка с двигателем" value={fmtNum(row.hoursIdleOn, " ч")} />
        <Mini label="Стоянка" value={fmtNum(row.hoursParked, " ч")} />
        <Mini label="Коммерческий простой" value={fmtNum(row.idle.commercial, " ч")} />
        <Mini
          label="Последний осмотр"
          value={
            row.lastInspectionAt
              ? new Date(row.lastInspectionAt).toLocaleDateString("ru-RU")
              : "нет"
          }
        />
        <Mini label="Пропущено осмотров" value={String(row.missedInspections)} />
      </div>
          {detail?.monthly?.length ? (
        <div className="mt-3">
          <button type="button" onClick={() => setMonthOpen(true)} className="mb-1 flex w-full items-center justify-between text-left">
            <p className="text-xs font-semibold text-muted-foreground">Прибыльность по месяцам</p>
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
            <SparseSeriesGuard
              points={detail.monthly.length}
              single={
                <SinglePointCard
                  items={[
                    { label: "Выручка", value: formatCurrency(detail.monthly[0].revenue) },
                    { label: "Маржа", value: formatCurrency(detail.monthly[0].margin) },
                  ]}
                />
              }
            >
            <ResponsiveContainer width="100%" height="100%">
              {detail.monthly.length <= 6 ? (
                <BarChart data={detail.monthly} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                  <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                  <Bar dataKey="margin" name="Маржа" fill={C.margin} maxBarSize={18} radius={[3, 3, 0, 0]} />
                </BarChart>
              ) : (
              <LineChart data={detail.monthly} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                <Line type="monotone" dataKey="revenue" name="Выручка" stroke={C.revenue} strokeWidth={1.5} dot={{ r: 2 }} />
                <Line type="monotone" dataKey="expenses" name="Расходы" stroke={C.expenses} strokeWidth={1.5} dot={{ r: 2 }} />
                <Line type="monotone" dataKey="margin" name="Маржа" stroke={C.margin} strokeWidth={1.5} dot={{ r: 2 }} />
              </LineChart>
              )}
            </ResponsiveContainer>
            </SparseSeriesGuard>
          </div>
          <DialogModal open={monthOpen} onClose={() => setMonthOpen(false)} title={`Прибыльность: ${row.label}`} width={920} className="max-h-[min(94vh,960px)]">
            <p className="mb-3 text-sm text-muted-foreground">Выручка, расходы и маржа рейсов этого ТС по месяцам.</p>
            <div className="h-[380px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={detail.monthly} margin={{ top: 12, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} width={56} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}к`} />
                  <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                  <Line type="monotone" dataKey="revenue" name="Выручка" stroke={C.revenue} strokeWidth={2.5} dot={{ r: 4 }} />
                  <Line type="monotone" dataKey="expenses" name="Расходы" stroke={C.expenses} strokeWidth={2.5} dot={{ r: 4 }} />
                  <Line type="monotone" dataKey="margin" name="Маржа" stroke={C.margin} strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <Legend items={[{ label: "Выручка", color: C.revenue }, { label: "Расходы", color: C.expenses }, { label: "Маржа", color: C.margin }]} />
            <div className="mt-4 overflow-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Месяц</th>
                    <th className="px-3 py-2 text-right font-medium">Выручка</th>
                    <th className="px-3 py-2 text-right font-medium">Расходы</th>
                    <th className="px-3 py-2 text-right font-medium">Маржа</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.monthly.map((m) => (
                    <tr key={m.month} className="border-b border-border/50">
                      <td className="px-3 py-1.5">{m.month}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{formatCurrency(m.revenue)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{formatCurrency(m.expenses)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{formatCurrency(m.margin)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DialogModal>
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <Link href={`/carrier/fleet?tab=fleet&vehicleId=${row.id}`} className="font-medium text-brand hover:underline">
          Открыть карточку ТС
        </Link>
        <Link href={`/carrier/fleet/fuel?vehicleId=${row.id}`} className="text-brand hover:underline">Топливо</Link>
        <Link href={`/carrier/fleet/maintenance?vehicleId=${row.id}`} className="text-brand hover:underline">Проблемы</Link>
        <Link href={`/carrier/fleet/tires?vehicleId=${row.id}`} className="text-brand hover:underline">Шины</Link>
        <Link href={`/carrier/fleet/service-reminders?vehicleId=${row.id}`} className="text-brand hover:underline">ТО</Link>
      </div>
      {detail?.trips?.length ? (
        <ul className="mt-3 space-y-1 border-t border-border pt-2 text-[11px]">
          {detail.trips.slice(0, 5).map((t) => (
            <li key={t.id}>
              <Link href={`/carrier/trips/${t.id}`} className="hover:text-brand">
                {t.route} · {TRIP_STATUS_LABELS[t.status] || t.status} · {compactMoney(t.revenue)}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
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
