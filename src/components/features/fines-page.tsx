"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Filter,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Wallet,
  X,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, Select } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { DialogModal } from "@/components/ui/dialog-modal";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { FleetPeriodChips } from "@/components/features/fleet-period-chips";
import { VisualKpiCard } from "@/components/ui/visual-kpi";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import {
  FINE_APPEAL_STATUS_OPTIONS,
  FINE_ATTENTION_OPTIONS,
  FINE_LIFECYCLE_OPTIONS,
  FINE_PAYMENT_STATUS_OPTIONS,
  FINE_PERIOD_PRESETS,
  FINE_SEARCH_PLACEHOLDER,
  FINE_STATUS_OPTIONS,
  FINE_SYNC_STATUS_LABELS,
  FINE_TABS,
  formatAttentionStructure,
  formatFineUpdatedAt,
  getAppealStatusLabel,
  getFineStatusBadge,
  getFineStatusLabel,
  getLifecycleLabel,
  getPaymentStatusLabel,
  getPeriodRange,
  isFineOverdue,
  type FineAppealStatus,
  type FineKpiBundle,
  type FineKpiKey,
  type FineLifecycleStatus,
  type FinePaymentStatus,
  type FinePeriodPreset,
  type FineTab,
} from "@/lib/fine-options";

type FineRelationVehicle = { id: string; truckNumber: string; displayName: string | null } | null;
type FineRelationDriver = { id: string; fullName: string } | null;

type Fine = {
  id: string;
  internalNo?: string;
  fineNumber: string;
  article: string | null;
  violationDate: string | null;
  location: string | null;
  amount: number;
  discountAmount: number | null;
  dueDate: string | null;
  status: string;
  paidAt: string | null;
  source: string | null;
  createdAt: string;
  vehicleId: string | null;
  driverId: string | null;
  vehicle: FineRelationVehicle;
  driver: FineRelationDriver;
  lifecycleStatus?: FineLifecycleStatus;
  paymentStatus?: FinePaymentStatus;
  appealStatus?: FineAppealStatus;
  syncStatus?: "actual" | "pending" | "error" | "manual";
};

type FleetVehicleOption = { id: string; truckNumber: string; displayName: string | null };
type FleetDriverOption = { id: string; fullName: string };
type SyncLogItem = { id: string; at: string; source: string; fineNumber: string; status: string };

const emptyForm = {
  fineNumber: "",
  article: "",
  amount: "",
  discountAmount: "",
  violationDate: "",
  dueDate: "",
  location: "",
  status: "unpaid",
  vehicleId: "",
  driverId: "",
  source: "",
};

