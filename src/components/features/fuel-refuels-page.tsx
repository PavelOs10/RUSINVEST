"use client";

import { useCallback, useEffect, useMemo, useRef, useState, Fragment } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Download,
  Droplets,
  Fuel,
  Gauge,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Wallet,
  ParkingCircle,
  Radio,
  FileSpreadsheet,
  CreditCard,
  Cpu,
  Satellite,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, LoadingSpinner, Select, Textarea } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { FileDropzone, type DropFile } from "@/components/ui/file-dropzone";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { Pagination } from "@/components/ui/pagination";
import { FuelLevelChart } from "@/components/features/fuel-level-chart";
import { ConnectedIntegrationsBanner } from "@/components/features/connected-integrations-banner";
import { DeletionBanner } from "@/components/features/trash-page";
import { cn, formatCurrency, formatDateTime } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import {
  AMOUNT_MISMATCH_RUB,
  FUEL_FILE_KINDS,
  FUEL_SOURCES,
  FUEL_STATUSES,
  FUEL_TYPE_FILTERS,
  STALE_TELEMATICS_HOURS,
  expectedAmountRub,
  fuelFlagHints,
  fuelKindLabel,
  fuelLevelSourceLabel,
  fuelOperationStatusLabel,
  fuelSourceLabel,
} from "@/lib/fuel-control-options";

type VehicleOpt = {
  id: string;
  truckNumber: string;
  displayName: string | null;
  odometerKm?: number | null;
  odometerSource?: string | null;
  odometerUpdatedAt?: string | null;
  gpsEnabled?: boolean;
  driverId?: string | null;
};
type DriverOpt = { id: string; fullName: string };
type TripOpt = { id: string; label: string; assignedVehicleId: string | null; assignedDriverId: string | null };

type Operation = {
  id: string;
  vehicleId: string;
  driverId: string | null;
  tripId: string | null;
  kind: string;
  source: string;
  status: string;
  fuelType: string;
  stationName: string | null;
  providerName: string | null;
  transactionId: string | null;
  volumeLiters: number;
  pricePerLiter: number | null;
  totalAmount: number | null;
  expectedAmount?: number | null;
  odometerKm: number | null;
  odometerSource: string | null;
  odometerAt: string | null;
  ignoreOdometer: boolean;
  mileageDeltaKm: number | null;
  consumptionLPer100km: number | null;
  fuelLevelBefore: number | null;
  fuelLevelAfter: number | null;
  fuelLevelSource: string | null;
  dutDeltaLiters: number | null;
  discrepancyLiters: number | null;
  geoLat: number | null;
  geoLng: number | null;
  geoAddress: string | null;
  ignitionOn: boolean | null;
  parkingDurationMin: number | null;
  comment: string | null;
  flags: Record<string, unknown>;
  markedForDeletion: boolean;
  financedFromTrip: boolean;
  problemId: string | null;
  refueledAt: string;
  vehicle: { id: string; truckNumber: string; displayName: string | null };
  driver: { id: string; fullName: string } | null;
  trip: { id: string; startCity: string; endCity: string; orderNumber: string | null } | null;
  files: Array<{ id: string; fileName: string; kind: string }>;
  audits: Array<{ id: string; actorName: string; field: string; oldValue: string | null; newValue: string | null; createdAt: string }>;
  problem: { id: string; number: string; title: string; status: string } | null;
};

type AlertItem = {
  id: string;
  kind: string;
  kindLabel: string;
  status: string;
  title: string;
  detail: string | null;
  volumeLiters: number | null;
  occurredAt: string;
  vehicle: { id: string; truckNumber: string; displayName: string | null };
  operationId: string | null;
};

type ChannelState = { connected: number; online: number; lastAt: string | null; staleHours: number | null };

type Integrations = {
  glonass: ChannelState;
  dut: ChannelState;
  can: ChannelState;
  card?: ChannelState;
  lastSync?: { glonass?: string | null; fuel_card?: string | null };
  sources: Record<string, number>;
  gpsVehicles: number;
  catalog?: { glonass?: boolean; fuel_card?: boolean; platon?: boolean; avtodor?: boolean };
};

type PeriodCompare = {
  consumption: number | null;
  consumptionLabel: string;
  peerConsumption: number | null;
  peerLabel: string;
  cost: number;
  prevCost: number;
  costDelta: number;
  costDeltaPct: number | null;
  liters: number;
  prevLiters: number;
  litersDelta: number;
  litersDeltaPct: number | null;
  deviationLiters: number;
  sparkCost: number[];
  sparkLiters: number[];
};

type VehicleContext = {
  vehicle: {
    id: string;
    truckNumber: string;
    displayName: string | null;
    odometerKm: number | null;
    odometerSource: string | null;
    odometerUpdatedAt: string | null;
    gpsEnabled: boolean;
  };
  periodKm: number | null;
  periodKmHint?: string | null;
  liters: number;
  cost: number;
  avgConsumption: number | null;
  norm: number | null;
  deviation: number | null;
  costPerKm: number | null;
  refuelCount: number;
  suspiciousCount: number;
  tanksLabel: string | null;
  levelLiters: number | null;
  levelSource: string | null;
  calculatedLevel: number | null;
  lastDutAt: string | null;
  lastGlonassAt?: string | null;
  lastCanAt?: string | null;
  lastCardAt?: string | null;
  lastOdometerKm?: number | null;
  staleDutHours: number | null;
  idleMinutes: number;
  idleLiters: number;
  overdueMaintenance: Array<{ taskName: string; overdueKm: number }>;
  chart: Array<{ t: string; level: number; source: string }>;
  chartEvents: Array<{ id: string; t: string; kind: string; volume: number; level: number | null; status: string; source?: string }>;
};

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function defaultFrom() {
  const d = new Date();
  d.setDate(d.getDate() - 14);
  return isoDate(d);
}

const emptyForm = {
  vehicleId: "",
  driverId: "",
  tripId: "",
  stationName: "",
  providerName: "",
  fuelType: "ДТ",
  volumeLiters: "",
  pricePerLiter: "",
  totalAmount: "",
  odometerKm: "",
  ignoreOdometer: false,
  fuelLevelBefore: "",
  fuelLevelAfter: "",
  comment: "",
  refueledAt: "",
};

const REQUIRED_FIELDS = ["vehicleId", "volumeLiters", "refueledAt", "fuelType"] as const;

function statusDot(status: string) {
  if (status === "confirmed") return "bg-emerald-500";
  if (status === "needs_review") return "bg-amber-500";
  if (status === "deviation" || status === "error") return "bg-red-500";
  if (status === "cancelled") return "bg-slate-400";
  return "bg-slate-400";
}

function isFlagged(op: { status: string; flags?: Record<string, unknown> | null }) {
  return (
    op.status === "needs_review" ||
    op.status === "error" ||
    op.status === "deviation" ||
    op.flags?.amount_mismatch === true
  );
}

function expectedTotal(op: { volumeLiters: number; pricePerLiter: number | null; expectedAmount?: number | null }) {
  if (op.expectedAmount != null) return op.expectedAmount;
  return expectedAmountRub(op.volumeLiters, op.pricePerLiter);
}

function yandexMapsUrl(lat: number, lng: number) {
  return `https://yandex.ru/maps/?pt=${lng},${lat}&z=16`;
}

function yandexStaticMapUrl(lat: number, lng: number, size = "450,220") {
  return `https://static-maps.yandex.ru/1.x/?l=map&ll=${lng},${lat}&pt=${lng},${lat},pm2rdm&z=16&size=${size}`;
}

function AzsMap({
  lat,
  lng,
  stationName,
  address,
  compact,
}: {
  lat?: number | null;
  lng?: number | null;
  stationName?: string | null;
  address?: string | null;
  compact?: boolean;
}) {
  if (lat != null && lng != null) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">АЗС на карте</p>
        <a
          href={yandexMapsUrl(lat, lng)}
          target="_blank"
          rel="noreferrer"
          className="block overflow-hidden rounded-xl border border-border"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={yandexStaticMapUrl(lat, lng, compact ? "450,160" : "450,220")}
            alt={stationName || address || "АЗС"}
            className={cn("w-full object-cover", compact ? "h-36" : "h-44")}
          />
        </a>
        <a
          href={yandexMapsUrl(lat, lng)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-sm text-brand hover:underline"
        >
          <MapPin size={14} />
          {stationName || address || "Открыть в Яндекс Картах"}
        </a>
      </div>
    );
  }
  if (stationName || address) {
    return (
      <a
        href={`https://yandex.ru/maps/?text=${encodeURIComponent(stationName || address || "")}`}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 text-sm text-brand hover:underline"
      >
        <MapPin size={14} /> Найти АЗС в Яндекс Картах
      </a>
    );
  }
  return null;
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (!values.length || values.every((n) => n === 0)) {
    return <p className="text-[11px] text-muted-foreground">нет ряда за период</p>;
  }
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(1, max - min);
  const w = 120;
  const h = 36;
  const pts = values
    .map((n, i) => {
      const x = values.length === 1 ? w / 2 : (i / (values.length - 1)) * w;
      const y = h - ((n - min) / span) * (h - 4) - 2;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible">
      <polyline fill="none" stroke={color} strokeWidth="1.8" points={pts} />
    </svg>
  );
}

