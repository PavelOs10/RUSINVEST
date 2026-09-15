"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Ban,
  CircleDot,
  Download,
  Gauge,
  Hammer,
  History,
  Plus,
  RefreshCw,
  Ruler,
  Search,
  Warehouse,
  Wallet,
  Wrench,
  ArrowLeftRight,
  Layers,
  Paperclip,
  Radio,
  Undo2,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, LoadingSpinner, Select, Textarea } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { FileDropzone, type DropFile } from "@/components/ui/file-dropzone";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { Pagination } from "@/components/ui/pagination";
import { DialogModal } from "@/components/ui/dialog-modal";
import { TireAxleDiagram, TireSchemeLegend, type SchemeWheel } from "@/components/features/tire-axle-diagram";
import { cn, formatCurrency, formatDateTime } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import { encodeQrMatrix } from "@/lib/qr-code";
import {
  ALL_TIRE_POSITIONS,
  DEFAULT_TIRE_SIZE,
  TIRE_SIZES,
  TIRE_CONDITIONS,
  TIRE_CONSTRUCTIONS,
  TIRE_LOCATION_KINDS,
  TIRE_PURPOSES,
  TIRE_REMOVE_DESTINATIONS,
  TIRE_REMOVE_REASONS,
  TIRE_SEASONS,
  TIRE_STATUSES,
  TIRE_WRITEOFF_REASONS,
  canInstallTire,
  canPickTireFromStock,
  isMoveRemoveDestination,
  positionsForKind,
  tireSizeOptions,
} from "@/lib/tire-options";

type VehicleOpt = {
  id: string;
  truckNumber: string;
  displayName: string | null;
  label?: string | null;
  odometerKm?: number | null;
  vehicleKind?: string;
};

type TireRow = {
  id: string;
  number: string;
  manufacturer: string | null;
  model: string | null;
  size: string | null;
  status: string;
  statusLabel: string;
  condition: string | null;
  conditionLabel: string;
  seasonalityLabel: string;
  tireTypeLabel: string;
  vehicle: { id: string; truckNumber: string; displayName: string | null } | null;
  positionCode: string | null;
  positionLabel: string;
  mileage: number;
  remainingKm: number | null;
  currentTreadMm: number | null;
  needsAttention: boolean;
  needsReplace: boolean;
  flags: Array<{ kind: string; label: string; critical: boolean }>;
  price: number | null;
  costPerKm: number | null;
  photoRequiredOnWriteOff: boolean;
  qrCode: string;
  serialNumber: string | null;
  dotCode: string | null;
  ageYears: number | null;
  pressureBar: number | null;
};

type TireEventRow = {
  id: string;
  type?: string;
  typeLabel: string;
  occurredAt: string;
  vehicleLabel: string | null;
  positionLabel: string;
  odometerKm?: number | null;
  tireMileageKm: number | null;
  treadMm: number | null;
  pressureBar?: number | null;
  cost?: number | null;
  reason?: string | null;
  reasonLabel?: string | null;
  comment: string | null;
  actorName: string | null;
  destination?: string | null;
  destinationLabel?: string | null;
  thisInstallKm?: number | null;
  mileageAtInstallKm?: number | null;
  totalMileageKm?: number | null;
  warehouseName?: string | null;
  plate?: string | null;
  writeOffReasonLabel?: string | null;
};

type TireMeasurementRow = {
  id: string;
  measuredAt: string;
  innerMm: number | null;
  centerMm: number | null;
  outerMm: number | null;
  averageMm: number | null;
  minMm: number | null;
  unevenWear: boolean;
  actorName: string | null;
};

type TireDetail = TireRow & {
  tireType?: string | null;
  seasonality?: string | null;
  constructionType?: string | null;
  locationLabel?: string | null;
  warehouse?: string | null;
  warehouseZone?: string | null;
  setName?: string | null;
  comment?: string | null;
  initialTreadMm?: number | null;
  minTreadDepthMm?: number | null;
  recommendedPressure?: number | null;
  minPressureBar?: number | null;
  maxPressureBar?: number | null;
  temperatureC?: number | null;
  mileageNormKm?: number | null;
  mileageFromStartKm?: number | null;
  mileageAccumulatedKm?: number | null;
  mileageAtInstallKm?: number | null;
  installedAt?: string | null;
  receivedAt?: string | null;
  restoreCount?: number | null;
  glonassMileageKm?: number | null;
  lastMileageSyncAt?: string | null;
  writtenOffAt?: string | null;
  writeOffReasonLabel?: string | null;
  rfid?: string | null;
  mileageAfterRestoreKm?: number | null;
  purchaseSupplier?: string | null;
  purchaseDocument?: string | null;
  purchaseVat?: number | null;
  repairCost?: number | null;
  totalCost?: number | null;
  vehicle:
    | (NonNullable<TireRow["vehicle"]> & {
        label?: string | null;
        odometerKm?: number | null;
        odometerSource?: string | null;
        gpsEnabled?: boolean | null;
        vehicleKind?: string | null;
      })
    | null;
  events: TireEventRow[];
  measurements?: TireMeasurementRow[];
  files: Array<{ id: string; fileName: string; kind: string; mimeType?: string | null; sizeBytes?: number | null; createdAt?: string | null; actorName?: string | null }>;
  audits?: Array<{ id: string; createdAt: string; actorName: string | null; action: string; field: string | null; oldValue: string | null; newValue: string | null }>;
  problems: Array<{ id: string; number: string; title: string; status: string }>;
};

const DRAWER_TABS = [
  { id: "main", label: "Основное" },
  { id: "condition", label: "Состояние" },
  { id: "economy", label: "Экономика" },
  { id: "installs", label: "Установки" },
  { id: "repairs", label: "Ремонты" },
  { id: "files", label: "Файлы" },
  { id: "history", label: "История" },
] as const;

type DrawerTab = (typeof DRAWER_TABS)[number]["id"];

type Dicts = {
  trucks: VehicleOpt[];
  trailers: VehicleOpt[];
  manufacturers: string[];
  models: string[];
  sizes: string[];
  warehouses: Array<{ id: string; name: string }>;
  sets: Array<{ id: string; name: string; count: number; seasonality?: string | null }>;
  spareParts: Array<{ id: string; name: string; article: string | null; quantity: number }>;
};

const emptyForm = {
  number: "",
  manufacturer: "Michelin",
  model: "",
  size: DEFAULT_TIRE_SIZE,
  seasonality: "всесезон",
  tireType: "универсальная",
  constructionType: "радиальная",
  serialNumber: "",
  dotCode: "",
  warehouseId: "",
  warehouseZone: "",
  locationKind: "warehouse",
  fromSparePartId: "",
  price: "",
  purchaseVat: "",
  purchaseSupplier: "",
  purchaseDocument: "",
  receivedAt: "",
  mileageFromStartKm: "",
  mileageNormKm: "180000",
  initialTreadMm: "16",
  minTreadDepthMm: "4",
  recommendedPressure: "8.5",
  rfid: "",
  comment: "",
  setId: "",
  status: "warehouse",
};

function km(n?: number | null) {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${Math.round(n).toLocaleString("ru-RU")} км`;
}

function mm(n?: number | null) {
  if (n == null) return "—";
  return `${n.toLocaleString("ru-RU", { maximumFractionDigits: 1 })} мм`;
}

function dateOnly(v?: string | null) {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function agoLabel(v?: string | null) {
  if (!v) return null;
  const t = new Date(v).getTime();
  if (!Number.isFinite(t)) return null;
  const minutes = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (minutes < 1) return "только что";
  if (minutes < 60) return `${minutes} мин назад`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ч назад`;
  const days = Math.round(hours / 24);
  return `${days} дн назад`;
}

function fileSize(bytes?: number | null) {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}

function eventCost(events: TireEventRow[], type: string) {
  return events.filter((e) => e.type === type).reduce((sum, e) => sum + (e.cost || 0), 0);
}

function flagExplanation(kind: string, d: TireDetail) {
  switch (kind) {
    case "low_tread":
      return `Остаток протектора ${mm(d.currentTreadMm)} при минимально допустимых ${mm(d.minTreadDepthMm ?? 4)}.`;
    case "needs_replace":
      return "Дальнейшая эксплуатация небезопасна — шину нужно заменить.";
    case "soon_replace":
      return d.remainingKm != null
        ? `До нормы пробега осталось ${km(d.remainingKm)} — планируйте замену.`
        : "Ресурс шины подходит к концу.";
    case "uneven":
      return "Разница по дорожкам протектора выше нормы. Проверьте развал-схождение и давление.";
    case "age":
      return d.ageYears != null ? `Шине ${d.ageYears} лет — резина стареет даже без пробега.` : "Возраст шины выше рекомендованного.";
    case "pressure":
      return d.pressureBar != null
        ? `Давление ${d.pressureBar} бар вне диапазона ${d.minPressureBar ?? 7.2}–${d.maxPressureBar ?? 9.5} бар.`
        : "Давление вне допустимого диапазона.";
    case "dual_mismatch":
      return "Расхождение с парной шиной на оси по протектору или размеру.";
    case "damage":
      return `Зафиксировано состояние «${d.conditionLabel}».`;
    case "mileage":
      return `Пробег ${km(d.mileage)} при норме ${km(d.mileageNormKm ?? 180000)} — ресурс исчерпан.`;
    default:
      return "";
  }
}

