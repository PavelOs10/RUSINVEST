"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Plus,
  Search,
  Settings2,
  Timer,
  X,
} from "lucide-react";
import { Button, Card, EmptyState, Input, LoadingSpinner, Select, Textarea } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { useToast } from "@/components/ui/toast";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import {
  INSPECTION_ANSWER_TYPES,
  INSPECTION_DATE_FIELDS,
  INSPECTION_GROUPS,
  INSPECTION_KPI_KEYS,
  INSPECTION_LIFECYCLE_FILTERS,
  INSPECTION_REQUIRE_RULES,
  INSPECTION_RESULT_FILTERS,
  INSPECTION_TEMPLATE_TYPES,
  INSPECTION_TYPES,
  INSPECTION_VEHICLE_KINDS,
  csvValues,
  inspectionPeriodRange,
  inspectionTypeLabel,
  ymdInTimeZone,
  type InspectionKpiKey,
} from "@/lib/inspection-options";
import { InspectionWizard, type WizardInspection } from "@/components/features/inspection-wizard";
import { InspectionDetail, type InspectionDetailData } from "@/components/features/inspection-detail";
import { FleetPeriodChips, periodChipCaption } from "@/components/features/fleet-period-chips";
import { type FleetSummaryPeriodKey } from "@/lib/fleet-summary-period";

type ListRow = {
  id: string;
  kind?: "inspection" | "task";
  taskId: string | null;
  number: string | null;
  type: string;
  typeLabel: string;
  lifecycle: string;
  assignmentStatus: string;
  assignmentStatusLabel: string;
  result: string | null;
  resultLabel: string | null;
  overdue: boolean;
  needsReview: boolean;
  dueAt: string;
  assignedAt: string;
  performedAt: string;
  completedAt: string | null;
  odometerKm: number | null;
  checkedCount: number;
  totalCount: number;
  remarksCount: number;
  criticalCount: number;
  vehicle: { id: string; truckNumber: string; title: string } | null;
  trailer: { id: string; truckNumber: string; title: string } | null;
  driver: { fullName: string } | null;
  performedByName: string | null;
  trip: { id: string; number?: string | null; route?: string | null } | null;
  problems: Array<{ id: string; number: string; operationBan: boolean; status?: string }>;
};

type AttentionTask = {
  id: string;
  inspectionId?: string | null;
  number?: string | null;
  type: string;
  typeLabel: string;
  status: string;
  statusLabel: string;
  overdue: boolean;
  dueAt: string;
  assignedAt?: string;
  vehicle: { id: string; truckNumber: string; displayName: string | null } | null;
  trailer?: { id: string; truckNumber: string; displayName: string | null } | null;
  driver: { fullName: string } | null;
  trip: { number?: string | null; route?: string } | null;
  canRemind?: boolean;
};

type TemplateItem = {
  label: string;
  groupKey: string;
  groupLabel: string;
  category: string;
  code?: string;
  appliesTo?: string;
  hint?: string;
  answerType?: string;
  required?: boolean;
  allowNA?: boolean;
  criticalOnRemark?: boolean;
  photoRule?: string;
  commentRule?: string;
  unit?: string;
  photoRequired?: boolean;
  photoRequiredOnCritical?: boolean;
  isTireRelated?: boolean;
};

type Boot = {
  me: { fullName: string; role: string; driver: { id: string; fullName: string; assignedVehicleId: string | null } | null };
  vehicles: Array<{
    id: string;
    truckNumber: string;
    displayName: string | null;
    vehicleKind: string;
    odometerKm: number | null;
    gpsEnabled: boolean;
    assignedTrailerId: string | null;
    driverId: string | null;
    fleetStatus?: string;
    assignedTrailer: { id: string; truckNumber: string; displayName: string | null } | null;
    driver: { id: string; fullName: string } | null;
  }>;
  drivers: Array<{ id: string; fullName: string; assignedVehicleId: string | null; status?: string }>;
  staff?: Array<{ id: string; fullName: string; role: string }>;
  trips: Array<{
    id: string;
    number: string | null;
    route: string;
    assignedVehicleId: string | null;
    assignedDriverId: string | null;
    assignedTrailerId: string | null;
    odometerKm: number | null;
  }>;
  templates: Array<{
    id: string;
    name: string;
    type: string;
    vehicleKind: string;
    version: number;
    isActive: boolean;
    isSystem: boolean;
    sourceLabel?: string;
    itemCount?: number;
    vehicleKindLabel?: string;
    items: Array<TemplateItem & Record<string, unknown>>;
  }>;
  tasks: AttentionTask[];
  tires: Array<{ id: string; number: string; positionCode: string | null; vehicleId: string | null; pressureBar: number | null; currentTreadMm: number | null }>;
  settings: {
    requirePreTrip: boolean;
    requirePostTrip: boolean;
    notifyOnRemark: boolean;
    notifyOnCritical: boolean;
    photoRequiredOnCritical: boolean;
    notifyRecipientUserIds?: string[];
    preTripTemplateId?: string | null;
    postTripTemplateId?: string | null;
    dailyTemplateId?: string | null;
    postTripDeadlineHours?: number;
  } | null;
};

type KpiState = {
  pendingToday: number;
  doneToday: number;
  remarksToday: number;
  criticalToday: number;
  overdue: number;
};

const RESULT_TONE: Record<string, string> = {
  ok: "bg-emerald-50 text-emerald-800 border-emerald-200",
  remarks: "bg-amber-50 text-amber-800 border-amber-200",
  critical: "bg-red-50 text-red-700 border-red-200",
  missed: "bg-slate-100 text-slate-600 border-slate-200",
};

const STATUS_TONE: Record<string, string> = {
  assigned: "bg-slate-50 text-slate-700 border-slate-200",
  in_progress: "bg-amber-50 text-amber-800 border-amber-200",
  overdue: "bg-red-50 text-red-700 border-red-200",
  needs_review: "bg-orange-50 text-orange-800 border-orange-200",
  completed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  cancelled: "bg-slate-100 text-slate-500 border-slate-200",
};

const KPI_META: Array<{
  key: InspectionKpiKey;
  label: string;
  hint: string;
  countKey: keyof KpiState;
  tone: "brand" | "ok" | "warn" | "danger" | "muted";
  icon: typeof Timer;
}> = [
  { key: "pending_today", label: "Ожидают сегодня", hint: "Срок ещё не истёк", countKey: "pendingToday", tone: "brand", icon: Timer },
  { key: "done_today", label: "Завершено сегодня", hint: "Результат отправлен сегодня", countKey: "doneToday", tone: "ok", icon: CheckCircle2 },
  { key: "remarks_today", label: "С замечаниями", hint: "Из завершённых", countKey: "remarksToday", tone: "warn", icon: AlertTriangle },
  { key: "critical_today", label: "С критическими замечаниями", hint: "Из завершённых", countKey: "criticalToday", tone: "danger", icon: Ban },
  { key: "overdue", label: "Просрочено", hint: "Включая прошлые дни", countKey: "overdue", tone: "muted", icon: ClipboardCheck },
];

function clientTz() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Moscow";
  } catch {
    return "Europe/Moscow";
  }
}