function DeviationDonut({ deviation, total }: { deviation: number; total: number }) {
  if (!(deviation > 0) && !(total > 0)) {
    return <p className="text-sm text-muted-foreground">нет данных</p>;
  }
  const pct = total > 0 ? Math.min(100, (deviation / total) * 100) : deviation > 0 ? 100 : 0;
  return (
    <div className="flex items-center gap-3">
      <div className="relative h-20 w-20 shrink-0">
        <div
          className="h-20 w-20 rounded-full"
          style={{ background: `conic-gradient(#b91c1c 0 ${pct}%, #e5e7eb ${pct}% 100%)` }}
        />
        <div className="absolute inset-3 rounded-full bg-surface" />
      </div>
      <div>
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Отклонение</p>
        <p className="text-lg font-semibold tabular-nums text-red-700">{deviation.toLocaleString("ru-RU")} л</p>
      </div>
    </div>
  );
}

function deltaText(delta: number, pct: number | null, unit: string, invertGood?: boolean) {
  const good = invertGood ? delta < 0 : delta > 0;
  const sign = delta > 0 ? "+" : "";
  return (
    <p className={cn("text-[11px]", delta === 0 ? "text-muted-foreground" : good ? "text-emerald-700" : "text-red-600")}>
      {sign}
      {delta.toLocaleString("ru-RU")} {unit}
      {pct != null ? ` (${sign}${pct}%)` : ""} к прошлому периоду
    </p>
  );
}

function FleetComparePanel({ data, loading }: { data: PeriodCompare | null; loading?: boolean }) {
  if (loading && !data) {
    return (
      <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-xl bg-surface-hover" />
        ))}
      </div>
    );
  }
  if (!data) {
    return <p className="px-4 py-6 text-sm text-muted-foreground">Нет данных для сравнения за период</p>;
  }
  const consMax = Math.max(data.consumption || 0, data.peerConsumption || 0, 1);
  return (
    <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-xl border border-border p-3">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Расход топлива (л / 100 км)</p>
        {data.consumption == null && data.peerConsumption == null ? (
          <p className="mt-3 text-sm text-muted-foreground">нет данных</p>
        ) : (
          <div className="mt-3 space-y-2">
            {data.consumption != null && (
              <CompareBar label={data.consumptionLabel} value={data.consumption} max={consMax} suffix="л/100" warn={data.peerConsumption != null && data.consumption > data.peerConsumption} />
            )}
            {data.peerConsumption != null && (
              <CompareBar label={data.peerLabel} value={data.peerConsumption} max={consMax} suffix="л/100" />
            )}
          </div>
        )}
      </div>
      <div className="rounded-xl border border-border p-3">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Расходы на ГСМ за период</p>
        <p className="mt-1 text-lg font-semibold tabular-nums">{formatCurrency(data.cost)}</p>
        <Sparkline values={data.sparkCost} color="#2563eb" />
        {deltaText(data.costDelta, data.costDeltaPct, "₽", true)}
      </div>
      <div className="rounded-xl border border-border p-3">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Заправлено за период</p>
        <p className="mt-1 text-lg font-semibold tabular-nums">
          {data.liters.toLocaleString("ru-RU")} <span className="text-xs font-normal text-muted-foreground">л</span>
        </p>
        <Sparkline values={data.sparkLiters} color="#16a34a" />
        {deltaText(data.litersDelta, data.litersDeltaPct, "л")}
      </div>
      <div className="rounded-xl border border-border p-3">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Топливо с отклонением по ТС</p>
        <div className="mt-2">
          <DeviationDonut deviation={data.deviationLiters} total={data.liters} />
        </div>
      </div>
    </div>
  );
}

