"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  MoreHorizontal,
  RotateCcw,
  Search,
  Send,
  AlertTriangle,
  Pencil,
} from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { DialogModal } from "@/components/ui/dialog-modal";
import { FleetPeriodChips } from "@/components/features/fleet-period-chips";
import { VisualKpiCard } from "@/components/ui/visual-kpi";
import { type FleetSummaryPeriodKey } from "@/lib/fleet-summary-period";
import { formatCurrency, formatDate, cn } from "@/lib/utils";

type InvoiceRef = { id: string; number: string; date: string; kind?: string; status?: string; statusLabel?: string };
type Row = {
  tripId: string;
  orderNumber: string;
  container: string;
  route: string;
  completedAt: string | null;
  amount: number;
  docs: { text: string; status: string };
  docsHref: string;
  tripHref: string;
  financeReady: boolean;
  kitId: string | null;
  kitStatus: string | null;
  kitVersion: number | null;
  merged: boolean;
  sentAt: string | null;
  acceptedAt: string | null;
  documentDate: string | null;
  rejectionReason: string | null;
  rejectionLabel: string | null;
  invoice: InvoiceRef | null;
  upd: InvoiceRef | null;
  status: string;
  statusLabel: string;
  tab: string;
  hasInvoice: boolean;
  hasUpd: boolean;
  docsState: string;
  blockReason: string | null;
  nextAction?: { label: string; dueLabel: string | null };
};

type Preview = {
  trips: Array<{ tripId: string; orderNumber: string; container: string; route: string; amount: number }>;
  tripCount: number;
  total: number;
  kinds: string[];
  merge: boolean;
  taxRegime: string;
  carrier: { name: string; inn?: string | null; kpp?: string | null; bankName?: string | null; account?: string | null };
  rusinvest: { name: string; inn?: string | null };
  warnings: string[];
};

type Detail = {
  id: string;
  statusLabel: string;
  version: number;
  amount: number;
  sentAt: string | null;
  acceptedAt: string | null;
  documentDate: string | null;
  rejectionReason: string | null;
  invoices: Array<{ id: string; number: string; kind: string; date: string }>;
  trips: Array<{ tripId: string; orderNumber: string; amount: number }>;
  actions: Array<{ id: string; action: string; actorName: string; comment: string | null; createdAt: string }>;
  versions: Array<{ id: string; version: number; statusLabel: string }>;
};

const KPI_TABS = [
  { id: "ready", label: "К оформлению", kpi: "ready", tone: "sky" as const, icon: <FileText size={18} /> },
  { id: "draft", label: "Черновики", kpi: "draft", tone: "orange" as const, icon: <Pencil size={18} /> },
  { id: "sent", label: "Отправленные", kpi: "sent", tone: "violet" as const, icon: <Send size={18} /> },
  { id: "review", label: "На проверке", kpi: "review", tone: "orange" as const, icon: <Clock size={18} /> },
  { id: "fix", label: "Требуют исправления", kpi: "fix", tone: "red" as const, icon: <AlertTriangle size={18} /> },
  { id: "accepted", label: "Принятые", kpi: "accepted", tone: "green" as const, icon: <FileCheck2 size={18} /> },
] as const;

const TABS = [...KPI_TABS, { id: "archive", label: "Архив", kpi: "archive" }] as const;

const ICON_BTN =
  "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:border-brand/40 hover:text-brand";

const ACTION_LABELS: Record<string, string> = {
  drafted: "Черновик создан",
  formed: "Сформирован",
  sent: "Отправлен",
  resent: "Повторно отправлен",
  returned: "Возвращён на исправление",
  accepted: "Принят",
  cancelled: "Аннулирован",
  date_changed: "Изменена дата",
  archived: "В архиве",
};

function badgeStatus(status: string) {
  if (status === "accepted") return "finance_accepted";
  if (status === "cancelled") return "kit_cancelled";
  return status;
}

function pdfUrl(id: string, inline = false) {
  return `/api/finance/invoices/${id}/pdf${inline ? "?inline=1" : ""}`;
}