function MultiFilter({
  label,
  values,
  options,
  onChange,
  searchable,
  placeholder,
}: {
  label: string;
  values: string[];
  options: Array<{ value: string; label: string }>;
  onChange: (next: string[]) => void;
  searchable?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const filtered = options.filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase()));
  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);
  const summary = values.length ? values.map((v) => options.find((o) => o.value === v)?.label || v).join(", ") : placeholder || "Все";
  return (
    <div ref={ref} className="relative min-w-[150px] flex-1">
      <div className="text-[11px] font-medium text-muted-foreground">{label}</div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="mt-1 flex h-10 w-full items-center justify-between rounded-xl border border-border bg-surface px-3 text-left text-sm"
      >
        <span className={cn("truncate", !values.length && "text-muted-foreground")}>{summary}</span>
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-[220px] rounded-xl border border-border bg-surface p-2 shadow-lg">
          {searchable && (
            <input
              className="mb-2 h-8 w-full rounded-lg border border-border px-2 text-sm"
              placeholder="Поиск"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          )}
          <div className="max-h-56 space-y-1 overflow-auto">
            {filtered.map((o) => (
              <label key={o.value} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-hover">
                <input
                  type="checkbox"
                  checked={values.includes(o.value)}
                  onChange={(e) => onChange(e.target.checked ? [...values, o.value] : values.filter((v) => v !== o.value))}
                />
                {o.label}
              </label>
            ))}
            {!filtered.length && <p className="px-2 py-1 text-xs text-muted-foreground">Ничего не найдено</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export function DriverInspectionsPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const tz = clientTz();
  const today = ymdInTimeZone(new Date(), tz);

  const [items, setItems] = useState<ListRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [kpi, setKpi] = useState<KpiState | null>(null);
  const [kpiError, setKpiError] = useState("");
  const [listError, setListError] = useState("");
  const [listLoading, setListLoading] = useState(true);
  const [analytics, setAnalytics] = useState<{ frequent: Array<{ category: string; count: number; share: number }> }>({ frequent: [] });
  const [lastCritical, setLastCritical] = useState<InspectionDetailData | null>(null);
  const [boot, setBoot] = useState<Boot | null>(null);
  const [bootError, setBootError] = useState("");

  const [qInput, setQInput] = useState(searchParams.get("q") || "");
  const [q, setQ] = useState(searchParams.get("q") || "");
  const [period, setPeriod] = useState<FleetSummaryPeriodKey>((searchParams.get("period") as FleetSummaryPeriodKey) || "today");
  const [from, setFrom] = useState(searchParams.get("from") || today);
  const [to, setTo] = useState(searchParams.get("to") || today);
  const [dateField, setDateField] = useState(searchParams.get("dateField") || "due");
  const [types, setTypes] = useState<string[]>(csvValues(searchParams.get("types")));
  const [driverIds, setDriverIds] = useState<string[]>(csvValues(searchParams.get("driverIds") || searchParams.get("driverId")));
  const [vehicleIds, setVehicleIds] = useState<string[]>(csvValues(searchParams.get("vehicleIds") || searchParams.get("vehicleId")));
  const [statuses, setStatuses] = useState<string[]>(csvValues(searchParams.get("statuses")));
  const [results, setResults] = useState<string[]>(csvValues(searchParams.get("results") || searchParams.get("result")));
  const [overdueOnly, setOverdueOnly] = useState(searchParams.get("overdueOnly") === "1");
  const [overdueAny, setOverdueAny] = useState(searchParams.get("overdueAny") === "1");
  const [kpiKey, setKpiKey] = useState<InspectionKpiKey | "">(
    INSPECTION_KPI_KEYS.includes(searchParams.get("kpi") as InspectionKpiKey) ? (searchParams.get("kpi") as InspectionKpiKey) : ""
  );
  const [extraOpen, setExtraOpen] = useState(false);
  const [trailerId, setTrailerId] = useState(searchParams.get("trailerId") || "");
  const [templateId, setTemplateId] = useState(searchParams.get("templateId") || "");
  const [assignedByUserId, setAssignedByUserId] = useState(searchParams.get("assignedByUserId") || "");
  const [remarkState, setRemarkState] = useState(searchParams.get("remarkState") || "");
  const [page, setPage] = useState(Number(searchParams.get("page") || 1) || 1);

  const [wizard, setWizard] = useState<WizardInspection | null>(null);
  const [detail, setDetail] = useState<InspectionDetailData | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const reqSeq = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(qInput);
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [qInput]);

  const load = useCallback(async () => {
    const seq = ++reqSeq.current;
    setListLoading(true);
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (!overdueAny && !kpiKey && period && from && to) {
      params.set("period", period);
      params.set("from", from);
      params.set("to", to);
    } else if (!overdueAny && !kpiKey && (from || to)) {
      if (from) params.set("from", from);
      if (to) params.set("to", to);
    }
    params.set("dateField", dateField);
    params.set("tz", tz);
    if (types.length) params.set("types", types.join(","));
    if (driverIds.length) params.set("driverIds", driverIds.join(","));
    if (vehicleIds.length) params.set("vehicleIds", vehicleIds.join(","));
    if (statuses.length) params.set("statuses", statuses.join(","));
    if (results.length) params.set("results", results.join(","));
    if (overdueOnly) params.set("overdueOnly", "1");
    if (overdueAny || kpiKey === "overdue") params.set("overdueAny", "1");
    if (kpiKey) params.set("kpi", kpiKey);
    if (trailerId) params.set("trailerId", trailerId);
    if (templateId) params.set("templateId", templateId);
    if (assignedByUserId) params.set("assignedByUserId", assignedByUserId);
    if (remarkState) params.set("remarkState", remarkState);
    params.set("page", String(page));
    const res = await fetch(`/api/driver-inspections?${params}`);
    const json = await res.json();
    if (seq !== reqSeq.current) return;
    if (!res.ok) {
      setListError(json.error || "Не удалось загрузить осмотры");
      setKpiError(json.error || "Не удалось загрузить показатели");
      setListLoading(false);
      return;
    }
    setListError("");
    setKpiError("");
    setItems(json.inspections || []);
    setTotal(json.total ?? (json.inspections || []).length);
    if (json.kpi) {
      setKpi({
        pendingToday: json.kpi.pendingToday ?? json.kpi.requiredToday ?? 0,
        doneToday: json.kpi.doneToday ?? 0,
        remarksToday: json.kpi.remarksToday ?? 0,
        criticalToday: json.kpi.criticalToday ?? 0,
        overdue: json.kpi.overdue ?? json.kpi.missedToday ?? 0,
      });
    }
    if (json.analytics) setAnalytics(json.analytics);
    setLastCritical(json.lastCritical || null);
    setListLoading(false);
  }, [
    q,
    period,
    from,
    to,
    dateField,
    tz,
    types,
    driverIds,
    vehicleIds,
    statuses,
    results,
    overdueOnly,
    overdueAny,
    kpiKey,
    trailerId,
    templateId,
    assignedByUserId,
    remarkState,
    page,
  ]);

  const loadBoot = useCallback(async () => {
    try {
      const res = await fetch("/api/driver-inspections?bootstrap=1");
      const json = await res.json();
      if (!res.ok) {
        setBootError(json.error || "Не удалось загрузить данные раздела");
        return;
      }
      setBootError("");
      setBoot(json);
    } catch {
      setBootError("Не удалось загрузить данные раздела");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadBoot();
  }, [loadBoot]);

  useEffect(() => {
    const id = searchParams.get("id");
    if (!id) return;
    fetch(`/api/driver-inspections/${id}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.inspection) setDetail(j.inspection);
      })
      .catch(() => undefined);
  }, [searchParams]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (period) params.set("period", period);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (dateField !== "due") params.set("dateField", dateField);
    if (types.length) params.set("types", types.join(","));
    if (driverIds.length) params.set("driverIds", driverIds.join(","));
    if (vehicleIds.length) params.set("vehicleIds", vehicleIds.join(","));
    if (statuses.length) params.set("statuses", statuses.join(","));
    if (results.length) params.set("results", results.join(","));
    if (overdueOnly) params.set("overdueOnly", "1");
    if (overdueAny) params.set("overdueAny", "1");
    if (kpiKey) params.set("kpi", kpiKey);
    if (trailerId) params.set("trailerId", trailerId);
    if (templateId) params.set("templateId", templateId);
    if (page > 1) params.set("page", String(page));
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, [
    q,
    period,
    from,
    to,
    dateField,
    types,
    driverIds,
    vehicleIds,
    statuses,
    results,
    overdueOnly,
    overdueAny,
    kpiKey,
    trailerId,
    templateId,
    page,
    pathname,
    router,
  ]);

  const trucks = useMemo(() => (boot?.vehicles || []).filter((v) => v.vehicleKind !== "trailer"), [boot]);
  const trailers = useMemo(() => (boot?.vehicles || []).filter((v) => v.vehicleKind === "trailer"), [boot]);
  const canAdmin = boot?.me.role === "carrier_owner" || boot?.me.role === "admin";
  const isDriver = boot?.me.role === "driver_light";
  const maxBar = Math.max(1, ...analytics.frequent.map((f) => f.count));

  function applyPeriod(next: FleetSummaryPeriodKey | "") {
    setOverdueAny(false);
    setPage(1);
    if (!next) {
      setPeriod("today");
      setFrom("");
      setTo("");
      return;
    }
    setPeriod(next);
  }

  function resetFilters() {
    setQInput("");
    setQ("");
    setPeriod("today");
    setFrom(today);
    setTo(today);
    setDateField("due");
    setTypes([]);
    setDriverIds([]);
    setVehicleIds([]);
    setStatuses([]);
    setResults([]);
    setOverdueOnly(false);
    setOverdueAny(false);
    setKpiKey("");
    setTrailerId("");
    setTemplateId("");
    setAssignedByUserId("");
    setRemarkState("");
    setPage(1);
  }

  function applyKpi(key: InspectionKpiKey) {
    const next = kpiKey === key ? "" : key;
    setKpiKey(next);
    setPage(1);
    if (!next) return;
    setOverdueOnly(false);
    if (next === "overdue") {
      setOverdueAny(true);
      setFrom("");
      setTo("");
      setDateField("due");
      setStatuses([]);
      setResults([]);
      return;
    }
    setOverdueAny(false);
    applyPeriod("today");
    if (next === "pending_today") {
      setDateField("due");
      setStatuses(["assigned", "in_progress"]);
      setResults([]);
    } else {
      setDateField("completed");
      setStatuses(["completed"]);
      if (next === "remarks_today") setResults(["remarks"]);
      else if (next === "critical_today") setResults(["critical"]);
      else setResults([]);
    }
  }

  const chips = useMemo(() => {
    const list: Array<{ key: string; label: string; clear: () => void }> = [];
    if (kpiKey) {
      const meta = KPI_META.find((k) => k.key === kpiKey);
      list.push({ key: "kpi", label: meta?.label || kpiKey, clear: () => setKpiKey("") });
    }
    if (q) list.push({ key: "q", label: `Поиск: ${q}`, clear: () => { setQ(""); setQInput(""); } });
    if (period) list.push({ key: "period", label: periodChipCaption(period, from, to) || period, clear: () => applyPeriod("today") });
    types.forEach((t) =>
      list.push({ key: `type-${t}`, label: inspectionTypeLabel(t), clear: () => setTypes(types.filter((x) => x !== t)) })
    );
    driverIds.forEach((id) =>
      list.push({
        key: `driver-${id}`,
        label: boot?.drivers.find((d) => d.id === id)?.fullName || "Водитель",
        clear: () => setDriverIds(driverIds.filter((x) => x !== id)),
      })
    );
    vehicleIds.forEach((id) =>
      list.push({
        key: `veh-${id}`,
        label: maskPlateRu(trucks.find((v) => v.id === id)?.truckNumber || id),
        clear: () => setVehicleIds(vehicleIds.filter((x) => x !== id)),
      })
    );
    statuses.forEach((s) =>
      list.push({
        key: `st-${s}`,
        label: INSPECTION_LIFECYCLE_FILTERS.find((x) => x.value === s)?.label || s,
        clear: () => setStatuses(statuses.filter((x) => x !== s)),
      })
    );
    results.forEach((r) =>
      list.push({
        key: `rs-${r}`,
        label: INSPECTION_RESULT_FILTERS.find((x) => x.value === r)?.label || r,
        clear: () => setResults(results.filter((x) => x !== r)),
      })
    );
    if (overdueOnly) list.push({ key: "overdue", label: "Только просроченные", clear: () => setOverdueOnly(false) });
    if (overdueAny) list.push({ key: "overdueAny", label: "Все просроченные", clear: () => setOverdueAny(false) });
    if (dateField !== "due")
      list.push({
        key: "dateField",
        label: INSPECTION_DATE_FIELDS.find((d) => d.value === dateField)?.label || dateField,
        clear: () => setDateField("due"),
      });
    return list;
  }, [kpiKey, q, period, types, driverIds, vehicleIds, statuses, results, overdueOnly, overdueAny, dateField, boot, trucks]);

  async function openDetail(id: string) {
    if (id.startsWith("task:")) return;
    const res = await fetch(`/api/driver-inspections/${id}`);
    const json = await res.json();
    if (res.ok) setDetail(json.inspection);
  }

  async function startFromTask(task: AttentionTask) {
    if (!isDriver) {
      if (task.inspectionId) {
        await openDetail(task.inspectionId);
        return;
      }
      toast("Задание назначено водителю. Пройти осмотр может только водитель.");
      return;
    }
    const res = await fetch("/api/driver-inspections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: task.type,
        vehicleId: task.vehicle?.id,
        driverId: boot?.me.driver?.id,
        taskId: task.id,
        clientCreatedAt: new Date().toISOString(),
      }),
    });
    const json = await res.json();
    if (res.ok) setWizard(json.inspection);
    else toast(json.error || "Не удалось начать осмотр", "error");
  }

  async function remind(task: AttentionTask) {
    const res = await fetch("/api/driver-inspections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remind", id: task.inspectionId || task.id, taskId: task.id }),
    });
    const json = await res.json();
    if (!res.ok) toast(json.error || "Не удалось напомнить", "error");
    else toast("Напоминание отправлено водителю");
  }

  const emptyFilter = Boolean(chips.length) && items !== null && items.length === 0 && !listError;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">Осмотр транспорта водителем</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Проверки транспорта водителями до и после рейса. Контроль состояния и выявленных неисправностей
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canAdmin && (
            <Button variant="secondary" onClick={() => setSettingsOpen(true)}>
              <Settings2 size={16} /> Шаблоны
            </Button>
          )}
          {canAdmin && (
            <Button onClick={() => setAssignOpen(true)}>
              <Plus size={16} /> Назначить осмотр
            </Button>
          )}
        </div>
      </div>

      {bootError && (
        <Card className="border-red-200 bg-red-50/50">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-red-800">
            <span>{bootError}</span>
            <Button size="sm" variant="secondary" onClick={loadBoot}>
              Повторить
            </Button>
          </div>
        </Card>
      )}

      <Card>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Осмотры, требующие внимания</h3>
          <button type="button" className="text-xs font-medium text-brand hover:underline" onClick={resetFilters}>
            Все задания
          </button>
        </div>
        {!boot ? (
          <div className="h-16 animate-pulse rounded-xl bg-surface-hover" />
        ) : !boot.tasks.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Нет осмотров, требующих внимания</p>
        ) : (
          <div className="divide-y divide-border">
            {boot.tasks.slice(0, 8).map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{t.typeLabel}</span>
                    <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", STATUS_TONE[t.status] || STATUS_TONE.assigned)}>
                      {t.statusLabel}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {t.vehicle ? maskPlateRu(t.vehicle.truckNumber) : "ТС"} · {t.driver?.fullName || "водитель"}
                    {t.trip?.number ? ` · рейс ${t.trip.number}` : t.trip?.route ? ` · ${t.trip.route}` : ""}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {formatDate(t.assignedAt || t.dueAt)} · Выполнить до {formatDateTime(t.dueAt)}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => startFromTask(t)}>
                    Открыть задание
                  </Button>
                  {t.canRemind && canAdmin && (
                    <Button size="sm" variant="secondary" onClick={() => remind(t)}>
                      Напомнить водителю
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {!isDriver && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {KPI_META.map((card) => (
            <KpiCard
              key={card.key}
              icon={<card.icon size={16} />}
              label={card.label}
              hint={card.hint}
              value={kpi ? kpi[card.countKey] : null}
              error={kpiError}
              tone={card.tone}
              active={kpiKey === card.key}
              onClick={() => applyKpi(card.key)}
            />
          ))}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-end gap-3">
              <div className="relative min-w-[220px] flex-[1.4]">
                <div className="text-[11px] font-medium text-muted-foreground">Поиск</div>
                <Search size={16} className="pointer-events-none absolute left-3 top-[30px] text-muted-foreground" />
                <input
                  className="mt-1 h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm"
                  placeholder="Госномер, водитель, рейс, № осмотра"
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                />
              </div>
              <div className="min-w-[220px] flex-[1.2]">
                <div className="text-[11px] font-medium text-muted-foreground">Период</div>
                <div className="mt-1">
                  <FleetPeriodChips
                    size="sm"
                    period={period}
                    from={from}
                    to={to}
                    onChange={(next) => {
                      setPeriod(next.period);
                      setFrom(next.from);
                      setTo(next.to);
                      setOverdueAny(false);
                      setPage(1);
                    }}
                  />
                </div>
              </div>
              <MultiFilter
                label="Тип осмотра"
                values={types}
                onChange={(v) => { setTypes(v); setPage(1); }}
                options={INSPECTION_TYPES.map((t) => ({ value: t.value, label: t.label }))}
              />
              <MultiFilter
                label="Водитель"
                values={driverIds}
                onChange={(v) => { setDriverIds(v); setPage(1); }}
                options={(boot?.drivers || []).map((d) => ({ value: d.id, label: d.fullName }))}
                searchable
                placeholder="Все водители"
              />
              <MultiFilter
                label="ТС"
                values={vehicleIds}
                onChange={(v) => { setVehicleIds(v); setPage(1); }}
                options={trucks.map((v) => ({ value: v.id, label: `${maskPlateRu(v.truckNumber)}${v.displayName ? ` · ${v.displayName}` : ""}` }))}
                searchable
                placeholder="Все ТС"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div className="min-w-[180px] flex-1">
                <Select
                  label="Дата отбора"
                  options={INSPECTION_DATE_FIELDS.map((d) => ({ value: d.value, label: d.label }))}
                  value={dateField}
                  onChange={(e) => { setDateField(e.target.value); setPage(1); }}
                />
              </div>
              <MultiFilter
                label="Статус"
                values={statuses}
                onChange={(v) => { setStatuses(v); setPage(1); }}
                options={INSPECTION_LIFECYCLE_FILTERS.map((s) => ({ value: s.value, label: s.label }))}
              />
              <MultiFilter
                label="Результат"
                values={results}
                onChange={(v) => { setResults(v); setPage(1); }}
                options={INSPECTION_RESULT_FILTERS.map((s) => ({ value: s.value, label: s.label }))}
              />
              <label className="flex h-10 items-center gap-2 rounded-xl border border-border px-3 text-sm">
                <input type="checkbox" checked={overdueOnly} onChange={(e) => { setOverdueOnly(e.target.checked); setPage(1); }} />
                Только просроченные
              </label>
              <Button variant="secondary" onClick={() => setExtraOpen((v) => !v)}>
                Дополнительные фильтры
              </Button>
              <Button variant="ghost" onClick={resetFilters}>
                Сбросить
              </Button>
            </div>
            {extraOpen && (
              <div className="mt-3 flex flex-wrap gap-3">
                <SearchableSelect
                  label="Полуприцеп"
                  value={trailerId}
                  onChange={setTrailerId}
                  options={trailers.map((v) => ({ value: v.id, label: maskPlateRu(v.truckNumber) }))}
                  placeholder="Все"
                />
                <SearchableSelect
                  label="Шаблон осмотра"
                  value={templateId}
                  onChange={setTemplateId}
                  options={(boot?.templates || []).map((t) => ({ value: t.id, label: t.name }))}
                  placeholder="Все"
                />
                <SearchableSelect
                  label="Кто назначил"
                  value={assignedByUserId}
                  onChange={setAssignedByUserId}
                  options={(boot?.staff || []).map((s) => ({ value: s.id, label: s.fullName }))}
                  placeholder="Все"
                />
                <Select
                  label="Состояние замечаний"
                  options={[
                    { value: "", label: "Не учитывать" },
                    { value: "open", label: "Есть неустранённые" },
                    { value: "resolved", label: "Все устранены" },
                  ]}
                  value={remarkState}
                  onChange={(e) => setRemarkState(e.target.value)}
                />
              </div>
            )}
            <button
              type="button"
              className="mt-3 text-sm font-medium text-brand hover:underline"
              onClick={() => {
                setKpiKey("overdue");
                setOverdueAny(true);
                setOverdueOnly(false);
                setPeriod("today");
                setFrom("");
                setTo("");
                setDateField("due");
                setStatuses([]);
                setResults([]);
                setPage(1);
              }}
            >
              Все просроченные за любой период
            </button>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">Найдено: {listLoading && items === null ? "…" : total}</span>
              {chips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => { chip.clear(); setPage(1); }}
                  className="inline-flex items-center gap-1 rounded-full border border-brand/20 bg-brand/5 px-2.5 py-1 text-xs font-medium text-brand"
                >
                  {chip.label} <X size={12} />
                </button>
              ))}
            </div>
          </Card>

          {listError ? (
            <Card>
              <div className="flex items-center justify-between gap-2 text-sm text-red-700">
                <span>{listError}</span>
                <Button size="sm" variant="secondary" onClick={load}>
                  Повторить
                </Button>
              </div>
            </Card>
          ) : listLoading && items === null ? (
            <LoadingSpinner />
          ) : items && items.length === 0 ? (
            <Card>
              <EmptyState
                title={emptyFilter || kpiKey ? "По выбранному фильтру осмотров нет" : "Осмотры не найдены"}
                icon={<ClipboardCheck className="h-10 w-10 text-brand/50" />}
                action={
                  chips.length ? (
                    <Button variant="secondary" onClick={resetFilters}>
                      Сбросить фильтры
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <Card noPadding>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1100px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                      <th className="px-4 py-2">Дата / срок</th>
                      <th className="px-4 py-2">ТС</th>
                      <th className="px-4 py-2">Водитель</th>
                      <th className="px-4 py-2">Тип</th>
                      <th className="px-4 py-2">Статус</th>
                      <th className="px-4 py-2">Результат</th>
                      <th className="px-4 py-2">Рейс</th>
                      <th className="px-4 py-2">№</th>
                      <th className="px-4 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {(items || []).map((row, idx) => (
                      <tr
                        key={row.id}
                        className={cn(
                          "cursor-pointer border-b border-border/50 hover:bg-surface-hover/60",
                          idx % 2 === 1 && "bg-surface-hover/25"
                        )}
                        onClick={() => {
                          if (row.kind === "task" || row.id.startsWith("task:")) {
                            void startFromTask({
                              id: row.taskId || row.id.replace(/^task:/, ""),
                              inspectionId: row.kind === "inspection" ? row.id : null,
                              number: row.number,
                              type: row.type,
                              typeLabel: row.typeLabel,
                              status: row.assignmentStatus,
                              statusLabel: row.assignmentStatusLabel,
                              overdue: row.overdue,
                              dueAt: row.dueAt,
                              assignedAt: row.assignedAt,
                              vehicle: row.vehicle
                                ? { id: row.vehicle.id, truckNumber: row.vehicle.truckNumber, displayName: row.vehicle.title }
                                : null,
                              trailer: row.trailer
                                ? { id: row.trailer.id, truckNumber: row.trailer.truckNumber, displayName: row.trailer.title }
                                : null,
                              driver: row.driver,
                              trip: row.trip ? { number: row.trip.number, route: row.trip.route || undefined } : null,
                              canRemind: Boolean(row.driver),
                            });
                          } else {
                            void openDetail(row.id);
                          }
                        }}
                      >
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <div>{formatDate(row.assignedAt || row.performedAt)}</div>
                          <div className="text-xs text-muted-foreground">до {formatDateTime(row.dueAt)}</div>
                        </td>
                        <td className="px-4 py-2.5 font-medium">{row.vehicle ? maskPlateRu(row.vehicle.truckNumber) : "—"}</td>
                        <td className="px-4 py-2.5">{row.performedByName || row.driver?.fullName || "—"}</td>
                        <td className="px-4 py-2.5">{row.typeLabel}</td>
                        <td className="px-4 py-2.5">
                          <span className={cn("rounded-full border px-2 py-0.5 text-xs font-semibold", STATUS_TONE[row.assignmentStatus] || STATUS_TONE.assigned)}>
                            {row.assignmentStatusLabel}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          {row.result ? (
                            <span className={cn("rounded-full border px-2 py-0.5 text-xs font-semibold", RESULT_TONE[row.result] || RESULT_TONE.ok)}>
                              {row.resultLabel}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-2.5">{row.trip?.number || row.trip?.route || "—"}</td>
                        <td className="px-4 py-2.5 font-medium">{row.number ? `№${String(row.number).replace(/^INS-0+/, "")}` : "—"}</td>
                        <td className="px-4 py-2.5">
                          <button type="button" className="rounded-lg p-2 text-brand hover:bg-brand/10" title="Просмотр">
                            <Eye size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
          {total > 50 && (
            <div className="flex items-center justify-end gap-2 text-sm">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Назад
              </Button>
              <span className="text-muted-foreground">
                Стр. {page} из {Math.max(1, Math.ceil(total / 50))}
              </span>
              <Button size="sm" variant="secondary" disabled={page >= Math.ceil(total / 50)} onClick={() => setPage((p) => p + 1)}>
                Вперёд
              </Button>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <Card>
            <h3 className="mb-3 text-sm font-semibold">Требуют реакции</h3>
            <div className="space-y-1.5">
              {[
                { key: "critical_today" as const, label: "Критические без ответственного", count: kpi?.criticalToday ?? 0, icon: Ban, tone: "text-red-600 bg-red-50" },
                { key: "remarks_today" as const, label: "ТС с ограничением", count: kpi?.remarksToday ?? 0, icon: AlertTriangle, tone: "text-amber-700 bg-amber-50" },
                { key: "overdue" as const, label: "Просрочено устранение", count: kpi?.overdue ?? 0, icon: Timer, tone: "text-red-600 bg-red-50" },
                { key: "pending_today" as const, label: "Ожидают проверки", count: kpi?.pendingToday ?? 0, icon: ClipboardCheck, tone: "text-brand bg-brand/5" },
              ].map((row) => (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => applyKpi(row.key)}
                  className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-surface-hover"
                >
                  <span className={cn("inline-flex h-8 w-8 items-center justify-center rounded-lg", row.tone)}>
                    <row.icon size={15} />
                  </span>
                  <span className="flex-1 text-sm">{row.label}</span>
                  <span className="text-sm font-semibold tabular-nums">{row.count}</span>
                </button>
              ))}
            </div>
          </Card>
          {lastCritical && (
            <Card className="border-red-200 bg-red-50/40">
              <h3 className="mb-2 text-sm font-semibold text-red-800">Последняя критическая</h3>
              <p className="font-medium">
                {lastCritical.vehicle ? maskPlateRu(lastCritical.vehicle.truckNumber) : "ТС"}
                {lastCritical.trailer ? ` · ${maskPlateRu(lastCritical.trailer.truckNumber)}` : ""}
              </p>
              <p className="text-sm text-muted-foreground">{lastCritical.performedByName || lastCritical.driver?.fullName}</p>
              {lastCritical.problems[0] && (
                <Link href={`/carrier/fleet/maintenance?id=${lastCritical.problems[0].id}`}>
                  <Button variant="danger" className="mt-3 w-full" size="sm">
                    Открыть проблему
                  </Button>
                </Link>
              )}
            </Card>
          )}
          <Card>
            <h3 className="mb-3 text-sm font-semibold">Частые замечания · 30 дней</h3>
            {analytics.frequent.length === 0 ? (
              <p className="text-sm text-muted-foreground">Пока нет данных</p>
            ) : (
              <div className="space-y-2">
                {analytics.frequent.map((f) => (
                  <div key={f.category}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span>{categoryLabel(f.category)}</span>
                      <span className="text-muted-foreground">
                        {f.count} · {f.share}%
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface-hover">
                      <div className="h-full rounded-full bg-brand" style={{ width: `${(f.count / maxBar) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </aside>
      </div>

      {assignOpen && boot && (
        <AssignModal
          boot={boot}
          trucks={trucks}
          trailers={trailers}
          onClose={() => setAssignOpen(false)}
          onAssigned={() => {
            toast("Осмотр назначен");
            setAssignOpen(false);
            load();
            loadBoot();
          }}
        />
      )}

      {settingsOpen && boot && (
        <TemplatesModal
          templates={boot.templates}
          settings={boot.settings}
          staff={boot.staff || []}
          onClose={() => {
            setSettingsOpen(false);
            loadBoot();
          }}
        />
      )}

      {wizard && (
        <InspectionWizard
          inspection={wizard}
          tires={boot?.tires || []}
          onClose={() => {
            setWizard(null);
            load();
            loadBoot();
          }}
          onReload={(next) => {
            setWizard(next);
            if (next && "lifecycle" in next && (next as { lifecycle?: string }).lifecycle === "completed") {
              setWizard(null);
              load();
              loadBoot();
              openDetail(next.id);
            }
          }}
        />
      )}

      {detail && (
        <InspectionDetail
          inspection={detail}
          canAdmin={Boolean(canAdmin)}
          onClose={() => setDetail(null)}
          onChanged={() => {
            openDetail(detail.id);
            load();
          }}
        />
      )}
    </div>
  );
}

function KpiCard({
  icon,
  label,
  hint,
  value,
  error,
  tone,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  value: number | null;
  error: string;
  tone: "brand" | "ok" | "warn" | "danger" | "muted";
  active: boolean;
  onClick: () => void;
}) {
  const map = {
    brand: "border-brand/20 bg-brand/5 text-brand",
    ok: "border-emerald-200 bg-emerald-50 text-emerald-800",
    warn: "border-amber-200 bg-amber-50 text-amber-800",
    danger: "border-red-200 bg-red-50 text-red-700",
    muted: "border-slate-200 bg-slate-50 text-slate-600",
  };
  const ring = {
    brand: "ring-brand/40",
    ok: "ring-emerald-400/50",
    warn: "ring-amber-400/50",
    danger: "ring-red-400/50",
    muted: "ring-slate-400/50",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-[86px] w-full flex-col justify-center rounded-2xl border px-4 py-2 text-left transition hover:brightness-[0.98] focus:outline-none focus-visible:ring-2",
        map[tone],
        active && `ring-2 ${ring[tone]}`
      )}
    >
      <div className="flex items-center gap-2 text-[13px] font-medium opacity-90">
        {icon}
        <span className="leading-tight">{label}</span>
      </div>
      {error ? (
        <div className="mt-1 text-xs">Ошибка</div>
      ) : value == null ? (
        <div className="mt-2 h-7 w-12 animate-pulse rounded bg-black/10" />
      ) : (
        <div className="mt-0.5 text-2xl font-bold tracking-tight">{value}</div>
      )}
      <div className="text-[11px] opacity-70">{hint}</div>
    </button>
  );
}

function categoryLabel(v: string) {
  const map: Record<string, string> = {
    tires: "Шины / колёса",
    electrical: "Свет / электрика",
    brakes: "Тормозная система",
    engine: "Двигатель",
    body: "Кузов",
    trailer: "Прицеп",
    documents: "Документы",
    chassis: "Ходовая",
    other: "Другое",
  };
  return map[v] || v;
}

function AssignModal({
  boot,
  trucks,
  trailers,
  onClose,
  onAssigned,
}: {
  boot: Boot;
  trucks: Boot["vehicles"];
  trailers: Boot["vehicles"];
  onClose: () => void;
  onAssigned: () => void;
}) {
  const toast = useToast();
  const activeTemplates = (boot.templates || []).filter((t) => t.isActive);
  const [form, setForm] = useState({
    templateId: activeTemplates[0]?.id || "",
    vehicleId: "",
    trailerId: "",
    driverId: "",
    tripId: "",
    dueAt: "",
    comment: "",
  });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const dirty = Boolean(form.vehicleId || form.driverId || form.comment || form.dueAt);
  const operationId = useRef(crypto.randomUUID());
  const tpl = activeTemplates.find((t) => t.id === form.templateId);

  function askClose() {
    if (dirty && !confirm("Выйти без сохранения?")) return;
    onClose();
  }

  async function submit() {
    setSaving(true);
    setFields({});
    const res = await fetch("/api/driver-inspections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "assign", ...form, operationId: operationId.current }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setFields(json.fields || {});
      toast(json.error || "Не удалось назначить осмотр", "error");
      return;
    }
    onAssigned();
  }

  return (
    <ResizableModal
      open
      onClose={askClose}
      title="Назначить осмотр"
      storageKey="inspection-assign"
      footer={
        <>
          <Button variant="secondary" onClick={askClose}>
            Отмена
          </Button>
          <Button onClick={submit} disabled={saving}>
            Назначить осмотр
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label="Шаблон"
          options={activeTemplates.map((t) => ({ value: t.id, label: `${t.name} · ${inspectionTypeLabel(t.type)}` }))}
          value={form.templateId}
          onChange={(e) => setForm({ ...form, templateId: e.target.value })}
        />
        <Select
          label="Транспортное средство"
          options={[{ value: "", label: "—" }, ...trucks.map((v) => ({ value: v.id, label: `${v.displayName || ""} ${maskPlateRu(v.truckNumber)}`.trim() }))]}
          value={form.vehicleId}
          onChange={(e) => {
            const v = trucks.find((x) => x.id === e.target.value);
            setForm({
              ...form,
              vehicleId: e.target.value,
              trailerId: v?.assignedTrailerId || form.trailerId,
              driverId: v?.driverId || form.driverId,
            });
          }}
        />
        {fields.vehicleId && <p className="col-span-2 text-xs text-red-600">{fields.vehicleId}</p>}
        <Select
          label="Водитель"
          options={[{ value: "", label: "—" }, ...boot.drivers.map((d) => ({ value: d.id, label: d.fullName }))]}
          value={form.driverId}
          onChange={(e) => setForm({ ...form, driverId: e.target.value })}
        />
        {fields.driverId && <p className="text-xs text-red-600">{fields.driverId}</p>}
        <DateInput
          label="Срок выполнения"
          type="datetime-local"
          value={form.dueAt}
          onChange={(e) => setForm({ ...form, dueAt: e.target.value })}
        />
        {fields.dueAt && <p className="text-xs text-red-600">{fields.dueAt}</p>}
        <Select
          label="Полуприцеп"
          options={[{ value: "", label: tpl?.vehicleKind === "trailer" ? "Выберите" : "Без полуприцепа" }, ...trailers.map((v) => ({ value: v.id, label: maskPlateRu(v.truckNumber) }))]}
          value={form.trailerId}
          onChange={(e) => setForm({ ...form, trailerId: e.target.value })}
        />
        <Select
          label="Рейс"
          optional
          options={[{ value: "", label: "Без рейса" }, ...boot.trips.map((t) => ({ value: t.id, label: `${t.number || t.id.slice(0, 6)} · ${t.route}` }))]}
          value={form.tripId}
          onChange={(e) => setForm({ ...form, tripId: e.target.value })}
        />
        <div className="sm:col-span-2">
          <Textarea label="Комментарий" value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} rows={2} />
        </div>
      </div>
    </ResizableModal>
  );
}

function TemplatesModal({
  templates,
  settings,
  staff,
  onClose,
}: {
  templates: Boot["templates"];
  settings: Boot["settings"];
  staff: Array<{ id: string; fullName: string }>;
  onClose: () => void;
}) {
  const toast = useToast();
  const [local, setLocal] = useState({
    requirePreTrip: settings?.requirePreTrip ?? true,
    requirePostTrip: settings?.requirePostTrip ?? true,
    notifyOnRemark: settings?.notifyOnRemark ?? false,
    notifyOnCritical: settings?.notifyOnCritical ?? true,
    photoRequiredOnCritical: settings?.photoRequiredOnCritical ?? true,
    notifyRecipientUserIds: settings?.notifyRecipientUserIds || [],
    preTripTemplateId: settings?.preTripTemplateId || "",
    postTripTemplateId: settings?.postTripTemplateId || "",
    dailyTemplateId: settings?.dailyTemplateId || "",
    postTripDeadlineHours: settings?.postTripDeadlineHours || 2,
  });
  const [editing, setEditing] = useState<Boot["templates"][0] | null>(null);
  const [preview, setPreview] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState("daily");
  const [vehicleKind, setVehicleKind] = useState("any");
  const [isActive, setIsActive] = useState(true);
  const [items, setItems] = useState<TemplateItem[]>([]);
  const [readOnly, setReadOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const dirty = editing && (name !== editing.name || items.length !== editing.items.length);

  function openEditor(t: Boot["templates"][0], mode: "edit" | "view") {
    setEditing(t);
    setReadOnly(mode === "view" || t.isSystem);
    setName(t.name);
    setType(t.type);
    setVehicleKind(t.vehicleKind);
    setIsActive(t.isActive);
    setItems(
      t.items.map((i) => ({
        label: String(i.label || ""),
        groupKey: String(i.groupKey || "tractor"),
        groupLabel: String(i.groupLabel || "Тягач"),
        category: String(i.category || "other"),
        code: String(i.code || ""),
        appliesTo: String(i.appliesTo || "both"),
        hint: String(i.hint || ""),
        answerType: String(i.answerType || "state"),
        required: i.required !== false,
        allowNA: Boolean(i.allowNA),
        criticalOnRemark: i.criticalOnRemark !== false,
        photoRule: String(i.photoRule || (i.photoRequired ? "always" : "optional")),
        commentRule: String(i.commentRule || "optional"),
        unit: String(i.unit || ""),
      }))
    );
  }

  async function saveSettings() {
    const res = await fetch("/api/driver-inspections/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "settings", ...local }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast(json.error || "Не удалось сохранить правила", "error");
      return;
    }
    toast("Правила сохранены");
  }

  async function copyTemplate(id: string) {
    const res = await fetch("/api/driver-inspections/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "copy", sourceId: id }),
    });
    const json = await res.json();
    if (!res.ok) toast(json.error || "Не удалось создать копию", "error");
    else {
      toast("Копия создана");
      onClose();
    }
  }

  function askClose() {
    if (dirty && !confirm("Выйти без сохранения изменений шаблона?")) return;
    onClose();
  }

  const uniqueTemplates = useMemo(() => {
    const seen = new Set<string>();
    return templates.filter((t) => {
      const key = t.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [templates]);

  return (
    <ResizableModal open onClose={askClose} title="Шаблоны и правила" storageKey="inspection-templates" defaultWidthRatio={0.72}>
      <div className="space-y-5 text-sm">
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ["requirePreTrip", "Обязательный предрейсовый осмотр"],
              ["requirePostTrip", "Обязательный послерейсовый осмотр"],
              ["notifyOnCritical", "Уведомлять о критических замечаниях"],
              ["notifyOnRemark", "Уведомлять об обычных замечаниях"],
              ["photoRequiredOnCritical", "Фото обязательно при критическом замечании"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2">
              <input type="checkbox" checked={Boolean(local[key])} onChange={(e) => setLocal({ ...local, [key]: e.target.checked })} />
              {label}
            </label>
          ))}
        </div>
        {(local.notifyOnCritical || local.notifyOnRemark) && (
          <div>
            <div className="mb-1 font-medium">Получатели уведомлений</div>
            <p className="mb-2 text-xs text-muted-foreground">Только внутренние уведомления платформы. Email и SMS не используются.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {staff.map((s) => (
                <label key={s.id} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2">
                  <input
                    type="checkbox"
                    checked={local.notifyRecipientUserIds.includes(s.id)}
                    onChange={(e) =>
                      setLocal({
                        ...local,
                        notifyRecipientUserIds: e.target.checked
                          ? [...local.notifyRecipientUserIds, s.id]
                          : local.notifyRecipientUserIds.filter((id) => id !== s.id),
                      })
                    }
                  />
                  {s.fullName}
                </label>
              ))}
              {!staff.length && <p className="text-xs text-muted-foreground">Нет сотрудников для выбора</p>}
            </div>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          {local.requirePreTrip && (
            <Select
              label="Шаблон предрейсового"
              options={[{ value: "", label: "Автоматически" }, ...uniqueTemplates.filter((t) => t.type === "pre_trip" && t.isActive).map((t) => ({ value: t.id, label: t.name }))]}
              value={local.preTripTemplateId}
              onChange={(e) => setLocal({ ...local, preTripTemplateId: e.target.value })}
            />
          )}
          {local.requirePostTrip && (
            <>
              <Select
                label="Шаблон послерейсового"
                options={[{ value: "", label: "Автоматически" }, ...uniqueTemplates.filter((t) => t.type === "post_trip" && t.isActive).map((t) => ({ value: t.id, label: t.name }))]}
                value={local.postTripTemplateId}
                onChange={(e) => setLocal({ ...local, postTripTemplateId: e.target.value })}
              />
              <Input
                label="Срок после завершения рейса, ч"
                type="number"
                min={1}
                value={local.postTripDeadlineHours}
                onChange={(e) => setLocal({ ...local, postTripDeadlineHours: Number(e.target.value) || 1 })}
              />
            </>
          )}
        </div>
        <Button size="sm" onClick={saveSettings}>
          Сохранить правила
        </Button>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-semibold">Чек-листы</h3>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setEditing({
                  id: "",
                  name: "Новый шаблон",
                  type: "unscheduled",
                  vehicleKind: "any",
                  version: 1,
                  isActive: true,
                  isSystem: false,
                  items: [],
                });
                setReadOnly(false);
                setName("Новый шаблон");
                setType("unscheduled");
                setVehicleKind("any");
                setIsActive(true);
                setItems([{ label: "Новый пункт", groupKey: "tractor", groupLabel: "Тягач", category: "other", answerType: "state", required: true, photoRule: "optional", commentRule: "optional", criticalOnRemark: true }]);
              }}
            >
              Создать шаблон
            </Button>
          </div>
          <div className="space-y-2">
            {uniqueTemplates.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
                <div>
                  <div className="font-medium">{t.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {inspectionTypeLabel(t.type)} · {t.vehicleKindLabel || t.vehicleKind} · {t.isSystem ? "Системный" : "Мой шаблон"} · v{t.version} · {t.itemCount ?? t.items.length} пунктов
                    {!t.isActive ? " · неактивен" : ""}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => copyTemplate(t.id)}>
                    Создать копию
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => openEditor(t, t.isSystem ? "view" : "edit")}>
                    {t.isSystem ? "Открыть" : "Изменить"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
        {editing && (
          <div className="space-y-3 rounded-xl border border-border p-3">
            {readOnly && editing.isSystem && (
              <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Системный шаблон доступен для просмотра. Чтобы менять пункты, создайте копию.
                <Button size="sm" className="ml-2" variant="secondary" onClick={() => copyTemplate(editing.id)}>
                  Создать копию для изменения
                </Button>
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <Input label="Название" value={name} onChange={(e) => setName(e.target.value)} disabled={readOnly} />
              <Select label="Тип осмотра" options={INSPECTION_TEMPLATE_TYPES.map((t) => ({ value: t.value, label: t.label }))} value={type} onChange={(e) => setType(e.target.value)} disabled={readOnly} />
              <Select label="Применимость" options={INSPECTION_VEHICLE_KINDS.map((t) => ({ value: t.value, label: t.label }))} value={vehicleKind} onChange={(e) => setVehicleKind(e.target.value)} disabled={readOnly} />
              <label className="flex items-center gap-2 pt-6 text-sm">
                <input type="checkbox" checked={isActive} disabled={readOnly} onChange={(e) => setIsActive(e.target.checked)} />
                Активен
              </label>
            </div>
            {items.map((item, idx) => (
              <div key={idx} className="space-y-2 rounded-lg border border-border p-2">
                <div className="grid gap-2 sm:grid-cols-[1fr_140px]">
                  <Input value={item.label} disabled={readOnly} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))} />
                  <Select
                    options={INSPECTION_GROUPS.map((g) => ({ value: g.key, label: g.label }))}
                    value={item.groupKey}
                    disabled={readOnly}
                    onChange={(e) => {
                      const g = INSPECTION_GROUPS.find((x) => x.key === e.target.value);
                      setItems(items.map((x, i) => (i === idx ? { ...x, groupKey: e.target.value, groupLabel: g?.label || x.groupLabel } : x)));
                    }}
                  />
                </div>
                <Input label="Подсказка" value={item.hint || ""} disabled={readOnly} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, hint: e.target.value } : x)))} />
                <div className="grid gap-2 sm:grid-cols-3">
                  <Select
                    label="Тип ответа"
                    options={INSPECTION_ANSWER_TYPES.map((t) => ({ value: t.value, label: t.label }))}
                    value={item.answerType || "state"}
                    disabled={readOnly}
                    onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, answerType: e.target.value } : x)))}
                  />
                  <Select
                    label="Фото"
                    options={INSPECTION_REQUIRE_RULES.map((t) => ({ value: t.value, label: t.label }))}
                    value={item.photoRule || "optional"}
                    disabled={readOnly}
                    onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, photoRule: e.target.value } : x)))}
                  />
                  <Select
                    label="Комментарий"
                    options={INSPECTION_REQUIRE_RULES.map((t) => ({ value: t.value, label: t.label }))}
                    value={item.commentRule || "optional"}
                    disabled={readOnly}
                    onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, commentRule: e.target.value } : x)))}
                  />
                </div>
                <div className="flex flex-wrap gap-3 text-xs">
                  <label className="flex items-center gap-1">
                    <input type="checkbox" disabled={readOnly} checked={item.required !== false} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, required: e.target.checked } : x)))} />
                    Обязательный
                  </label>
                  <label className="flex items-center gap-1">
                    <input type="checkbox" disabled={readOnly} checked={Boolean(item.allowNA)} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, allowNA: e.target.checked } : x)))} />
                    Можно «Не применимо»
                  </label>
                  {(item.answerType || "state") === "state" && (
                    <label className="flex items-center gap-1">
                      <input type="checkbox" disabled={readOnly} checked={item.criticalOnRemark !== false} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, criticalOnRemark: e.target.checked } : x)))} />
                      Замечание может быть критическим
                    </label>
                  )}
                  {!readOnly && (
                    <button type="button" className="text-red-600" onClick={() => setItems(items.filter((_, i) => i !== idx))}>
                      Удалить
                    </button>
                  )}
                </div>
              </div>
            ))}
            {!readOnly && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setItems([
                    ...items,
                    { label: "Новый пункт", groupKey: "tractor", groupLabel: "Тягач", category: "other", answerType: "state", required: true, photoRule: "optional", commentRule: "optional", criticalOnRemark: true },
                  ])
                }
              >
                Добавить пункт
              </Button>
            )}
            <div className="flex flex-wrap gap-2">
              {!readOnly && (
                <Button
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    const payload = {
                      name,
                      type,
                      vehicleKind,
                      isActive,
                      expectedVersion: editing.version,
                      items: items.map((item, idx) => ({
                        ...item,
                        code: item.code || `item_${idx + 1}`,
                        appliesTo: item.groupKey === "trailer" ? "trailer" : "truck",
                      })),
                    };
                    const res = await fetch(editing.id ? `/api/driver-inspections/templates/${editing.id}` : "/api/driver-inspections/templates", {
                      method: editing.id ? "PATCH" : "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(payload),
                    });
                    const json = await res.json();
                    setSaving(false);
                    if (res.status === 409) {
                      toast("Шаблон уже изменён. Загрузите актуальную версию, сохранив свой ввод для сверки.", "error");
                      return;
                    }
                    if (!res.ok) {
                      toast(json.error || "Не удалось сохранить", "error");
                      return;
                    }
                    toast("Шаблон сохранён");
                    setEditing(null);
                    onClose();
                  }}
                >
                  Сохранить изменения
                </Button>
              )}
              <Button variant="secondary" onClick={() => setPreview(true)}>
                Предпросмотр для водителя
              </Button>
              <Button variant="secondary" onClick={() => setEditing(null)}>
                Отмена
              </Button>
            </div>
            {preview && (
              <div className="rounded-xl border border-border bg-slate-50 p-3">
                <div className="mb-2 font-semibold">Как увидит водитель</div>
                {items.map((item, idx) => (
                  <div key={idx} className="mb-2 rounded-lg border border-border bg-white p-2">
                    <div className="text-sm font-medium">{item.label}</div>
                    {item.hint ? <div className="text-xs text-muted-foreground">{item.hint}</div> : null}
                    <div className="mt-1 text-xs text-muted-foreground">
                      {(item.answerType || "state") === "state" ? "Исправно / Есть замечание" : item.answerType === "number" ? `Число${item.unit ? `, ${item.unit}` : ""}` : "Текст"}
                      {item.allowNA ? " / Не применимо" : ""}
                    </div>
                  </div>
                ))}
                <Button size="sm" variant="ghost" onClick={() => setPreview(false)}>
                  Закрыть предпросмотр
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </ResizableModal>
  );
}