function TireQr({ value }: { value: string }) {
  const matrix = useMemo(() => encodeQrMatrix(value), [value]);
  if (!matrix) return null;
  const size = matrix.length;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-16 w-16 rounded bg-white p-0.5" aria-label={`QR ${value}`}>
      {matrix.map((row, y) =>
        row.map((on, x) => (on ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#111" /> : null))
      )}
    </svg>
  );
}

export function TiresPage() {
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<TireRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [kpi, setKpi] = useState({ total: 0, installed: 0, warehouse: 0, needsReplace: 0, repair: 0, attention: 0, balanceValue: 0 });
  const [forecast, setForecast] = useState<{ days: number; count: number; budget: number; note: string } | null>(null);
  const [analytics, setAnalytics] = useState<Array<{ manufacturer: string; model: string; count: number; avgMileage: number; avgCostPerKm: number | null }>>([]);
  const [dicts, setDicts] = useState<Dicts | null>(null);

  const [q, setQ] = useState("");
  const [tab, setTab] = useState(searchParams.get("tab") || "all");
  const [vehicleId, setVehicleId] = useState(searchParams.get("vehicleId") || "");
  const [trailerId, setTrailerId] = useState("");
  const [manufacturer, setManufacturer] = useState("");
  const [model, setModel] = useState("");
  const [size, setSize] = useState("");
  const [status, setStatus] = useState("");
  const [seasonality, setSeasonality] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [condition, setCondition] = useState("");
  const [attentionOnly, setAttentionOnly] = useState(searchParams.get("attention") === "1");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TireDetail | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("main");
  const [schemeVehicleId, setSchemeVehicleId] = useState("");
  const [scheme, setScheme] = useState<{
    vehicle: VehicleOpt;
    trailer: VehicleOpt | null;
    truckWheels: SchemeWheel[];
    trailerWheels: SchemeWheel[];
  } | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formFiles, setFormFiles] = useState<DropFile[]>([]);
  const [saving, setSaving] = useState(false);
  const [op, setOp] = useState<null | "install" | "remove" | "measure" | "repair" | "restore" | "write_off" | "rotate" | "set" | "replace">(null);
  const [opForm, setOpForm] = useState<Record<string, string>>({});
  const [opError, setOpError] = useState("");
  const [confirm, setConfirm] = useState<
    null | "install-replace" | "install-move" | "rotate" | "replace" | "repair" | "restore" | "write-off" | "cancel-write-off" | "set-install"
  >(null);
  const [apiOccupant, setApiOccupant] = useState<{
    id: string;
    number: string;
    manufacturer?: string | null;
    model?: string | null;
  } | null>(null);
  const [opScheme, setOpScheme] = useState<typeof scheme>(null);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [setTires, setSetTires] = useState<Array<{ id: string; number: string; status: string }>>([]);
  const [setPositions, setSetPositions] = useState<Record<string, string>>({});
  const [sparePool, setSparePool] = useState<TireRow[]>([]);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (tab !== "all") p.set("tab", tab);
    if (vehicleId) p.set("vehicleId", vehicleId);
    if (trailerId) p.set("trailerId", trailerId);
    if (manufacturer) p.set("manufacturer", manufacturer);
    if (model) p.set("model", model);
    if (size) p.set("size", size);
    if (status) p.set("status", status);
    if (seasonality) p.set("seasonality", seasonality);
    if (warehouseId) p.set("warehouseId", warehouseId);
    if (condition) p.set("condition", condition);
    if (attentionOnly) p.set("attention", "1");
    p.set("page", String(page));
    p.set("pageSize", "20");
    return p.toString();
  }, [q, tab, vehicleId, trailerId, manufacturer, model, size, status, seasonality, warehouseId, condition, attentionOnly, page]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/tires?${query}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Не удалось загрузить шины");
      setRows(json.tires || []);
      setTotal(json.total || 0);
      setPages(json.totalPages || 1);
      setKpi(json.kpi);
      setForecast(json.forecast);
      setAnalytics(json.analytics || []);
      setDicts(json.dictionaries);
      setSchemeVehicleId((cur) => cur || json.dictionaries?.trucks?.[0]?.id || "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [q, tab, vehicleId, trailerId, manufacturer, model, size, status, seasonality, warehouseId, condition, attentionOnly]);

  const loadDetail = useCallback(async (id: string) => {
    const res = await fetch(`/api/tires/${id}`);
    const json = await res.json();
    if (res.ok) setDetail(json.tire);
  }, []);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId, loadDetail]);

  const openDrawer = useCallback((id: string, tab: DrawerTab = "main") => {
    setSelectedId(id);
    setDrawerTab(tab);
    setDrawerOpen(true);
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
  }, []);

  const selectTire = useCallback((id: string, vehicleId?: string | null) => {
    setSelectedId(id);
    if (vehicleId) setSchemeVehicleId(vehicleId);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen]);

  useEffect(() => {
    if (selectedId || rows.length === 0) return;
    const pick = rows.find((r) => r.number === "TIRE-000154") || rows.find((r) => r.needsAttention) || rows[0];
    setSelectedId(pick.id);
    if (pick.vehicle?.id) setSchemeVehicleId(pick.vehicle.id);
  }, [rows, selectedId]);

  useEffect(() => {
    if (!schemeVehicleId) return;
    fetch(`/api/tires/vehicle/${schemeVehicleId}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.vehicle) setScheme(j);
      })
      .catch(() => undefined);
  }, [schemeVehicleId, rows]);

  useEffect(() => {
    if (op !== "install" && op !== "replace" && op !== "set") return;
    const vid = opForm.vehicleId;
    if (!vid) {
      setOpScheme(null);
      return;
    }
    if (scheme?.vehicle.id === vid || scheme?.trailer?.id === vid) {
      setOpScheme(scheme);
      return;
    }
    fetch(`/api/tires/vehicle/${vid}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.vehicle) setOpScheme(j);
      })
      .catch(() => undefined);
  }, [op, opForm.vehicleId, scheme]);

  async function createTire() {
    if (!form.model.trim() || !form.seasonality) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/tires", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Не удалось сохранить");
      const id = json.tire.id as string;
      for (const f of formFiles) {
        if (!f.file) continue;
        const fd = new FormData();
        fd.set("file", f.file);
        await fetch(`/api/tires/${id}/files`, { method: "POST", body: fd });
      }
      setAddOpen(false);
      setForm(emptyForm);
      setFormFiles([]);
      openDrawer(id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка сохранения");
    } finally {
      setSaving(false);
    }
  }

  async function runAction(action: string, payload: Record<string, unknown> = {}, tireId = selectedId) {
    if (!tireId && action !== "rotate") return;
    setSaving(true);
    setError("");
    setOpError("");
    try {
      const url = action === "rotate" ? "/api/tires/rotate" : `/api/tires/${tireId}/actions`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      });
      const json = await res.json();
      if (res.status === 409 && json.code === "POSITION_OCCUPIED") {
        if (action === "install") {
          setApiOccupant(json.occupant || null);
          setConfirm("install-replace");
        }
        setOpError(json.error || "Позиция занята");
        return;
      }
      if (!res.ok) throw new Error(json.error || "Операция не выполнена");
      setOp(null);
      setOpForm({});
      setConfirm(null);
      await load();
      if (selectedId) await loadDetail(selectedId);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Ошибка операции";
      setError(msg);
      setOpError(msg);
    } finally {
      setSaving(false);
    }
  }

  async function exportFile(format: "xlsx" | "csv") {
    const p = new URLSearchParams(query);
    p.set("format", format);
    p.delete("page");
    p.delete("pageSize");
    const res = await fetch(`/api/tires/export?${p}`);
    if (!res.ok) return;
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tires.${format}`;
    a.click();
  }

  async function loadSetTires(id: string) {
    if (!id) {
      setSetTires([]);
      return;
    }
    const res = await fetch("/api/tires/sets");
    const json = await res.json();
    const set = (json.sets || []).find((s: { id: string }) => s.id === id);
    const tires = (set?.tires || []) as Array<{ id: string; number: string; status: string }>;
    setSetTires(tires);
    const next: Record<string, string> = {};
    for (const t of tires) next[t.id] = "";
    setSetPositions(next);
  }

  async function applySet() {
    const id = opForm.setId;
    if (!id) return;
    setSaving(true);
    setError("");
    setOpError("");
    try {
      const res = await fetch(`/api/tires/sets/${id}/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: opForm.setAction || "install",
          vehicleId: opForm.vehicleId || schemeVehicleId,
          positions: setPositions,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Не удалось применить комплект");
      setOp(null);
      setOpForm({});
      setConfirm(null);
      await load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Ошибка комплекта";
      setError(msg);
      setOpError(msg);
    } finally {
      setSaving(false);
    }
  }

  const selected = rows.find((r) => r.id === selectedId) || detail;
  const trucks = dicts?.trucks || [];
  const trailers = dicts?.trailers || [];
  const dbSizes = (dicts?.sizes || []).filter(Boolean);
  const filterSizeOptions = [...dbSizes, ...TIRE_SIZES.filter((s) => !dbSizes.includes(s))];
  const formSizeOptions = tireSizeOptions([form.size]);
  const schemeInstalled = [
    ...(scheme?.truckWheels || [])
      .filter((w) => w.tire)
      .map((w) => ({
        id: w.tire!.id,
        number: w.tire!.number,
        positionCode: w.code,
        positionLabel: w.label,
        vehicleId: scheme!.vehicle.id,
      })),
    ...(scheme?.trailerWheels || [])
      .filter((w) => w.tire)
      .map((w) => ({
        id: w.tire!.id,
        number: w.tire!.number,
        positionCode: w.code,
        positionLabel: w.label,
        vehicleId: scheme!.trailer?.id || scheme!.vehicle.id,
      })),
  ];
  const rotateOptions = (schemeInstalled.length
    ? schemeInstalled
    : rows.filter((r) => r.status === "installed").map((r) => ({
        id: r.id,
        number: r.number,
        positionCode: r.positionCode || "",
        positionLabel: r.positionLabel,
        vehicleId: r.vehicle?.id || schemeVehicleId,
      }))
  ).map((r) => ({
    value: r.id,
    label: `${r.number} · ${r.positionLabel}`,
    positionCode: r.positionCode,
    vehicleId: r.vehicleId,
  }));
  const positions = (scheme
    ? [...scheme.truckWheels, ...scheme.trailerWheels]
    : ALL_TIRE_POSITIONS
  ).map((w) => ({ value: w.code, label: w.label }));

  const installVehicle = [...trucks, ...trailers].find((v) => v.id === opForm.vehicleId);
  const installWheels: SchemeWheel[] = !opScheme
    ? []
    : opScheme.vehicle.id === opForm.vehicleId
      ? opScheme.truckWheels
      : opScheme.trailer?.id === opForm.vehicleId
        ? opScheme.trailerWheels
        : opScheme.truckWheels;
  const installPosOptions = (
    installWheels.length
      ? installWheels
      : positionsForKind(installVehicle?.vehicleKind).map((p) => ({ ...p, tire: null as TireRow | null }))
  ).map((p) => {
    const occ = "tire" in p ? p.tire : null;
    const busy = !!(occ && occ.id !== selectedId);
    return {
      value: p.code,
      label: busy ? `${p.label} — занята ${occ!.number}` : `${p.label} — свободно`,
      busy,
      occupant: occ || null,
    };
  });
  const installOccupant = installPosOptions.find((p) => p.value === opForm.positionCode)?.occupant || null;
  const shownOccupant = installOccupant || apiOccupant;
  const installOccupied = !!(shownOccupant && shownOccupant.id !== selectedId);
  const selectedInstalled = detail?.status === "installed" || selected?.status === "installed";
  const selectedWrittenOff = detail?.status === "written_off" || selected?.status === "written_off";
  const selectedInRepair = (detail?.status || selected?.status) === "repair";
  const selectedInstallBlocked = selectedWrittenOff || selectedInRepair;
  const alreadyOnTarget =
    selectedInstalled &&
    !!opForm.vehicleId &&
    !!opForm.positionCode &&
    (detail?.vehicle?.id || selected?.vehicle?.id) === opForm.vehicleId &&
    (detail?.positionCode || selected?.positionCode) === opForm.positionCode;
  const warehouseCandidates = sparePool.length
    ? sparePool.filter((r) => canPickTireFromStock(r.status) && r.id !== selectedId)
    : rows.filter((r) => canPickTireFromStock(r.status) && r.id !== selectedId);
  const setTargetVehicleId = opForm.vehicleId || schemeVehicleId;
  const setWheels: SchemeWheel[] = !opScheme
    ? []
    : opScheme.vehicle.id === setTargetVehicleId
      ? opScheme.truckWheels
      : opScheme.trailer?.id === setTargetVehicleId
        ? opScheme.trailerWheels
        : opScheme.truckWheels;
  const setAssigned = Object.entries(setPositions).filter(([, pos]) => pos);
  const setDupPos = new Set(setAssigned.map(([, pos]) => pos)).size !== setAssigned.length;
  const setIdSet = new Set(setTires.map((t) => t.id));
  const setConflicts = setAssigned
    .map(([, pos]) => {
      const wheel = setWheels.find((w) => w.code === pos);
      const occ = wheel?.tire;
      if (!occ || setIdSet.has(occ.id)) return null;
      return { pos, number: occ.number, label: wheel?.label || pos };
    })
    .filter((x): x is { pos: string; number: string; label: string } => !!x);

  function closeOp() {
    if (confirm) return;
    setOp(null);
    setOpError("");
    setApiOccupant(null);
  }

  function openInstall() {
    if (!canInstallTire(detail?.status || selected?.status)) {
      setError(selectedWrittenOff ? "Списанную шину нельзя установить" : "Шину в ремонте нельзя установить, пока не изменят статус");
      return;
    }
    const vid = selected?.vehicle?.id || schemeVehicleId;
    const v = [...trucks, ...trailers].find((x) => x.id === vid);
    setOpError("");
    setApiOccupant(null);
    setOp("install");
    setOpForm({
      vehicleId: vid,
      positionCode: "",
      odometerKm: String(v?.odometerKm || trucks.find((t) => t.id === schemeVehicleId)?.odometerKm || ""),
      occupantRemoveReason: "replacement",
    });
  }

  function submitInstall() {
    if (!opForm.vehicleId || !opForm.positionCode) {
      setOpError("Укажите ТС и позицию");
      return;
    }
    if (!canInstallTire(detail?.status || selected?.status)) {
      setOpError(
        selectedWrittenOff ? "Списанную шину нельзя установить" : "Шину в ремонте нельзя установить, пока не изменят статус"
      );
      return;
    }
    if (!opForm.odometerKm) {
      setOpError("Укажите пробег ТС на момент установки");
      return;
    }
    if (alreadyOnTarget) {
      setOpError("Эта шина уже стоит на выбранной позиции");
      return;
    }
    if (installOccupied) {
      setConfirm("install-replace");
      return;
    }
    if (selectedInstalled) {
      setConfirm("install-move");
      return;
    }
    runAction("install", {
      vehicleId: opForm.vehicleId,
      positionCode: opForm.positionCode,
      odometerKm: opForm.odometerKm,
    });
  }

  function submitRemove() {
    if (!selectedInstalled) {
      setOpError("Снять можно только установленную шину");
      return;
    }
    if (!opForm.reason) {
      setOpError("Укажите причину снятия");
      return;
    }
    if (opForm.reason === "other" && !String(opForm.comment || "").trim()) {
      setOpError("Укажите комментарий к причине");
      return;
    }
    if (!opForm.destination) {
      setOpError("Укажите, что сделать с шиной");
      return;
    }
    if (isMoveRemoveDestination(opForm.destination)) {
      closeOp();
      openInstall();
      return;
    }
    if (opForm.destination === "other" && !String(opForm.comment || opForm.destinationComment || "").trim()) {
      setOpError("Укажите комментарий");
      return;
    }
    if (opForm.destination === "warehouse" && !opForm.warehouseId) {
      setOpError("Укажите склад");
      return;
    }
    const odo = Number(String(opForm.odometerKm || "").replace(",", "."));
    if (!opForm.odometerKm || !Number.isFinite(odo)) {
      setOpError("Укажите пробег ТС при снятии");
      return;
    }
    if (odo < 0) {
      setOpError("Пробег не может быть отрицательным");
      return;
    }
    const installOdo = detail?.mileageAtInstallKm;
    if (installOdo != null && odo < installOdo) {
      setOpError("Пробег при снятии не может быть меньше пробега, зафиксированного при установке шины.");
      return;
    }
    runAction("remove", {
      reason: opForm.reason,
      destination: opForm.destination,
      warehouseId: opForm.destination === "warehouse" ? opForm.warehouseId : undefined,
      comment: opForm.comment || undefined,
      destinationComment: opForm.destinationComment || undefined,
      odometerKm: opForm.odometerKm,
      writeOffReason: opForm.destination === "write_off" ? opForm.writeOffReason || undefined : undefined,
    });
  }

  function submitRotate() {
    if (!opForm.a || !opForm.b) {
      setOpError("Выберите две шины");
      return;
    }
    if (opForm.a === opForm.b) {
      setOpError("Выберите две разные шины — нельзя поменять шину саму с собой");
      return;
    }
    const a = rotateOptions.find((x) => x.value === opForm.a);
    const b = rotateOptions.find((x) => x.value === opForm.b);
    if (!a?.positionCode || !b?.positionCode) {
      setOpError("Не удалось определить позиции шин");
      return;
    }
    setConfirm("rotate");
  }

  function submitReplace() {
    if (!selectedInstalled || !detail?.vehicle?.id || !detail?.positionCode) {
      setOpError("Заменить можно только установленную шину");
      return;
    }
    if (!opForm.replacementId) {
      setOpError("Выберите шину со склада, которой заменяете");
      return;
    }
    if (!opForm.reason) {
      setOpError("Укажите, почему снимаете текущую шину");
      return;
    }
    setConfirm("replace");
  }

  function submitRepair() {
    if (selectedWrittenOff) {
      setOpError("Списанную шину нельзя отправить в ремонт");
      return;
    }
    if (selectedInstalled) {
      setConfirm("repair");
      return;
    }
    runAction("repair", opForm);
  }

  function submitRestore() {
    if (selectedWrittenOff) {
      setOpError("Списанную шину нельзя восстановить этим действием");
      return;
    }
    if (selectedInstalled) {
      setConfirm("restore");
      return;
    }
    runAction("restore", opForm);
  }

  function submitWriteOff() {
    if (selectedWrittenOff) {
      setOpError("Шина уже списана");
      return;
    }
    if (!opForm.reason) {
      setOpError("Укажите причину списания");
      return;
    }
    if (selected?.photoRequiredOnWriteOff && !(detail?.files.length || 0)) {
      setOpError("Для этой шины перед списанием нужно приложить фото");
      return;
    }
    if (selectedInstalled) {
      setConfirm("write-off");
      return;
    }
    runAction("write_off", { ...opForm, hasPhoto: (detail?.files.length || 0) > 0 });
  }

  function startMeasure() {
    setOpError("");
    setOpForm({});
    setOp("measure");
  }

  function startRemove() {
    const v = [...trucks, ...trailers].find((x) => x.id === (detail?.vehicle?.id || selected?.vehicle?.id));
    setOpError("");
    setOp("remove");
    setOpForm({
      reason: "",
      destination: "warehouse",
      warehouseId: dicts?.warehouses[0]?.id || "",
      odometerKm: String(v?.odometerKm ?? ""),
      comment: "",
      destinationComment: "",
      writeOffReason: "",
    });
  }

  async function startReplace() {
    setOpError("");
    setOp("replace");
    setOpForm({
      reason: "replacement",
      replacementId: "",
      odometerKm: String(
        [...trucks, ...trailers].find((v) => v.id === (detail?.vehicle?.id || selected?.vehicle?.id))?.odometerKm ||
          trucks.find((t) => t.id === schemeVehicleId)?.odometerKm ||
          ""
      ),
    });
    const res = await fetch("/api/tires?tab=warehouse&pageSize=100");
    const json = await res.json();
    const extra = await fetch("/api/tires?status=restored&pageSize=50")
      .then((r) => r.json())
      .catch(() => ({ tires: [] }));
    const merged = [...(json.tires || []), ...(extra.tires || [])].filter((r: TireRow) =>
      canPickTireFromStock(r.status)
    ) as TireRow[];
    setSparePool([...new Map(merged.map((r) => [r.id, r])).values()]);
  }

  function startRotate() {
    setOpError("");
    setOpForm({});
    setOp("rotate");
  }

  function startRepair() {
    const v = [...trucks, ...trailers].find((x) => x.id === (detail?.vehicle?.id || selected?.vehicle?.id));
    setOpError("");
    setOpForm({ odometerKm: String(v?.odometerKm ?? "") });
    setOp("repair");
  }

  function startRestore() {
    setOpError("");
    setOpForm({ newTreadMm: "14" });
    setOp("restore");
  }

  function startWriteOff() {
    const v = [...trucks, ...trailers].find((x) => x.id === (detail?.vehicle?.id || selected?.vehicle?.id));
    setOpError("");
    setOpForm({ reason: "", odometerKm: String(v?.odometerKm ?? "") });
    setOp("write_off");
  }

  type QuickAction = {
    key: string;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    disabled?: boolean;
    title?: string;
    variant?: "secondary" | "danger";
  };

  const quickActions: QuickAction[] = [
    { key: "measure", label: "Замер", icon: <Ruler size={14} />, onClick: startMeasure },
    {
      key: "install",
      label: "Переставить",
      icon: <Gauge size={14} />,
      onClick: openInstall,
      disabled: selectedInstallBlocked,
      title: selectedWrittenOff
        ? "Списанную шину нельзя переставить"
        : selectedInRepair
          ? "Шину в ремонте нельзя установить"
          : undefined,
    },
    {
      key: "remove",
      label: "Снять",
      icon: <ArrowLeftRight size={14} />,
      onClick: startRemove,
      disabled: !selectedInstalled,
      title: !selectedInstalled ? "Снять можно только установленную шину" : undefined,
    },
    {
      key: "repair",
      label: "В ремонт",
      icon: <Hammer size={14} />,
      onClick: startRepair,
      disabled: selectedWrittenOff || selectedInRepair,
      title: selectedWrittenOff ? "Списанную шину нельзя отправить в ремонт" : undefined,
    },
    {
      key: "restore",
      label: "Восстановление",
      icon: <RefreshCw size={14} />,
      onClick: startRestore,
      disabled: selectedWrittenOff,
      title: selectedWrittenOff ? "Списанную шину нельзя наварить — сначала отмените списание" : undefined,
    },
    selectedWrittenOff
      ? {
          key: "cancel_write_off",
          label: "Отменить списание",
          icon: <Undo2 size={14} />,
          onClick: () => setConfirm("cancel-write-off"),
        }
      : {
          key: "write_off",
          label: "Списать",
          icon: <Ban size={14} />,
          onClick: startWriteOff,
          variant: "danger" as const,
        },
  ];

  const installedMileage =
    detail && detail.status === "installed" && detail.mileageAtInstallKm != null && detail.vehicle?.odometerKm != null
      ? Math.max(0, detail.vehicle.odometerKm - detail.mileageAtInstallKm)
      : null;
  const lastMeasurement = detail?.measurements?.[0] || null;
  const repairsSum = detail ? eventCost(detail.events, "repaired") : 0;
  const restoreSum = detail ? eventCost(detail.events, "restored") : 0;
  const purchaseSum = detail?.price || 0;
  const fullCost = purchaseSum + repairsSum + restoreSum;
  const glonassMileage = detail?.vehicle?.odometerSource === "glonass" || detail?.vehicle?.gpsEnabled;
  const mileageSourceLabel = glonassMileage ? "ГЛОНАСС" : "вручную";
  const syncAgo = agoLabel(detail?.lastMileageSyncAt);
  const installEvents = (detail?.events || []).filter((e) => ["installed", "removed", "rotated"].includes(e.type || ""));
  const repairEvents = (detail?.events || []).filter((e) => ["repaired", "restored", "written_off"].includes(e.type || ""));
  const treadPct =
    detail && detail.currentTreadMm != null
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(
              ((detail.currentTreadMm - (detail.minTreadDepthMm ?? 4)) /
                Math.max(0.1, (detail.initialTreadMm ?? 16) - (detail.minTreadDepthMm ?? 4))) *
                100
            )
          )
        )
      : null;

  function submitApplySet() {
    if (opForm.setAction === "remove") {
      applySet();
      return;
    }
    if (!setAssigned.length) {
      setOpError("Назначьте хотя бы одну позицию");
      return;
    }
    if (setDupPos) {
      setOpError("Одна позиция назначена двум шинам комплекта — так нельзя");
      return;
    }
    if (setConflicts.length) {
      setConfirm("set-install");
      return;
    }
    applySet();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Учёт шин и покрышек</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Каждая шина — отдельный актив: установка, пробег из ГЛОНАСС, протектор, ремонт и списание.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => exportFile("xlsx")}>
            <Download size={16} /> Excel
          </Button>
          <Button variant="secondary" onClick={() => exportFile("csv")}>
            CSV
          </Button>
          <Button
            onClick={() => {
              setForm({ ...emptyForm, warehouseId: dicts?.warehouses[0]?.id || "" });
              setAddOpen(true);
            }}
          >
            <Plus size={16} /> Добавить шину
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi icon={<CircleDot size={18} />} label="Всего шин" value={String(kpi.total)} active={tab === "all" && !attentionOnly} onClick={() => { setTab("all"); setAttentionOnly(false); }} />
        <Kpi icon={<Gauge size={18} />} label="Установлено" value={String(kpi.installed)} active={tab === "installed"} onClick={() => { setTab("installed"); setAttentionOnly(false); }} />
        <Kpi icon={<Warehouse size={18} />} label="На складе" value={String(kpi.warehouse)} active={tab === "warehouse"} onClick={() => { setTab("warehouse"); setAttentionOnly(false); }} />
        <Kpi icon={<AlertTriangle size={18} />} label="Требуют замены" value={String(kpi.needsReplace)} warn={kpi.needsReplace > 0} active={tab === "replace"} onClick={() => { setTab("replace"); setAttentionOnly(false); }} />
        <Kpi icon={<Wrench size={18} />} label="В ремонте" value={String(kpi.repair)} warn={kpi.repair > 0} active={tab === "repair"} onClick={() => { setTab("repair"); setAttentionOnly(false); }} />
        <Kpi icon={<Wallet size={18} />} label="Стоимость на балансе" value={formatCurrency(kpi.balanceValue)} />
      </div>

      {forecast && forecast.count > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
          В ближайшие {forecast.days} дней ориентировочно потребуется заменить <b>{forecast.count}</b> шин. Бюджет ≈{" "}
          {formatCurrency(forecast.budget)}. {forecast.note}
        </div>
      )}

      <Card>
        <div className="flex flex-wrap gap-3">
          <Input label="Поиск" icon={<Search size={14} />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по № шины, модели, ТС…" className="min-w-[220px]" />
          <Select label="ТС" options={[{ value: "", label: "Все" }, ...trucks.map((v) => ({ value: v.id, label: v.label || maskPlateRu(v.truckNumber) }))]} value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="min-w-[150px]" />
          <Select label="Прицеп" options={[{ value: "", label: "Все" }, ...trailers.map((v) => ({ value: v.id, label: v.label || maskPlateRu(v.truckNumber) }))]} value={trailerId} onChange={(e) => setTrailerId(e.target.value)} className="min-w-[150px]" />
          <Select label="Производитель" options={[{ value: "", label: "Все" }, ...(dicts?.manufacturers || []).map((v) => ({ value: v, label: v }))]} value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} />
          <Select label="Модель" options={[{ value: "", label: "Все" }, ...(dicts?.models || []).map((v) => ({ value: v, label: v }))]} value={model} onChange={(e) => setModel(e.target.value)} />
          <Select label="Размер" options={[{ value: "", label: "Все" }, ...filterSizeOptions.map((v) => ({ value: v, label: v }))]} value={size} onChange={(e) => setSize(e.target.value)} className="min-w-[150px]" />
          <Select label="Статус" options={[{ value: "", label: "Все" }, ...TIRE_STATUSES.map((s) => ({ value: s.value, label: s.label }))]} value={status} onChange={(e) => setStatus(e.target.value)} />
          <Select label="Сезонность" options={[{ value: "", label: "Все" }, ...TIRE_SEASONS.map((s) => ({ value: s.value, label: s.label }))]} value={seasonality} onChange={(e) => setSeasonality(e.target.value)} />
          <Select label="Склад" options={[{ value: "", label: "Все" }, ...(dicts?.warehouses || []).map((w) => ({ value: w.id, label: w.name }))]} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} />
          <Select label="Состояние" options={[{ value: "", label: "Все" }, ...TIRE_CONDITIONS.map((s) => ({ value: s.value, label: s.label }))]} value={condition} onChange={(e) => setCondition(e.target.value)} />
          <div className="flex items-end pb-0.5">
            <button
              type="button"
              onClick={() => {
                setAttentionOnly((v) => !v);
                if (!attentionOnly) setTab("attention");
                else if (tab === "attention") setTab("all");
              }}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-medium transition-colors",
                attentionOnly || tab === "attention"
                  ? "border-brand bg-brand text-white"
                  : "border-border bg-surface text-foreground hover:border-brand/50"
              )}
            >
              Требуют внимания
              {kpi.attention > 0 && (
                <span className={cn("inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold", attentionOnly || tab === "attention" ? "bg-white text-brand" : "bg-red-600 text-white")}>
                  {kpi.attention}
                </span>
              )}
            </button>
          </div>
        </div>
      </Card>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {[
              ["all", "Все"],
              ["installed", "Установлены"],
              ["warehouse", "На складе"],
              ["attention", "Требуют внимания"],
              ["repair", "В ремонте"],
              ["written_off", "Списаны"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  tab === id ? "border-brand bg-brand text-white" : "border-border bg-surface text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {loading ? (
            <LoadingSpinner />
          ) : rows.length === 0 ? (
            <Card>
              <EmptyState title="Шин нет" icon={<CircleDot className="h-10 w-10 text-brand/50" />} />
            </Card>
          ) : (
            <Card noPadding>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1100px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                      <th className="px-4 py-2">№ шины</th>
                      <th className="px-4 py-2">Производитель / модель</th>
                      <th className="px-4 py-2">Размер</th>
                      <th className="px-4 py-2">Текущее ТС</th>
                      <th className="px-4 py-2">Позиция</th>
                      <th className="px-4 py-2">Статус</th>
                      <th className="px-4 py-2">Пробег</th>
                      <th className="px-4 py-2">Протектор</th>
                      <th className="px-4 py-2">Остаток</th>
                      <th className="px-4 py-2">Состояние</th>
                      <th className="px-4 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((t) => (
                      <tr
                        key={t.id}
                        onClick={() => selectTire(t.id, t.vehicle?.id)}
                        onDoubleClick={() => {
                          selectTire(t.id, t.vehicle?.id);
                          openDrawer(t.id);
                        }}
                        title="Один щелчок — выбрать, два — открыть карточку"
                        className={cn(
                          "cursor-pointer border-b border-border/50 transition-colors hover:bg-surface-hover",
                          selectedId === t.id && "bg-brand/10 font-medium ring-2 ring-inset ring-brand/60 dark:bg-brand/20",
                          t.needsReplace && selectedId !== t.id && "bg-red-50/40 dark:bg-red-500/5"
                        )}
                      >
                        <td className="relative px-4 py-3 font-semibold">
                          {selectedId === t.id && (
                            <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] rounded-r-full bg-brand" />
                          )}
                          {t.number}
                        </td>
                        <td className="px-4 py-3">
                          {t.model || "—"}
                          <div className="text-xs text-muted-foreground">{t.manufacturer}</div>
                        </td>
                        <td className="px-4 py-3">{t.size || "—"}</td>
                        <td className="px-4 py-3">{t.vehicle ? maskPlateRu(t.vehicle.truckNumber) : "—"}</td>
                        <td className="px-4 py-3">{t.positionLabel}</td>
                        <td className="px-4 py-3">
                          <Badge status={t.status} label={t.statusLabel} />
                        </td>
                        <td className="px-4 py-3">{km(t.mileage)}</td>
                        <td className="px-4 py-3">{mm(t.currentTreadMm)}</td>
                        <td className="px-4 py-3">{km(t.remainingKm)}</td>
                        <td className="px-4 py-3">
                          <Badge status={conditionView(t).status} label={conditionView(t).label} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant={selectedId === t.id ? "primary" : "ghost"}
                            onClick={(e) => {
                              e.stopPropagation();
                              selectTire(t.id, t.vehicle?.id);
                              openDrawer(t.id);
                            }}
                          >
                            Открыть
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-4 pb-3">
                <Pagination compact page={page} totalPages={pages} onPage={setPage} totalItems={total} />
              </div>
            </Card>
          )}

        </div>

        <div className="space-y-4">
          <Card>
            <p className="mb-2 text-sm font-semibold">Схема осей ТС</p>
            <Select
              options={trucks.map((v) => ({ value: v.id, label: v.label || maskPlateRu(v.truckNumber) }))}
              value={schemeVehicleId}
              onChange={(e) => setSchemeVehicleId(e.target.value)}
            />
            {scheme?.trailer && (
              <p className="mt-1 text-xs text-muted-foreground">Прицеп: {maskPlateRu(scheme.trailer.truckNumber)}</p>
            )}
            {scheme ? (
              <>
                <TireAxleDiagram
                  truckWheels={scheme.truckWheels}
                  trailerWheels={scheme.trailerWheels}
                  selectedId={selectedId}
                  truckLabel={scheme.vehicle.label || scheme.vehicle.displayName}
                  trailerLabel={scheme.trailer?.label || scheme.trailer?.displayName}
                  onSelect={(id) => {
                    if (!id) return;
                    const wheel = [...scheme.truckWheels, ...scheme.trailerWheels].find((w) => w.tire?.id === id);
                    selectTire(id, wheel?.tire ? scheme.vehicle.id : undefined);
                  }}
                  onOpen={(id) => {
                    const wheel = [...scheme.truckWheels, ...scheme.trailerWheels].find((w) => w.tire?.id === id);
                    selectTire(id, wheel?.tire ? scheme.vehicle.id : undefined);
                    openDrawer(id);
                  }}
                  className="mt-3"
                />
                <TireSchemeLegend />
                <p className="mt-2 text-xs text-muted-foreground">Один щелчок по колесу — выбрать, два — открыть карточку.</p>
                <Button size="sm" variant="secondary" className="mt-3 w-full" onClick={startRotate}>
                  <ArrowLeftRight size={14} /> Перестановка двух шин
                </Button>
              </>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">Выберите тягач, чтобы увидеть оси и позиции.</p>
            )}
          </Card>

          {(dicts?.sets.length || 0) > 0 && (
            <Card>
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <Layers size={16} className="text-brand" /> Комплекты
              </p>
              <ul className="space-y-2 text-sm">
                {dicts!.sets.map((s) => (
                  <li key={s.id} className="rounded-xl border border-border px-3 py-2">
                    <div className="font-medium">{s.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {s.count} шин{s.seasonality ? ` · ${s.seasonality}` : ""}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setOp("set");
                    setOpForm({ setAction: "install", setId: dicts?.sets[0]?.id || "", vehicleId: schemeVehicleId });
                    loadSetTires(dicts?.sets[0]?.id || "");
                  }}
                >
                  Установить комплект
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setOp("set");
                    setOpForm({ setAction: "remove", setId: dicts?.sets[0]?.id || "" });
                  }}
                >
                  Снять сезонно
                </Button>
              </div>
            </Card>
          )}

          <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setShowAnalytics((v) => !v)}>
            {showAnalytics ? "Скрыть аналитику" : "Аналитика по производителям"}
          </button>
          {showAnalytics && (
            <Card>
              <p className="mb-2 text-sm font-semibold">Производители и модели</p>
              <div className="space-y-2 text-xs">
                {analytics.slice(0, 8).map((a) => (
                  <div key={`${a.manufacturer}-${a.model}`} className="flex justify-between gap-2">
                    <span>
                      {a.manufacturer} {a.model}
                    </span>
                    <span className="text-muted-foreground">
                      {a.count} шт. · {km(a.avgMileage)} · {a.avgCostPerKm ?? "—"} ₽/км
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      <ResizableModal
        open={drawerOpen}
        onClose={() => {
          if (op || confirm) return;
          closeDrawer();
        }}
        title={detail && detail.id === selectedId ? detail.number : "Карточка шины"}
        storageKey="tire-card-v2"
        defaultWidthRatio={0.52}
        defaultHeightRatio={0.58}
        headerAccent={
          detail && detail.id === selectedId ? (
            <>
              <Badge status={detail.status} label={detail.statusLabel} />
              <Badge status={detail.condition || "good"} label={detail.conditionLabel} />
            </>
          ) : null
        }
        subtitle={
          detail && detail.id === selectedId ? (
            <>
              <p className="text-sm font-medium text-foreground">
                {[detail.manufacturer, detail.model].filter(Boolean).join(" ") || "—"} · {detail.size || "—"}
              </p>
              <p>
                DOT {detail.dotCode || "—"} · {detail.seasonalityLabel} · {detail.tireTypeLabel}
                {detail.serialNumber ? ` · с/н ${detail.serialNumber}` : ""}
              </p>
            </>
          ) : undefined
        }
        headerRight={detail && detail.id === selectedId ? <TireQr value={detail.qrCode || detail.number} /> : null}
        toolbar={
          <div className="flex gap-1 overflow-x-auto border-b border-border px-3">
            {DRAWER_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setDrawerTab(t.id)}
                className={cn(
                  "relative shrink-0 whitespace-nowrap px-3 py-2.5 text-sm font-medium transition-colors",
                  drawerTab === t.id ? "text-brand" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {t.label}
                {drawerTab === t.id && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-brand" />}
              </button>
            ))}
          </div>
        }
        footer={
          <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3">
            {quickActions.map((a) => (
              <Button
                key={a.key}
                size="sm"
                variant={a.variant === "danger" ? "danger" : "secondary"}
                disabled={a.disabled}
                title={a.title}
                onClick={a.onClick}
              >
                {a.icon} {a.label}
              </Button>
            ))}
          </div>
        }
      >
              {detail && detail.id === selectedId ? (
                <>
                  {drawerTab === "main" && (
                    <div className="space-y-5">
                      {detail.status === "installed" ? (
                        <DrawerSection title="Текущая установка">
                          <dl className="grid grid-cols-2 gap-3 text-sm">
                            <Field k="ТС" v={detail.vehicle?.displayName || detail.vehicle?.label || "—"} />
                            <Field k="Госномер" v={detail.vehicle ? maskPlateRu(detail.vehicle.truckNumber) : "—"} />
                            <Field k="Позиция" v={detail.positionLabel} />
                            <Field k="Дата установки" v={dateOnly(detail.installedAt)} />
                            <Field k="Пробег ТС при установке" v={km(detail.mileageAtInstallKm)} />
                            <Field k="Текущий пробег ТС" v={km(detail.vehicle?.odometerKm)} />
                            <Field k="Пробег на этой установке" v={km(installedMileage)} />
                            <Field k="Общий пробег шины" v={km(detail.mileage)} />
                            <Field
                              k="Источник пробега"
                              v={`${mileageSourceLabel}${syncAgo ? ` · обновлено ${syncAgo}` : " · нет данных"}`}
                            />
                          </dl>
                          {detail.lastMileageSyncAt && (
                            <p className="text-xs text-muted-foreground">
                              Последняя синхронизация {formatDateTime(detail.lastMileageSyncAt)}
                            </p>
                          )}
                          <Button size="sm" variant="secondary" onClick={() => void startReplace()}>
                            Заменить на шину со склада
                          </Button>
                        </DrawerSection>
                      ) : (
                        <DrawerSection title="Местонахождение">
                          <dl className="grid grid-cols-2 gap-3 text-sm">
                            <Field k="Статус" v={detail.statusLabel} />
                            <Field k="Место" v={detail.locationLabel} />
                            <Field k="Склад" v={detail.warehouse} />
                            <Field k="Ячейка" v={detail.warehouseZone} />
                            <Field k="Дата поступления" v={dateOnly(detail.receivedAt)} />
                            <Field k="Общий пробег шины" v={km(detail.mileage)} />
                          </dl>
                        </DrawerSection>
                      )}
                      <DrawerSection title="Паспорт">
                        <dl className="grid grid-cols-2 gap-3 text-sm">
                          <Field k="Конструкция" v={detail.constructionType} />
                          <Field k="Комплект" v={detail.setName} />
                          <Field k="RFID" v={detail.rfid} />
                          <Field k="Возраст" v={detail.ageYears != null ? `${detail.ageYears} лет` : null} />
                          {detail.restoreCount ? <Field k="Наварок" v={String(detail.restoreCount)} /> : null}
                          {detail.writtenOffAt ? <Field k="Списана" v={`${dateOnly(detail.writtenOffAt)}${detail.writeOffReasonLabel ? ` · ${detail.writeOffReasonLabel}` : ""}`} /> : null}
                        </dl>
                        {detail.comment && <p className="text-sm text-muted-foreground">{detail.comment}</p>}
                      </DrawerSection>
                      {detail.problems.length > 0 && (
                        <DrawerSection title="Связанные проблемы">
                          <ul className="space-y-1 text-sm">
                            {detail.problems.map((p) => (
                              <li key={p.id}>
                                <Link href={`/carrier/fleet/maintenance?id=${p.id}`} className="text-brand hover:underline">
                                  {p.number}: {p.title}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </DrawerSection>
                      )}
                    </div>
                  )}

                  {drawerTab === "condition" && (
                    <div className="space-y-5">
                      <DrawerSection title="Протектор">
                        <dl className="grid grid-cols-3 gap-3 text-sm">
                          <Field k="Текущий" v={mm(detail.currentTreadMm)} />
                          <Field k="Начальный" v={mm(detail.initialTreadMm)} />
                          <Field k="Минимум" v={mm(detail.minTreadDepthMm)} />
                        </dl>
                        <TreadBar current={detail.currentTreadMm} initial={detail.initialTreadMm} min={detail.minTreadDepthMm} />
                        {treadPct != null && (
                          <p className="text-xs text-muted-foreground">Остаток ресурса протектора ≈ {treadPct}%</p>
                        )}
                      </DrawerSection>
                      <DrawerSection title="Замер в трёх точках">
                        {lastMeasurement ? (
                          <>
                            <dl className="grid grid-cols-3 gap-3 text-sm">
                              <Field k="Внутр." v={mm(lastMeasurement.innerMm)} />
                              <Field k="Центр" v={mm(lastMeasurement.centerMm)} />
                              <Field k="Наруж." v={mm(lastMeasurement.outerMm)} />
                            </dl>
                            <p className="text-xs text-muted-foreground">
                              {formatDateTime(lastMeasurement.measuredAt)}
                              {lastMeasurement.actorName ? ` · ${lastMeasurement.actorName}` : ""}
                            </p>
                            {(lastMeasurement.unevenWear || detail.condition === "uneven") && (
                              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                                Неравномерный износ. Проверьте геометрию оси и давление в паре.
                              </p>
                            )}
                          </>
                        ) : (
                          <p className="text-sm text-muted-foreground">Замеров ещё не было.</p>
                        )}
                      </DrawerSection>
                      <DrawerSection title="Остаток ресурса">
                        <dl className="grid grid-cols-2 gap-3 text-sm">
                          <Field k="Остаток пробега" v={km(detail.remainingKm)} />
                          <Field k="Норма пробега" v={km(detail.mileageNormKm)} />
                          <Field k="Накоплено" v={km(detail.mileage)} />
                        </dl>
                      </DrawerSection>
                      <DrawerSection title="TPMS">
                        {detail.pressureBar == null ? (
                          <p className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Radio size={16} /> TPMS не подключён
                          </p>
                        ) : (
                          <dl className="grid grid-cols-2 gap-3 text-sm">
                            <Field k="Давление" v={`${detail.pressureBar} бар`} />
                            <Field
                              k="Температура"
                              v={detail.temperatureC != null ? `${detail.temperatureC.toLocaleString("ru-RU")} °C` : "—"}
                            />
                            <Field
                              k="Допуск"
                              v={`${detail.minPressureBar ?? 7.2}–${detail.maxPressureBar ?? 9.5} бар`}
                            />
                            <Field k="Рекомендуемое" v={detail.recommendedPressure != null ? `${detail.recommendedPressure} бар` : "—"} />
                          </dl>
                        )}
                      </DrawerSection>
                      {detail.flags.length > 0 && (
                        <DrawerSection title="Требует внимания">
                          <ul className="space-y-2">
                            {detail.flags.map((f) => (
                              <li
                                key={f.kind}
                                className={cn(
                                  "rounded-xl border px-3 py-2 text-sm",
                                  f.critical
                                    ? "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-100"
                                    : "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
                                )}
                              >
                                <p className="flex items-center gap-2 font-medium">
                                  <AlertTriangle size={14} /> {f.label}
                                </p>
                                {flagExplanation(f.kind, detail) && (
                                  <p className="mt-1 text-xs opacity-90">{flagExplanation(f.kind, detail)}</p>
                                )}
                              </li>
                            ))}
                          </ul>
                          {detail.flags.some((f) => f.kind === "uneven") && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={async () => {
                                await fetch(`/api/tires/${detail.id}/problem`, {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ geometry: true }),
                                });
                                loadDetail(detail.id);
                              }}
                            >
                              Проверить геометрию ТС
                            </Button>
                          )}
                        </DrawerSection>
                      )}
                    </div>
                  )}

                  {drawerTab === "economy" && (
                    <DrawerSection title="Стоимость владения">
                      <dl className="grid grid-cols-2 gap-3 text-sm">
                        <Field k="Закупка" v={purchaseSum ? formatCurrency(purchaseSum) : "—"} />
                        <Field k="Ремонты" v={formatCurrency(repairsSum)} />
                        <Field k="Восстановление" v={formatCurrency(restoreSum)} />
                        <Field k="Итого" v={formatCurrency(fullCost)} />
                        <Field k="Пробег" v={km(detail.mileage)} />
                        <Field
                          k="₽/км"
                          v={detail.costPerKm != null ? `${detail.costPerKm.toLocaleString("ru-RU")} ₽` : "недостаточно данных"}
                        />
                        <Field k="Поставщик" v={detail.purchaseSupplier} />
                        <Field k="Документ" v={detail.purchaseDocument} />
                      </dl>
                      {detail.mileage <= 0 && (
                        <p className="text-xs text-muted-foreground">Стоимость километра появится после пробега.</p>
                      )}
                    </DrawerSection>
                  )}

                  {drawerTab === "installs" && <EventTimeline events={installEvents} empty="Установок пока не было." />}
                  {drawerTab === "repairs" && <EventTimeline events={repairEvents} empty="Ремонтов и восстановлений нет." />}
                  {drawerTab === "files" && (
                    <div className="space-y-3">
                      {detail.files.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Файлов нет.</p>
                      ) : (
                        <ul className="space-y-2">
                          {detail.files.map((f) => (
                            <li key={f.id}>
                              <a
                                href={`/api/tires/${detail.id}/files/${f.id}`}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-3 rounded-xl border border-border px-3 py-2 text-sm hover:border-brand/40 hover:bg-brand/5"
                              >
                                <Paperclip size={16} className="text-brand" />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-medium">{f.fileName}</span>
                                  <span className="text-xs text-muted-foreground">
                                    {f.kind}
                                    {fileSize(f.sizeBytes) ? ` · ${fileSize(f.sizeBytes)}` : ""}
                                    {f.createdAt ? ` · ${dateOnly(f.createdAt)}` : ""}
                                  </span>
                                </span>
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  {drawerTab === "history" && (
                    <div className="space-y-6">
                      <EventTimeline events={detail.events} empty="История пуста." />
                      {(detail.audits?.length || 0) > 0 && (
                        <DrawerSection title="Изменения данных">
                          <ul className="space-y-2 text-xs text-muted-foreground">
                            {detail.audits!.map((a) => (
                              <li key={a.id} className="rounded-lg border border-border px-3 py-2">
                                <span className="font-medium text-foreground">{formatDateTime(a.createdAt)}</span>
                                {a.actorName ? ` · ${a.actorName}` : ""} · {a.action}
                                {a.field ? ` · ${a.field}` : ""}
                                {(a.oldValue || a.newValue) && (
                                  <span>
                                    {": "}
                                    {a.oldValue || "—"} → {a.newValue || "—"}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </DrawerSection>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <LoadingSpinner />
              )}
      </ResizableModal>

      <ResizableModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Добавить шину"
        storageKey="tire-create"
        defaultWidthRatio={0.62}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)}>Отмена</Button>
            <Button onClick={createTire} disabled={saving}>Сохранить</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Внутренний номер" value={form.number} placeholder="Пусто — номер присвоится сам" onChange={(e) => setForm({ ...form, number: e.target.value })} />
          <Input label="Производитель" value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} />
          <Input label="Модель *" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
          <Select
            label="Размер"
            options={formSizeOptions.map((s) => ({ value: s, label: s }))}
            value={form.size}
            onChange={(e) => setForm({ ...form, size: e.target.value })}
          />
          <Select label="Сезонность *" options={[...TIRE_SEASONS]} value={form.seasonality} onChange={(e) => setForm({ ...form, seasonality: e.target.value })} />
          <Select label="Назначение" options={[...TIRE_PURPOSES]} value={form.tireType} onChange={(e) => setForm({ ...form, tireType: e.target.value })} />
          <Select label="Конструкция" options={[...TIRE_CONSTRUCTIONS]} value={form.constructionType} onChange={(e) => setForm({ ...form, constructionType: e.target.value })} />
          <Input label="Заводской / серийный номер" value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} />
          <Input label="DOT" value={form.dotCode} placeholder="1423" onChange={(e) => setForm({ ...form, dotCode: e.target.value })} />
          <Select label="Склад" options={(dicts?.warehouses || []).map((w) => ({ value: w.id, label: w.name }))} value={form.warehouseId} onChange={(e) => setForm({ ...form, warehouseId: e.target.value })} />
          <Input label="Ячейка / зона" value={form.warehouseZone} onChange={(e) => setForm({ ...form, warehouseZone: e.target.value })} />
          <Select label="Местонахождение" options={[...TIRE_LOCATION_KINDS]} value={form.locationKind} onChange={(e) => setForm({ ...form, locationKind: e.target.value })} />
          <Select
            label="Списать со склада (SKU)"
            options={[{ value: "", label: "Не списывать количество" }, ...(dicts?.spareParts || []).map((p) => ({ value: p.id, label: `${p.name} (${p.quantity})` }))]}
            value={form.fromSparePartId}
            onChange={(e) => setForm({ ...form, fromSparePartId: e.target.value })}
          />
          <Input label="Цена, ₽" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          <Input label="НДС, ₽" type="number" value={form.purchaseVat} onChange={(e) => setForm({ ...form, purchaseVat: e.target.value })} />
          <Input label="Поставщик" value={form.purchaseSupplier} onChange={(e) => setForm({ ...form, purchaseSupplier: e.target.value })} />
          <Input label="Документ закупки" value={form.purchaseDocument} onChange={(e) => setForm({ ...form, purchaseDocument: e.target.value })} />
          <DateInput label="Дата поступления" value={form.receivedAt} onChange={(e) => setForm({ ...form, receivedAt: e.target.value })} />
          <Input label="Первоначальный пробег б/у, км" type="number" value={form.mileageFromStartKm} onChange={(e) => setForm({ ...form, mileageFromStartKm: e.target.value })} />
          <Input label="Норма пробега, км" type="number" value={form.mileageNormKm} onChange={(e) => setForm({ ...form, mileageNormKm: e.target.value })} />
          <Input label="Первоначальный протектор, мм" type="number" value={form.initialTreadMm} onChange={(e) => setForm({ ...form, initialTreadMm: e.target.value })} />
          <Input label="Мин. глубина протектора, мм" type="number" value={form.minTreadDepthMm} onChange={(e) => setForm({ ...form, minTreadDepthMm: e.target.value })} />
          <Input label="Рекомендуемое давление, бар" type="number" value={form.recommendedPressure} onChange={(e) => setForm({ ...form, recommendedPressure: e.target.value })} />
          <Input label="RFID" value={form.rfid} onChange={(e) => setForm({ ...form, rfid: e.target.value })} />
          <Select label="Комплект" options={[{ value: "", label: "Без комплекта" }, ...(dicts?.sets || []).map((s) => ({ value: s.id, label: s.name }))]} value={form.setId} onChange={(e) => setForm({ ...form, setId: e.target.value })} />
          <Select label="Статус" options={TIRE_STATUSES.filter((s) => s.value !== "installed" && s.value !== "written_off")} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} />
          <div className="sm:col-span-2">
            <Textarea label="Комментарий" value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <FileDropzone files={formFiles} onChange={setFormFiles} accept="image/*,.pdf" label="Фото шины" />
          </div>
        </div>
      </ResizableModal>

      <ResizableModal
        open={op === "install"}
        onClose={closeOp}
        title={selectedInstalled ? "Переставить шину" : "Установить шину"}
        storageKey="tire-install"
        footer={
          <>
            <Button variant="secondary" onClick={closeOp}>Отмена</Button>
            <Button disabled={saving || alreadyOnTarget || selectedInRepair} onClick={submitInstall}>
              {installOccupied ? "Заменить на этой позиции" : selectedInstalled ? "Переставить" : "Установить"}
            </Button>
          </>
        }
      >
        {opError && <p className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{opError}</p>}
        {selectedInstalled && (
          <p className="mb-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
            Сейчас стоит на {detail?.positionLabel || selected?.positionLabel}. При перестановке пробег сохранится, в истории появится снятие и новая установка.
          </p>
        )}
        {detail?.status === "repair" && (
          <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Шину в ремонте нельзя установить, пока её статус не изменят.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="ТС / прицеп"
            options={[...trucks, ...trailers].map((v) => ({ value: v.id, label: v.label || maskPlateRu(v.truckNumber) }))}
            value={opForm.vehicleId || ""}
            onChange={(e) => {
              const v = [...trucks, ...trailers].find((x) => x.id === e.target.value);
              setApiOccupant(null);
              setOpForm({ ...opForm, vehicleId: e.target.value, positionCode: "", odometerKm: String(v?.odometerKm || "") });
            }}
          />
          <Select
            label="Позиция"
            options={[{ value: "", label: "Выберите" }, ...installPosOptions.map((p) => ({ value: p.value, label: p.label }))]}
            value={opForm.positionCode || ""}
            onChange={(e) => {
              setApiOccupant(null);
              setOpForm({ ...opForm, positionCode: e.target.value });
            }}
          />
          <Input label="Пробег ТС на установке, км *" type="number" value={opForm.odometerKm || ""} onChange={(e) => setOpForm({ ...opForm, odometerKm: e.target.value })} />
        </div>
        {alreadyOnTarget && (
          <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Эта шина уже стоит на выбранной позиции.
          </p>
        )}
        {installOccupied && shownOccupant && (
          <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-950">
            <p className="font-semibold">Позиция уже занята</p>
            <p className="mt-1">
              {shownOccupant.number}
              {shownOccupant.manufacturer ? ` · ${shownOccupant.manufacturer}` : ""}
              {shownOccupant.model ? ` ${shownOccupant.model}` : ""} стоит на этой оси.
              Если продолжите, она будет снята на склад, а выбранная шина встанет на её место.
            </p>
            <div className="mt-3">
              <Select
                label="Причина снятия стоящей шины"
                options={[...TIRE_REMOVE_REASONS]}
                value={opForm.occupantRemoveReason || "replacement"}
                onChange={(e) => setOpForm({ ...opForm, occupantRemoveReason: e.target.value })}
              />
            </div>
          </div>
        )}
      </ResizableModal>

      <ResizableModal
        open={op === "remove"}
        onClose={closeOp}
        title="Снять шину"
        storageKey="tire-remove"
        footer={
          <>
            <Button variant="secondary" onClick={closeOp}>Отмена</Button>
            <Button disabled={saving || !selectedInstalled} onClick={submitRemove}>
              {isMoveRemoveDestination(opForm.destination) ? "Переставить" : "Снять шину"}
            </Button>
          </>
        }
      >
        {opError && <p className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{opError}</p>}
        {!selectedInstalled ? (
          <p className="text-sm text-muted-foreground">Шина не установлена на ТС — снимать нечего.</p>
        ) : (
          <>
            <p className="mb-1 text-sm font-medium">
              Снять {detail?.number} с {detail?.positionLabel}
              {detail?.vehicle ? ` · ${maskPlateRu(detail.vehicle.truckNumber)}` : ""}
            </p>
            <p className="mb-4 text-xs text-muted-foreground">Пробег на этой установке будет сохранён.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Причина снятия *"
                options={[{ value: "", label: "Выберите причину" }, ...TIRE_REMOVE_REASONS]}
                value={opForm.reason || ""}
                onChange={(e) => setOpForm({ ...opForm, reason: e.target.value })}
              />
              <Select
                label="Что сделать с шиной *"
                options={[{ value: "", label: "Выберите действие" }, ...TIRE_REMOVE_DESTINATIONS]}
                value={opForm.destination || ""}
                onChange={(e) => {
                  const destination = e.target.value;
                  setOpForm({
                    ...opForm,
                    destination,
                    warehouseId: destination === "warehouse" ? opForm.warehouseId || dicts?.warehouses[0]?.id || "" : "",
                    destinationComment: destination === "repair" ? opForm.destinationComment : "",
                    writeOffReason: destination === "write_off" ? opForm.writeOffReason : "",
                  });
                }}
              />
              {opForm.reason === "other" && (
                <div className="sm:col-span-2">
                  <Textarea
                    label="Комментарий к причине *"
                    value={opForm.comment || ""}
                    onChange={(e) => setOpForm({ ...opForm, comment: e.target.value })}
                  />
                </div>
              )}
              {opForm.destination === "warehouse" && (
                <Select
                  label="Склад *"
                  options={(dicts?.warehouses || []).map((w) => ({ value: w.id, label: w.name }))}
                  value={opForm.warehouseId || ""}
                  onChange={(e) => setOpForm({ ...opForm, warehouseId: e.target.value })}
                />
              )}
              {opForm.destination === "repair" && (
                <div className="sm:col-span-2">
                  <Input
                    label="Куда направлена"
                    placeholder="Собственный ремонт, шиномонтаж, подрядчик…"
                    value={opForm.destinationComment || ""}
                    onChange={(e) => setOpForm({ ...opForm, destinationComment: e.target.value })}
                  />
                </div>
              )}
              {opForm.destination === "write_off" && (
                <Select
                  label="Причина списания"
                  options={[{ value: "", label: "Не указывать" }, ...TIRE_WRITEOFF_REASONS]}
                  value={opForm.writeOffReason || ""}
                  onChange={(e) => setOpForm({ ...opForm, writeOffReason: e.target.value })}
                />
              )}
              {opForm.destination === "other" && opForm.reason !== "other" && (
                <div className="sm:col-span-2">
                  <Textarea
                    label="Комментарий *"
                    value={opForm.comment || ""}
                    onChange={(e) => setOpForm({ ...opForm, comment: e.target.value })}
                  />
                </div>
              )}
              {isMoveRemoveDestination(opForm.destination) && (
                <p className="sm:col-span-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
                  Перестановка выполняется существующей операцией «Переставить»: откроется выбор ТС и позиции. Пробег не обнулится.
                </p>
              )}
              <Input
                label="Пробег ТС при снятии, км *"
                type="number"
                min={0}
                value={opForm.odometerKm || ""}
                onChange={(e) => setOpForm({ ...opForm, odometerKm: e.target.value })}
              />
            </div>
            <RemoveMileagePreview
              installOdo={detail?.mileageAtInstallKm}
              removeOdo={Number(String(opForm.odometerKm || "").replace(",", "."))}
              fromStart={detail?.mileageFromStartKm}
              accumulated={detail?.mileageAccumulatedKm}
              vehicleOdo={detail?.vehicle?.odometerKm}
            />
          </>
        )}
      </ResizableModal>

      <ResizableModal open={op === "measure"} onClose={closeOp} title="Замер протектора" storageKey="tire-measure" footer={<><Button variant="secondary" onClick={closeOp}>Отмена</Button><Button disabled={saving} onClick={() => runAction("measure", opForm)}>Сохранить замер</Button></>}>
        <p className="mb-3 text-sm text-muted-foreground">Предыдущие замеры не перезаписываются.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="Внутр., мм" type="number" value={opForm.innerMm || ""} onChange={(e) => setOpForm({ ...opForm, innerMm: e.target.value })} />
          <Input label="Центр, мм" type="number" value={opForm.centerMm || ""} onChange={(e) => setOpForm({ ...opForm, centerMm: e.target.value })} />
          <Input label="Наруж., мм" type="number" value={opForm.outerMm || ""} onChange={(e) => setOpForm({ ...opForm, outerMm: e.target.value })} />
          <Input label="Давление, бар" type="number" value={opForm.pressureBar || ""} onChange={(e) => setOpForm({ ...opForm, pressureBar: e.target.value })} />
        </div>
      </ResizableModal>

      <ResizableModal open={op === "repair"} onClose={closeOp} title="Отправить в ремонт" storageKey="tire-repair" footer={<><Button variant="secondary" onClick={closeOp}>Отмена</Button><Button disabled={saving} onClick={submitRepair}>В ремонт</Button></>}>
        {opError && <p className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{opError}</p>}
        {selectedInstalled && (
          <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Шина сейчас стоит на {detail?.positionLabel}. Её сначала снимем с оси, затем отправим в ремонт.
          </p>
        )}
        <Input label="Стоимость ремонта, ₽" type="number" value={opForm.cost || ""} onChange={(e) => setOpForm({ ...opForm, cost: e.target.value })} />
      </ResizableModal>

      <ResizableModal open={op === "restore"} onClose={closeOp} title="Восстановление / наварка" storageKey="tire-restore" footer={<><Button variant="secondary" onClick={closeOp}>Отмена</Button><Button disabled={saving} onClick={submitRestore}>Восстановить</Button></>}>
        {opError && <p className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{opError}</p>}
        {selectedInstalled && (
          <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Шина установлена на ТС. Перед наваркой её снимем на склад.
          </p>
        )}
        <p className="mb-3 text-sm text-muted-foreground">Шина остаётся тем же активом с новым протектором.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Стоимость, ₽" type="number" value={opForm.cost || ""} onChange={(e) => setOpForm({ ...opForm, cost: e.target.value })} />
          <Input label="Новый протектор, мм" type="number" value={opForm.newTreadMm || "14"} onChange={(e) => setOpForm({ ...opForm, newTreadMm: e.target.value })} />
        </div>
      </ResizableModal>

      <ResizableModal open={op === "write_off"} onClose={closeOp} title="Списать шину" storageKey="tire-writeoff" footer={<><Button variant="secondary" onClick={closeOp}>Отмена</Button><Button variant="danger" disabled={saving} onClick={submitWriteOff}>Списать</Button></>}>
        {opError && <p className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{opError}</p>}
        {selectedInstalled && (
          <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Шина стоит на {detail?.positionLabel}. Списание сначала снимет её с оси.
          </p>
        )}
        <Select label="Причина *" options={[{ value: "", label: "Выберите причину" }, ...TIRE_WRITEOFF_REASONS]} value={opForm.reason || ""} onChange={(e) => setOpForm({ ...opForm, reason: e.target.value })} />
        {selectedInstalled && (
          <Input
            className="mt-3"
            label="Пробег ТС при снятии, км"
            type="number"
            value={opForm.odometerKm || ""}
            onChange={(e) => setOpForm({ ...opForm, odometerKm: e.target.value })}
          />
        )}
        {selected?.photoRequiredOnWriteOff && <p className="mt-3 text-sm text-amber-700">Для этой шины фото обязательно.</p>}
      </ResizableModal>

      <ResizableModal
        open={op === "rotate"}
        onClose={closeOp}
        title="Перестановка шин"
        storageKey="tire-rotate"
        footer={
          <>
            <Button variant="secondary" onClick={closeOp}>Отмена</Button>
            <Button disabled={saving || rotateOptions.length < 2} onClick={submitRotate}>Поменять местами</Button>
          </>
        }
      >
        {opError && <p className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{opError}</p>}
        <p className="mb-3 text-sm text-muted-foreground">Одна операция меняет позиции и пишет историю по каждой шине. Пробег не сбрасывается.</p>
        {rotateOptions.length < 2 ? (
          <p className="text-sm text-amber-800">На схеме меньше двух установленных шин — переставлять нечего.</p>
        ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Шина A"
            options={rotateOptions.map((r) => ({ value: r.value, label: r.label }))}
            value={opForm.a || ""}
            onChange={(e) => {
              const t = rotateOptions.find((x) => x.value === e.target.value);
              setOpForm({ ...opForm, a: e.target.value, posA: t?.positionCode || "" });
            }}
          />
          <Select
            label="Шина B"
            options={rotateOptions.map((r) => ({ value: r.value, label: r.label }))}
            value={opForm.b || ""}
            onChange={(e) => {
              const t = rotateOptions.find((x) => x.value === e.target.value);
              setOpForm({ ...opForm, b: e.target.value, posB: t?.positionCode || "" });
            }}
          />
        </div>
        )}
      </ResizableModal>

      <ResizableModal
        open={op === "replace"}
        onClose={closeOp}
        title="Заменить шину на позиции"
        storageKey="tire-replace"
        footer={
          <>
            <Button variant="secondary" onClick={closeOp}>Отмена</Button>
            <Button disabled={saving} onClick={submitReplace}>Заменить</Button>
          </>
        }
      >
        {opError && <p className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{opError}</p>}
        <p className="mb-3 text-sm">
          Текущая {detail?.number} будет снята с {detail?.positionLabel}, на её место встанет шина со склада.
        </p>
        <div className="grid gap-4">
          <Select
            label="Новая шина *"
            options={[
              { value: "", label: warehouseCandidates.length ? "Выберите со склада" : "Нет свободных шин" },
              ...warehouseCandidates.map((r) => ({
                value: r.id,
                label: `${r.number} · ${r.manufacturer || ""} ${r.model || ""} · ${r.statusLabel}`,
              })),
            ]}
            value={opForm.replacementId || ""}
            onChange={(e) => setOpForm({ ...opForm, replacementId: e.target.value })}
          />
          <Select
            label="Причина снятия текущей *"
            options={[...TIRE_REMOVE_REASONS]}
            value={opForm.reason || "replacement"}
            onChange={(e) => setOpForm({ ...opForm, reason: e.target.value })}
          />
          <Input label="Пробег ТС, км" type="number" value={opForm.odometerKm || ""} onChange={(e) => setOpForm({ ...opForm, odometerKm: e.target.value })} />
        </div>
      </ResizableModal>

      <ResizableModal
        open={op === "set"}
        onClose={closeOp}
        title={opForm.setAction === "remove" ? "Снять комплект" : "Установить комплект"}
        storageKey="tire-set"
        footer={
          <>
            <Button variant="secondary" onClick={closeOp}>Отмена</Button>
            <Button disabled={saving} onClick={submitApplySet}>
              {opForm.setAction === "remove" ? "Снять" : "Установить"}
            </Button>
          </>
        }
      >
        {opError && <p className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{opError}</p>}
        <div className="grid gap-4">
          <Select
            label="Комплект"
            options={(dicts?.sets || []).map((s) => ({ value: s.id, label: `${s.name} (${s.count})` }))}
            value={opForm.setId || ""}
            onChange={(e) => {
              setOpForm({ ...opForm, setId: e.target.value });
              loadSetTires(e.target.value);
            }}
          />
          {opForm.setAction !== "remove" && (
            <>
              <Select
                label="ТС"
                options={trucks.map((v) => ({ value: v.id, label: v.label || maskPlateRu(v.truckNumber) }))}
                value={opForm.vehicleId || schemeVehicleId}
                onChange={(e) => setOpForm({ ...opForm, vehicleId: e.target.value })}
              />
              <p className="text-sm text-muted-foreground">Назначьте позицию каждой шине комплекта. Пустая позиция пропускается.</p>
              {setDupPos && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  Одна и та же позиция назначена двум шинам — так установить нельзя.
                </p>
              )}
              {setConflicts.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-950">
                  <p className="font-semibold">На выбранных местах уже стоят шины</p>
                  <ul className="mt-1 list-disc pl-5">
                    {setConflicts.map((c) => (
                      <li key={c.pos}>{c.label}: {c.number}</li>
                    ))}
                  </ul>
                  <p className="mt-1">Их снимем сезонно, затем поставим комплект.</p>
                </div>
              )}
              {setTires.map((t) => (
                <Select
                  key={t.id}
                  label={t.number}
                  options={[{ value: "", label: "Пропустить" }, ...positions]}
                  value={setPositions[t.id] || ""}
                  onChange={(e) => setSetPositions((prev) => ({ ...prev, [t.id]: e.target.value }))}
                />
              ))}
            </>
          )}
        </div>
      </ResizableModal>

      <DialogModal
        open={confirm === "install-replace"}
        onClose={() => setConfirm(null)}
        title="Позиция занята"
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>Отмена</Button>
            <Button
              disabled={saving}
              onClick={() => {
                setConfirm(null);
                runAction("install", {
                  vehicleId: opForm.vehicleId,
                  positionCode: opForm.positionCode,
                  odometerKm: opForm.odometerKm,
                  replaceOccupied: true,
                  occupantRemoveReason: opForm.occupantRemoveReason || "replacement",
                });
              }}
            >
              Снять и поставить выбранную
            </Button>
          </>
        }
      >
        <p className="text-sm">
          На этой оси уже стоит {shownOccupant?.number || "другая шина"}
          {shownOccupant?.manufacturer ? ` (${shownOccupant.manufacturer} ${shownOccupant.model || ""})` : ""}.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Её снимем на склад, а {detail?.number} установим на это место. Пробеги обеих шин сохранятся в истории.
        </p>
      </DialogModal>

      <DialogModal
        open={confirm === "install-move"}
        onClose={() => setConfirm(null)}
        title="Подтвердите перестановку"
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>Отмена</Button>
            <Button
              disabled={saving}
              onClick={() => {
                setConfirm(null);
                runAction("install", {
                  vehicleId: opForm.vehicleId,
                  positionCode: opForm.positionCode,
                  odometerKm: opForm.odometerKm,
                });
              }}
            >
              Переставить
            </Button>
          </>
        }
      >
        <p className="text-sm">
          Снять {detail?.number} с {detail?.positionLabel || "текущей позиции"} и поставить на{" "}
          {installPosOptions.find((p) => p.value === opForm.positionCode)?.label || opForm.positionCode}.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">В истории появятся снятие и новая установка, пробег не обнулится.</p>
      </DialogModal>

      <DialogModal
        open={confirm === "rotate"}
        onClose={() => setConfirm(null)}
        title="Подтвердите перестановку"
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>Отмена</Button>
            <Button
              disabled={saving}
              onClick={() => {
                const a = rotateOptions.find((x) => x.value === opForm.a);
                const b = rotateOptions.find((x) => x.value === opForm.b);
                setConfirm(null);
                runAction("rotate", {
                  swaps: [
                    { tireId: opForm.a, vehicleId: b?.vehicleId || schemeVehicleId, positionCode: b?.positionCode || opForm.posB },
                    { tireId: opForm.b, vehicleId: a?.vehicleId || schemeVehicleId, positionCode: a?.positionCode || opForm.posA },
                  ],
                });
              }}
            >
              Поменять местами
            </Button>
          </>
        }
      >
        <p className="text-sm">
          {rotateOptions.find((x) => x.value === opForm.a)?.label || "Шина A"} ↔ {rotateOptions.find((x) => x.value === opForm.b)?.label || "Шина B"}.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">Каждая шина получит событие «Перестановка», накопленный пробег не обнулится.</p>
      </DialogModal>

      <DialogModal
        open={confirm === "replace"}
        onClose={() => setConfirm(null)}
        title="Подтвердите замену"
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>Отмена</Button>
            <Button
              disabled={saving}
              onClick={() => {
                setConfirm(null);
                runAction(
                  "install",
                  {
                    vehicleId: detail?.vehicle?.id,
                    positionCode: detail?.positionCode,
                    odometerKm: opForm.odometerKm,
                    replaceOccupied: true,
                    occupantRemoveReason: opForm.reason || "replacement",
                  },
                  opForm.replacementId
                );
              }}
            >
              Заменить
            </Button>
          </>
        }
      >
        <p className="text-sm">
          Снять {detail?.number} с {detail?.positionLabel} и поставить{" "}
          {warehouseCandidates.find((r) => r.id === opForm.replacementId)?.number || "выбранную шину"}.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">Текущая уйдёт на склад с причиной снятия, новая получит событие установки.</p>
      </DialogModal>

      <DialogModal
        open={confirm === "repair"}
        onClose={() => setConfirm(null)}
        title="Снять и отправить в ремонт?"
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>Отмена</Button>
            <Button
              disabled={saving}
              onClick={() => {
                setConfirm(null);
                runAction("repair", opForm);
              }}
            >
              Снять и в ремонт
            </Button>
          </>
        }
      >
        <p className="text-sm">
          {detail?.number} сейчас на {detail?.positionLabel}. Мы снимем её с оси и переведём в статус «В ремонте».
        </p>
      </DialogModal>

      <DialogModal
        open={confirm === "restore"}
        onClose={() => setConfirm(null)}
        title="Снять для наварки?"
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>Отмена</Button>
            <Button
              disabled={saving}
              onClick={() => {
                setConfirm(null);
                runAction("restore", opForm);
              }}
            >
              Снять и восстановить
            </Button>
          </>
        }
      >
        <p className="text-sm">
          {detail?.number} установлена. Перед восстановлением её снимем на склад, затем запишем новый протектор.
        </p>
      </DialogModal>

      <DialogModal
        open={confirm === "write-off"}
        onClose={() => setConfirm(null)}
        title="Списать установленную шину?"
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>Отмена</Button>
            <Button
              variant="danger"
              disabled={saving}
              onClick={() => {
                setConfirm(null);
                runAction("write_off", { ...opForm, hasPhoto: (detail?.files.length || 0) > 0 });
              }}
            >
              Снять и списать
            </Button>
          </>
        }
      >
        <p className="text-sm">
          {detail?.number} стоит на {detail?.positionLabel}. Шина будет снята с оси и помечена как списанная.
          Если списание окажется ошибкой, его можно отменить — шина вернётся на склад.
        </p>
      </DialogModal>

      <DialogModal
        open={confirm === "cancel-write-off"}
        onClose={() => setConfirm(null)}
        title="Отменить списание?"
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>Отмена</Button>
            <Button
              disabled={saving}
              onClick={() => {
                setConfirm(null);
                runAction("cancel_write_off", {});
              }}
            >
              Вернуть на склад
            </Button>
          </>
        }
      >
        <p className="text-sm">
          Списание {detail?.number} будет отменено. Шина вернётся на склад со статусом «На складе» и снова станет доступна для установки.
        </p>
      </DialogModal>

      <DialogModal
        open={confirm === "set-install"}
        onClose={() => setConfirm(null)}
        title="На осях уже стоят шины"
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>Отмена</Button>
            <Button
              disabled={saving}
              onClick={() => {
                setConfirm(null);
                applySet();
              }}
            >
              Снять стоящие и поставить комплект
            </Button>
          </>
        }
      >
        <p className="text-sm">Комплект встанет на занятые места. Стоящие сейчас шины снимем сезонно:</p>
        <ul className="mt-2 list-disc pl-5 text-sm">
          {setConflicts.map((c) => (
            <li key={c.pos}>{c.label}: {c.number}</li>
          ))}
        </ul>
      </DialogModal>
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
  const inner = (
    <div className="flex items-start justify-between gap-2">
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="mt-1 text-lg font-bold leading-tight">{value}</p>
      </div>
      <div className={cn("rounded-xl p-2", warn ? "bg-amber-500/15 text-amber-700" : "bg-brand/10 text-brand")}>{icon}</div>
    </div>
  );
  const cls = cn(
    "card-surface rounded-2xl border bg-surface p-4 shadow-sm text-left w-full",
    active ? "border-brand ring-1 ring-brand/30" : "border-border",
    onClick && "cursor-pointer hover:border-brand/50"
  );
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick}>
        {inner}
      </button>
    );
  }
  return <div className={cls}>{inner}</div>;
}

function RemoveMileagePreview({
  installOdo,
  removeOdo,
  fromStart,
  accumulated,
  vehicleOdo,
}: {
  installOdo?: number | null;
  removeOdo: number;
  fromStart?: number | null;
  accumulated?: number | null;
  vehicleOdo?: number | null;
}) {
  const odoOk = Number.isFinite(removeOdo);
  const thisInstall = odoOk && installOdo != null ? removeOdo - installOdo : null;
  const totalAfter =
    thisInstall != null && thisInstall >= 0 ? (fromStart || 0) + (accumulated || 0) + thisInstall : null;
  const odoLow = odoOk && installOdo != null && removeOdo < installOdo;
  const belowVehicle = odoOk && vehicleOdo != null && removeOdo < vehicleOdo;
  return (
    <div className="mt-4 space-y-1 rounded-xl border border-border bg-surface-hover/40 px-4 py-3 text-sm">
      <p>Пробег при установке: {km(installOdo)}</p>
      <p>Пробег при снятии: {odoOk ? km(removeOdo) : "—"}</p>
      <p className={thisInstall != null && thisInstall < 0 ? "text-red-700" : ""}>
        Пробег за текущую установку: {thisInstall != null && thisInstall >= 0 ? km(thisInstall) : "—"}
      </p>
      <p>Общий пробег шины после снятия: {totalAfter != null ? km(totalAfter) : "—"}</p>
      {odoLow && (
        <p className="text-xs text-red-700">Пробег при снятии не может быть меньше пробега, зафиксированного при установке шины.</p>
      )}
      {!odoLow && belowVehicle && (
        <p className="text-xs text-amber-800">Введённый пробег меньше последнего зафиксированного пробега этого ТС ({km(vehicleOdo)}).</p>
      )}
    </div>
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

function DrawerSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function TreadBar({
  current,
  initial,
  min,
}: {
  current?: number | null;
  initial?: number | null;
  min?: number | null;
}) {
  const i = initial ?? 16;
  const m = min ?? 4;
  const pct =
    current == null
      ? 0
      : Math.max(0, Math.min(100, Math.round(((current - m) / Math.max(0.1, i - m)) * 100)));
  const tone = current == null ? "bg-slate-300" : current <= m ? "bg-red-600" : pct < 25 ? "bg-amber-500" : "bg-emerald-600";
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
        <span>Мин. {mm(m)}</span>
        <span>{pct}%</span>
        <span>Нач. {mm(i)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className={cn("h-full rounded-full transition-all", tone)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function EventTimeline({ events, empty }: { events: TireEventRow[]; empty: string }) {
  if (!events.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ol className="space-y-3">
      {events.map((e) => {
        const plate = e.plate || e.vehicleLabel;
        const result =
          e.destinationLabel && e.warehouseName
            ? `${e.destinationLabel} · ${e.warehouseName}`
            : e.destinationLabel || e.warehouseName || null;
        const isRemoved = e.type === "removed";
        return (
          <li key={e.id} className="flex gap-3">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
              <EventGlyph type={e.type} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{e.typeLabel}</p>
              <p className="text-xs text-muted-foreground">{formatDateTime(e.occurredAt)}</p>
              {isRemoved ? (
                <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                  {plate && <p>{plate}</p>}
                  {e.positionLabel && e.positionLabel !== "—" && <p>{e.positionLabel}</p>}
                  {e.mileageAtInstallKm != null && <p>Установлена: {km(e.mileageAtInstallKm)}</p>}
                  {e.odometerKm != null && <p>Снята: {km(e.odometerKm)}</p>}
                  {e.thisInstallKm != null && <p>Пройдено: {km(e.thisInstallKm)}</p>}
                  {e.reasonLabel && <p>Причина: {e.reasonLabel}</p>}
                  {result && <p>Результат: {result}</p>}
                  {e.writeOffReasonLabel && <p>Списание: {e.writeOffReasonLabel}</p>}
                  {e.totalMileageKm != null && <p>Общий пробег: {km(e.totalMileageKm)}</p>}
                </div>
              ) : (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {[
                    e.vehicleLabel,
                    e.positionLabel !== "—" ? e.positionLabel : null,
                    e.odometerKm != null ? km(e.odometerKm) : null,
                    e.tireMileageKm != null ? `шина ${km(e.tireMileageKm)}` : null,
                    e.treadMm != null ? mm(e.treadMm) : null,
                    e.cost ? formatCurrency(e.cost) : null,
                    e.reasonLabel,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
              {e.comment && <p className="mt-0.5 text-sm">{e.comment}</p>}
              {e.actorName && <p className="text-[11px] text-muted-foreground">{e.actorName}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function conditionView(t: TireRow) {
  if (t.needsReplace) return { label: "Требует замены", status: "damage" };
  const soon = t.flags.find((f) => f.kind === "soon_replace");
  if (soon) return { label: soon.label, status: "wear" };
  if (t.needsAttention && t.flags[0]) return { label: t.flags[0].label, status: t.condition || "uneven" };
  return { label: t.conditionLabel, status: t.condition || "good" };
}

function EventGlyph({ type }: { type?: string }) {
  const cls = "h-3 w-3";
  switch (type) {
    case "received":
    case "created":
      return <Warehouse className={cls} />;
    case "installed":
      return <Gauge className={cls} />;
    case "removed":
    case "rotated":
      return <ArrowLeftRight className={cls} />;
    case "measured":
      return <Ruler className={cls} />;
    case "repaired":
      return <Hammer className={cls} />;
    case "restored":
      return <RefreshCw className={cls} />;
    case "written_off":
      return <Ban className={cls} />;
    default:
      return <History className={cls} />;
  }
}