function CompareBar({ label, value, max, suffix, warn }: { label: string; value: number; max: number; suffix: string; warn?: boolean }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className={cn("font-semibold tabular-nums", warn && "text-red-600")}>
          {value.toLocaleString("ru-RU", { maximumFractionDigits: 1 })} {suffix}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-hover">
        <div className={cn("h-full rounded-full", warn ? "bg-red-500" : "bg-brand")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function OperationCompare({
  op,
  ctx,
  compareVehicles,
  compareDrivers,
}: {
  op: Operation;
  ctx: VehicleContext | null;
  compareVehicles: Array<{
    id: string;
    truckNumber: string;
    displayName: string | null;
    consumption: number | null;
    liters: number;
    cost: number;
  }>;
  compareDrivers: Array<{ driverId: string; driverName: string; consumption: number | null }>;
}) {
  const vehicleAvg = compareVehicles.find((v) => v.id === op.vehicleId);
  const driverAvg = op.driverId ? compareDrivers.find((d) => d.driverId === op.driverId) : null;
  const opCons = op.consumptionLPer100km;
  const avgCons = ctx?.vehicle.id === op.vehicleId ? ctx.avgConsumption : vehicleAvg?.consumption ?? null;
  const fleetMaxCons = Math.max(opCons || 0, avgCons || 0, ...compareVehicles.map((v) => v.consumption || 0), 1);
  const avgLiters =
    vehicleAvg && vehicleAvg.liters > 0
      ? vehicleAvg.liters / Math.max(1, ctx?.vehicle.id === op.vehicleId ? ctx.refuelCount : 1)
      : ctx?.vehicle.id === op.vehicleId && ctx.refuelCount
        ? ctx.liters / ctx.refuelCount
        : null;
  const litersMax = Math.max(op.volumeLiters, avgLiters || 0, 1);
  const chartEvents = (ctx?.vehicle.id === op.vehicleId ? ctx.chartEvents : []).filter((e) => e.source !== "manual");
  const showChart = ctx?.vehicle.id === op.vehicleId && ctx.chart.length > 0;
  if (opCons == null && avgCons == null && !showChart && !driverAvg) return null;
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="space-y-3 rounded-xl border border-border bg-surface p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Сравнение в цифрах</p>
        {opCons != null && (
          <CompareBar
            label="Расход этой операции"
            value={opCons}
            max={fleetMaxCons}
            suffix="л/100"
            warn={avgCons != null && opCons > avgCons}
          />
        )}
        {avgCons != null && (
          <CompareBar label="Среднее по ТС за период" value={avgCons} max={fleetMaxCons} suffix="л/100" />
        )}
        {avgLiters != null && (
          <CompareBar
            label="Объём vs средняя заправка ТС"
            value={op.volumeLiters}
            max={litersMax}
            suffix="л"
            warn={op.volumeLiters > avgLiters * 1.25}
          />
        )}
        {driverAvg?.consumption != null && (
          <CompareBar
            label={`Водитель ${driverAvg.driverName}`}
            value={driverAvg.consumption}
            max={fleetMaxCons}
            suffix="л/100"
          />
        )}
        {ctx?.vehicle.id === op.vehicleId && (
          <p className="text-[11px] text-muted-foreground">
            Затраты ТС за период {formatCurrency(ctx.cost)}
            {ctx.costPerKm != null ? ` · ${ctx.costPerKm} ₽/км` : ""}
          </p>
        )}
      </div>
      {showChart && ctx && (
        <div className="rounded-xl border border-border bg-surface p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Уровень топлива по ТС</p>
          <FuelLevelChart
            points={ctx.chart}
            events={chartEvents}
            height={140}
            lastReading={{
              liters: ctx.levelLiters ?? ctx.calculatedLevel,
              source: ctx.levelSource,
              at: ctx.lastDutAt,
              staleHours: ctx.staleDutHours,
            }}
          />
        </div>
      )}
    </div>
  );
}

function validateFormFields(form: typeof emptyForm): Record<string, string> {
  const fields: Record<string, string> = {};
  if (!form.vehicleId) fields.vehicleId = "Выберите ТС";
  const vol = Number(String(form.volumeLiters).replace(",", "."));
  if (!form.volumeLiters || !Number.isFinite(vol) || vol <= 0) fields.volumeLiters = "Укажите объём";
  if (!form.refueledAt) fields.refueledAt = "Укажите дату и время";
  if (!String(form.fuelType || "").trim()) fields.fuelType = "Выберите тип топлива";
  return fields;
}

function odometerSourceLabel(source?: string | null) {
  if (source === "glonass") return "ГЛОНАСС";
  if (source === "dut") return "ДУТ";
  if (source === "can") return "CAN";
  if (source === "manual") return "вручную";
  return source || "—";
}

function shortDateTime(iso?: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function channelCaption(c?: ChannelState | null) {
  if (!c || !c.connected) return "Не подключено";
  const last = shortDateTime(c.lastAt);
  if (c.online > 0) return last ? `Online · ${last}` : "Online";
  if (c.staleHours != null) return last ? `Нет данных ${c.staleHours} ч · ${last}` : `Нет данных ${c.staleHours} ч`;
  if (last) return `Синхр. ${last}`;
  return "Подключено · нет данных";
}

function channelFromAt(at?: string | null, connected = true): ChannelState {
  if (!at) return { connected: connected ? 1 : 0, online: 0, lastAt: null, staleHours: null };
  const hours = Math.round((Date.now() - new Date(at).getTime()) / 3600_000);
  const stale = hours >= STALE_TELEMATICS_HOURS;
  return { connected: 1, online: stale ? 0 : 1, lastAt: at, staleHours: stale ? hours : null };
}

function channelTone(c?: ChannelState | null) {
  if (!c || !c.connected) return "border-border text-muted-foreground";
  if (c.online > 0) return "border-emerald-300 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  return "border-amber-300 bg-amber-500/10 text-amber-800 dark:text-amber-300";
}

function levelCaption(liters: number | null, source: string | null, calculated?: number | null, at?: string | null) {
  const stamp = shortDateTime(at);
  if (liters != null && source && source !== "calculated") {
    return [`${Math.round(liters)} л`, fuelLevelSourceLabel(source), stamp].filter(Boolean).join(" · ");
  }
  if (calculated != null) return `~${Math.round(calculated)} л · расчётный`;
  if (liters != null) return `~${Math.round(liters)} л · расчётный`;
  return "Уровень неизвестен";
}

export function FuelRefuelsPage() {
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [ops, setOps] = useState<Operation[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [contextVehicleId, setContextVehicleId] = useState("");
  const [kpi, setKpi] = useState({ liters: 0, cost: 0, avgPrice: null as number | null, avgConsumption: null as number | null, costPerKm: null as number | null, reviewCount: 0 });
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [ctx, setCtx] = useState<VehicleContext | null>(null);
  const [compareVehicles, setCompareVehicles] = useState<Array<{ id: string; truckNumber: string; displayName: string | null; consumption: number | null; norm: number | null; deviation: number | null; costPerKm: number | null; cost: number; liters: number }>>([]);
  const [compareDrivers, setCompareDrivers] = useState<Array<{ driverId: string; driverName: string; vehicleId: string; plate: string; consumption: number | null; liters: number }>>([]);
  const [periodCompare, setPeriodCompare] = useState<PeriodCompare | null>(null);
  const [telematicsProblems, setTelematicsProblems] = useState<Array<{ vehicleId: string; vehicle: { truckNumber: string; displayName: string | null }; hours: number | null }>>([]);
  const [integrations, setIntegrations] = useState<Integrations | null>(null);
  const [markedCount, setMarkedCount] = useState(0);
  const [vehicles, setVehicles] = useState<VehicleOpt[]>([]);
  const [drivers, setDrivers] = useState<DriverOpt[]>([]);
  const [trips, setTrips] = useState<TripOpt[]>([]);
  const [stations, setStations] = useState<string[]>([]);

  const [from, setFrom] = useState(searchParams.get("from") || defaultFrom());
  const [to, setTo] = useState(searchParams.get("to") || isoDate(new Date()));
  const [vehicleId, setVehicleId] = useState(searchParams.get("vehicleId") || "");
  const [driverId, setDriverId] = useState(searchParams.get("driverId") || "");
  const [station, setStation] = useState("");
  const [fuelType, setFuelType] = useState("");
  const [tripId, setTripId] = useState("");
  const [source, setSource] = useState("");
  const [status, setStatus] = useState("");
  const [deviation, setDeviation] = useState(searchParams.get("deviation") || "");
  const [attention, setAttention] = useState(searchParams.get("attention") === "1");
  const [markedFilter, setMarkedFilter] = useState(searchParams.get("marked") === "1");
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [newStation, setNewStation] = useState("");
  const [files, setFiles] = useState<DropFile[]>([]);
  const [fileKind, setFileKind] = useState("receipt");
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<Operation | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importPreview, setImportPreview] = useState<{
    headers: string[];
    mapping: Record<string, number | null>;
    rows: Array<{ row: number; plate: string; liters: number | null; error: string | null; duplicate: boolean; vehicleLabel: string | null }>;
    total: number;
    valid: number;
    duplicates: number;
    file: File;
  } | null>(null);
  const [importing, setImporting] = useState(false);
  const [pageView, setPageView] = useState<"ops" | "analytics">("ops");
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const loadSeq = useRef(0);

  const periodInvalid = Boolean(from && to && from > to);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 280);
    return () => clearTimeout(t);
  }, [q]);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (vehicleId) p.set("vehicleId", vehicleId);
    if (driverId) p.set("driverId", driverId);
    if (station) p.set("station", station);
    if (fuelType) p.set("fuelType", fuelType);
    if (tripId) p.set("tripId", tripId);
    if (source) p.set("source", source);
    if (status) p.set("status", status);
    if (deviation) p.set("deviation", deviation);
    if (attention) p.set("attention", "1");
    if (markedFilter) p.set("marked", "1");
    if (qDebounced) p.set("q", qDebounced);
    if (contextVehicleId && !vehicleId) p.set("contextVehicleId", contextVehicleId);
    p.set("page", String(page));
    p.set("pageSize", String(pageSize));
    return p;
  }, [from, to, vehicleId, driverId, station, fuelType, tripId, source, status, deviation, attention, markedFilter, qDebounced, contextVehicleId, page, pageSize]);

  const load = useCallback(async () => {
    const f = query.get("from");
    const t = query.get("to");
    if (f && t && f > t) {
      setLoading(false);
      return;
    }
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const res = await fetch(`/api/fuel-refuels?${query}`);
      const json = await res.json();
      if (seq !== loadSeq.current) return;
      if (!res.ok) return;
      setOps(json.operations || json.refuels || []);
      setTotal(json.total || 0);
      if (json.kpi) setKpi(json.kpi);
      setAlerts(json.alerts || []);
      setCtx(json.vehicleContext || null);
      setCompareVehicles(json.compareVehicles || []);
      setCompareDrivers(json.compareDrivers || []);
      setPeriodCompare(json.periodCompare || null);
      setTelematicsProblems(json.telematicsProblems || []);
      if (json.integrations) setIntegrations(json.integrations);
      if (typeof json.markedCount === "number") setMarkedCount(json.markedCount);
      if (json.dictionaries) {
        setVehicles(json.dictionaries.vehicles || []);
        setDrivers(json.dictionaries.drivers || []);
        setTrips(json.dictionaries.trips || []);
        setStations(json.dictionaries.stations || []);
      }
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [from, to, vehicleId, driverId, station, fuelType, tripId, source, status, deviation, attention, markedFilter, qDebounced, pageSize]);

  const selectedVehicle = vehicles.find((v) => v.id === form.vehicleId);
  const litersN = Number(form.volumeLiters);
  const priceN = Number(form.pricePerLiter);
  const amountN = Number(form.totalAmount);
  const autoAmount = Number.isFinite(litersN) && Number.isFinite(priceN) && litersN > 0 && priceN > 0 ? Math.round(litersN * priceN * 100) / 100 : null;
  const autoPrice = Number.isFinite(litersN) && Number.isFinite(amountN) && litersN > 0 && amountN > 0 && !form.pricePerLiter ? Math.round((amountN / litersN) * 100) / 100 : null;
  const formAmountMismatch =
    Number.isFinite(litersN) &&
    Number.isFinite(priceN) &&
    Number.isFinite(amountN) &&
    litersN > 0 &&
    priceN > 0 &&
    amountN > 0 &&
    Math.abs(litersN * priceN - amountN) > AMOUNT_MISMATCH_RUB;

  function resetFilters() {
    setFrom(defaultFrom());
    setTo(isoDate(new Date()));
    setVehicleId("");
    setDriverId("");
    setStation("");
    setFuelType("");
    setTripId("");
    setSource("");
    setStatus("");
    setDeviation("");
    setAttention(false);
    setMarkedFilter(false);
    setQ("");
    setContextVehicleId("");
    setPage(1);
  }

  function patchField<K extends keyof typeof emptyForm>(key: K, value: (typeof emptyForm)[K]) {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "volumeLiters" || key === "pricePerLiter") {
        const liters = Number(String(next.volumeLiters).replace(",", "."));
        const price = Number(String(next.pricePerLiter).replace(",", "."));
        if (Number.isFinite(liters) && Number.isFinite(price) && liters > 0 && price > 0) {
          next.totalAmount = String(Math.round(liters * price * 100) / 100);
        }
      }
      return next;
    });
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  async function submitForm() {
    const fields = validateFormFields(form);
    if (Object.keys(fields).length) {
      setFieldErrors(fields);
      setFormError("Заполните обязательные поля");
      return;
    }
    if (formAmountMismatch) {
      setFormError(
        `${litersN} л × ${priceN} ₽ = ${formatCurrency(autoAmount ?? 0)}, в форме указано ${formatCurrency(amountN)}. Исправьте сумму или цену — противоречивые данные не сохраняются.`
      );
      return;
    }
    setSaving(true);
    setFormError("");
    setFieldErrors({});
    try {
      const payload = {
        ...form,
        stationName: form.stationName || newStation || null,
        driverId: form.driverId || null,
        tripId: form.tripId || null,
        totalAmount: form.totalAmount || (autoAmount != null ? String(autoAmount) : ""),
        pricePerLiter: form.pricePerLiter || (autoPrice != null ? String(autoPrice) : ""),
        source: "manual",
      };
      const res = await fetch("/api/fuel-refuels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError((json as { error?: string }).error || "Не удалось сохранить");
        const apiFields = (json as { fields?: Record<string, string> }).fields;
        if (apiFields && typeof apiFields === "object") setFieldErrors(apiFields);
        return;
      }
      const opId = json.operation?.id;
      if (opId && files.length) {
        for (const f of files) {
          if (!f.file) continue;
          const fd = new FormData();
          fd.set("file", f.file);
          fd.set("kind", fileKind);
          await fetch(`/api/fuel-refuels/${opId}/files`, { method: "POST", body: fd });
        }
      }
      setModalOpen(false);
      setForm(emptyForm);
      setNewStation("");
      setFiles([]);
      setFieldErrors({});
      load();
    } finally {
      setSaving(false);
    }
  }

  async function openDetail(id: string) {
    const res = await fetch(`/api/fuel-refuels/${id}`);
    const json = await res.json();
    if (res.ok) setDetail(json.operation);
  }

  async function patchStatus(id: string, next: string) {
    await fetch(`/api/fuel-refuels/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    load();
    if (detail?.id === id) openDetail(id);
  }

  async function setMarkedForDeletion(id: string, marked: boolean) {
    await fetch(`/api/fuel-refuels/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markedForDeletion: marked }),
    });
    load();
    if (detail?.id === id) openDetail(id);
  }

  async function fixAmount(op: Operation) {
    const next = expectedTotal(op);
    if (next == null) return;
    await fetch(`/api/fuel-refuels/${op.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ totalAmount: next }),
    });
    load();
    if (detail?.id === op.id) openDetail(op.id);
  }

  async function deleteOperation(id: string) {
    await fetch(`/api/fuel-refuels/${id}`, { method: "DELETE" });
    if (detail?.id === id) setDetail(null);
    if (selectedId === id) setSelectedId(null);
    load();
  }

  async function createProblem(id: string) {
    const res = await fetch(`/api/fuel-refuels/${id}/problem`, { method: "POST" });
    const json = await res.json();
    if (res.ok && json.problem?.id) {
      window.location.href = `/carrier/fleet/maintenance?id=${json.problem.id}`;
    }
  }

  async function handleImportFile(file: File) {
    const fd = new FormData();
    fd.set("file", file);
    const res = await fetch("/api/fuel-refuels/import", { method: "POST", body: fd });
    const json = await res.json();
    if (!res.ok) {
      alert(json.error || "Не удалось прочитать файл");
      return;
    }
    setImportPreview({ ...json, file });
    setImportOpen(true);
  }

  async function confirmImport() {
    if (!importPreview) return;
    setImporting(true);
    try {
      const fd = new FormData();
      fd.set("file", importPreview.file);
      fd.set("mapping", JSON.stringify(importPreview.mapping));
      fd.set("confirm", "1");
      const res = await fetch("/api/fuel-refuels/import", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        alert(json.error || "Импорт не выполнен");
        return;
      }
      setImportOpen(false);
      setImportPreview(null);
      load();
    } finally {
      setImporting(false);
    }
  }

  const pages = Math.max(1, Math.ceil(total / pageSize) || 1);
  const fromIdx = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const toIdx = Math.min(total, page * pageSize);
  const highlightVehicleId = vehicleId || contextVehicleId;
  const odometerHint = selectedVehicle?.odometerKm != null
    ? `${selectedVehicle.odometerKm} км · ${selectedVehicle.odometerSource === "glonass" ? "ГЛОНАСС" : selectedVehicle.odometerSource === "manual" ? "вручную" : selectedVehicle.odometerSource || "—"}`
    : null;
  const liveChannels = {
    glonass: ctx
      ? channelFromAt(ctx.lastGlonassAt, ctx.vehicle.gpsEnabled || !!ctx.lastGlonassAt)
      : integrations?.glonass,
    dut: ctx ? channelFromAt(ctx.lastDutAt, ctx.lastDutAt != null || ctx.levelLiters != null) : integrations?.dut,
    can: ctx ? channelFromAt(ctx.lastCanAt, !!ctx.lastCanAt) : integrations?.can,
    card: ctx
      ? channelFromAt(ctx.lastCardAt, !!ctx.lastCardAt || !!integrations?.catalog?.fuel_card)
      : integrations?.card,
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Контроль топлива</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Автоматизированный контроль ГСМ на основе телематики и топливных операций.
          </p>
          <ConnectedIntegrationsBanner providers={["glonass", "wialon", "fuel_card"]} className="mt-2" />
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex">
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportFile(f);
                e.target.value = "";
              }}
            />
            <Button type="button" variant="secondary" onClick={(e) => (e.currentTarget.previousElementSibling as HTMLInputElement)?.click()}>
              <Upload size={16} /> Импорт XLS/CSV
            </Button>
          </label>
          <Button type="button" variant="secondary" onClick={() => {
            const p = new URLSearchParams(query);
            p.delete("page");
            p.delete("pageSize");
            p.delete("contextVehicleId");
            window.location.href = `/api/fuel-refuels/export?${p}&format=xlsx`;
          }}>
            <Download size={16} /> Экспорт
          </Button>
          <Button
            onClick={() => {
              setForm({
                ...emptyForm,
                refueledAt: new Date().toISOString().slice(0, 16),
                vehicleId,
                driverId,
              });
              setFormError("");
              setFieldErrors({});
              setModalOpen(true);
            }}
          >
            <Plus size={16} /> Добавить заправку
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi icon={<Fuel className="h-4 w-4" />} label="Заправлено" value={`${kpi.liters.toLocaleString("ru-RU")} л`} />
        <Kpi icon={<Wallet className="h-4 w-4" />} label="Расходы на ГСМ" value={formatCurrency(kpi.cost)} />
        <Kpi icon={<Droplets className="h-4 w-4" />} label="Средняя цена" value={kpi.avgPrice != null ? `${kpi.avgPrice.toLocaleString("ru-RU")} ₽/л` : "—"} />
        <Kpi icon={<Gauge className="h-4 w-4" />} label="Средний расход" value={kpi.avgConsumption != null ? `${kpi.avgConsumption} л/100 км` : "—"} />
        <Kpi icon={<ParkingCircle className="h-4 w-4" />} label="₽ / км" value={kpi.costPerKm != null ? `${kpi.costPerKm} ₽/км` : "—"} />
        <Kpi icon={<AlertTriangle className="h-4 w-4" />} label="Требуют проверки" value={String(kpi.reviewCount)} warn={kpi.reviewCount > 0} active={attention} onClick={() => {
          setAttention((v) => !v);
          setStatus("");
          setDeviation("");
          setMarkedFilter(false);
          setPage(1);
        }} />
      </div>

      <Card className="space-y-3">
        <Input
          icon={<Search size={16} />}
          placeholder="Поиск по госномеру, водителю, рейсу, операции"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
          <DateInput
            label="Период с"
            value={from}
            onChange={(e) => {
              const v = e.target.value;
              setFrom(v);
              if (to && v > to) setTo(v);
            }}
            error={periodInvalid ? "Дата «с» не может быть позже «по»" : undefined}
          />
          <DateInput
            label="по"
            value={to}
            onChange={(e) => {
              const v = e.target.value;
              setTo(v);
              if (from && v < from) setFrom(v);
            }}
            error={periodInvalid ? "Дата «по» не может быть раньше «с»" : undefined}
          />
          <Select label="ТС" options={[{ value: "", label: "Все ТС" }, ...vehicles.map((v) => ({ value: v.id, label: `${v.displayName ? v.displayName + " · " : ""}${maskPlateRu(v.truckNumber)}` }))]} value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} />
          <Select label="Водитель" options={[{ value: "", label: "Все" }, ...drivers.map((d) => ({ value: d.id, label: d.fullName }))]} value={driverId} onChange={(e) => setDriverId(e.target.value)} />
          <Select label="АЗС / поставщик" options={[{ value: "", label: "Все" }, ...stations.map((s) => ({ value: s, label: s }))]} value={station} onChange={(e) => setStation(e.target.value)} />
          <Select label="Тип топлива" options={[{ value: "", label: "Все" }, ...FUEL_TYPE_FILTERS.map((o) => ({ value: o.value, label: o.label }))]} value={fuelType} onChange={(e) => setFuelType(e.target.value)} />
          <Select label="Рейс" options={[{ value: "", label: "Все" }, ...trips.map((t) => ({ value: t.id, label: t.label }))]} value={tripId} onChange={(e) => setTripId(e.target.value)} />
          <Select label="Источник" options={[{ value: "", label: "Все" }, ...FUEL_SOURCES.map((o) => ({ value: o.value, label: o.label }))]} value={source} onChange={(e) => setSource(e.target.value)} />
          <Select label="Статус" options={[{ value: "", label: "Все" }, ...FUEL_STATUSES.map((o) => ({ value: o.value, label: o.label }))]} value={status} onChange={(e) => setStatus(e.target.value)} />
          <Select
            label="Отклонение"
            options={[
              { value: "", label: "Все" },
              { value: "1", label: "Только с отклонением" },
            ]}
            value={deviation}
            onChange={(e) => setDeviation(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMarkedFilter((v) => !v);
              setAttention(false);
              setPage(1);
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              markedFilter
                ? "border-brand bg-brand/10 text-brand"
                : "border-border text-muted-foreground hover:text-foreground"
            )}
          >
            <Trash2 size={12} />
            Помеченные на удаление
            {markedCount > 0 && <span className="tabular-nums">({markedCount})</span>}
          </button>
          {periodInvalid && (
            <span className="text-xs text-red-600">Исправьте период: дата «с» позже даты «по». Данные не загружаются.</span>
          )}
        </div>
        <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <RotateCcw size={12} /> Сбросить фильтры
        </button>
      </Card>

      {markedFilter && <DeletionBanner />}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
        <Card noPadding>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex rounded-full border border-border bg-surface-hover/50 p-0.5">
                <button
                  type="button"
                  onClick={() => setPageView("ops")}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                    pageView === "ops" ? "bg-brand text-white shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Операции
                </button>
                <button
                  type="button"
                  onClick={() => setPageView("analytics")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                    pageView === "analytics" ? "bg-brand text-white shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <BarChart3 size={12} /> Аналитика
                </button>
              </div>
              {pageView === "ops" ? (
                <h2 className="text-sm font-semibold">Операции по топливу</h2>
              ) : (
                <h2 className="text-sm font-semibold">Сравнение ТС и водителей</h2>
              )}
            </div>
            {pageView === "ops" && (
              <span className="text-xs text-muted-foreground">{total.toLocaleString("ru-RU")} записей</span>
            )}
          </div>
          {pageView === "ops" && (loading && !ops.length ? (
            <div className="p-10"><LoadingSpinner /></div>
          ) : !ops.length ? (
            <EmptyState title="Операций нет" description="За выбранный период заправки не найдены" icon={<Fuel className="h-10 w-10 text-brand/50" />} />
          ) : (
            <>
            <div className="max-h-[min(28rem,calc(100vh-22rem))] overflow-auto">
              <table className="w-full min-w-[1280px] text-sm">
                <thead className="sticky top-0 z-10 bg-surface">
                  <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="px-3 py-2">ТС / госномер</th>
                    <th className="px-3 py-2">Водитель</th>
                    <th className="px-3 py-2">Дата и время</th>
                    <th className="px-3 py-2">АЗС / поставщик</th>
                    <th className="px-3 py-2">Пробег</th>
                    <th className="px-3 py-2">Км с прошлой</th>
                    <th className="px-3 py-2">Литры</th>
                    <th className="px-3 py-2">Цена</th>
                    <th className="px-3 py-2">Сумма</th>
                    <th className="px-3 py-2">Расход</th>
                    <th className="px-3 py-2">Рейс</th>
                    <th className="px-3 py-2">Источник</th>
                    <th className="px-3 py-2">Статус</th>
                  </tr>
                </thead>
                <tbody>
                  {ops.map((r) => {
                    const hints = fuelFlagHints(r.flags);
                    const amountOff = r.flags?.amount_mismatch === true;
                    const drain = r.kind === "drain_suspect" || r.flags?.possible_drain === true;
                    const selected = selectedId === r.id;
                    const statusLabel = fuelOperationStatusLabel(r);
                    const rowDot = drain ? "bg-red-500" : amountOff ? "bg-amber-500" : statusDot(r.status);
                    return (
                      <Fragment key={r.id}>
                    <tr
                      className={cn(
                        "cursor-pointer border-b border-border/60 hover:bg-surface-hover/60",
                        amountOff && "bg-orange-50 dark:bg-amber-500/15",
                        selected && amountOff && "bg-orange-100/90 dark:bg-amber-500/20",
                        selected && !amountOff && "bg-brand/[0.06]",
                        highlightVehicleId === r.vehicleId && !selected && !amountOff && "bg-brand/[0.03]",
                        r.markedForDeletion && "opacity-60"
                      )}
                      onClick={() => {
                        setContextVehicleId(r.vehicleId);
                        setSelectedId((id) => (id === r.id ? null : r.id));
                      }}
                      onDoubleClick={() => void openDetail(r.id)}
                    >
                      <td className="px-3 py-2.5">
                        <div className="font-medium">{r.vehicle.displayName || "ТС"}</div>
                        <div className="text-xs text-muted-foreground">{maskPlateRu(r.vehicle.truckNumber)}</div>
                        {r.markedForDeletion && <div className="text-[10px] text-red-600">На удаление</div>}
                      </td>
                      <td className="px-3 py-2.5">{r.driver?.fullName || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">{formatDateTime(r.refueledAt)}</td>
                      <td className="px-3 py-2.5">
                        <div>{r.providerName || r.stationName || "—"}</div>
                        {r.providerName && r.stationName && r.providerName !== r.stationName && (
                          <div className="text-xs text-muted-foreground">{r.stationName}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">{r.odometerKm != null ? `${Math.round(r.odometerKm).toLocaleString("ru-RU")} км` : "—"}</td>
                      <td className="px-3 py-2.5">{r.mileageDeltaKm != null ? `${Math.round(r.mileageDeltaKm)}` : "—"}</td>
                      <td className="px-3 py-2.5 font-medium">{r.volumeLiters} л</td>
                      <td className="px-3 py-2.5">{r.pricePerLiter != null ? r.pricePerLiter : "—"}</td>
                      <td className={cn("px-3 py-2.5", amountOff && "font-semibold text-red-600")}>
                        {r.totalAmount != null ? formatCurrency(r.totalAmount) : "—"}
                      </td>
                      <td className="px-3 py-2.5">
                        {r.consumptionLPer100km != null ? `${r.consumptionLPer100km}` : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        {r.trip ? r.trip.orderNumber || r.trip.id.slice(0, 8) : "—"}
                        {r.financedFromTrip && <div className="text-[10px] text-brand">Финансирование рейса</div>}
                      </td>
                      <td className="px-3 py-2.5"><Badge status={r.source} label={fuelSourceLabel(r.source)} /></td>
                      <td className="px-3 py-2.5">
                        <span className={cn("inline-flex max-w-[14rem] items-start gap-1.5 text-xs font-medium", drain && "text-red-700", amountOff && "text-amber-800")}>
                          <i className={cn("mt-1 h-1.5 w-1.5 shrink-0 rounded-full", rowDot)} />
                          {statusLabel}
                        </span>
                      </td>
                    </tr>
                    {selected && (
                      <tr className="border-b border-border/60">
                        <td colSpan={13} className="p-0">
                          <div
                            className={cn(
                              "border-l-4 px-4 py-4",
                              amountOff
                                ? "border-amber-500 bg-orange-50/90 dark:bg-amber-500/10"
                                : drain
                                  ? "border-red-500 bg-red-50/80 dark:bg-red-500/10"
                                  : isFlagged(r)
                                    ? "border-amber-500 bg-amber-50/80 dark:bg-amber-500/10"
                                    : "border-brand bg-brand/[0.04]"
                            )}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <h3 className="text-sm font-semibold">Детали операции</h3>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  {r.vehicle.displayName || maskPlateRu(r.vehicle.truckNumber)} · {formatDateTime(r.refueledAt)}
                                </p>
                              </div>
                              <span className={cn(
                                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
                                amountOff || r.status === "needs_review"
                                  ? "border-red-200 bg-red-50 text-red-800"
                                  : drain
                                    ? "border-red-200 bg-red-50 text-red-800"
                                    : "border-border bg-surface"
                              )}>
                                <i className={cn("h-1.5 w-1.5 rounded-full", rowDot)} />
                                {amountOff ? "Требует проверки" : statusLabel}
                              </span>
                            </div>
                            <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto]">
                              <dl className="grid gap-2 text-sm">
                                <Field k="ТС" v={`${r.vehicle.displayName || "ТС"} · ${maskPlateRu(r.vehicle.truckNumber)}`} />
                                <Field k="Водитель" v={r.driver?.fullName} />
                                <Field k="АЗС / поставщик" v={r.providerName || r.stationName} />
                                <Field k="Дата и время" v={formatDateTime(r.refueledAt)} />
                              </dl>
                              <dl className="grid gap-2 text-sm">
                                <Field k="Пробег" v={r.odometerKm != null ? `${Math.round(r.odometerKm).toLocaleString("ru-RU")} км` : null} />
                                <Field k="Литры" v={`${r.volumeLiters} л`} />
                                <Field k="Цена" v={r.pricePerLiter != null ? `${Number(r.pricePerLiter).toFixed(2)} ₽/л` : null} />
                                <div>
                                  <dt className="text-[11px] text-muted-foreground">Сумма (в операции)</dt>
                                  <dd className={cn("font-medium", amountOff && "text-red-600")}>
                                    {r.totalAmount != null ? formatCurrency(r.totalAmount) : "—"}
                                  </dd>
                                </div>
                              </dl>
                              <div className="space-y-2">
                                {amountOff && expectedTotal(r) != null && (
                                  <div className="flex gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
                                    <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                                    <div>
                                      <p className="font-medium">
                                        {r.volumeLiters} л × {r.pricePerLiter != null ? Number(r.pricePerLiter).toFixed(2) : "—"} ₽ = {formatCurrency(expectedTotal(r) ?? 0)}, в операции указано {formatCurrency(r.totalAmount ?? 0)}
                                      </p>
                                      <p className="mt-1 text-xs">Сумма не сходится с рассчитанной по цене и объёму.</p>
                                      <p className="text-xs">Проверить чек / корректность ввода цены или суммы.</p>
                                    </div>
                                  </div>
                                )}
                                {hints.length > 0 && !amountOff && (
                                  <ul className="space-y-1 text-sm">
                                    {hints.map((h) => (
                                      <li key={h.key}>
                                        <span className="font-medium">{h.label}.</span>{" "}
                                        <span className="text-muted-foreground">{h.action}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                                {r.geoAddress && <p className="text-xs text-muted-foreground">{r.geoAddress}</p>}
                              </div>
                              <div className="flex min-w-[8.5rem] flex-col gap-2">
                                <Button type="button" size="sm" variant="secondary" onClick={() => void openDetail(r.id)}>
                                  Открыть
                                </Button>
                                {isFlagged(r) && !amountOff && (
                                  <Button type="button" size="sm" onClick={() => void patchStatus(r.id, "confirmed")}>
                                    Проверить
                                  </Button>
                                )}
                                {amountOff ? (
                                  <Button type="button" size="sm" variant="danger" onClick={() => void fixAmount(r)}>
                                    Исправить
                                  </Button>
                                ) : isFlagged(r) ? (
                                  <Button type="button" size="sm" variant="secondary" onClick={() => void openDetail(r.id)}>
                                    Исправить
                                  </Button>
                                ) : null}
                                {r.source === "manual" && !r.markedForDeletion && (
                                  <Button type="button" size="sm" variant="ghost" onClick={() => void setMarkedForDeletion(r.id, true)}>
                                    На удаление
                                  </Button>
                                )}
                                {r.markedForDeletion && (
                                  <>
                                    <Button type="button" size="sm" variant="secondary" onClick={() => void setMarkedForDeletion(r.id, false)}>
                                      Снять пометку
                                    </Button>
                                    <Button type="button" size="sm" variant="ghost" onClick={() => void deleteOperation(r.id)}>
                                      Удалить
                                    </Button>
                                  </>
                                )}
                              </div>
                            </div>
                            {(r.geoLat != null && r.geoLng != null) ? (
                              <div className="mt-3 max-w-xl">
                                <AzsMap
                                  lat={r.geoLat}
                                  lng={r.geoLng}
                                  stationName={r.stationName}
                                  address={r.geoAddress}
                                  compact
                                />
                              </div>
                            ) : null}
                            <OperationCompare
                              op={r}
                              ctx={ctx}
                              compareVehicles={compareVehicles}
                              compareDrivers={compareDrivers}
                            />
                          </div>
                        </td>
                      </tr>
                    )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {total > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-2.5">
                <p className="text-xs text-muted-foreground">
                  Показано {fromIdx}–{toIdx} из {total.toLocaleString("ru-RU")}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    Строк на странице
                    <select
                      className="rounded-lg border border-border bg-surface px-2 py-1 text-sm text-foreground"
                      value={pageSize}
                      onChange={(e) => {
                        setPage(1);
                        setPageSize(Number(e.target.value));
                      }}
                    >
                      {[10, 25, 50].map((n) => (
                        <option key={n} value={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <Pagination compact page={page} totalPages={pages} onPage={setPage} totalItems={total} />
                </div>
              </div>
            )}
            </>
          ))}
          {pageView === "ops" && (
            <div className="border-t border-border">
              <div className="px-4 pt-4">
                <h3 className="text-sm font-semibold">Сравнение ТС и водителей</h3>
                <p className="text-xs text-muted-foreground">Агрегаты за выбранный период и фильтры, не фиксированные цифры</p>
              </div>
              <FleetComparePanel data={periodCompare} loading={loading} />
            </div>
          )}

          {pageView === "analytics" && (
            <div className="p-4">
            <p className="mb-3 text-xs text-muted-foreground">Расход и стоимость ГСМ за выбранный период — графики и цифры</p>
            <div className="-mx-4 mb-4 border-y border-border">
              <FleetComparePanel data={periodCompare} loading={loading} />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Автомобили</h4>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase text-muted-foreground">
                      <th className="py-1">ТС</th>
                      <th className="py-1">л/100</th>
                      <th className="py-1">Откл.</th>
                      <th className="py-1">₽/км</th>
                      <th className="py-1">ГСМ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compareVehicles.length ? compareVehicles.map((v) => (
                      <tr key={v.id} className="border-t border-border/60">
                        <td className="py-1.5">{v.displayName || maskPlateRu(v.truckNumber)}</td>
                        <td>{v.consumption ?? "—"}</td>
                        <td className={v.deviation != null && v.deviation > 0 ? "text-red-600" : "text-emerald-600"}>{v.deviation ?? "—"}</td>
                        <td>{v.costPerKm ?? "—"}</td>
                        <td>{formatCurrency(v.cost)}</td>
                      </tr>
                    )) : (
                      <tr><td colSpan={5} className="py-2 text-xs text-muted-foreground">Нет данных за период</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Водители</h4>
                <p className="mb-2 text-xs text-muted-foreground">Расход считается в разрезе конкретного ТС</p>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase text-muted-foreground">
                      <th className="py-1">Водитель</th>
                      <th className="py-1">ТС</th>
                      <th className="py-1">л/100</th>
                      <th className="py-1">Литры</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compareDrivers.length ? compareDrivers.map((d) => (
                      <tr key={`${d.driverId}-${d.vehicleId}`} className="border-t border-border/60">
                        <td className="py-1.5">{d.driverName}</td>
                        <td>{maskPlateRu(d.plate)}</td>
                        <td>{d.consumption ?? "—"}</td>
                        <td>{d.liters}</td>
                      </tr>
                    )) : (
                      <tr><td colSpan={4} className="py-2 text-xs text-muted-foreground">Нет данных за период</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            </div>
          )}
        </Card>
        </div>

        <div className="space-y-4 xl:sticky xl:top-4">
          <Card className="max-h-[28rem] overflow-y-auto">
            <h3 className="mb-3 text-sm font-semibold">Требуют внимания</h3>
            {!alerts.length ? (
              <p className="text-sm text-muted-foreground">Проблемных событий нет</p>
            ) : (
              <ul className="space-y-2">
                {alerts.map((a) => (
                  <li key={a.id} className="rounded-xl border border-border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium">{a.title}</p>
                      <Badge status={a.kind === "possible_drain" || a.kind === "card_dut_mismatch" ? "deviation" : "needs_review"} label={a.kindLabel} />
                    </div>
                    {a.detail && <p className="mt-1 text-xs text-muted-foreground">{a.detail}</p>}
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {a.vehicle.displayName || maskPlateRu(a.vehicle.truckNumber)} · {formatDateTime(a.occurredAt)}
                      {a.volumeLiters != null ? ` · ${a.volumeLiters > 0 ? "+" : ""}${a.volumeLiters} л` : ""}
                    </p>
                    <div className="mt-2 flex gap-2">
                      {a.operationId && (
                        <button type="button" className="text-xs text-brand hover:underline" onClick={() => openDetail(a.operationId!)}>
                          Открыть
                        </button>
                      )}
                      <button
                        type="button"
                        className="text-xs text-muted-foreground hover:underline"
                        onClick={async () => {
                          await fetch(`/api/fuel-alerts/${a.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "dismissed" }) });
                          load();
                        }}
                      >
                        Снять
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {loading && !ctx && (
            <Card>
              <div className="space-y-3">
                <div className="h-4 w-40 animate-pulse rounded bg-surface-hover" />
                <div className="h-28 animate-pulse rounded-xl bg-surface-hover" />
                <div className="h-40 animate-pulse rounded-xl bg-surface-hover" />
              </div>
            </Card>
          )}

          {ctx && (
            <Card>
              <h3 className="text-sm font-semibold">Топливо по ТС</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {ctx.vehicle.displayName} · {maskPlateRu(ctx.vehicle.truckNumber)}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                <div>
                  <dt className="text-[11px] text-muted-foreground">Пробег за период</dt>
                  <dd className="font-medium">
                    {ctx.periodKm != null ? `${ctx.periodKm.toLocaleString("ru-RU")} км` : "нет данных"}
                  </dd>
                </div>
                <div><dt className="text-[11px] text-muted-foreground">Заправлено</dt><dd className="font-medium">{ctx.liters.toLocaleString("ru-RU")} л</dd></div>
                <div className="col-span-2">
                  <dt className="text-[11px] text-muted-foreground">Последний одометр</dt>
                  <dd className="font-medium">
                    {ctx.vehicle.odometerKm != null
                      ? `Последний одометр: ${Math.round(ctx.vehicle.odometerKm).toLocaleString("ru-RU")} км · ${odometerSourceLabel(ctx.vehicle.odometerSource)}${shortDateTime(ctx.vehicle.odometerUpdatedAt) ? ` · ${shortDateTime(ctx.vehicle.odometerUpdatedAt)}` : ""}`
                      : "нет данных"}
                  </dd>
                  {ctx.periodKmHint && <p className="mt-1 text-[11px] font-normal text-muted-foreground">{ctx.periodKmHint}</p>}
                </div>
                <div><dt className="text-[11px] text-muted-foreground">Средний расход</dt><dd className="font-medium">{ctx.avgConsumption != null ? `${ctx.avgConsumption} л/100` : "—"}</dd></div>
                <div><dt className="text-[11px] text-muted-foreground">Норма</dt><dd className="font-medium">{ctx.norm != null ? `${ctx.norm}` : "—"}</dd></div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Отклонение</dt>
                  <dd className={cn("font-medium", ctx.deviation != null && ctx.deviation > 0 ? "text-red-600" : "text-emerald-600")}>
                    {ctx.deviation != null ? `${ctx.deviation > 0 ? "+" : ""}${ctx.deviation} л/100 км` : "—"}
                  </dd>
                </div>
                <div><dt className="text-[11px] text-muted-foreground">₽/км</dt><dd className="font-medium">{ctx.costPerKm != null ? ctx.costPerKm : "—"}</dd></div>
              </dl>
              <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                <p>Подозрительные события: {ctx.suspiciousCount}</p>
                <p>{levelCaption(ctx.levelLiters, ctx.levelSource, ctx.calculatedLevel, ctx.lastDutAt)}</p>
                {ctx.tanksLabel && <p>Баки: {ctx.tanksLabel}</p>}
                {ctx.staleDutHours != null && (
                  <p className="text-amber-700">ДУТ: данные не поступают {ctx.staleDutHours} ч.</p>
                )}
                {ctx.idleMinutes > 0 && (
                  <p>Холостой ход: {Math.round(ctx.idleMinutes)} мин · ~{ctx.idleLiters} л</p>
                )}
                {ctx.overdueMaintenance[0] && (
                  <p className="text-amber-700">
                    {ctx.avgConsumption != null && ctx.norm != null && ctx.avgConsumption > ctx.norm
                      ? `Расход +${Math.round(((ctx.avgConsumption - ctx.norm) / ctx.norm) * 100)}%; `
                      : ""}
                    {ctx.overdueMaintenance[0].taskName} просрочена на {ctx.overdueMaintenance[0].overdueKm.toLocaleString("ru-RU")} км
                  </p>
                )}
              </div>
              <div className="mt-4">
                <p className="mb-2 text-xs font-medium">График уровня топлива</p>
                <FuelLevelChart
                  points={ctx.chart}
                  events={ctx.chartEvents.filter((e) => e.source !== "manual")}
                  lastReading={{
                    liters: ctx.levelLiters ?? ctx.calculatedLevel,
                    source: ctx.levelSource,
                    at: ctx.lastDutAt,
                    staleHours: ctx.staleDutHours,
                  }}
                />
              </div>
            </Card>
          )}

          {telematicsProblems.length > 0 && (
            <Card>
              <h3 className="mb-2 text-sm font-semibold">Проблемы телематики</h3>
              <ul className="space-y-1 text-xs">
                {telematicsProblems.map((t) => (
                  <li key={t.vehicleId} className="text-amber-800 dark:text-amber-300">
                    {t.vehicle.displayName || maskPlateRu(t.vehicle.truckNumber)} — ДУТ: данные не поступают {t.hours ?? "?"} ч.
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        <span className="mr-1 font-medium text-foreground/70">Интеграции</span>
        <Chip
          icon={<Satellite size={12} />}
          label="ГЛОНАСС"
          caption={
            liveChannels.glonass?.connected
              ? channelCaption(liveChannels.glonass)
              : integrations?.catalog?.glonass
                ? integrations.lastSync?.glonass
                  ? `Подключено · синхр. ${shortDateTime(integrations.lastSync.glonass)}`
                  : "Подключено · ожидает данные"
                : "Не подключено"
          }
          tone={channelTone(liveChannels.glonass) || (integrations?.catalog?.glonass ? "border-amber-300 bg-amber-500/10 text-amber-800 dark:text-amber-300" : undefined)}
        />
        <Chip icon={<Droplets size={12} />} label="ДУТ" caption={channelCaption(liveChannels.dut)} tone={channelTone(liveChannels.dut)} />
        <Chip icon={<Cpu size={12} />} label="CAN" caption={channelCaption(liveChannels.can)} tone={channelTone(liveChannels.can)} />
        <Chip
          icon={<CreditCard size={12} />}
          label="Карта"
          caption={
            liveChannels.card?.connected || liveChannels.card?.lastAt
              ? channelCaption(liveChannels.card)
              : integrations?.catalog?.fuel_card
                ? integrations.lastSync?.fuel_card
                  ? `Подключено · синхр. ${shortDateTime(integrations.lastSync.fuel_card)}`
                  : "Подключено · нет данных"
                : "Не подключено"
          }
          tone={channelTone(liveChannels.card) || (integrations?.catalog?.fuel_card ? "border-amber-300 bg-amber-500/10 text-amber-800 dark:text-amber-300" : undefined)}
        />
        <Chip icon={<Radio size={12} />} label="Финансирование рейса" caption={integrations?.sources?.rusinvest_finance ? `${integrations.sources.rusinvest_finance} оп.` : "Нет данных"} />
        <Chip icon={<FileSpreadsheet size={12} />} label="XLS/CSV" caption={integrations?.sources?.import_xls ? `${integrations.sources.import_xls} оп.` : "Нет данных"} />
      </div>

      <ResizableModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Добавить заправку"
        storageKey="fuel-refuel-form"
        defaultWidthRatio={0.55}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Отмена</Button>
            <Button type="button" onClick={submitForm} disabled={saving || formAmountMismatch}>{saving ? "Сохранение…" : "Сохранить"}</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Select
              label="ТС *"
              className={cn(fieldErrors.vehicleId && "border-red-500")}
              options={[{ value: "", label: "—" }, ...vehicles.map((v) => ({ value: v.id, label: `${v.displayName ? v.displayName + " · " : ""}${maskPlateRu(v.truckNumber)}` }))]}
              value={form.vehicleId}
              onChange={(e) => {
                const v = vehicles.find((x) => x.id === e.target.value);
                patchField("vehicleId", e.target.value);
                setForm((prev) => ({
                  ...prev,
                  vehicleId: e.target.value,
                  driverId: v?.driverId || prev.driverId,
                  odometerKm: v?.odometerKm != null ? String(v.odometerKm) : prev.odometerKm,
                  tripId: trips.find((t) => t.assignedVehicleId === e.target.value)?.id || prev.tripId,
                }));
              }}
            />
            {fieldErrors.vehicleId && <p className="mt-1 text-xs text-red-500">{fieldErrors.vehicleId}</p>}
          </div>
          <Select label="Водитель" options={[{ value: "", label: "—" }, ...drivers.map((d) => ({ value: d.id, label: d.fullName }))]} value={form.driverId} onChange={(e) => patchField("driverId", e.target.value)} />
          <Select
            label="АЗС / поставщик"
            options={[{ value: "", label: "— выберите или добавьте —" }, ...stations.map((s) => ({ value: s, label: s }))]}
            value={form.stationName}
            onChange={(e) => patchField("stationName", e.target.value)}
          />
          <Input label="+ новая АЗС" value={newStation} onChange={(e) => setNewStation(e.target.value)} />
          <Input label="Объём, л *" type="number" error={fieldErrors.volumeLiters} value={form.volumeLiters} onChange={(e) => patchField("volumeLiters", e.target.value)} />
          <DateInput label="Дата и время *" type="datetime-local" error={fieldErrors.refueledAt} value={form.refueledAt} onChange={(e) => patchField("refueledAt", e.target.value)} />
          <div>
            <Input label="Пробег, км" type="number" value={form.odometerKm} onChange={(e) => patchField("odometerKm", e.target.value)} />
            {odometerHint && <p className="mt-1 text-xs text-muted-foreground">ГЛОНАСС / учёт: {odometerHint}</p>}
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input type="checkbox" className="accent-[var(--brand)]" checked={form.ignoreOdometer} onChange={(e) => patchField("ignoreOdometer", e.target.checked)} />
              Не учитывать пробег
            </label>
          </div>
          <div>
            <Select
              label="Топливо *"
              className={cn(fieldErrors.fuelType && "border-red-500")}
              options={FUEL_TYPE_FILTERS.map((o) => ({ value: o.value, label: o.label }))}
              value={form.fuelType}
              onChange={(e) => patchField("fuelType", e.target.value)}
            />
            {fieldErrors.fuelType && <p className="mt-1 text-xs text-red-500">{fieldErrors.fuelType}</p>}
          </div>
          <Input label="Цена / л" type="number" step="0.01" value={form.pricePerLiter} onChange={(e) => patchField("pricePerLiter", e.target.value)} />
          <Input label="Сумма" type="number" step="0.01" value={form.totalAmount} onChange={(e) => patchField("totalAmount", e.target.value)} />
          {autoAmount != null && !form.totalAmount && <p className="sm:col-span-2 text-xs text-muted-foreground">Сумма будет рассчитана: {formatCurrency(autoAmount)}</p>}
          {formAmountMismatch && (
            <div className="sm:col-span-2 space-y-2 text-xs text-red-700">
              <p>
                {litersN} л × {priceN} ₽ = {formatCurrency(autoAmount ?? 0)}, в форме указано {formatCurrency(amountN)}. Сохранение заблокировано — исправьте сумму или цену.
              </p>
              {autoAmount != null && (
                <button
                  type="button"
                  className="font-medium text-brand hover:underline"
                  onClick={() => patchField("totalAmount", String(autoAmount))}
                >
                  Подставить рассчитанную сумму {formatCurrency(autoAmount)}
                </button>
              )}
            </div>
          )}
          <Input label="Уровень до, л" type="number" value={form.fuelLevelBefore} onChange={(e) => patchField("fuelLevelBefore", e.target.value)} />
          <Input label="Уровень после, л" type="number" value={form.fuelLevelAfter} onChange={(e) => patchField("fuelLevelAfter", e.target.value)} />
          <Select label="Рейс" options={[{ value: "", label: "Не привязывать" }, ...trips.filter((t) => !form.vehicleId || t.assignedVehicleId === form.vehicleId).map((t) => ({ value: t.id, label: t.label }))]} value={form.tripId} onChange={(e) => patchField("tripId", e.target.value)} />
          <div className="sm:col-span-2">
            <Textarea label="Комментарий" value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} />
          </div>
          <div className="sm:col-span-2 space-y-2">
            <Select label="Тип файла" options={FUEL_FILE_KINDS.map((o) => ({ value: o.value, label: o.label }))} value={fileKind} onChange={(e) => setFileKind(e.target.value)} />
            <FileDropzone files={files} onChange={setFiles} accept="image/*,.pdf,.jpg,.jpeg,.png" label="Чек, фото колонки, одометра" />
          </div>
        </div>
        {formError && <p className="mt-3 text-sm text-red-600">{formError}</p>}
      </ResizableModal>

      <ResizableModal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={detail ? `${fuelKindLabel(detail.kind)} · ${detail.vehicle.displayName || maskPlateRu(detail.vehicle.truckNumber)}` : ""}
        storageKey="fuel-operation-detail"
        defaultWidthRatio={0.58}
        footer={
          detail ? (
            <>
              <Button variant="secondary" onClick={() => setDetail(null)}>Закрыть</Button>
              {detail.flags?.amount_mismatch === true && (
                <Button variant="danger" onClick={() => void fixAmount(detail)}>Исправить сумму</Button>
              )}
              {isFlagged(detail) && detail.flags?.amount_mismatch !== true && (
                <Button onClick={() => patchStatus(detail.id, "confirmed")}>Подтвердить</Button>
              )}
              {detail.status !== "cancelled" && (
                <Button variant="ghost" onClick={() => patchStatus(detail.id, "cancelled")}>Отменить</Button>
              )}
            </>
          ) : null
        }
      >
        {detail && (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge status={detail.status} label={fuelOperationStatusLabel(detail)} />
              <Badge status={detail.source} label={fuelSourceLabel(detail.source)} />
              {detail.financedFromTrip && <Badge status="rusinvest_finance" label="Финансирование рейса" />}
            </div>
            {detail.flags?.amount_mismatch === true && expectedTotal(detail) != null && (
              <div className="flex gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium">
                    {detail.volumeLiters} л × {detail.pricePerLiter != null ? Number(detail.pricePerLiter).toFixed(2) : "—"} ₽ = {formatCurrency(expectedTotal(detail) ?? 0)}, в операции указано {formatCurrency(detail.totalAmount ?? 0)}
                  </p>
                  <p className="mt-1 text-xs">Сумма не сходится с рассчитанной по цене и объёму.</p>
                </div>
              </div>
            )}
            {typeof detail.flags?.note === "string" && detail.flags.note && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                {detail.flags.note}
              </p>
            )}
            <dl className="grid grid-cols-2 gap-3">
              <Field k="Водитель" v={detail.driver?.fullName} />
              <Field k="Дата" v={formatDateTime(detail.refueledAt)} />
              <Field k="АЗС" v={detail.stationName} />
              <Field k="Поставщик" v={detail.providerName} />
              <Field k="Литры" v={`${detail.volumeLiters} л`} />
              <Field k="Цена / сумма" v={`${detail.pricePerLiter ?? "—"} · ${detail.totalAmount != null ? formatCurrency(detail.totalAmount) : "—"}`} />
              <Field k="Пробег" v={detail.odometerKm != null ? `${detail.odometerKm} км · ${detail.odometerSource === "glonass" ? "ГЛОНАСС" : detail.odometerSource || "вручную"}` : "—"} />
              <Field k="Расход" v={detail.consumptionLPer100km != null ? `${detail.consumptionLPer100km} л/100 км` : "недостаточно данных"} />
              <Field k="Уровень" v={
                detail.fuelLevelBefore != null || detail.fuelLevelAfter != null
                  ? `${detail.fuelLevelBefore ?? "—"} → ${detail.fuelLevelAfter ?? "—"} л · ${fuelLevelSourceLabel(detail.fuelLevelSource)}`
                  : "—"
              } />
              <Field k="ДУТ Δ" v={detail.dutDeltaLiters != null ? `${detail.dutDeltaLiters} л` : "—"} />
              {detail.discrepancyLiters != null && <Field k="Расхождение" v={`${detail.discrepancyLiters} л`} />}
              <Field k="Рейс" v={detail.trip ? `${detail.trip.orderNumber || ""} ${detail.trip.startCity} → ${detail.trip.endCity}` : "не привязан (экономика ТС)"} />
              <Field k="Место" v={detail.geoAddress} />
              {(detail.geoLat != null && detail.geoLng != null) || detail.stationName || detail.geoAddress ? (
                <div className="col-span-2">
                  <AzsMap
                    lat={detail.geoLat}
                    lng={detail.geoLng}
                    stationName={detail.stationName}
                    address={detail.geoAddress}
                  />
                </div>
              ) : null}
              <Field k="Зажигание" v={detail.ignitionOn == null ? "—" : detail.ignitionOn ? "вкл" : "выкл"} />
              <Field k="Комментарий" v={detail.comment} />
            </dl>
            {detail.problem ? (
              <Link href={`/carrier/fleet/maintenance?id=${detail.problem.id}`} className="text-brand hover:underline">
                Проблема {detail.problem.number}: {detail.problem.title}
              </Link>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => createProblem(detail.id)}>Создать проблему</Button>
            )}
            <div>
              <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Файлы</p>
              {detail.files.length ? (
                <ul className="space-y-1">
                  {detail.files.map((f) => (
                    <li key={f.id}>
                      <a className="text-brand hover:underline" href={`/api/fuel-refuels/${detail.id}/files/${f.id}`} target="_blank" rel="noreferrer">
                        {f.fileName} · {f.kind}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">Нет вложений</p>
              )}
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">История изменений</p>
              {detail.audits.length ? (
                <ul className="space-y-1 text-xs">
                  {detail.audits.map((a) => (
                    <li key={a.id} className="text-muted-foreground">
                      {formatDateTime(a.createdAt)} · {a.actorName} · {a.field}: {a.oldValue || "—"} → {a.newValue || "—"}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">Изменений нет</p>
              )}
            </div>
          </div>
        )}
      </ResizableModal>

      <ResizableModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Предпросмотр импорта"
        storageKey="fuel-import"
        footer={
          <>
            <Button variant="secondary" onClick={() => setImportOpen(false)}>Отмена</Button>
            <Button onClick={confirmImport} disabled={importing || !importPreview?.valid}>
              {importing ? "Импорт…" : `Загрузить ${importPreview?.valid || 0} операций`}
            </Button>
          </>
        }
      >
        {importPreview && (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              Строк: {importPreview.total}, к загрузке: {importPreview.valid}, дублей: {importPreview.duplicates}
            </p>
            <div className="max-h-80 overflow-auto rounded-xl border border-border">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="px-2 py-1">Стр.</th>
                    <th className="px-2 py-1">ТС</th>
                    <th className="px-2 py-1">Литры</th>
                    <th className="px-2 py-1">Статус</th>
                  </tr>
                </thead>
                <tbody>
                  {importPreview.rows.slice(0, 80).map((r) => (
                    <tr key={r.row} className="border-b border-border/50">
                      <td className="px-2 py-1">{r.row}</td>
                      <td className="px-2 py-1">{r.vehicleLabel || r.plate}</td>
                      <td className="px-2 py-1">{r.liters ?? "—"}</td>
                      <td className={cn("px-2 py-1", r.error && "text-red-600")}>{r.error || "ok"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </ResizableModal>
    </div>
  );
}

function Kpi({
  icon,
  label,
  value,
  warn,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  warn?: boolean;
  active?: boolean;
  onClick?: () => void;
}) {
  const className = cn(
    "card-surface rounded-2xl border bg-surface p-4 text-left shadow-sm transition-colors",
    active ? "border-brand ring-1 ring-brand/30" : "border-border",
    onClick && "cursor-pointer hover:border-brand/40"
  );
  const inner = (
    <div className="flex items-start justify-between gap-2">
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="mt-1 text-lg font-bold leading-tight">{value}</p>
      </div>
      <div className={cn("rounded-xl p-2", warn ? "bg-amber-500/15 text-amber-700" : "bg-brand/10 text-brand")}>{icon}</div>
    </div>
  );
  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick}>
        {inner}
      </button>
    );
  }
  return <div className={className}>{inner}</div>;
}

function Chip({
  icon,
  label,
  caption,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  caption?: string;
  tone?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border bg-surface px-2.5 py-1", tone || "border-border")}>
      {icon}
      <span>{label}</span>
      {caption && <span className="text-[10px] opacity-80">{caption}</span>}
    </span>
  );
}

function Field({ k, v }: { k: string; v?: string | null }) {
  return (
    <div>
      <dt className="text-[11px] text-muted-foreground">{k}</dt>
      <dd className="font-medium">{v || "—"}</dd>
    </div>
  );
}