export function FinesPage() {
  const [fines, setFines] = useState<Fine[] | null>(null);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [kpis, setKpis] = useState<FineKpiBundle | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [integrationState, setIntegrationState] = useState<{ label: string; detail: string } | null>(null);
  const [syncLog, setSyncLog] = useState<SyncLogItem[]>([]);
  const [articles, setArticles] = useState<string[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState<FinePeriodPreset | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tab, setTab] = useState<FineTab>("all");
  const [kpiFilter, setKpiFilter] = useState<FineKpiKey | "">("");
  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [article, setArticle] = useState("");
  const [lifecycle, setLifecycle] = useState("");
  const [source, setSource] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [appealStatus, setAppealStatus] = useState("");
  const [attention, setAttention] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);

  const [vehicles, setVehicles] = useState<FleetVehicleOption[]>([]);
  const [drivers, setDrivers] = useState<FleetDriverOption[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (tab && tab !== "all") params.set("tab", tab);
    if (kpiFilter && kpiFilter !== "all" && kpiFilter !== "total_sum") params.set("kpi", kpiFilter);
    if (vehicleId) params.set("vehicleId", vehicleId);
    if (driverId) params.set("driverId", driverId);
    if (article) params.set("article", article);
    if (lifecycle) params.set("lifecycle", lifecycle);
    if (source) params.set("source", source);
    if (paymentStatus) params.set("paymentStatus", paymentStatus);
    if (appealStatus) params.set("appealStatus", appealStatus);
    if (attention) params.set("attention", attention);
    return params.toString();
  }, [search, from, to, tab, kpiFilter, vehicleId, driverId, article, lifecycle, source, paymentStatus, appealStatus, attention]);

  const loadFines = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/fines?${queryString}`);
      const json = await res.json();
      if (!res.ok) {
        setLoadError(json.error || "Не удалось загрузить штрафы");
        setFines([]);
        setKpis(null);
        return;
      }
      setLoadError(null);
      setFines(Array.isArray(json.fines) ? json.fines : []);
      setTotalCount(typeof json.totalCount === "number" ? json.totalCount : 0);
      setKpis(json.kpis || null);
      setLastUpdated(json.lastUpdated || null);
      setIntegrationState(json.integrationState || null);
      setSyncLog(Array.isArray(json.syncLog) ? json.syncLog : []);
      setArticles(Array.isArray(json.articles) ? json.articles : []);
      setSources(Array.isArray(json.sources) ? json.sources : []);
    } catch {
      setLoadError("Ошибка сети при загрузке штрафов");
      setFines([]);
      setKpis(null);
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const id = p.get("driverId");
    const f = p.get("from");
    const t = p.get("to");
    if (id) setDriverId(id);
    if (f) setFrom(f);
    if (t) setTo(t);
    if (f || t) setPeriod("custom");
  }, []);

  useEffect(() => {
    const t = setTimeout(loadFines, 80);
    return () => clearTimeout(t);
  }, [loadFines]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/fleet");
        const json = await res.json();
        if (res.ok) {
          if (Array.isArray(json.vehicles)) {
            setVehicles(
              json.vehicles
                .filter((v: { vehicleKind?: string }) => v.vehicleKind !== "trailer")
                .map((v: FleetVehicleOption) => ({ id: v.id, truckNumber: v.truckNumber, displayName: v.displayName }))
            );
          }
          if (Array.isArray(json.drivers)) {
            setDrivers(json.drivers.map((d: FleetDriverOption) => ({ id: d.id, fullName: d.fullName })));
          }
        }
      } catch {
        /* fleet options are optional */
      }
    })();
  }, []);

  function applyPreset(preset: FinePeriodPreset) {
    if (preset === "custom") {
      setPeriod("custom");
      return;
    }
    if (period === preset) {
      setPeriod("");
      setFrom("");
      setTo("");
      return;
    }
    const range = getPeriodRange(preset);
    setPeriod(preset);
    setFrom(range.from);
    setTo(range.to);
  }

  function resetFilters() {
    setSearchInput("");
    setSearch("");
    setPeriod("");
    setFrom("");
    setTo("");
    setTab("all");
    setKpiFilter("");
    setVehicleId("");
    setDriverId("");
    setArticle("");
    setLifecycle("");
    setSource("");
    setPaymentStatus("");
    setAppealStatus("");
    setAttention("");
  }

  const hasFilters = Boolean(
    search.trim() ||
      from ||
      to ||
      (tab && tab !== "all") ||
      (kpiFilter && kpiFilter !== "all") ||
      vehicleId ||
      driverId ||
      article ||
      lifecycle ||
      source ||
      paymentStatus ||
      appealStatus ||
      attention
  );

  const chips = useMemo(() => {
    const list: { key: string; label: string; clear: () => void }[] = [];
    if (search.trim()) list.push({ key: "q", label: `Поиск: ${search.trim()}`, clear: () => { setSearchInput(""); setSearch(""); } });
    if (period || from || to) {
      const periodLabel = FINE_PERIOD_PRESETS.find((p) => p.value === period)?.label || "Период";
      list.push({
        key: "period",
        label: `Период: ${periodLabel}${from || to ? ` ${from || "…"} — ${to || "…"}` : ""}`,
        clear: () => { setPeriod(""); setFrom(""); setTo(""); },
      });
    }
    if (tab && tab !== "all") {
      list.push({ key: "tab", label: FINE_TABS.find((t) => t.value === tab)?.label || tab, clear: () => selectTab("all") });
    }
    if (kpiFilter && kpiFilter !== "all") {
      const labels: Record<string, string> = {
        payable: "KPI: К оплате",
        paid: "KPI: Оплаченные",
        overdue: "KPI: Просрочено",
        attention: "KPI: Требуют внимания",
        total_sum: "KPI: Общая сумма",
      };
      list.push({ key: "kpi", label: labels[kpiFilter] || kpiFilter, clear: () => selectTab("all") });
    }
    if (vehicleId) {
      const v = vehicles.find((x) => x.id === vehicleId);
      list.push({
        key: "vehicle",
        label: `ТС: ${v ? (v.displayName ? `${v.displayName} (${maskPlateRu(v.truckNumber)})` : maskPlateRu(v.truckNumber)) : vehicleId}`,
        clear: () => setVehicleId(""),
      });
    }
    if (driverId) {
      const d = drivers.find((x) => x.id === driverId);
      list.push({ key: "driver", label: `Водитель: ${d?.fullName || driverId}`, clear: () => setDriverId("") });
    }
    if (article) list.push({ key: "article", label: `Тип: ${article}`, clear: () => setArticle("") });
    if (lifecycle) {
      list.push({
        key: "lifecycle",
        label: `Статус штрафа: ${FINE_LIFECYCLE_OPTIONS.find((o) => o.value === lifecycle)?.label || lifecycle}`,
        clear: () => setLifecycle(""),
      });
    }
    if (source) list.push({ key: "source", label: `Источник: ${source}`, clear: () => setSource("") });
    if (paymentStatus) {
      list.push({
        key: "pay",
        label: `Оплата: ${FINE_PAYMENT_STATUS_OPTIONS.find((o) => o.value === paymentStatus)?.label || paymentStatus}`,
        clear: () => setPaymentStatus(""),
      });
    }
    if (appealStatus) {
      list.push({
        key: "appeal",
        label: `Обжалование: ${FINE_APPEAL_STATUS_OPTIONS.find((o) => o.value === appealStatus)?.label || appealStatus}`,
        clear: () => setAppealStatus(""),
      });
    }
    if (attention) {
      list.push({
        key: "att",
        label: FINE_ATTENTION_OPTIONS.find((o) => o.value === attention)?.label || attention,
        clear: () => setAttention(""),
      });
    }
    return list;
  }, [search, period, from, to, tab, kpiFilter, vehicleId, driverId, article, lifecycle, source, paymentStatus, appealStatus, attention, vehicles, drivers]);

  function violatorLabel(fine: Fine): string {
    if (fine.vehicle) {
      const plate = maskPlateRu(fine.vehicle.truckNumber);
      return fine.vehicle.displayName ? `${fine.vehicle.displayName} (${plate})` : plate;
    }
    if (fine.driver) return fine.driver.fullName;
    return "—";
  }

  async function patchStatus(fine: Fine, status: string) {
    const res = await fetch(`/api/fines/${fine.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) loadFines();
    else alert((await res.json()).error || "Не удалось обновить штраф");
  }

  async function submitFine() {
    setFormError(null);
    if (!form.fineNumber.trim()) {
      setFormError("Укажите номер постановления");
      return;
    }
    if (!form.amount || Number(form.amount) <= 0) {
      setFormError("Укажите сумму штрафа");
      return;
    }
    setSaving(true);
    const res = await fetch("/api/fines", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fineNumber: form.fineNumber,
        article: form.article,
        amount: form.amount,
        discountAmount: form.discountAmount || null,
        violationDate: form.violationDate || null,
        dueDate: form.dueDate || null,
        location: form.location,
        status: form.status,
        vehicleId: form.vehicleId || null,
        driverId: form.driverId || null,
        source: form.source || null,
      }),
    });
    setSaving(false);
    if (!res.ok) {
      setFormError((await res.json()).error || "Не удалось сохранить штраф");
      return;
    }
    setModalOpen(false);
    setForm(emptyForm);
    loadFines();
  }

  async function downloadExport(format: "xlsx" | "pdf") {
    if (!fines?.length) {
      alert("Нет данных для выгрузки");
      return;
    }
    const params = new URLSearchParams(queryString);
    params.set("format", format);
    const res = await fetch(`/api/fines/export?${params.toString()}`);
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      alert((json as { error?: string }).error || "Не удалось скачать файл");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fines-${new Date().toISOString().slice(0, 10)}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function selectTab(next: FineTab) {
    setTab(next);
    const kpiByTab: Partial<Record<FineTab, FineKpiKey>> = {
      payable: "payable",
      paid: "paid",
      overdue: "overdue",
      attention: "attention",
    };
    setKpiFilter(kpiByTab[next] || "");
  }

  function toggleKpi(key: FineKpiKey) {
    if (key === "all") {
      setKpiFilter("");
      setTab("all");
      return;
    }
    if (key === "total_sum") {
      setKpiFilter((current) => (current === "total_sum" ? "" : "total_sum"));
      setTab("all");
      return;
    }
    setKpiFilter((current) => {
      const next = current === key ? "" : key;
      const tabByKpi: Partial<Record<FineKpiKey, FineTab>> = {
        payable: "payable",
        paid: "paid",
        overdue: "overdue",
        attention: "attention",
      };
      setTab(next && tabByKpi[next] ? tabByKpi[next]! : "all");
      return next;
    });
  }

  const kpiReady = Boolean(kpis && !loadError);
  const noFinesAtAll = totalCount === 0 && !loadError;
  const filterEmpty = Boolean(fines && fines.length === 0 && hasFilters && !loadError && totalCount !== 0);
  const attentionText = kpis ? formatAttentionStructure(kpis.attentionReasons) : "";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Штрафы</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Реестр штрафов ГИБДД, МАДИ, АМПП и Ространснадзора
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            Данные обновлены: {lastUpdated ? formatFineUpdatedAt(lastUpdated) : loading ? "…" : "Нет данных"}
            {integrationState ? ` · ${integrationState.label}${integrationState.detail ? ` — ${integrationState.detail}` : ""}` : ""}
            {" · "}
            <button type="button" className="text-brand underline-offset-2 hover:underline" onClick={() => setSyncOpen(true)}>
              Журнал синхронизации
            </button>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => void loadFines()}>
            <RefreshCw size={16} /> Обновить
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void downloadExport("xlsx")}>
            <FileSpreadsheet size={16} /> Excel
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void downloadExport("pdf")}>
            <Download size={16} /> PDF
          </Button>
          <Button variant="outline" size="sm" onClick={() => { setForm(emptyForm); setFormError(null); setModalOpen(true); }}>
            <Plus size={16} /> Добавить штраф
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <VisualKpiCard
          label="Всего"
          value={kpiReady && kpis ? String(kpis.totalCount) : loadError ? "—" : "…"}
          icon={<FileSpreadsheet size={18} />}
          tone="brand"
          active={!kpiFilter || kpiFilter === "all"}
          onClick={() => selectTab("all")}
        />
        <VisualKpiCard
          label="Общая сумма"
          value={kpiReady && kpis ? formatCurrency(kpis.totalAmount) : loadError ? "Нет данных" : "…"}
          icon={<Wallet size={18} />}
          tone="brand"
          active={kpiFilter === "total_sum"}
          onClick={() => toggleKpi("total_sum")}
        />
        <VisualKpiCard
          label="К оплате"
          value={kpiReady && kpis ? String(kpis.payableCount) : loadError ? "—" : "…"}
          hint={kpiReady && kpis ? formatCurrency(kpis.payableAmount) : undefined}
          icon={<Clock size={18} />}
          tone="orange"
          active={kpiFilter === "payable"}
          onClick={() => toggleKpi("payable")}
        />
        <VisualKpiCard
          label="Оплаченные"
          value={kpiReady && kpis ? String(kpis.paidCount) : loadError ? "—" : "…"}
          hint={kpiReady && kpis ? formatCurrency(kpis.paidAmount) : undefined}
          icon={<CheckCircle2 size={18} />}
          tone="green"
          active={kpiFilter === "paid"}
          onClick={() => toggleKpi("paid")}
        />
        <VisualKpiCard
          label="Требуют внимания"
          value={kpiReady && kpis ? String(kpis.attentionCount) : loadError ? "—" : "…"}
          hint={kpiReady && attentionText ? attentionText : kpiReady ? "Нет проблем" : undefined}
          icon={<AlertTriangle size={18} />}
          tone="orange"
          active={kpiFilter === "attention"}
          onClick={() => toggleKpi("attention")}
        />
        <VisualKpiCard
          label="Просрочено"
          value={kpiReady && kpis ? String(kpis.overdueCount) : loadError ? "—" : "…"}
          hint={kpiReady && kpis ? formatCurrency(kpis.overdueAmount) : undefined}
          icon={<Banknote size={18} />}
          tone="red"
          active={kpiFilter === "overdue"}
          onClick={() => toggleKpi("overdue")}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {FINE_TABS.map((t) => (
          <Button
            key={t.value}
            type="button"
            size="sm"
            variant={tab === t.value ? "primary" : "secondary"}
            onClick={() => selectTab(t.value)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      <Card>
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="relative min-w-[260px] flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                placeholder={FINE_SEARCH_PLACEHOLDER}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface py-2.5 pl-9 pr-4 text-sm shadow-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
              />
            </div>
            <SearchableSelect
              className="min-w-[180px]"
              placeholder="ТС"
              value={vehicleId}
              onChange={setVehicleId}
              options={vehicles.map((v) => ({
                value: v.id,
                label: v.displayName ? `${v.displayName} (${maskPlateRu(v.truckNumber)})` : maskPlateRu(v.truckNumber),
              }))}
            />
            <SearchableSelect
              className="min-w-[180px]"
              placeholder="Водитель"
              value={driverId}
              onChange={setDriverId}
              options={drivers.map((d) => ({ value: d.id, label: d.fullName }))}
            />
            <Select
              options={[{ value: "", label: "Тип нарушения" }, ...articles.map((a) => ({ value: a, label: a }))]}
              value={article}
              onChange={(e) => setArticle(e.target.value)}
              className="min-w-[160px]"
            />
            <Select
              options={[{ value: "", label: "Статус штрафа" }, ...FINE_LIFECYCLE_OPTIONS]}
              value={lifecycle}
              onChange={(e) => setLifecycle(e.target.value)}
              className="min-w-[170px]"
            />
            <Button type="button" variant={moreOpen ? "accent" : "secondary"} size="sm" onClick={() => setMoreOpen((v) => !v)}>
              <Filter size={16} /> Ещё фильтры
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
              <RotateCcw size={14} /> Сбросить все фильтры
            </Button>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <FleetPeriodChips
              size="sm"
              period={
                period === "week"
                  ? "7d"
                  : period === "today" || period === "month" || period === "quarter" || period === "year"
                    ? period
                    : "custom"
              }
              from={from}
              to={to}
              onChange={(next) => {
                const mapped: FinePeriodPreset =
                  next.period === "today"
                    ? "today"
                    : next.period === "7d"
                      ? "week"
                      : next.period === "month"
                        ? "month"
                        : next.period === "quarter"
                          ? "quarter"
                          : next.period === "year"
                            ? "year"
                            : "custom";
                setPeriod(mapped);
                setFrom(next.from);
                setTo(next.to);
              }}
            />
            <Button
              type="button"
              variant={attention ? "accent" : "secondary"}
              size="sm"
              onClick={() => setAttention((v) => (v ? "" : "overdue"))}
            >
              <AlertTriangle size={16} /> Требуют внимания
            </Button>
          </div>

          {moreOpen && (
            <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-surface-elevated p-3">
              <Select
                label="Источник / ведомство"
                options={[{ value: "", label: "Все источники" }, ...sources.map((s) => ({ value: s, label: s }))]}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="min-w-[180px]"
              />
              <Select
                label="Статус оплаты"
                options={[{ value: "", label: "Все" }, ...FINE_PAYMENT_STATUS_OPTIONS]}
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value)}
                className="min-w-[180px]"
              />
              <Select
                label="Статус обжалования"
                options={[{ value: "", label: "Все" }, ...FINE_APPEAL_STATUS_OPTIONS]}
                value={appealStatus}
                onChange={(e) => setAppealStatus(e.target.value)}
                className="min-w-[200px]"
              />
              <Select
                label="Требует внимания"
                options={[{ value: "", label: "Все причины" }, ...FINE_ATTENTION_OPTIONS.map((o) => ({ value: o.value, label: o.label }))]}
                value={attention}
                onChange={(e) => setAttention(e.target.value)}
                className="min-w-[200px]"
              />
            </div>
          )}

          {chips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {chips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.clear}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-elevated px-2.5 py-1 text-[11px] text-foreground hover:border-brand/40"
                >
                  {chip.label}
                  <X size={12} />
                </button>
              ))}
            </div>
          )}
        </div>
      </Card>

      {loadError ? (
        <Card>
          <EmptyState
            title="Не удалось загрузить штрафы"
            description="Проверьте синхронизацию с источниками или повторите попытку позже."
            icon={<AlertTriangle className="h-10 w-10 text-red-500/70" />}
            action={
              <Button variant="secondary" onClick={() => void loadFines()}>
                Повторить
              </Button>
            }
          />
        </Card>
      ) : loading && fines === null ? (
        <Card>
          <div className="space-y-2 p-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-md bg-muted" />
            ))}
          </div>
        </Card>
      ) : noFinesAtAll ? (
        <Card>
          <EmptyState
            title="Штрафов пока нет"
            description="Штрафы появятся после синхронизации с источниками или после ручного добавления."
            icon={<FileSpreadsheet className="h-10 w-10 text-brand/50" />}
            action={
              <div className="flex flex-col items-center gap-2">
                <Button variant="secondary" onClick={() => setSyncOpen(true)}>Журнал синхронизации</Button>
                <button type="button" className="text-xs text-muted-foreground underline" onClick={() => { setForm(emptyForm); setModalOpen(true); }}>
                  Добавить штраф вручную
                </button>
              </div>
            }
          />
        </Card>
      ) : filterEmpty ? (
        <Card>
          <EmptyState
            title="По выбранным фильтрам ничего не найдено"
            description="Попробуйте изменить параметры поиска или сбросить фильтры."
            icon={<Filter className="h-10 w-10 text-brand/50" />}
            action={
              <div className="flex flex-col items-center gap-2">
                <Button onClick={resetFilters}>Сбросить фильтры</Button>
                <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setMoreOpen(true)}>
                  Изменить фильтры
                </button>
              </div>
            }
          />
        </Card>
      ) : (
        <Card noPadding>
          {loading && (
            <div className="border-b border-border px-4 py-2 text-xs text-muted-foreground">Обновляем выборку…</div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 font-semibold" colSpan={2}>Номер и статья</th>
                  <th className="px-4 py-2 font-semibold" colSpan={3}>Нарушитель, дата, место</th>
                  <th className="px-4 py-2 font-semibold" colSpan={3}>Сумма и статусы</th>
                </tr>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Постановление</th>
                  <th className="px-4 py-2 font-medium">Статья</th>
                  <th className="px-4 py-2 font-medium">Нарушитель</th>
                  <th className="px-4 py-2 font-medium">Дата</th>
                  <th className="px-4 py-2 font-medium">Место</th>
                  <th className="px-4 py-2 font-medium">Сумма</th>
                  <th className="px-4 py-2 font-medium">Статусы</th>
                  <th className="px-4 py-2 font-medium text-right">Действия</th>
                </tr>
              </thead>
              <tbody>
                {(fines || []).map((f, idx) => {
                  const overdue = isFineOverdue(f);
                  return (
                    <tr
                      key={f.id}
                      className={`border-b border-border/50 align-top ${overdue ? "bg-red-500/10" : idx % 2 === 1 ? "bg-surface-hover/25 hover:bg-surface-hover/50" : "hover:bg-surface-hover/50"}`}
                    >
                      <td className="px-4 py-3 font-medium">
                        <div className="flex items-center gap-1.5">
                          {overdue && <AlertTriangle size={14} className="text-red-500 shrink-0" />}
                          <span>{f.fineNumber}</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground">№ {f.internalNo || f.id.slice(0, 8).toUpperCase()}</div>
                        {f.source && <div className="text-[11px] text-muted-foreground">{f.source}</div>}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{f.article || "—"}</td>
                      <td className="px-4 py-3">
                        {violatorLabel(f)}
                        {!f.driverId && <div className="text-[11px] text-amber-700">Без водителя</div>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{formatDate(f.violationDate)}</td>
                      <td className="px-4 py-3 text-muted-foreground max-w-[220px] truncate" title={f.location || ""}>
                        {f.location || "—"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-medium">{formatCurrency(f.amount)}</div>
                        {f.discountAmount != null && (
                          <div className="text-[11px] text-emerald-600">
                            со скидкой {formatCurrency(f.discountAmount)}
                          </div>
                        )}
                        {f.dueDate && (
                          <div className={`text-[11px] ${overdue ? "text-red-500" : "text-muted-foreground"}`}>
                            до {formatDate(f.dueDate)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1">
                          <Badge status={getFineStatusBadge(f.status)} label={getFineStatusLabel(f.status)} />
                          <div className="text-[11px] text-muted-foreground">
                            {getLifecycleLabel((f.lifecycleStatus || "new") as FineLifecycleStatus)} · {getPaymentStatusLabel((f.paymentStatus || "payable") as FinePaymentStatus)}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {getAppealStatusLabel((f.appealStatus || "none") as FineAppealStatus)}
                            {f.syncStatus ? ` · ${FINE_SYNC_STATUS_LABELS[f.syncStatus]}` : ""}
                          </div>
                          {f.paidAt && (
                            <div className="text-[11px] text-muted-foreground">{formatDate(f.paidAt)}</div>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          {f.status !== "paid" && f.status !== "cancelled" && (
                            <button
                              type="button"
                              className="rounded-lg px-2 py-1 text-xs text-emerald-600 hover:bg-emerald-500/10"
                              onClick={() => patchStatus(f, "paid")}
                            >
                              Оплатить
                            </button>
                          )}
                          {f.status === "unpaid" && (
                            <button
                              type="button"
                              className="rounded-lg px-2 py-1 text-xs text-amber-600 hover:bg-amber-500/10"
                              onClick={() => patchStatus(f, "appealed")}
                            >
                              Обжаловать
                            </button>
                          )}
                          {f.status === "appealed" && (
                            <button
                              type="button"
                              className="rounded-lg px-2 py-1 text-xs text-slate-600 hover:bg-slate-500/10"
                              onClick={() => patchStatus(f, "cancelled")}
                            >
                              Обжалование удовлетворено
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <DialogModal open={syncOpen} onClose={() => setSyncOpen(false)} title="Журнал синхронизации" width={640}>
        {syncLog.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Записей синхронизации пока нет. Когда появятся штрафы из источников, они отобразятся здесь по дате поступления.
          </p>
        ) : (
          <ul className="space-y-2 text-sm">
            {syncLog.map((item) => (
              <li key={item.id} className="rounded-xl border border-border px-3 py-2">
                <div className="font-medium">{item.fineNumber}</div>
                <div className="text-xs text-muted-foreground">
                  {formatDateTime(item.at)} · {item.source} · {getFineStatusLabel(item.status)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </DialogModal>

      <ResizableModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Добавить штраф"
        subtitle="Резервный сценарий, если штраф не пришёл из синхронизации"
        storageKey="fine-form"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Отмена
            </Button>
            <Button onClick={submitFine} disabled={saving}>
              {saving ? "Сохранение..." : "Сохранить"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-600">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Номер постановления *"
              value={form.fineNumber}
              onChange={(e) => setForm({ ...form, fineNumber: e.target.value })}
            />
            <Input
              label="Статья КоАП"
              value={form.article}
              onChange={(e) => setForm({ ...form, article: e.target.value })}
            />
            <Input
              label="Сумма, ₽ *"
              type="number"
              min="0"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
            />
            <Input
              label="Сумма со скидкой, ₽"
              type="number"
              min="0"
              value={form.discountAmount}
              onChange={(e) => setForm({ ...form, discountAmount: e.target.value })}
            />
            <DateInput
              label="Дата нарушения"
              value={form.violationDate}
              onChange={(e) => setForm({ ...form, violationDate: e.target.value })}
            />
            <DateInput
              label="Срок оплаты"
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
            />
            <div className="sm:col-span-2">
              <Input
                label="Место нарушения"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </div>
            <Select
              label="Транспортное средство"
              options={[
                { value: "", label: "Не указано" },
                ...vehicles.map((v) => ({
                  value: v.id,
                  label: v.displayName ? `${v.displayName} (${maskPlateRu(v.truckNumber)})` : maskPlateRu(v.truckNumber),
                })),
              ]}
              value={form.vehicleId}
              onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}
            />
            <Select
              label="Водитель"
              options={[
                { value: "", label: "Не указан" },
                ...drivers.map((d) => ({ value: d.id, label: d.fullName })),
              ]}
              value={form.driverId}
              onChange={(e) => setForm({ ...form, driverId: e.target.value })}
            />
            <Select
              label="Статус записи"
              options={FINE_STATUS_OPTIONS}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            />
            <Input
              label="Источник"
              placeholder="ГИБДД, МАДИ, АМПП..."
              value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}
            />
          </div>
        </div>
      </ResizableModal>
    </div>
  );
}

function KpiCard({
  label,
  value,
  hint,
  active,
  onClick,
}: {
  label: string;
  value: string | null;
  hint?: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-2xl border p-4 text-left shadow-sm transition-colors",
        active ? "border-brand bg-brand text-white" : "border-border bg-surface hover:border-brand/40"
      )}
    >
      <p className={cn("text-xs", active ? "text-white/80" : "text-muted-foreground")}>{label}</p>
      {value == null ? (
        <div className={cn("mt-2 h-7 w-20 animate-pulse rounded-md", active ? "bg-white/30" : "bg-muted")} />
      ) : (
        <p className="mt-1 text-xl font-bold tabular-nums">{value}</p>
      )}
      {hint ? <p className={cn("mt-1 text-[11px] leading-snug", active ? "text-white/80" : "text-muted-foreground")}>{hint}</p> : null}
    </button>
  );
}
