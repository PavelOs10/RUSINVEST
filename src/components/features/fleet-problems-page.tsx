"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  ClipboardCheck,
  Cog,
  Container,
  FileText,
  Gauge,
  Package,
  Plus,
  Search,
  ShieldAlert,
  StretchHorizontal,
  Wallet,
  Wrench,
  Zap,
  CircleDot,
  CarFront,
} from "lucide-react";
import { Button, Input, Select, Card, EmptyState, LoadingSpinner } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import {
  ACTIVE_PROBLEM_STATUSES,
  FLEET_PROBLEM_CATEGORIES,
  FLEET_PROBLEM_PRIORITIES,
  FLEET_PROBLEM_SOURCES,
  FLEET_PROBLEM_STATUSES,
  dueLabel,
  getFleetProblemCategory,
  getFleetProblemPriority,
  getFleetProblemStatusLabel,
  labelFrom,
  formatMinutes,
} from "@/lib/fleet-problem-options";
import { FleetPeriodChips, formatPeriodRange, rangeForFleetPeriod } from "@/components/features/fleet-period-chips";
import { type FleetSummaryPeriodKey } from "@/lib/fleet-summary-period";
import { FleetProblemForm, type Prefill, type ProblemVehicle, type StaffOpt } from "@/components/features/fleet-problem-form";
import { FleetProblemDetail, type ProblemDetail } from "@/components/features/fleet-problem-detail";

type Tab = string;

type HealthReport = {
  fleetScore: number | null;
  grade: { key: string; label: string; tone: string };
  periodDays: number;
  period?: { key: string; from: string; to: string; days: number; label: string };
  kind?: string;
  vehicles: Array<{
    id: string;
    title: string;
    plate: string;
    score: number;
    grade: string;
    openProblems: number;
    overdueTo: boolean;
    status: string;
    banned: boolean;
    criticalOpen: boolean;
    fleetStatus: string;
  }>;
  sla: {
    inNorm: number | null;
    overdue: number;
    avgReactionMin: number | null;
    avgActiveMin: number | null;
    avgTotalMin: number | null;
    reactionInSla: number | null;
    closedInPeriod: number;
    hurt: Array<{ id: string; number: string; title: string; vehicle: string; reason: string }>;
  };
  breakdown: {
    inRepair: number;
    awaitingReturn: number;
    waitingParts: number;
    waitingService: number;
    realOverdue: number;
  };
  facts: { open: number; critical: number; overdue: number; bans: number; overdueMaintenance: number; repairs30d: number; repairsInPeriod?: number };
};

const CATEGORY_ICONS: Record<string, typeof Wrench> = {
  engine: Cog,
  transmission: Gauge,
  brakes: AlertTriangle,
  chassis: StretchHorizontal,
  tires: CircleDot,
  electrical: Zap,
  body: CarFront,
  trailer: Container,
  documents: FileText,
  other: Wrench,
};

function vehicleTitle(v: { displayName: string | null; truckNumber: string; makeModel?: string | null } | null) {
  if (!v) return "ТС не указано";
  return v.displayName || v.makeModel || maskPlateRu(v.truckNumber);
}

