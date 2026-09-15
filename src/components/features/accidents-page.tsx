"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  CircleParking,
  Clock,
  CloudRain,
  Flame,
  Lock,
  MoreHorizontal,
  Package,
  Plus,
  RotateCcw,
  Search,
  Shield,
  ShieldX,
  Wrench,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Select } from "@/components/ui";
import { FleetPeriodChips } from "@/components/features/fleet-period-chips";
import { type FleetSummaryPeriodKey } from "@/lib/fleet-summary-period";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn, formatCurrency, formatDateTime } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import {
  ACCIDENT_EVENT_TYPES,
  ACCIDENT_KPI,
  ACCIDENT_STATUSES,
  ACCIDENT_TABS,
  VEHICLE_STATES,
  coveragePercent,
  getAccidentEventColor,
  getAccidentEventLabel,
  getAccidentStatusBadge,
  getAccidentStatusLabel,
  getVehicleStateBadge,
  getVehicleStateLabel,
} from "@/lib/accident-options";
import { AccidentWizard, type AccidentCtx } from "@/components/features/accident-wizard";
import { AccidentDetailModal, type AccidentItem } from "@/components/features/accident-detail-modal";

function plate(v?: string | null) {
  return v ? maskPlateRu(v) : "—";
}

function compactMoney(n: number) {
  if (!n) return "0 ₽";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(".", ",")} млн ₽`;
  if (n >= 1000) return `${Math.round(n / 1000).toLocaleString("ru-RU")} тыс. ₽`;
  return formatCurrency(n);
}

function EventIcon({ type }: { type: string }) {
  const cls = "h-3.5 w-3.5 shrink-0";
  if (type === "fire") return <Flame className={cls} />;
  if (type === "theft") return <Lock className={cls} />;
  if (type === "natural") return <CloudRain className={cls} />;
  if (type === "loading_damage") return <Package className={cls} />;
  if (type === "parking_damage") return <CircleParking className={cls} />;
  if (type === "vandalism") return <AlertTriangle className={cls} />;
  if (type === "other") return <MoreHorizontal className={cls} />;
  return <Car className={cls} />;
}

const KPI_ICONS = {
  new: Plus,
  reviewing: Clock,
  sent_to_insurer: Shield,
  repair: Wrench,
  closed: CheckCircle2,
  denied: ShieldX,
};

const KPI_TONE: Record<string, string> = {
  red: "text-red-700 bg-red-50",
  orange: "text-orange-700 bg-orange-50",
  blue: "text-sky-700 bg-sky-50",
  purple: "text-violet-700 bg-violet-50",
  green: "text-emerald-700 bg-emerald-50",
};

type FinanceState = {
  damage: number | null;
  paid: number | null;
  damageKnown?: boolean;
  paidKnown?: boolean;
  empty?: boolean;
};

function SkeletonLine({ className }: { className?: string }) {
  return <span className={cn("inline-block h-5 animate-pulse rounded bg-muted", className)} />;
}

export function AccidentsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [items, setItems] = useState<AccidentItem[] | null>(null);
  const [kpi, setKpi] = useState({ new: 0, reviewing: 0, sent_to_insurer: 0, repair: 0, closed: 0, denied: 0 });
  const [tabs, setTabs] = useState({ all: 0, open: 0, action: 0, in_repair: 0, closed: 0 });
  const [finance, setFinance] = useState<FinanceState | null>(null);
  const [ctx, setCtx] = useState<AccidentCtx | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [kpiError, setKpiError] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [wizard, setWizard] = useState(false);
  const [modalOpen, setModalOpen] = useState(Boolean(searchParams.get("id")));
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get("id"));
  const [fetched, setFetched] = useState<AccidentItem | null>(null);
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState(searchParams.get("tab") || "all");
  const [kpiFilter, setKpiFilter] = useState(searchParams.get("kpi") || "");
  const [eventType, setEventType] = useState("");
  const [vehicleId, setVehicleId] = useState(searchParams.get("vehicleId") || "");
  const [driverId, setDriverId] = useState(searchParams.get("driverId") || "");
  const [insurer, setInsurer] = useState("");
  const [status, setStatus] = useState("");
  const [vehicleState, setVehicleState] = useState("");
  const [missingDocs, setMissingDocs] = useState("");
  const [overdue, setOverdue] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [period, setPeriod] = useState<FleetSummaryPeriodKey>("custom");
  const [page, setPage] = useState(0);
  const pageSize = 12;
  const openSingleRef = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setSearch(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  const persistUrl = useCallback(
    (id?: string | null, extra?: Record<string, string>) => {
      const p = new URLSearchParams(searchParams.toString());
      const nextId = id === undefined ? selectedId : id;
      if (nextId) p.set("id", nextId);
      else p.delete("id");
      if (kpiFilter) p.set("kpi", kpiFilter);
      else p.delete("kpi");
      if (tab && tab !== "all") p.set("tab", tab);
      else p.delete("tab");
      if (extra) {
        for (const [k, v] of Object.entries(extra)) {
          if (v) p.set(k, v);
          else p.delete(k);
        }
      }
      router.replace(`?${p.toString()}`, { scroll: false });
    },
    [kpiFilter, router, searchParams, selectedId, tab]
  );

  const loadCtx = useCallback(async () => {
    const res = await fetch("/api/accidents/context");
    const json = await res.json();
    if (res.ok) setCtx(json);
  }, []);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (tab && tab !== "all") params.set("tab", tab);
    if (kpiFilter) params.set("kpi", kpiFilter);
    if (eventType) params.set("eventType", eventType);
    if (vehicleId) params.set("vehicleId", vehicleId);
    if (driverId) params.set("driverId", driverId);
    if (insurer.trim()) params.set("insurer", insurer.trim());
    if (status) params.set("status", status);
    if (vehicleState) params.set("vehicleState", vehicleState);
    if (missingDocs) params.set("missingDocs", "1");
    if (overdue) params.set("overdue", "1");
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    const res = await fetch(`/api/accidents?${params}`);
    const json = await res.json();
    if (!res.ok) {
      setLoadError(json.error || "Не удалось загрузить происшествия");
      setKpiError(true);
      setItems([]);
      setLoadedOnce(true);
      return;
    }
    setLoadError(null);
    setKpiError(false);
    const next = (json.accidents || []) as AccidentItem[];
    setItems(next);
    if (json.kpi) setKpi(json.kpi);
    if (json.tabs) setTabs(json.tabs);
    setFinance(json.finance ?? null);
    setLoadedOnce(true);
    if (openSingleRef.current) {
      openSingleRef.current = false;
      if (next.length === 1) {
        setSelectedId(next[0].id);
        setModalOpen(true);
        const p = new URLSearchParams(searchParams.toString());
        p.set("id", next[0].id);
        router.replace(`?${p.toString()}`, { scroll: false });
      }
    }
  }, [search, tab, kpiFilter, eventType, vehicleId, driverId, insurer, status, vehicleState, missingDocs, overdue, from, to, router, searchParams]);

  useEffect(() => {
    loadCtx();
  }, [loadCtx]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const id = searchParams.get("id");
    if (id) {
      setSelectedId(id);
      setModalOpen(true);
    }
    if (searchParams.get("create") === "1") setWizard(true);
  }, [searchParams]);

  const selected = useMemo(
    () => items?.find((a) => a.id === selectedId) || (fetched?.id === selectedId ? fetched : null),
    [fetched, items, selectedId]
  );

  useEffect(() => {
    if (!selectedId || selected) return;
    let cancelled = false;
    fetch(`/api/accidents/${selectedId}`)
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled && json.accident) setFetched(json.accident);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [selected, selectedId]);

  const paged = (items || []).slice(0, (page + 1) * pageSize);
  const hasMore = (items || []).length > paged.length;
  const hasAny = (tabs.all || 0) > 0 || (items || []).length > 0;
  const filtersOn = Boolean(search || kpiFilter || eventType || vehicleId || driverId || insurer || status || vehicleState || missingDocs || overdue || from || to || (tab && tab !== "all"));

  function resetFilters() {
    setQ("");
    setSearch("");
    setTab("all");
    setKpiFilter("");
    setEventType("");
    setVehicleId("");
    setDriverId("");
    setInsurer("");
    setStatus("");
    setVehicleState("");
    setMissingDocs("");
    setOverdue("");
    setFrom("");
    setTo("");
    setPage(0);
  }

  function openCase(id: string) {
    setSelectedId(id);
    setModalOpen(true);
    persistUrl(id);
  }

  function closeCase() {
    setModalOpen(false);
    persistUrl(null);
  }

  const coverage = coveragePercent(finance?.paid, finance?.damage);
  const loadingKpi = !loadedOnce && items === null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">ДТП и страховые случаи</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Полный цикл происшествий, страховых случаев, ремонта и выплат</p>
        </div>
        <Button onClick={() => setWizard(true)}>
          <Plus size={16} /> Сообщить о происшествии
        </Button>
      </div>

      {loadError && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm">{loadError}</div>}

      <div
        className={cn(
          "grid grid-cols-2 gap-2 sm:grid-cols-3",
          "xl:grid-cols-[repeat(6,minmax(0,1fr))_minmax(13rem,1.15fr)_auto]"
        )}
      >
        {ACCIDENT_KPI.map((k) => {
          const Icon = KPI_ICONS[k.value as keyof typeof KPI_ICONS];
          const active = kpiFilter === k.value;
          const value = kpi[k.value as keyof typeof kpi];
          return (
            <button
              key={k.value}
              type="button"
              onClick={() => {
                const next = active ? "" : k.value;
                setKpiFilter(next);
                setTab("all");
                setPage(0);
                openSingleRef.current = Boolean(next);
              }}
              className={cn(
                "flex items-center gap-2 rounded-2xl border bg-surface px-3 py-2.5 text-left shadow-sm",
                active ? "border-brand bg-brand/[0.06] ring-2 ring-brand/20" : "border-border hover:border-brand/30"
              )}
            >
              <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", KPI_TONE[k.tone])}>
                <Icon size={18} />
              </span>
              <span className="min-w-0">
                <span className="block text-[11px] leading-tight text-muted-foreground">{k.label}</span>
                {loadingKpi ? (
                  <SkeletonLine className="mt-1 w-8" />
                ) : kpiError ? (
                  <HoverTooltip text="Не удалось получить данные">
                    <span className="text-lg font-bold leading-tight text-muted-foreground">—</span>
                  </HoverTooltip>
                ) : (
                  <span className="text-lg font-bold tabular-nums leading-tight">{value}</span>
                )}
              </span>
            </button>
          );
        })}
        <div className="col-span-2 flex flex-col justify-center rounded-2xl border border-border bg-surface px-4 py-2.5 shadow-sm sm:col-span-1 xl:col-span-1">
          <div className="text-[11px] font-semibold">Финансовая сводка</div>
          <div className="text-[10px] text-muted-foreground">{from || to || filtersOn ? "по текущей выборке" : "за выбранный период"}</div>
          {loadingKpi ? (
            <div className="mt-2 space-y-1.5">
              <SkeletonLine className="h-4 w-28" />
              <SkeletonLine className="h-4 w-24" />
              <SkeletonLine className="h-1.5 w-full" />
            </div>
          ) : kpiError || !finance ? (
            <HoverTooltip text="Не удалось получить данные">
              <div className="mt-1 text-sm text-muted-foreground">Нет данных</div>
            </HoverTooltip>
          ) : (
            <>
              <div className="mt-1 text-xs">
                Ориентировочный ущерб{" "}
                <span className="font-semibold">
                  {finance.damage == null ? "Нет данных" : compactMoney(finance.damage)}
                </span>
              </div>
              <div className="text-xs text-emerald-700">
                Получено страховое возмещение{" "}
                <span className="font-semibold">
                  {finance.paid == null ? "Нет данных" : compactMoney(finance.paid)}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-brand"
                    style={{ width: `${coverage.value == null ? 0 : Math.min(100, coverage.value)}%` }}
                  />
                </div>
                <span className="text-[11px] font-semibold tabular-nums">{coverage.label}</span>
              </div>
            </>
          )}
        </div>
      </div>

      {kpiFilter && (
        <div className="flex justify-end">
          <Button type="button" size="sm" variant="secondary" onClick={() => setKpiFilter("")}>
            Сбросить KPI-фильтр
          </Button>
        </div>
      )}

      <Card>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_8.75rem_8.75rem_minmax(8.5rem,0.85fr)_minmax(7.5rem,0.75fr)_minmax(7.5rem,0.75fr)_minmax(9.5rem,0.9fr)]">
          <div className="relative min-w-0">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              placeholder="Поиск по № случая, ТС, водителю, месту, делу, рейсу..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface py-2.5 pl-9 pr-4 text-sm"
            />
          </div>
          <FleetPeriodChips
            size="sm"
            period={period}
            from={from}
            to={to}
            onChange={(next) => {
              setPeriod(next.period);
              setFrom(next.from);
              setTo(next.to);
              setPage(0);
            }}
          />
          <Select
            options={[{ value: "", label: "Тип события" }, ...ACCIDENT_EVENT_TYPES.map((t) => ({ value: t.value, label: t.label }))]}
            value={eventType}
            onChange={(e) => setEventType(e.target.value)}
          />
          <SearchableSelect
            className="min-w-0"
            value={vehicleId}
            onChange={setVehicleId}
            options={(ctx?.vehicles || []).map((v) => ({
              value: v.id,
              label: v.displayName ? `${v.displayName} (${plate(v.truckNumber)})` : plate(v.truckNumber),
            }))}
            placeholder="ТС"
          />
          <SearchableSelect
            className="min-w-0"
            value={driverId}
            onChange={setDriverId}
            options={(ctx?.drivers || []).map((d) => ({ value: d.id, label: d.fullName }))}
            placeholder="Водитель"
          />
          <input
            value={insurer}
            onChange={(e) => setInsurer(e.target.value)}
            placeholder="Страховая компания"
            className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm"
          />
        </div>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(9rem,1fr)_minmax(11rem,1.1fr)_minmax(11rem,1.1fr)_minmax(11rem,1.1fr)_auto]">
          <Select
            options={[{ value: "", label: "Статус случая" }, ...ACCIDENT_STATUSES.map((s) => ({ value: s.value, label: s.label }))]}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          />
          <Select
            options={[{ value: "", label: "Состояние ТС" }, ...VEHICLE_STATES.map((s) => ({ value: s.value, label: s.label }))]}
            value={vehicleState}
            onChange={(e) => setVehicleState(e.target.value)}
          />
          <Select
            options={[
              { value: "", label: "Недостающие документы" },
              { value: "1", label: "Есть пробелы в комплекте" },
            ]}
            value={missingDocs}
            onChange={(e) => setMissingDocs(e.target.value)}
          />
          <Select
            options={[
              { value: "", label: "Просроченные действия" },
              { value: "1", label: "Только просроченные" },
            ]}
            value={overdue}
            onChange={(e) => setOverdue(e.target.value)}
          />
          <Button type="button" variant="secondary" onClick={resetFilters}>
            <RotateCcw size={14} /> Сбросить фильтры
          </Button>
        </div>
      </Card>

      <Card noPadding className="overflow-hidden">
        <div className="flex gap-1 overflow-x-auto border-b border-border px-2">
          {ACCIDENT_TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => {
                setTab(t.value);
                setKpiFilter("");
                setPage(0);
              }}
              className={cn(
                "relative shrink-0 whitespace-nowrap px-3 py-2.5 text-sm font-medium",
                tab === t.value ? "text-brand" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label} ({tabs[t.value as keyof typeof tabs] ?? 0})
              {tab === t.value && <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-brand" />}
            </button>
          ))}
        </div>
        {items === null ? (
          <div className="space-y-2 p-4">
            <SkeletonLine className="h-10 w-full" />
            <SkeletonLine className="h-10 w-full" />
            <SkeletonLine className="h-10 w-full" />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            {!hasAny ? (
              <EmptyState
                title="Происшествий нет"
                description="Если произошло ДТП, повреждение или страховой случай — сообщите о нём, чтобы сохранить материалы и начать урегулирование."
                icon={<AlertTriangle className="h-10 w-10 text-brand/50" />}
                action={
                  <Button onClick={() => setWizard(true)}>
                    <Plus size={16} /> Сообщить о происшествии
                  </Button>
                }
              />
            ) : filtersOn ? (
              <EmptyState
                title="По выбранным фильтрам ничего не найдено"
                description="Снимите KPI или фильтры, чтобы снова увидеть список случаев."
                action={
                  <Button variant="secondary" onClick={resetFilters}>
                    Сбросить фильтры
                  </Button>
                }
              />
            ) : (
              <EmptyState title="В этой вкладке пока нет случаев" description="Переключите вкладку или сообщите о новом происшествии." />
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="px-3 py-2">№ случая</th>
                    <th className="px-3 py-2">Дата события</th>
                    <th className="px-3 py-2">Тип</th>
                    <th className="px-3 py-2">ТС</th>
                    <th className="px-3 py-2">Водитель</th>
                    <th className="px-3 py-2">Место</th>
                    <th className="px-3 py-2">Статус</th>
                    <th className="px-3 py-2">№ страхового дела</th>
                    <th className="px-3 py-2">Ответственный</th>
                    <th className="px-3 py-2">Состояние ТС</th>
                    <th className="px-3 py-2">Действия</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((a, idx) => (
                    <tr
                      key={a.id}
                      onClick={() => openCase(a.id)}
                      className={cn("cursor-pointer border-b border-border/50 hover:bg-surface-hover/60", idx % 2 === 1 && "bg-surface-hover/25")}
                    >
                      <td className="px-3 py-2.5 font-semibold">{a.caseNumber}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs">{formatDateTime(a.occurredAt)}</td>
                      <td className="px-3 py-2.5">
                        <span className={cn("inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium", getAccidentEventColor(a.eventType))}>
                          <EventIcon type={a.eventType} />
                          {getAccidentEventLabel(a.eventType)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        {a.vehicle ? (a.vehicle.displayName ? `${a.vehicle.displayName} (${plate(a.vehicle.truckNumber)})` : plate(a.vehicle.truckNumber)) : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-xs">{a.driver?.fullName || "—"}</td>
                      <td className="max-w-[150px] truncate px-3 py-2.5 text-xs" title={a.address || ""}>
                        {a.address || "—"}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge status={getAccidentStatusBadge(a.status)} label={getAccidentStatusLabel(a.status)} />
                      </td>
                      <td className="px-3 py-2.5 text-xs">{a.insuranceCaseNumber || "—"}</td>
                      <td className="px-3 py-2.5 text-xs">{a.responsibleName || "—"}</td>
                      <td className="px-3 py-2.5">
                        <Badge status={getVehicleStateBadge(a.vehicleState)} label={getVehicleStateLabel(a.vehicleState)} />
                      </td>
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          className="text-sm font-medium text-brand hover:underline"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCase(a.id);
                          }}
                        >
                          Открыть
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {hasMore && (
              <div className="flex justify-center border-t border-border p-3">
                <Button variant="secondary" onClick={() => setPage((p) => p + 1)}>
                  Показать ещё {Math.min(pageSize, (items?.length || 0) - paged.length)} случаев
                </Button>
              </div>
            )}
          </>
        )}
      </Card>

      <AccidentDetailModal
        open={modalOpen && Boolean(selected)}
        accident={selected}
        ctx={ctx}
        onClose={closeCase}
        onChange={load}
      />

      <AccidentWizard
        open={wizard}
        onClose={() => setWizard(false)}
        ctx={ctx}
        onCreated={(id) => {
          openCase(id);
          load();
        }}
      />
    </div>
  );
}