export function CarrierInvoicesPage() {
  const [tab, setTab] = useState("ready");
  const [search, setSearch] = useState("");
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [invoicePeriod, setInvoicePeriod] = useState<FleetSummaryPeriodKey>("custom");
  const [status, setStatus] = useState("");
  const [hasInvoice, setHasInvoice] = useState("");
  const [hasUpd, setHasUpd] = useState("");
  const [docsState, setDocsState] = useState("");
  const [invoiceStatus, setInvoiceStatus] = useState("");
  const [updStatus, setUpdStatus] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [previewChoice, setPreviewChoice] = useState<Row | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [kpis, setKpis] = useState<Record<string, { count: number; amount: number }>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [allowMerge, setAllowMerge] = useState(false);
  const [rusinvest, setRusinvest] = useState<{ name: string } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [genOpen, setGenOpen] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewKinds, setPreviewKinds] = useState<string[]>(["invoice", "upd"]);
  const [previewMerge, setPreviewMerge] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [dateKit, setDateKit] = useState<Row | null>(null);
  const [newDate, setNewDate] = useState("");
  const [dateReason, setDateReason] = useState("");
  const pageSize = 16;
  const menuRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("tab", tab);
      if (search.trim()) params.set("q", search.trim());
      if (periodFrom) params.set("periodFrom", periodFrom);
      if (periodTo) params.set("periodTo", periodTo);
      if (status) params.set("status", status);
      if (hasInvoice) params.set("hasInvoice", hasInvoice);
      if (hasUpd) params.set("hasUpd", hasUpd);
      if (docsState) params.set("docsState", docsState);
      if (invoiceStatus) params.set("invoiceStatus", invoiceStatus);
      if (updStatus) params.set("updStatus", updStatus);
      const res = await fetch(`/api/carrier-invoices?${params}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Не удалось загрузить реестр");
        setRows([]);
        return;
      }
      setError(null);
      setRows(json.rows || []);
      setKpis(json.kpis || {});
      setCanManage(Boolean(json.permissions?.canManage));
      setAllowMerge(Boolean(json.allowMerge));
      setRusinvest(json.rusinvest || null);
      setSelected([]);
      setPage(0);
      setUpdatedAt(new Date());
    } catch {
      setError("Ошибка сети");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab, search, periodFrom, periodTo, status, hasInvoice, hasUpd, docsState, invoiceStatus, updStatus]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuFor(null);
      if (!(e.target as HTMLElement).closest("[data-gen-menu]")) setGenOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const pageRows = useMemo(() => rows.slice(page * pageSize, (page + 1) * pageSize), [rows, page]);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));

  const selectedRows = rows.filter((r) => selected.includes(r.tripId));
  const readySelected = selectedRows.filter((r) => r.financeReady && !r.kitId);

  function toggleAll() {
    if (pageRows.every((r) => selected.includes(r.tripId))) {
      setSelected((prev) => prev.filter((id) => !pageRows.some((r) => r.tripId === id)));
    } else {
      setSelected((prev) => [...new Set([...prev, ...pageRows.map((r) => r.tripId)])]);
    }
  }

  async function openPreview(tripIds: string[], kinds: string[], merge: boolean) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/carrier-invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview", tripIds, kinds, merge }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Не удалось подготовить предпросмотр");
        return;
      }
      setPreviewKinds(kinds);
      setPreviewMerge(merge);
      setPreview(json);
    } finally {
      setSaving(false);
      setGenOpen(false);
    }
  }

  async function confirmGenerate(asDraft = false) {
    if (!preview) return;
    setSaving(true);
    try {
      const res = await fetch("/api/carrier-invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate",
          tripIds: preview.trips.map((t) => t.tripId),
          kinds: previewKinds,
          merge: previewMerge,
          asDraft,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Не удалось сформировать документы");
        return;
      }
      setPreview(null);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function postAction(body: Record<string, unknown>) {
    setSaving(true);
    try {
      const res = await fetch("/api/carrier-invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Действие не выполнено");
        return;
      }
      setMenuFor(null);
      setDetail(null);
      setDateKit(null);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function openDetail(kitId: string) {
    const res = await fetch(`/api/carrier-invoices?kitId=${kitId}`);
    const json = await res.json();
    if (res.ok) setDetail(json);
  }

  function startGenerate(kinds: string[], merge = false) {
    const ids = selected.length
      ? readySelected.map((r) => r.tripId)
      : rows.filter((r) => r.financeReady && !r.kitId).slice(0, 1).map((r) => r.tripId);
    if (!ids.length) {
      setError("Отметьте рейсы со статусом «К оформлению» или сформируйте комплект из меню строки.");
      setGenOpen(false);
      return;
    }
    openPreview(ids, kinds, merge && ids.length > 1);
  }

  function exportExcel() {
    const params = new URLSearchParams();
    params.set("tab", tab);
    if (search.trim()) params.set("q", search.trim());
    if (periodFrom) params.set("periodFrom", periodFrom);
    if (periodTo) params.set("periodTo", periodTo);
    if (status) params.set("status", status);
    if (hasInvoice) params.set("hasInvoice", hasInvoice);
    if (hasUpd) params.set("hasUpd", hasUpd);
    if (docsState) params.set("docsState", docsState);
    if (invoiceStatus) params.set("invoiceStatus", invoiceStatus);
    if (updStatus) params.set("updStatus", updStatus);
    const ids = selected.length ? selected : rows.map((r) => r.tripId);
    params.set("tripIds", ids.join(","));
    window.location.assign(`/api/carrier-invoices/export?${params}`);
  }

  function downloadZip() {
    const ids = selected.length ? selected : rows.filter((r) => r.invoice || r.upd).map((r) => r.tripId);
    if (!ids.length) {
      setError("Нет документов для скачивания");
      return;
    }
    window.location.assign(`/api/carrier-invoices/zip?tripIds=${ids.join(",")}`);
  }

  function resetFilters() {
    setSearch("");
    setPeriodFrom("");
    setPeriodTo("");
    setStatus("");
    setHasInvoice("");
    setHasUpd("");
    setDocsState("");
    setInvoiceStatus("");
    setUpdStatus("");
    setTab("ready");
  }

  const extraFilterCount = [invoiceStatus, updStatus].filter(Boolean).length;
  const readyCount = kpis.ready?.count || 0;
  const ctaLabel =
    tab === "draft" ? "Продолжить оформление" : tab === "fix" ? "Исправить документы" : "Сформировать документы";
  const ctaDisabled = readyCount === 0 && tab !== "draft" && tab !== "fix";

  const compactSelect =
    "h-[42px] rounded-xl border border-border bg-surface px-3 text-sm text-foreground focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Счета и УПД</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Финансовые документы перевозчика в адрес {rusinvest?.name || "РУСИНВЕСТ"} по выполненным рейсам. Сумма и реквизиты
          подставляются автоматически.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 xl:grid-cols-6">
        {loading && !updatedAt
          ? KPI_TABS.map((t) => (
              <div key={t.id} className="h-[88px] animate-pulse rounded-2xl border border-border bg-muted/40" />
            ))
          : KPI_TABS.map((t) => {
              const kpi = kpis[t.kpi] || { count: 0, amount: 0 };
              return (
                <VisualKpiCard
                  key={t.id}
                  label={t.label}
                  value={kpi.count}
                  hint={formatCurrency(kpi.amount)}
                  icon={t.icon}
                  tone={t.tone}
                  active={tab === t.id}
                  onClick={() => setTab(t.id)}
                />
              );
            })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => {
          const kpi = kpis[t.kpi] || { count: 0, amount: 0 };
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium",
                tab === t.id ? "border-brand bg-brand text-white" : "border-border text-muted-foreground hover:border-brand/40"
              )}
            >
              {t.label} ({kpi.count})
            </button>
          );
        })}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={exportExcel}>
            <FileSpreadsheet size={14} /> Экспорт в Excel
          </Button>
          {canManage && (
            <div className="relative" data-gen-menu>
              <span title={ctaDisabled ? "Нет рейсов, готовых к финансовому оформлению" : undefined}>
                <Button size="sm" onClick={() => setGenOpen((v) => !v)} disabled={saving || ctaDisabled}>
                  <FileText size={14} /> {ctaLabel} <ChevronDown size={14} />
                </Button>
              </span>
              {genOpen && !ctaDisabled && (
                <div className="absolute right-0 top-9 z-20 w-64 rounded-xl border border-border bg-surface p-1 shadow-lg">
                  <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => startGenerate(["invoice", "upd"])}>
                    Счёт и УПД
                  </button>
                  <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => startGenerate(["invoice"])}>
                    Только счёт
                  </button>
                  <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => startGenerate(["upd"])}>
                    Только УПД
                  </button>
                  {allowMerge && readySelected.length > 1 && (
                    <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => startGenerate(["invoice", "upd"], true)}>
                      Объединить выбранные рейсы
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div className="relative min-w-[16rem] flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по № рейса, контейнеру, маршруту, № счёта, № УПД…"
            className="w-full rounded-xl border border-border bg-surface py-2.5 pl-9 pr-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
          />
        </div>
        <FleetPeriodChips
          size="sm"
          period={invoicePeriod}
          from={periodFrom}
          to={periodTo}
          onChange={(next) => {
            setInvoicePeriod(next.period);
            setPeriodFrom(next.from);
            setPeriodTo(next.to);
          }}
        />
        <select className={compactSelect} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Статус комплекта</option>
          <option value="ready_to_issue">К оформлению</option>
          <option value="draft">Черновик</option>
          <option value="formed">Сформирован</option>
          <option value="sent">Отправлен</option>
          <option value="under_review">На проверке</option>
          <option value="needs_correction">Требуется исправление</option>
          <option value="accepted">Принят</option>
        </select>
        <select className={compactSelect} value={hasInvoice} onChange={(e) => setHasInvoice(e.target.value)}>
          <option value="">Наличие счёта: все</option>
          <option value="yes">Есть</option>
          <option value="no">Нет</option>
        </select>
        <select className={compactSelect} value={hasUpd} onChange={(e) => setHasUpd(e.target.value)}>
          <option value="">Наличие УПД: все</option>
          <option value="yes">Есть</option>
          <option value="no">Нет</option>
        </select>
        <select className={compactSelect} value={docsState} onChange={(e) => setDocsState(e.target.value)}>
          <option value="">Документы по рейсам</option>
          <option value="confirmed">Комплект подтверждён</option>
          <option value="incomplete">Ждут документы</option>
          <option value="not_uploaded">Ждут документы</option>
          <option value="under_review">На проверке</option>
          <option value="needs_correction">Требует исправления</option>
        </select>
        <div className="relative">
          <button type="button" onClick={() => setMoreOpen((v) => !v)} className="inline-flex h-[42px] items-center gap-1.5 px-2 text-sm text-muted-foreground hover:text-brand">
            Ещё фильтры{extraFilterCount ? ` ${extraFilterCount}` : ""}
          </button>
          {moreOpen && (
            <div className="absolute right-0 top-11 z-30 w-64 space-y-2 rounded-xl border border-border bg-surface p-3 shadow-lg">
              <select className={compactSelect + " w-full"} value={invoiceStatus} onChange={(e) => setInvoiceStatus(e.target.value)}>
                <option value="">Статус счёта</option>
                <option value="draft">Черновик</option>
                <option value="sent">Отправлен</option>
                <option value="under_review">На проверке</option>
                <option value="accepted">Принят</option>
                <option value="needs_correction">Требует исправления</option>
              </select>
              <select className={compactSelect + " w-full"} value={updStatus} onChange={(e) => setUpdStatus(e.target.value)}>
                <option value="">Статус УПД</option>
                <option value="draft">Черновик</option>
                <option value="sent">Отправлен</option>
                <option value="under_review">На проверке</option>
                <option value="accepted">Принят</option>
                <option value="needs_correction">Требует исправления</option>
              </select>
            </div>
          )}
        </div>
        <button type="button" onClick={resetFilters} className="inline-flex h-[42px] items-center gap-1.5 px-2 text-sm text-muted-foreground hover:text-brand">
          <RotateCcw size={14} /> Сбросить всё
        </button>
      </div>

      {(status || hasInvoice || hasUpd || docsState || invoiceStatus || updStatus || search) && (
        <div className="flex flex-wrap gap-1.5">
          {status && (
            <button type="button" className="rounded-full border border-border px-2.5 py-1 text-[11px]" onClick={() => setStatus("")}>
              Статус комплекта ×
            </button>
          )}
          {hasInvoice && (
            <button type="button" className="rounded-full border border-border px-2.5 py-1 text-[11px]" onClick={() => setHasInvoice("")}>
              Счёт: {hasInvoice === "yes" ? "есть" : "нет"} ×
            </button>
          )}
          {hasUpd && (
            <button type="button" className="rounded-full border border-border px-2.5 py-1 text-[11px]" onClick={() => setHasUpd("")}>
              УПД: {hasUpd === "yes" ? "есть" : "нет"} ×
            </button>
          )}
          {docsState && (
            <button type="button" className="rounded-full border border-border px-2.5 py-1 text-[11px]" onClick={() => setDocsState("")}>
              Документы ×
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-2.5 text-sm text-orange-800">{error}</div>
      )}

      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-sm">
          <span>Выбрано: {selected.length}</span>
          <Button variant="secondary" size="sm" onClick={downloadZip}>
            <Download size={14} /> Скачать архивом
          </Button>
          {canManage && readySelected.length > 0 && (
            <Button size="sm" onClick={() => startGenerate(["invoice", "upd"])}>
              Сформировать для выбранных ({readySelected.length})
            </Button>
          )}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
        <table className="w-full min-w-[1280px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="px-3 py-3">
                <input type="checkbox" className="accent-brand" checked={pageRows.length > 0 && pageRows.every((r) => selected.includes(r.tripId))} onChange={toggleAll} />
              </th>
              <th className="px-3 py-3 font-medium">№ рейса</th>
              <th className="px-3 py-3 font-medium">Контейнер</th>
              <th className="px-3 py-3 font-medium">Маршрут</th>
              <th className="px-3 py-3 font-medium">Дата выполнения</th>
              <th className="px-3 py-3 font-medium">Сумма перевозки</th>
              <th className="px-3 py-3 font-medium">Документы по рейсам</th>
              <th className="px-3 py-3 font-medium">Счёт</th>
              <th className="px-3 py-3 font-medium">УПД</th>
              <th className="px-3 py-3 font-medium">Статус комплекта</th>
              <th className="px-3 py-3 font-medium">Следующее действие</th>
              <th className="px-3 py-3 font-medium">Действия</th>
            </tr>
          </thead>
          <tbody>
            {loading && !updatedAt && (
              <tr>
                <td colSpan={12} className="px-3 py-6">
                  <div className="space-y-2">
                    {Array.from({ length: 6 }, (_, i) => (
                      <div key={i} className="h-10 animate-pulse rounded-lg bg-muted/50" />
                    ))}
                  </div>
                </td>
              </tr>
            )}
            {!loading && pageRows.length === 0 && (
              <tr>
                <td colSpan={12} className="py-10 text-center">
                  {tab === "ready" ? (
                    <div>
                      <p className="font-medium">Нет рейсов к оформлению</p>
                      <p className="mt-1 text-sm text-muted-foreground">Все подходящие рейсы уже обработаны либо ещё не готовы по документам.</p>
                      <div className="mt-3 flex justify-center gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setTab("accepted")}>Показать все</Button>
                        <Link href="/carrier/documents" className="inline-flex h-9 items-center rounded-xl border border-border px-3 text-sm">Перейти в Документы по рейсам</Link>
                      </div>
                    </div>
                  ) : tab === "draft" ? (
                    <p className="text-muted-foreground">Черновиков нет.</p>
                  ) : tab === "fix" ? (
                    <p className="text-muted-foreground">Документов на исправлении нет.</p>
                  ) : search || status || hasInvoice || hasUpd || docsState ? (
                    <div>
                      <p className="font-medium">По выбранным фильтрам ничего не найдено</p>
                      <Button className="mt-3" size="sm" variant="secondary" onClick={resetFilters}>Сбросить фильтры</Button>
                    </div>
                  ) : (
                    <p className="text-muted-foreground">Нет рейсов в этом статусе</p>
                  )}
                </td>
              </tr>
            )}
            {!loading && pageRows.map((row) => {
              const previewId = row.invoice?.id || row.upd?.id;
              const downloadId = row.invoice?.id || row.upd?.id;
              return (
                <tr key={row.tripId} className={cn("border-b border-border/60 hover:bg-surface-hover/60", row.status === "needs_correction" && "bg-orange-50/40")}>
                  <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      className="accent-brand"
                      checked={selected.includes(row.tripId)}
                      onChange={(e) =>
                        setSelected((prev) => (e.target.checked ? [...prev, row.tripId] : prev.filter((id) => id !== row.tripId)))
                      }
                    />
                  </td>
                  <td className="px-3 py-3">
                    <Link href={row.tripHref} className="font-medium text-brand hover:underline">
                      {row.orderNumber}
                    </Link>
                    {row.kitVersion && row.kitVersion > 1 && (
                      <span className="ml-1 text-[11px] text-muted-foreground">v{row.kitVersion}</span>
                    )}
                    {row.merged && <span className="ml-1 text-[11px] text-muted-foreground">объединён</span>}
                  </td>
                  <td className="px-3 py-3 font-medium">{row.container || "—"}</td>
                  <td className="max-w-[14rem] truncate px-3 py-3" title={row.route}>
                    {row.route || "—"}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{formatDate(row.completedAt)}</td>
                  <td className="px-3 py-3 whitespace-nowrap font-medium tabular-nums">{formatCurrency(row.amount)}</td>
                  <td className="px-3 py-3">
                    <Link href={row.docsHref} className="inline-flex flex-col gap-1">
                      <span className="text-sm">{row.docs.text.split(" · ")[0]}</span>
                      <Badge status={row.docs.status} label={row.docs.text.includes("·") ? row.docs.text.split(" · ")[1] : row.docs.text} />
                    </Link>
                  </td>
                  <td className="px-3 py-3">
                    {row.invoice ? (
                      <a href={pdfUrl(row.invoice.id, true)} target="_blank" rel="noreferrer" className="text-brand hover:underline">
                        Счёт №{row.invoice.number}
                        <span className="block text-[11px] text-muted-foreground">{row.invoice.statusLabel || formatDate(row.invoice.date)}</span>
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {row.upd ? (
                      <a href={pdfUrl(row.upd.id, true)} target="_blank" rel="noreferrer" className="text-brand hover:underline">
                        УПД №{row.upd.number}
                        <span className="block text-[11px] text-muted-foreground">{row.upd.statusLabel || formatDate(row.upd.date)}</span>
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-col gap-1">
                      <Badge status={badgeStatus(row.status)} label={row.statusLabel} />
                      {row.status === "needs_correction" && row.rejectionReason && (
                        <span className="max-w-[12rem] text-[11px] text-orange-800">
                          {row.rejectionLabel ? `${row.rejectionLabel}: ` : ""}
                          {row.rejectionReason}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <p className="text-xs font-medium">{row.nextAction?.label || "—"}</p>
                    {row.nextAction?.dueLabel && <p className="text-[11px] text-muted-foreground">{row.nextAction.dueLabel}</p>}
                  </td>
                  <td className="px-3 py-3">
                    <div className="relative flex items-center gap-1" ref={menuFor === row.tripId ? menuRef : undefined}>
                      <button
                        type="button"
                        className={cn(ICON_BTN, !previewId && "opacity-40")}
                        title="Просмотреть"
                        onClick={() => {
                          if (row.invoice && row.upd) setPreviewChoice(row);
                          else if (previewId) window.open(pdfUrl(previewId, true), "_blank");
                        }}
                      >
                        <Eye size={15} />
                      </button>
                      <a
                        className={cn(ICON_BTN, !downloadId && "pointer-events-none opacity-40")}
                        href={downloadId ? pdfUrl(downloadId) : undefined}
                        download
                        title="Скачать PDF"
                      >
                        <Download size={15} />
                      </a>
                      {canManage && row.status === "needs_correction" && row.kitId && (
                        <button type="button" className={ICON_BTN} title="Исправить" onClick={() => postAction({ action: "fix", kitId: row.kitId })}>
                          <Pencil size={15} />
                        </button>
                      )}
                      <button type="button" className={ICON_BTN} title="Ещё" onClick={() => setMenuFor(menuFor === row.tripId ? null : row.tripId)}>
                        <MoreHorizontal size={15} />
                      </button>
                      {menuFor === row.tripId && (
                        <div className="absolute right-0 top-8 z-20 w-56 rounded-xl border border-border bg-surface p-1 shadow-lg">
                          {canManage && row.financeReady && !row.kitId && (
                            <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => openPreview([row.tripId], ["invoice", "upd"], false)}>
                              Сформировать счёт и УПД
                            </button>
                          )}
                          {canManage && row.kitId && (row.kitStatus === "draft" || row.kitStatus === "formed") && (
                            <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => postAction({ action: "send", kitId: row.kitId })}>
                              <Send size={12} className="mr-1 inline" /> Отправить в РУСИНВЕСТ
                            </button>
                          )}
                          {canManage && row.status === "needs_correction" && row.kitId && (
                            <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => postAction({ action: "fix", kitId: row.kitId })}>
                              Исправить — новая версия
                            </button>
                          )}
                          {row.upd && (
                            <a className="block rounded-lg px-3 py-2 text-xs hover:bg-surface-hover" href={pdfUrl(row.upd.id)} download>
                              Скачать УПД
                            </a>
                          )}
                          {row.kitId && (
                            <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => openDetail(row.kitId!)}>
                              История и версии
                            </button>
                          )}
                          {canManage && row.kitId && (row.kitStatus === "draft" || row.kitStatus === "formed" || row.kitStatus === "needs_correction") && (
                            <button
                              type="button"
                              className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover"
                              onClick={() => {
                                setDateKit(row);
                                setNewDate(String(row.documentDate || "").slice(0, 10));
                                setDateReason("");
                                setMenuFor(null);
                              }}
                            >
                              Изменить дату
                            </button>
                          )}
                          <Link className="block rounded-lg px-3 py-2 text-xs hover:bg-surface-hover" href={row.docsHref}>
                            Документы по рейсам
                          </Link>
                          <Link className="block rounded-lg px-3 py-2 text-xs hover:bg-surface-hover" href={`/carrier/finance`}>
                            Взаиморасчёты
                          </Link>
                          {canManage && row.kitId && (row.kitStatus === "accepted" || row.kitStatus === "cancelled") && row.status !== "archived" && (
                            <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => postAction({ action: "archive", kitId: row.kitId })}>
                              В архив
                            </button>
                          )}
                          {canManage && row.kitId && row.kitStatus !== "accepted" && row.kitStatus !== "cancelled" && (
                            <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs text-red-600 hover:bg-red-50" onClick={() => postAction({ action: "cancel", kitId: row.kitId, reason: "Аннулировано перевозчиком" })}>
                              Аннулировать
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {rows.length > 0 && (
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          Показано {rows.length ? page * pageSize + 1 : 0}–{Math.min(rows.length, (page + 1) * pageSize)} из {rows.length}
        </span>
        <div className="flex gap-1">
          {Array.from({ length: Math.min(pageCount, 8) }, (_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setPage(i)}
              className={cn("h-8 min-w-8 rounded-lg px-2 text-sm", page === i ? "bg-brand text-white" : "border border-border hover:border-brand/40")}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </div>
      )}

      <DialogModal
        open={Boolean(previewChoice)}
        onClose={() => setPreviewChoice(null)}
        title="Просмотреть документ"
        width={420}
      >
        {previewChoice && (
          <div className="flex flex-col gap-2">
            {previewChoice.invoice && (
              <a className="rounded-xl border border-border px-3 py-2 text-sm hover:border-brand/40" href={pdfUrl(previewChoice.invoice.id, true)} target="_blank" rel="noreferrer">
                Просмотреть счёт №{previewChoice.invoice.number}
              </a>
            )}
            {previewChoice.upd && (
              <a className="rounded-xl border border-border px-3 py-2 text-sm hover:border-brand/40" href={pdfUrl(previewChoice.upd.id, true)} target="_blank" rel="noreferrer">
                Просмотреть УПД №{previewChoice.upd.number}
              </a>
            )}
          </div>
        )}
      </DialogModal>

      <DialogModal
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title="Предпросмотр комплекта"
        width={560}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPreview(null)}>
              Отмена
            </Button>
            <Button variant="outline" disabled={saving} onClick={() => confirmGenerate(true)}>
              Сохранить черновик
            </Button>
            <Button disabled={saving} onClick={() => confirmGenerate(false)}>
              Сформировать
            </Button>
          </>
        }
      >
        {preview && (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              Документы будут сформированы автоматически из рейса и профиля. Сумму и стороны менять здесь нельзя.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Info label="Получатель" value={preview.rusinvest.name} />
              <Info label="Перевозчик" value={preview.carrier.name} />
              <Info label="ИНН перевозчика" value={preview.carrier.inn || "—"} />
              <Info label="КПП" value={preview.carrier.kpp || "—"} />
              <Info label="Налоговый режим" value={preview.taxRegime} />
              <Info label="Документы" value={preview.kinds.map((k) => (k === "upd" ? "УПД" : "Счёт")).join(" и ")} />
              <Info label="Рейсов" value={String(preview.tripCount)} />
              <Info label="Расчётный счёт" value={preview.carrier.account || "не указан"} />
            </div>
            <div className="rounded-xl border border-border">
              {preview.trips.map((t) => (
                <div key={t.tripId} className="flex justify-between gap-3 border-b border-border/60 px-3 py-2 last:border-0">
                  <div>
                    <p className="font-medium text-brand">{t.orderNumber}</p>
                    <p className="text-xs text-muted-foreground">
                      {t.container || "—"} · {t.route}
                    </p>
                  </div>
                  <p className="font-medium tabular-nums">{formatCurrency(t.amount)}</p>
                </div>
              ))}
              <div className="flex justify-between px-3 py-2 font-semibold">
                <span>Итого</span>
                <span className="tabular-nums">{formatCurrency(preview.total)}</span>
              </div>
            </div>
            {preview.warnings.map((w) => (
              <p key={w} className="flex items-start gap-2 text-xs text-orange-800">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {w}
              </p>
            ))}
          </div>
        )}
      </DialogModal>

      <DialogModal open={Boolean(detail)} onClose={() => setDetail(null)} title="История комплекта" width={520}>
        {detail && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge status="formed" label={`Версия ${detail.version}`} />
              <Badge status="under_review" label={detail.statusLabel} />
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
              {detail.documentDate && <span>Сформирован {formatDate(detail.documentDate)}</span>}
              {detail.sentAt && <span>Отправлен {formatDate(detail.sentAt)}</span>}
              {detail.acceptedAt && <span>Принят {formatDate(detail.acceptedAt)}</span>}
            </div>
            {detail.rejectionReason && (
              <p className="rounded-lg bg-orange-50 px-3 py-2 text-orange-800">{detail.rejectionReason}</p>
            )}
            <div>
              <p className="mb-1 text-xs text-muted-foreground">Документы</p>
              {detail.invoices.map((d) => (
                <a key={d.id} href={pdfUrl(d.id, true)} target="_blank" rel="noreferrer" className="mr-3 text-brand hover:underline">
                  {d.kind === "upd" ? "УПД" : "Счёт"} {d.number}
                </a>
              ))}
            </div>
            {detail.versions.length > 1 && (
              <div>
                <p className="mb-1 text-xs text-muted-foreground">Версии</p>
                {detail.versions.map((v) => (
                  <p key={v.id}>
                    Версия {v.version} — {v.statusLabel}
                  </p>
                ))}
              </div>
            )}
            <div>
              <p className="mb-1 text-xs text-muted-foreground">Действия</p>
              <div className="space-y-2">
                {detail.actions.map((a) => (
                  <div key={a.id} className="rounded-lg border border-border px-3 py-2">
                    <p className="font-medium">{ACTION_LABELS[a.action] || a.action}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.actorName} · {formatDate(a.createdAt)}
                    </p>
                    {a.comment && <p className="mt-1 text-xs">{a.comment}</p>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </DialogModal>

      <DialogModal
        open={Boolean(dateKit)}
        onClose={() => setDateKit(null)}
        title="Изменить дату документа"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDateKit(null)}>
              Отмена
            </Button>
            <Button
              disabled={saving || !newDate || !dateReason.trim()}
              onClick={() => dateKit?.kitId && postAction({ action: "change_date", kitId: dateKit.kitId, documentDate: newDate, reason: dateReason })}
            >
              Сохранить
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <DateInput label="Дата документа" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
          <textarea
            className="min-h-[80px] w-full rounded-xl border border-border px-3 py-2 text-sm"
            placeholder="Причина изменения (обязательно, попадёт в историю)"
            value={dateReason}
            onChange={(e) => setDateReason(e.target.value)}
          />
        </div>
      </DialogModal>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-elevated px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="font-medium">{value}</p>
    </div>
  );
}