export function FleetProblemsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<Tab>(searchParams.get("tab") || "open");
  const [items, setItems] = useState<ProblemDetail[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({
    open: 0,
    in_progress: 0,
    resolved: 0,
    closed: 0,
    overdue: 0,
    critical: 0,
    active: 0,
  });
  const [facts, setFacts] = useState({
    open: 0,
    critical: 0,
    overdue: 0,
    bans: 0,
    overdueMaintenance: 0,
    repairs30d: 0,
  });
  const [bans, setBans] = useState<
    Array<{
      id: string;
      number: string;
      title: string;
      vehicle: { truckNumber: string; displayName: string | null; makeModel?: string | null } | null;
    }>
  >([]);
  const [vehicles, setVehicles] = useState<ProblemVehicle[]>([]);
  const [drivers, setDrivers] = useState<{ id: string; fullName: string }[]>([]);
  const [staff, setStaff] = useState<StaffOpt[]>([]);
  const [trips, setTrips] = useState<
    Array<{ id: string; startCity: string; endCity: string; assignedVehicleId: string | null; assignedDriverId: string | null }>
  >([]);
  const [parts, setParts] = useState<
    Array<{ id: string; name: string; article: string | null; unit: string; available: number; price: number | null; warehouse: string | null }>
  >([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const [detail, setDetail] = useState<ProblemDetail | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showAllBans, setShowAllBans] = useState(false);

  const [listFilter, setListFilter] = useState(searchParams.get("filter") || "");
  const [q, setQ] = useState("");
  const [vehicleId, setVehicleId] = useState(searchParams.get("vehicleId") && searchParams.get("create") !== "1" ? searchParams.get("vehicleId") || "" : "");
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState(searchParams.get("create") === "1" ? "" : searchParams.get("priority") || "");
  const [responsible, setResponsible] = useState("");
  const [period, setPeriod] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [currentUserName, setCurrentUserName] = useState("");
  const [applied, setApplied] = useState({
    q: "",
    vehicleId: searchParams.get("create") === "1" ? "" : searchParams.get("vehicleId") || "",
    category: "",
    priority: searchParams.get("create") === "1" ? "" : searchParams.get("priority") || "",
    responsible: "",
    from: "",
    to: "",
  });
  const [healthPeriod, setHealthPeriod] = useState<FleetSummaryPeriodKey>("30d");
  const [healthFrom, setHealthFrom] = useState(() => rangeForFleetPeriod("30d").from);
  const [healthTo, setHealthTo] = useState(() => rangeForFleetPeriod("30d").to);
  const [healthKind, setHealthKind] = useState<"all" | "truck" | "trailer">("all");
  const listRef = useRef<HTMLDivElement>(null);
  const [health, setHealth] = useState<HealthReport | null>(null);
  const [drill, setDrill] = useState<"vehicles" | "sla" | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (applied.q) params.set("q", applied.q);
    if (applied.vehicleId) params.set("vehicleId", applied.vehicleId);
    if (applied.category) params.set("category", applied.category);
    if (applied.priority) params.set("priority", applied.priority);
    if (applied.responsible) params.set("responsible", applied.responsible);
    if (applied.from) params.set("from", applied.from);
    if (applied.to) params.set("to", applied.to);
    const res = await fetch(`/api/fleet-problems?${params}`);
    const json = await res.json();
    if (!res.ok) {
      setItems([]);
      return;
    }
    setItems(json.problems || []);
    if (json.counts) setCounts(json.counts);
    if (json.facts) setFacts(json.facts);
    if (json.me?.fullName) setCurrentUserName(json.me.fullName);
    setBans(json.bans || []);
    setVehicles(json.vehicles || []);
    setDrivers(json.drivers || []);
    setStaff(json.staff || []);
    setTrips(json.trips || []);
    setParts(json.parts || []);
  }, [applied]);

  const loadHealth = useCallback(async () => {
    const params = new URLSearchParams();
    params.set("period", healthPeriod);
    if (healthFrom) params.set("from", healthFrom);
    if (healthTo) params.set("to", healthTo);
    if (healthKind !== "all") params.set("kind", healthKind);
    const res = await fetch(`/api/fleet/health?${params}`);
    const json = await res.json();
    if (res.ok) setHealth(json);
  }, [healthPeriod, healthFrom, healthTo, healthKind]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  useEffect(() => {
    const create = searchParams.get("create");
    const id = searchParams.get("id");
    if (create === "1") {
      setPrefill({
        vehicleId: searchParams.get("vehicleId") || undefined,
        trailerId: searchParams.get("trailerId") || undefined,
        driverId: searchParams.get("driverId") || undefined,
        tripId: searchParams.get("tripId") || undefined,
        source: searchParams.get("source") || undefined,
        sourceInspectionId: searchParams.get("inspectionId") || undefined,
        sourceReminderId: searchParams.get("reminderId") || undefined,
        title: searchParams.get("title") || undefined,
        description: searchParams.get("description") || undefined,
        odometerKm: searchParams.get("odometerKm") || undefined,
        discoveredByName: searchParams.get("discoveredByName") || undefined,
        category: searchParams.get("category") || undefined,
        priority: searchParams.get("priority") || undefined,
      });
      setModalOpen(true);
    }
    if (id && items) {
      const found = items.find((p) => p.id === id);
      if (found) setDetail(found);
      else {
        fetch(`/api/fleet-problems/${id}`)
          .then((r) => r.json())
          .then((j) => {
            if (j.problem) setDetail(j.problem);
          })
          .catch(() => undefined);
      }
    }
  }, [searchParams, items]);

  const tabItems = (items || []).filter((p) => {
    if (listFilter === "banned") return p.operationBan || p.operationPermission === "banned";
    if (listFilter === "overdue") return p.dueDate && new Date(p.dueDate).getTime() < Date.now() && !["resolved", "closed", "cancelled"].includes(p.status);
    if (listFilter === "critical") return p.priority === "critical" && !["resolved", "closed", "cancelled"].includes(p.status);
    if (listFilter === "open") {
      return ACTIVE_PROBLEM_STATUSES.includes(p.status as (typeof ACTIVE_PROBLEM_STATUSES)[number]);
    }
    if (tab === "open") return p.status === "open" || p.status === "detected";
    return p.status === tab;
  });
  const visible = showAll ? tabItems : tabItems.slice(0, 8);
  const hiddenCount = Math.max(0, tabItems.length - visible.length);
  const trucks = vehicles.filter((v) => v.vehicleKind !== "trailer");

  function datesFromPeriod(value: string) {
    if (!value || value === "custom") return { from, to };
    const end = new Date();
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
    const days = Number(value);
    if (Number.isFinite(days) && days > 0) start.setDate(start.getDate() - (days - 1));
    return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
  }

  function applyFilters() {
    const range = datesFromPeriod(period);
    setApplied({ q, vehicleId, category, priority, responsible, from: range.from, to: range.to });
  }

  function scrollToList() {
    requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function focusProblems(next: { filter: string; tab?: Tab; priority?: string }) {
    setListFilter(next.filter);
    if (next.tab) setTab(next.tab);
    setPriority(next.priority ?? "");
    setApplied((a) => ({ ...a, priority: next.priority ?? "" }));
    setShowAll(false);
    scrollToList();
  }

  function openCreate(next?: Prefill) {
    setPrefill(next || null);
    setModalOpen(true);
  }

  function openDetail(p: ProblemDetail) {
    setDetail(p);
    router.replace(`/carrier/fleet/maintenance?id=${p.id}`, { scroll: false });
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Проблемы</h1>
        <p className="mt-1 text-sm text-muted-foreground">Неисправности, замечания и технические проблемы автопарка</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi
            tone="sky"
            label="Открытые"
            value={facts.open}
            hint="Показать открытые проблемы"
            active={listFilter === "open"}
            onClick={() => focusProblems({ filter: "open" })}
          />
          <Kpi
            tone="red"
            label="Критических"
            value={facts.critical}
            hint="Показать критические проблемы"
            active={listFilter === "critical"}
            onClick={() => focusProblems({ filter: "critical", priority: "critical" })}
          />
          <Kpi
            tone="rose"
            label="Просрочено SLA"
            value={health?.sla.overdue ?? facts.overdue}
            hint="Показать просроченные проблемы"
            active={listFilter === "overdue"}
            onClick={() => focusProblems({ filter: "overdue" })}
          />
          <Kpi
            tone="sky"
            label="Запреты эксплуатации"
            value={facts.bans}
            hint="Показать проблемы с запретом эксплуатации"
            active={listFilter === "banned"}
            onClick={() => focusProblems({ filter: "banned" })}
          />
        </div>
        <Button variant="danger" className="shrink-0 rounded-xl px-4" onClick={() => openCreate()}>
          <Plus size={16} /> Добавить проблему
        </Button>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Card className="!p-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Поиск по ТС, госномеру, водителю или описанию"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="pl-9"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") applyFilters();
                  }}
                />
              </div>
              <Select
                options={[{ value: "", label: "ТС" }, ...trucks.map((v) => ({ value: v.id, label: vehicleTitle(v) }))]}
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className="w-[140px]"
              />
              <Select
                options={[{ value: "", label: "Категория" }, ...FLEET_PROBLEM_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))]}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-[140px]"
              />
              <Select
                options={[{ value: "", label: "Приоритет" }, ...FLEET_PROBLEM_PRIORITIES.map((p) => ({ value: p.value, label: p.label }))]}
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-[140px]"
              />
              <Select
                options={[{ value: "", label: "Ответственный" }, ...staff.map((s) => ({ value: s.id, label: s.fullName }))]}
                value={responsible}
                onChange={(e) => setResponsible(e.target.value)}
                className="w-[160px]"
              />
              <Select
                options={[{ value: "", label: "Статус" }, ...FLEET_PROBLEM_STATUSES.map((s) => ({ value: s.value, label: s.label }))]}
                value={tab}
                onChange={(e) => {
                  const value = (e.target.value || "open") as Tab;
                  setTab(value);
                  setListFilter("");
                  setShowAll(false);
                }}
                className="w-[130px]"
              />
              <Select
                options={[
                  { value: "", label: "Период" },
                  { value: "7", label: "7 дней" },
                  { value: "30", label: "30 дней" },
                  { value: "90", label: "90 дней" },
                  { value: "custom", label: "Указать даты" },
                ]}
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                className="w-[140px]"
              />
              {period === "custom" && (
                <>
                  <DateInput value={from} onChange={(e) => setFrom(e.target.value)} className="w-[140px]" />
                  <DateInput value={to} onChange={(e) => setTo(e.target.value)} className="w-[140px]" />
                </>
              )}
              <Button size="sm" onClick={applyFilters}>
                Найти
              </Button>
            </div>
          </Card>

          <div ref={listRef} className="flex scroll-mt-4 flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1 rounded-full border border-border bg-surface-hover/40 p-1">
              {(
                [
                  ["open", "Обнаружено", counts.open],
                  ["accepted", "Принято", counts.accepted],
                  ["in_progress", "В работе", counts.in_progress],
                  ["awaiting_trip_return", "Из рейса", counts.awaiting_trip_return],
                  ["planned", "План", counts.planned],
                  ["in_repair", "В ремонте", counts.in_repair],
                  ["waiting_parts", "Запчасти", counts.waiting_parts],
                  ["waiting_service", "Сервис", counts.waiting_service],
                  ["diagnostics", "Диагностика", counts.diagnostics],
                  ["resolved", "Решённые", counts.resolved],
                  ["closed", "Закрытые", counts.closed],
                  ["cancelled", "Отменены", counts.cancelled],
                ] as const
              ).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setTab(key);
                    setListFilter("");
                    setShowAll(false);
                  }}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-sm font-medium transition",
                    tab === key ? "bg-surface text-brand shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {label} <span className="text-muted-foreground">{count || 0}</span>
                </button>
              ))}
            </div>
            <span className="text-xs text-muted-foreground">Сначала новые</span>
          </div>

          {items === null ? (
            <LoadingSpinner />
          ) : visible.length === 0 ? (
            <Card>
              <EmptyState
                title="Нет проблем в этой вкладке"
                description="Добавьте проблему вручную или она появится из осмотра, рейса или планового ТО"
                icon={<Wrench className="h-10 w-10 text-brand/50" />}
              />
            </Card>
          ) : (
            <div className="space-y-2">
              {visible.map((p) => (
                <ProblemCard key={p.id} problem={p} onOpen={() => openDetail(p)} />
              ))}
              {hiddenCount > 0 && (
                <button
                  type="button"
                  className="w-full rounded-xl py-2 text-sm font-medium text-brand hover:bg-brand/5"
                  onClick={() => setShowAll(true)}
                >
                  Показать ещё {hiddenCount} {hiddenCount === 1 ? "проблему" : "проблемы"}
                </button>
              )}
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <Card>
            <h3 className="mb-3 text-sm font-semibold">Быстрые действия</h3>
            <div className="grid grid-cols-2 gap-2">
              <QuickAction icon={<Plus size={16} />} onClick={() => openCreate()}>
                Добавить проблему
              </QuickAction>
              <QuickAction icon={<ClipboardCheck size={16} />} href="/carrier/fleet/driver-inspections">
                Из осмотра водителя
              </QuickAction>
              <QuickAction icon={<BookOpen size={16} />} href="/carrier/fleet/service-book">
                История ремонтов
              </QuickAction>
              <QuickAction icon={<Wallet size={16} />} href="/carrier/fleet/analytics">
                Сводка по ТС
              </QuickAction>
            </div>
          </Card>

          <Card>
            <div className="mb-3 space-y-2">
              <h3 className="text-sm font-semibold">Техническое здоровье автопарка</h3>
              <FleetPeriodChips
                size="sm"
                period={healthPeriod}
                from={healthFrom}
                to={healthTo}
                onChange={(next) => {
                  setHealthPeriod(next.period);
                  setHealthFrom(next.from);
                  setHealthTo(next.to);
                }}
              />
              <div className="flex gap-1 rounded-full border border-border p-0.5">
                {(
                  [
                    ["all", "Все ТС"],
                    ["truck", "Тягачи"],
                    ["trailer", "Прицепы"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setHealthKind(id)}
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-medium",
                      healthKind === id ? "bg-brand text-white" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Период: {formatPeriodRange(health?.period?.from || healthFrom, health?.period?.to || healthTo)}
              </p>
            </div>
            <button
              type="button"
              className="mb-3 block w-full rounded-2xl border border-border bg-surface-hover/40 px-4 py-3 text-left hover:border-brand/40"
              onClick={() => setDrill("vehicles")}
            >
              <div className={cn("text-4xl font-bold tracking-tight", health?.grade.tone || "text-foreground")}>
                {health?.fleetScore != null ? `${health.fleetScore}%` : "—"}
              </div>
              <div className={cn("text-sm font-medium", health?.grade.tone)}>{health?.grade.label || "—"}</div>
            </button>
            <div className="space-y-2 text-sm">
              <FactRow label="Открытые проблемы" value={health?.facts.open ?? facts.open} warn={(health?.facts.open ?? facts.open) > 0} />
              <FactRow label="Критические за период" value={health?.facts.critical ?? 0} warn={(health?.facts.critical ?? 0) > 0} />
              <FactRow label="Запреты за период" value={health?.facts.bans ?? 0} warn={(health?.facts.bans ?? 0) > 0} />
              <FactRow label="Просроченное ТО за период" value={health?.facts.overdueMaintenance ?? 0} warn={(health?.facts.overdueMaintenance ?? 0) > 0} />
              <FactRow label="Внеплановые ремонты за период" value={health?.facts.repairsInPeriod ?? health?.facts.repairs30d ?? 0} />
            </div>
          </Card>

          <Card>
            <h3 className="mb-3 text-sm font-semibold">Устранение неисправностей</h3>
            <button
              type="button"
              className="mb-3 block w-full rounded-2xl border border-border bg-surface-hover/40 px-4 py-3 text-left hover:border-brand/40"
              onClick={() => setDrill("sla")}
            >
              <div className="text-3xl font-bold text-brand">
                {health?.sla.inNorm != null ? `${health.sla.inNorm}%` : "—"}
              </div>
              <div className="text-xs text-muted-foreground">закрыто в SLA за период</div>
            </button>
            <div className="space-y-2 text-sm">
              <FactRow label="Реакция в SLA" value={health?.sla.reactionInSla != null ? `${health.sla.reactionInSla}%` : "—"} />
              <div className="flex justify-between text-muted-foreground">
                <span>Средняя реакция</span>
                <span className="font-semibold text-foreground">{formatMinutes(health?.sla.avgReactionMin)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Среднее активное время</span>
                <span className="font-semibold text-foreground">{formatMinutes(health?.sla.avgActiveMin)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Среднее календарное</span>
                <span className="font-semibold text-foreground">{formatMinutes(health?.sla.avgTotalMin)}</span>
              </div>
              <FactRow label="Сейчас просрочено без паузы" value={health?.sla.overdue ?? 0} warn={(health?.sla.overdue ?? 0) > 0} />
            </div>
            <div className="mt-3 space-y-1.5 border-t border-border pt-3 text-xs">
              <div className="font-medium text-foreground">Причины задержки</div>
              <FactRow label="В ремонте" value={health?.breakdown.inRepair ?? 0} />
              <FactRow label="Ожидает возвращения" value={health?.breakdown.awaitingReturn ?? 0} />
              <FactRow label="Ожидание запчастей" value={health?.breakdown.waitingParts ?? 0} />
              <FactRow label="Ожидание сервиса" value={health?.breakdown.waitingService ?? 0} />
              <FactRow label="Реальная просрочка" value={health?.breakdown.realOverdue ?? 0} warn={(health?.breakdown.realOverdue ?? 0) > 0} />
            </div>
          </Card>

          <Card>
            <h3 className="mb-3 text-sm font-semibold">Критические ТС с запретом эксплуатации</h3>
            {bans.length === 0 ? (
              <p className="text-sm text-muted-foreground">Нет активных запретов</p>
            ) : (
              <div className="space-y-3">
                {bans.slice(0, showAllBans ? bans.length : 4).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className="block w-full rounded-xl border border-red-100 bg-red-50/70 p-3 text-left dark:border-red-500/20 dark:bg-red-500/10"
                    onClick={() => {
                      const found = (items || []).find((p) => p.id === b.id);
                      if (found) openDetail(found);
                      else router.replace(`/carrier/fleet/maintenance?id=${b.id}`);
                    }}
                  >
                    <div className="text-sm font-semibold">{vehicleTitle(b.vehicle)}</div>
                    <div className="truncate text-xs text-muted-foreground">{b.title}</div>
                    <span className="mt-2 inline-flex rounded-md bg-red-600 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                      Запрет эксплуатации
                    </span>
                  </button>
                ))}
                {bans.length > 4 && !showAllBans && (
                  <button
                    type="button"
                    className="w-full text-center text-sm font-medium text-brand hover:underline"
                    onClick={() => setShowAllBans(true)}
                  >
                    Все критические ТС
                  </button>
                )}
              </div>
            )}
          </Card>

          <Card>
            <h3 className="mb-3 text-sm font-semibold">Связанные модули</h3>
            <div className="space-y-1.5">
              <SidebarLink icon={<ClipboardCheck size={15} />} href="/carrier/fleet/driver-inspections">
                Осмотры водителями
              </SidebarLink>
              <SidebarLink icon={<Wrench size={15} />} href="/carrier/fleet/service-reminders">
                Плановое ТО
              </SidebarLink>
              <SidebarLink icon={<Package size={15} />} href="/carrier/fleet/warehouse">
                Склад запчастей
              </SidebarLink>
              <SidebarLink icon={<BookOpen size={15} />} href="/carrier/fleet/service-book">
                Сервисная книжка
              </SidebarLink>
              <SidebarLink icon={<Wallet size={15} />} href="/carrier/fleet/analytics">
                Сводка по ТС
              </SidebarLink>
            </div>
          </Card>
        </aside>
      </div>

      <FleetProblemForm
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        vehicles={vehicles}
        drivers={drivers}
        staff={staff}
        trips={trips}
        prefill={prefill}
        currentUserName={currentUserName}
        onCreated={(id) => {
          setModalOpen(false);
          load().then(() => router.replace(`/carrier/fleet/maintenance?id=${id}`));
        }}
      />

      {detail && (
        <FleetProblemDetail
          problem={detail}
          staff={staff}
          warehouseParts={parts}
          onClose={() => {
            setDetail(null);
            router.replace("/carrier/fleet/maintenance", { scroll: false });
          }}
          onChanged={(p) => {
            setDetail(p);
            load();
            loadHealth();
          }}
        />
      )}

      {drill && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={() => setDrill(null)}>
          <div
            className="max-h-[80vh] w-full max-w-2xl overflow-auto rounded-2xl border border-border bg-surface p-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-semibold">{drill === "vehicles" ? "Здоровье по ТС" : "Проблемы, влияющие на SLA"}</h3>
              <button type="button" className="text-sm text-muted-foreground hover:text-foreground" onClick={() => setDrill(null)}>
                Закрыть
              </button>
            </div>
            {drill === "vehicles" ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2">ТС</th>
                    <th className="py-2">Здоровье</th>
                    <th className="py-2">Проблемы</th>
                    <th className="py-2">ТО</th>
                    <th className="py-2">Статус</th>
                  </tr>
                </thead>
                <tbody>
                  {(health?.vehicles || []).map((v) => (
                    <tr key={v.id} className="border-b border-border/60">
                      <td className="py-2">
                        {v.title}
                        <div className="text-[11px] text-muted-foreground">{maskPlateRu(v.plate)}</div>
                      </td>
                      <td className="py-2 font-semibold">{v.score}%</td>
                      <td className="py-2">{v.openProblems}</td>
                      <td className="py-2">{v.overdueTo ? "Просрочено" : "в норме"}</td>
                      <td className="py-2">
                        {v.banned ? "Запрет" : v.criticalOpen ? "Критическая" : v.overdueTo ? "ТО" : "OK"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <ul className="space-y-2 text-sm">
                {(health?.sla.hurt || []).length === 0 && <li className="text-muted-foreground">Нет проблем, ухудшающих KPI за период</li>}
                {(health?.sla.hurt || []).map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="w-full rounded-xl border border-border px-3 py-2 text-left hover:bg-surface-hover"
                      onClick={() => {
                        setDrill(null);
                        const found = (items || []).find((x) => x.id === p.id);
                        if (found) openDetail(found);
                        else router.replace(`/carrier/fleet/maintenance?id=${p.id}`);
                      }}
                    >
                      <div className="font-medium">{p.number} · {p.title}</div>
                      <div className="text-xs text-muted-foreground">{p.vehicle} · {p.reason === "reaction_sla" ? "реакция вне SLA" : p.reason === "repair_sla" ? "ремонт вне SLA" : "просрочка без паузы"}</div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  tone,
  onClick,
  active,
  hint,
}: {
  label: string;
  value: number;
  tone: "sky" | "red" | "rose";
  onClick?: () => void;
  active?: boolean;
  hint?: string;
}) {
  const dot = tone === "sky" ? "bg-sky-500" : "bg-red-500";
  const valueClass = tone === "sky" ? "text-sky-600" : "text-red-600";
  const base = "flex h-full w-full items-center gap-3 rounded-2xl border bg-surface px-4 py-3 text-left shadow-sm";
  const body = (
    <>
      <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", dot)} />
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={cn("text-2xl font-bold leading-none", valueClass)}>{value}</div>
      </div>
    </>
  );

  if (!onClick) return <div className={cn(base, "border-border")}>{body}</div>;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={Boolean(active)}
      title={hint}
      className={cn(
        base,
        "cursor-pointer transition hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2",
        active ? "border-brand/60 ring-1 ring-brand/30" : "border-border"
      )}
    >
      {body}
    </button>
  );
}

function FactRow({ label, value, warn }: { label: string; value: number | string; warn?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn("font-semibold", warn && "text-red-600")}>{value}</span>
    </div>
  );
}

function SidebarLink({
  icon,
  href,
  onClick,
  children,
}: {
  icon: React.ReactNode;
  href?: string;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  const cls = "flex w-full items-center gap-2 rounded-xl px-2 py-2 text-sm hover:bg-surface-hover";
  if (href) {
    return (
      <Link href={href} className={cls}>
        <span className="text-muted-foreground">{icon}</span>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={cls}>
      <span className="text-muted-foreground">{icon}</span>
      {children}
    </button>
  );
}

function QuickAction({
  icon,
  href,
  onClick,
  children,
}: {
  icon: React.ReactNode;
  href?: string;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  const cls =
    "flex min-h-[72px] flex-col items-start justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2.5 text-left text-xs font-medium leading-snug hover:border-brand/40 hover:bg-brand/5";
  if (href) {
    return (
      <Link href={href} className={cls}>
        <span className="text-brand">{icon}</span>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={cls}>
      <span className="text-brand">{icon}</span>
      {children}
    </button>
  );
}

function ProblemCard({ problem, onOpen }: { problem: ProblemDetail; onOpen: () => void }) {
  const cat = getFleetProblemCategory(problem.category);
  const pri = getFleetProblemPriority(problem.priority);
  const due = dueLabel(problem.dueDate, problem.status);
  const Icon = CATEGORY_ICONS[problem.category] || Wrench;
  const plate = problem.vehicle ? maskPlateRu(problem.vehicle.truckNumber) : "—";

  return (
    <article
      className="relative cursor-pointer overflow-hidden rounded-2xl border border-border bg-surface shadow-sm transition hover:shadow-md"
      onClick={onOpen}
    >
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: cat.color }} />
      <div className="grid gap-3 py-3 pl-5 pr-4 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,0.9fr)_auto] md:items-center">
        <div className="flex gap-3">
          <span
            className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
            style={{ background: cat.color }}
          >
            <Icon size={16} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate font-semibold">{problem.title}</h3>
              <span className="rounded-md bg-surface-hover px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                {cat.label}
              </span>
              <span className={cn("rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase", pri.badgeClass)}>
                {pri.label}
              </span>
            </div>
            <div className="truncate text-sm text-muted-foreground">
              {vehicleTitle(problem.vehicle)} · {plate}
            </div>
            {problem.description && <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{problem.description}</p>}
          </div>
        </div>
        <div className="text-xs leading-5 text-muted-foreground">
          <div>
            Обнаружено: <span className="text-foreground">{formatDateTime(problem.discoveredAt)}</span>
          </div>
          <div>
            Водитель:{" "}
            <span className="text-foreground">{problem.driver?.fullName || problem.discoveredByName || "—"}</span>
          </div>
          <div>
            Источник: <span className="text-foreground">{labelFrom(FLEET_PROBLEM_SOURCES, problem.source)}</span>
          </div>
          <div>
            Пробег:{" "}
            <span className="text-foreground">
              {problem.odometerKm != null ? `${Math.round(problem.odometerKm).toLocaleString("ru-RU")} км` : "—"}
            </span>
          </div>
        </div>
        <div className="text-xs leading-5">
          {problem.dueDate && (
            <div className="text-muted-foreground">
              Устранить до: <span className="text-foreground">{formatDate(problem.dueDate)}</span>
            </div>
          )}
          <div className={cn("font-medium", due.overdue ? "text-red-600" : "text-emerald-600")}>{due.text}</div>
          <div className="text-muted-foreground">
            Ответственный: <span className="text-foreground">{problem.responsibleName || "не назначен"}</span>
          </div>
          {problem.operationBan && (
            <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-red-600">
              <ShieldAlert size={12} /> Запрет эксплуатации
            </div>
          )}
        </div>
        <div className="flex items-center justify-end">
          {problem.status === "in_progress" ? (
            <button type="button" onClick={onOpen} className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
              {getFleetProblemStatusLabel(problem.status)}
            </button>
          ) : (
            <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); onOpen(); }}>
              Открыть
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
