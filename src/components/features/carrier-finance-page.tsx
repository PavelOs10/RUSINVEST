"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  MoreHorizontal,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { DialogModal } from "@/components/ui/dialog-modal";
import { FleetPeriodChips, periodChipCaption, rangeForFleetPeriod } from "@/components/features/fleet-period-chips";
import { type FleetSummaryPeriodKey } from "@/lib/fleet-summary-period";
import { formatCurrency, formatDate, formatDateTime, cn } from "@/lib/utils";
import {
  SETTLEMENT_QUICK_FILTERS,
  SETTLEMENT_STATUSES,
  SETTLEMENT_STATUS_LABELS,
  SETTLEMENT_CATEGORY_LABELS,
  OPERATION_TYPE_LABELS,
  DISCREPANCY_STATUS_LABELS,
  DISCREPANCY_EVENT_LABELS,
  OPEN_DISCREPANCY_STATUSES,
} from "@/lib/settlements";

type OffsetLine = { category: string; label: string; amount: number; href: string | null; sourceLabel: string };
type NextAction = { label: string; due: string | null; owner: string | null };
type Row = {
  tripId: string;
  orderNumber: string;
  container: string;
  route: string;
  completedAt: string | null;
  plannedPayoutAt: string | null;
  plannedPayoutLabel: string;
  overdueDays: number | null;
  transport: number;
  idle: number;
  extras: number;
  accrued: number;
  offsets: number;
  offsetBreakdown: OffsetLine[];
  paid: number;
  remaining: number;
  status: string;
  statusLabel: string;
  fastPayoutEligible: boolean;
  unavailableReason: string | null;
  docs: { text: string; status: string; href: string; missing: string | null };
  invoiceLabel: string | null;
  updLabel: string | null;
  invoiceNumber?: string | null;
  updNumber?: string | null;
  invoiceStatus?: string | null;
  updStatus?: string | null;
  lastPaidAt?: string | null;
  hasDiscrepancy?: boolean;
  nextAction?: NextAction;
  tripHref: string;
  bankOpHref: string | null;
  attention: boolean;
};
type Operation = {
  id: string;
  at: string;
  type: string;
  typeLabel: string;
  categoryLabel: string;
  tripId: string | null;
  orderNumber: string | null;
  description: string;
  amount: number;
  balanceAfter: number;
  href: string | null;
  bankOpHref: string | null;
};
type Quote = {
  tripIds: string[];
  accrued: number;
  fee: number;
  feePercent: number;
  offsets: number;
  offsetLines: OffsetLine[];
  net: number;
  mode: string;
  lines: Array<{ label: string; amount: number }>;
};
type FinancingGroup = {
  id: string;
  title: string;
  received: number;
  repaid: number;
  leftover: number;
  href: string;
  trips: Array<{ tripId: string | null; orderNumber?: string | null; amount: number }>;
};
type Detail = {
  row: Row;
  quote: Quote;
  payments: Array<{ id: string; at: string; amount: number; documentNumber: string | null; comment: string | null; method?: string; bankOpHref: string | null }>;
  operations: Operation[];
  discrepancy: {
    id: string;
    status: string;
    amount: number;
    description: string;
    fileName: string | null;
    assignedTo: string | null;
    events: Array<{ id: string; action: string; comment: string | null; actor: string; at: string }>;
  } | null;
};
type Suggestions = {
  trips: Array<{ tripId: string; orderNumber: string; route: string }>;
  containers: string[];
  routes: string[];
  invoices: string[];
  upd: string[];
};

const STORAGE_KEY = "rusinvest.settlements.v1";
const ICON_BTN =
  "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:border-brand/40 hover:text-brand";
const compactSelect =
  "h-[42px] rounded-xl border border-border bg-surface px-3 text-sm text-foreground focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15";

const OFFSET_TYPES = ["gsm", "platon", "avtodor", "repair", "parts", "maintenance", "other"] as const;

function moneyClass(n: number) {
  if (n > 0) return "text-emerald-700";
  if (n < 0) return "text-red-600";
  return "text-foreground";
}

function payoutLabel(row: Row) {
  if (row.remaining <= 0.009) return "Закрыто";
  if (row.docs.status !== "confirmed" && row.status === "awaiting_docs") return "Ожидаются документы перевозчика";
  if (row.overdueDays && row.overdueDays > 0) return `Просрочено на ${row.overdueDays} дн.`;
  if (row.plannedPayoutLabel === "Доступно сейчас") return "Доступно сейчас";
  return row.plannedPayoutAt ? formatDate(row.plannedPayoutAt) : "—";
}

function chipToApiPeriod(key: FleetSummaryPeriodKey) {
  if (key === "7d") return "week";
  if (key === "30d" || key === "90d") return "custom";
  return key;
}

function savedToChip(period: string): FleetSummaryPeriodKey {
  if (period === "week") return "7d";
  if (period === "today" || period === "month" || period === "quarter" || period === "year" || period === "custom") return period;
  if (period === "7d" || period === "30d" || period === "90d") return period;
  return "month";
}

export function CarrierFinancePage() {
  const monthRange = rangeForFleetPeriod("month");
  const [chipPeriod, setChipPeriod] = useState<FleetSummaryPeriodKey>("month");
  const [periodFrom, setPeriodFrom] = useState(monthRange.from);
  const [periodTo, setPeriodTo] = useState(monthRange.to);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [container, setContainer] = useState("");
  const [route, setRoute] = useState("");
  const [hasInvoice, setHasInvoice] = useState("");
  const [hasUpd, setHasUpd] = useState("");
  const [amountFrom, setAmountFrom] = useState("");
  const [amountTo, setAmountTo] = useState("");
  const [completedFrom, setCompletedFrom] = useState("");
  const [completedTo, setCompletedTo] = useState("");
  const [paidFrom, setPaidFrom] = useState("");
  const [paidTo, setPaidTo] = useState("");
  const [hasFinancing, setHasFinancing] = useState("");
  const [offsetType, setOffsetType] = useState("");
  const [overdue, setOverdue] = useState("");
  const [fastPayout, setFastPayout] = useState("");
  const [attention, setAttention] = useState("");
  const [discrepancy, setDiscrepancy] = useState("");
  const [docsStatus, setDocsStatus] = useState("");
  const [invoiceStatus, setInvoiceStatus] = useState("");
  const [updStatus, setUpdStatus] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [summary, setSummary] = useState({
    accrued: 0,
    available: 0,
    availableToday: 0,
    paid: 0,
    offsets: 0,
    gsm: 0,
    platon: 0,
    avtodor: 0,
    otherOffsets: 0,
    balance: 0,
    openingBalance: 0,
    closingBalance: 0,
    adjustments: 0,
    isCurrentPeriod: true,
    balanceAsOf: "",
    updatedAt: "",
  });
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [attentionCounts, setAttentionCounts] = useState({ overdue: 0, awaitingDocs: 0, discrepancy: 0, payoutError: 0 });
  const [suggestions, setSuggestions] = useState<Suggestions>({ trips: [], containers: [], routes: [], invoices: [], upd: [] });
  const [facets, setFacets] = useState<{ containers: string[]; routes: string[] }>({ containers: [], routes: [] });
  const [company, setCompany] = useState<{ name: string; fastPayoutMode: string; fastPayoutFeePercent: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [activeTrip, setActiveTrip] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [bottomTab, setBottomTab] = useState<"trip" | "ops">("trip");
  const [opType, setOpType] = useState("");
  const [fullOpen, setFullOpen] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [discOpen, setDiscOpen] = useState(false);
  const [discAmount, setDiscAmount] = useState("");
  const [discText, setDiscText] = useState("");
  const [discFile, setDiscFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [financingGroups, setFinancingGroups] = useState<FinancingGroup[]>([]);
  const [ready, setReady] = useState(false);
  const [detailTick, setDetailTick] = useState(0);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) {
        setReady(true);
        return;
      }
      const saved = JSON.parse(raw) as Record<string, string | null>;
      if (saved.period) {
        setChipPeriod(savedToChip(saved.period));
      }
      if (saved.periodFrom) setPeriodFrom(saved.periodFrom);
      if (saved.periodTo) setPeriodTo(saved.periodTo);
      if (saved.filter) setFilter(saved.filter);
      if (saved.search) setSearch(saved.search);
      if (saved.status) setStatus(saved.status);
      if (saved.container) setContainer(saved.container);
      if (saved.route) setRoute(saved.route);
      if (saved.hasInvoice) setHasInvoice(saved.hasInvoice);
      if (saved.hasUpd) setHasUpd(saved.hasUpd);
      if (saved.amountFrom) setAmountFrom(saved.amountFrom);
      if (saved.amountTo) setAmountTo(saved.amountTo);
      if (saved.completedFrom) setCompletedFrom(saved.completedFrom);
      if (saved.completedTo) setCompletedTo(saved.completedTo);
      if (saved.paidFrom) setPaidFrom(saved.paidFrom);
      if (saved.paidTo) setPaidTo(saved.paidTo);
      if (saved.hasFinancing) setHasFinancing(saved.hasFinancing);
      if (saved.offsetType) setOffsetType(saved.offsetType);
      if (saved.overdue) setOverdue(saved.overdue);
      if (saved.fastPayout) setFastPayout(saved.fastPayout);
      if (saved.attention) setAttention(saved.attention);
      if (saved.discrepancy) setDiscrepancy(saved.discrepancy);
      if (saved.docsStatus) setDocsStatus(saved.docsStatus);
      if (saved.invoiceStatus) setInvoiceStatus(saved.invoiceStatus);
      if (saved.updStatus) setUpdStatus(saved.updStatus);
      if (saved.activeTrip) setActiveTrip(saved.activeTrip);
      if (saved.bottomTab === "ops" || saved.bottomTab === "trip") setBottomTab(saved.bottomTab);
    } catch {
      /* ignore */
    } finally {
      setReady(true);
    }
  }, []);

  const queryParams = useCallback(() => {
    const params = new URLSearchParams();
    params.set("period", chipToApiPeriod(chipPeriod));
    params.set("filter", filter);
    if (search.trim()) params.set("q", search.trim());
    if (periodFrom) params.set("periodFrom", periodFrom);
    if (periodTo) params.set("periodTo", periodTo);
    if (status) params.set("status", status);
    if (container) params.set("container", container);
    if (route) params.set("route", route);
    if (hasInvoice) params.set("hasInvoice", hasInvoice);
    if (hasUpd) params.set("hasUpd", hasUpd);
    if (amountFrom) params.set("amountFrom", amountFrom);
    if (amountTo) params.set("amountTo", amountTo);
    if (completedFrom) params.set("completedFrom", completedFrom);
    if (completedTo) params.set("completedTo", completedTo);
    if (paidFrom) params.set("paidFrom", paidFrom);
    if (paidTo) params.set("paidTo", paidTo);
    if (hasFinancing) params.set("hasFinancing", hasFinancing);
    if (offsetType) params.set("offsetType", offsetType);
    if (overdue) params.set("overdue", overdue);
    if (fastPayout) params.set("fastPayout", fastPayout);
    if (attention) params.set("attention", attention);
    if (discrepancy) params.set("discrepancy", discrepancy);
    if (docsStatus) params.set("docsStatus", docsStatus);
    if (invoiceStatus) params.set("invoiceStatus", invoiceStatus);
    if (updStatus) params.set("updStatus", updStatus);
    return params;
  }, [
    chipPeriod,
    periodFrom,
    periodTo,
    filter,
    search,
    status,
    container,
    route,
    hasInvoice,
    hasUpd,
    amountFrom,
    amountTo,
    completedFrom,
    completedTo,
    paidFrom,
    paidTo,
    hasFinancing,
    offsetType,
    overdue,
    fastPayout,
    attention,
    discrepancy,
    docsStatus,
    invoiceStatus,
    updStatus,
  ]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/settlements?${queryParams()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Не удалось загрузить взаиморасчёты");
        setRows([]);
        return;
      }
      setError(null);
      setRows(json.rows || []);
      setOperations(json.operations || []);
      setSummary({
        accrued: json.summary?.accrued || 0,
        available: json.summary?.available || 0,
        availableToday: json.summary?.availableToday || 0,
        paid: json.summary?.paid || 0,
        offsets: json.summary?.offsets || 0,
        gsm: json.summary?.gsm || 0,
        platon: json.summary?.platon || 0,
        avtodor: json.summary?.avtodor || 0,
        otherOffsets: json.summary?.otherOffsets || 0,
        balance: json.summary?.balance || 0,
        openingBalance: json.summary?.openingBalance || 0,
        closingBalance: json.summary?.closingBalance ?? json.summary?.balance ?? 0,
        adjustments: json.summary?.adjustments || 0,
        isCurrentPeriod: json.summary?.isCurrentPeriod !== false,
        balanceAsOf: json.summary?.balanceAsOf || "",
        updatedAt: json.summary?.updatedAt || new Date().toISOString(),
      });
      setCounts(json.counts || {});
      setAttentionCounts(json.attentionCounts || { overdue: 0, awaitingDocs: 0, discrepancy: 0, payoutError: 0 });
      setSuggestions(json.suggestions || { trips: [], containers: [], routes: [], invoices: [], upd: [] });
      setFacets(json.facets || { containers: [], routes: [] });
      setCompany(json.company || null);
      setCanManage(Boolean(json.permissions?.canManage));
      setFinancingGroups(json.financingGroups || []);
      setSelected([]);
    } catch {
      setError("Ошибка сети");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [queryParams]);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load, ready]);

  useEffect(() => {
    if (!ready) return;
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          period: chipPeriod,
          periodFrom,
          periodTo,
          filter,
          search,
          status,
          container,
          route,
          hasInvoice,
          hasUpd,
          amountFrom,
          amountTo,
          completedFrom,
          completedTo,
          paidFrom,
          paidTo,
          hasFinancing,
          offsetType,
          overdue,
          fastPayout,
          attention,
          discrepancy,
          docsStatus,
          invoiceStatus,
          updStatus,
          activeTrip,
          bottomTab,
        })
      );
    } catch {
      /* ignore */
    }
  }, [
    chipPeriod,
    periodFrom,
    periodTo,
    filter,
    search,
    status,
    container,
    route,
    hasInvoice,
    hasUpd,
    amountFrom,
    amountTo,
    completedFrom,
    completedTo,
    paidFrom,
    paidTo,
    hasFinancing,
    offsetType,
    overdue,
    fastPayout,
    attention,
    discrepancy,
    docsStatus,
    invoiceStatus,
    updStatus,
    activeTrip,
    bottomTab,
  ]);

  useEffect(() => {
    if (!activeTrip) {
      setDetail(null);
      setDetailError(null);
      setDetailLoading(false);
      return;
    }
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    let cancelled = false;
    fetch(`/api/settlements?tripId=${encodeURIComponent(activeTrip)}`)
      .then(async (r) => {
        const json = await r.json();
        if (cancelled) return;
        if (!r.ok || !json.row) {
          setDetailError(json.error || "Не удалось загрузить детализацию");
          return;
        }
        setDetail(json);
      })
      .catch(() => {
        if (!cancelled) setDetailError("Не удалось загрузить детализацию");
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTrip, detailTick]);

  const liveDetail = detail?.row?.tripId === activeTrip ? detail : null;
  const activeRow = useMemo(
    () => rows.find((r) => r.tripId === activeTrip) || liveDetail?.row || null,
    [rows, activeTrip, liveDetail]
  );
  const tripOpsAll = useMemo(
    () => (liveDetail?.operations?.length ? liveDetail.operations : operations.filter((o) => o.tripId === activeTrip)),
    [liveDetail, operations, activeTrip]
  );
  const tripOps = useMemo(() => (opType ? tripOpsAll.filter((o) => o.type === opType) : tripOpsAll), [tripOpsAll, opType]);

  const extraFilterCount = [
    amountFrom,
    amountTo,
    completedFrom,
    completedTo,
    paidFrom,
    paidTo,
    hasFinancing,
    offsetType,
    overdue,
    fastPayout,
    attention,
    discrepancy,
    docsStatus,
    invoiceStatus,
    updStatus,
    hasInvoice,
    hasUpd,
  ].filter(Boolean).length;

  const chips = useMemo(() => {
    const items: Array<{ key: string; label: string; clear: () => void }> = [];
    if (status) items.push({ key: "status", label: `Статус: ${SETTLEMENT_STATUS_LABELS[status as keyof typeof SETTLEMENT_STATUS_LABELS] || status}`, clear: () => setStatus("") });
    if (container) items.push({ key: "container", label: `Контейнер: ${container}`, clear: () => setContainer("") });
    if (route) items.push({ key: "route", label: `Маршрут: ${route}`, clear: () => setRoute("") });
    if (hasInvoice) items.push({ key: "inv", label: `Счёт: ${hasInvoice === "yes" ? "есть" : "нет"}`, clear: () => setHasInvoice("") });
    if (hasUpd) items.push({ key: "upd", label: `УПД: ${hasUpd === "yes" ? "есть" : "нет"}`, clear: () => setHasUpd("") });
    if (hasFinancing) items.push({ key: "fin", label: `Финансирование: ${hasFinancing === "yes" ? "есть" : "нет"}`, clear: () => setHasFinancing("") });
    if (offsetType) items.push({ key: "off", label: `Зачёт: ${SETTLEMENT_CATEGORY_LABELS[offsetType] || offsetType}`, clear: () => setOffsetType("") });
    if (overdue) items.push({ key: "od", label: overdue === "yes" ? "Есть просрочка" : "Без просрочки", clear: () => setOverdue("") });
    if (fastPayout) items.push({ key: "fp", label: `Быстрая выплата: ${fastPayout === "yes" ? "доступна" : "недоступна"}`, clear: () => setFastPayout("") });
    if (attention) items.push({ key: "att", label: "Требует внимания", clear: () => setAttention("") });
    if (discrepancy) items.push({ key: "disc", label: `Расхождение: ${discrepancy === "yes" ? "есть" : "нет"}`, clear: () => setDiscrepancy("") });
    if (docsStatus) items.push({ key: "docs", label: `Документы: ${docsStatus}`, clear: () => setDocsStatus("") });
    if (search) items.push({ key: "q", label: `Поиск: ${search}`, clear: () => setSearch("") });
    const periodLabel = periodChipCaption(chipPeriod, periodFrom, periodTo);
    if (chipPeriod !== "month") {
      items.push({
        key: "period",
        label: `Период: ${periodLabel}`,
        clear: () => {
          const range = rangeForFleetPeriod("month");
          setChipPeriod("month");
          setPeriodFrom(range.from);
          setPeriodTo(range.to);
        },
      });
    }
    return items;
  }, [
    status,
    container,
    route,
    hasInvoice,
    hasUpd,
    hasFinancing,
    offsetType,
    overdue,
    fastPayout,
    attention,
    discrepancy,
    docsStatus,
    search,
    chipPeriod,
    periodFrom,
    periodTo,
  ]);

  const hasActiveFilters = chips.length > 0 || filter !== "all";

  function resetFilters() {
    setSearch("");
    setFilter("all");
    const range = rangeForFleetPeriod("month");
    setChipPeriod("month");
    setPeriodFrom(range.from);
    setPeriodTo(range.to);
    setStatus("");
    setContainer("");
    setRoute("");
    setHasInvoice("");
    setHasUpd("");
    setAmountFrom("");
    setAmountTo("");
    setCompletedFrom("");
    setCompletedTo("");
    setPaidFrom("");
    setPaidTo("");
    setHasFinancing("");
    setOffsetType("");
    setOverdue("");
    setFastPayout("");
    setAttention("");
    setDiscrepancy("");
    setDocsStatus("");
    setInvoiceStatus("");
    setUpdStatus("");
  }

  function toggleAll() {
    if (rows.every((r) => selected.includes(r.tripId))) setSelected([]);
    else setSelected(rows.map((r) => r.tripId));
  }

  function setTabFromKpi(next: string) {
    setFilter((cur) => (cur === next ? "all" : next));
  }

  async function openQuote(tripIds: string[]) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/settlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview_payout", tripIds }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Выплата недоступна");
        return;
      }
      setQuote(json);
    } finally {
      setSaving(false);
    }
  }

  async function confirmPayout() {
    if (!quote) return;
    setSaving(true);
    try {
      const res = await fetch("/api/settlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "payout", tripIds: quote.tripIds }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Не удалось провести выплату");
        return;
      }
      setQuote(null);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function submitDiscrepancy() {
    if (!activeRow) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.set("action", "discrepancy");
      fd.set("tripId", activeRow.tripId);
      fd.set("amount", discAmount);
      fd.set("description", discText);
      if (discFile) fd.set("file", discFile);
      const res = await fetch("/api/settlements", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Не удалось отправить расхождение");
        return;
      }
      setDiscOpen(false);
      setDiscAmount("");
      setDiscText("");
      setDiscFile(null);
      await load();
      setActiveTrip(activeRow.tripId);
    } finally {
      setSaving(false);
    }
  }

  function exportFile(format: "xlsx" | "pdf") {
    const params = queryParams();
    params.set("format", format);
    window.location.assign(`/api/settlements/export?${params}`);
  }

  const closedBalance = Math.abs(summary.balance) < 0.009;
  const balancePositive = summary.balance >= 0;
  const eligibleSelected = rows.filter((r) => selected.includes(r.tripId) && r.fastPayoutEligible);
  const showSuggestions =
    searchOpen &&
    search.trim().length > 0 &&
    (suggestions.trips.length || suggestions.containers.length || suggestions.routes.length || suggestions.invoices.length || suggestions.upd.length);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Взаиморасчёты</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Прозрачный расчёт с {company?.name || "РУСИНВЕСТ"}: начислено, зачтено, выплачено и текущий баланс.
          </p>
          {summary.updatedAt && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Данные обновлены: {formatDateTime(summary.updatedAt)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/carrier/bank"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-foreground hover:border-brand/40"
          >
            Номинальный счёт
          </Link>
          <Button variant="secondary" size="sm" onClick={() => exportFile("xlsx")}>
            <FileSpreadsheet size={14} /> Excel
          </Button>
          <Button variant="secondary" size="sm" onClick={() => exportFile("pdf")}>
            <Download size={14} /> PDF
          </Button>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-5">
        {loading && !summary.updatedAt ? (
          Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-[92px] animate-pulse rounded-2xl border border-border bg-muted/40" />)
        ) : (
          <>
            <button type="button" onClick={() => setFilter("all")} className="text-left">
              <Kpi title="Начислено" value={summary.accrued} hint="за выбранный период" icon={<Wallet size={18} />} />
            </button>
            <button type="button" onClick={() => setTabFromKpi("available")} className="text-left">
              <Kpi title="Доступно к выплате" value={summary.available} hint="на текущий момент" active={filter === "available"} icon={<Banknote size={18} />} />
            </button>
            <button type="button" onClick={() => setTabFromKpi("paid")} className="text-left">
              <Kpi title="Выплачено" value={summary.paid} hint="за выбранный период" active={filter === "paid"} icon={<CheckCircle2 size={18} />} />
            </button>
            <button type="button" onClick={() => setTabFromKpi("offsets")} className="text-left">
              <Kpi
                title="Финансирование и зачёты"
                value={summary.offsets}
                hint={`за период · ГСМ ${formatCurrency(summary.gsm)}`}
                active={filter === "offsets"}
                icon={<SlidersHorizontal size={18} />}
              />
            </button>
            <div className="rounded-2xl bg-brand px-4 py-3.5 text-white shadow-md shadow-brand/20">
              <p className="text-[11px] uppercase tracking-wide text-white/70">Баланс с РУСИНВЕСТ</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {closedBalance ? "0 ₽" : `${balancePositive ? "+" : "−"}${formatCurrency(Math.abs(summary.balance)).replace("−", "")}`}
              </p>
              <p className="mt-1 text-xs text-white/80">
                {closedBalance ? "баланс закрыт" : balancePositive ? "в вашу пользу" : "в пользу РУСИНВЕСТ"}
              </p>
              <p className="mt-0.5 text-[11px] text-white/70">
                {summary.isCurrentPeriod ? "на текущий момент" : `на ${formatDate(summary.balanceAsOf)}`}
              </p>
            </div>
          </>
        )}
      </div>

      <div className="flex flex-col gap-3 xl:flex-row">
        <div className="flex flex-1 flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-border bg-surface px-4 py-3 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Расшифровка баланса</span>
          <FormulaBtn onClick={() => setBottomTab("ops")}>{formatCurrency(summary.openingBalance)}</FormulaBtn>
          <span>+</span>
          <FormulaBtn onClick={() => setFilter("all")}>Начислено {formatCurrency(summary.accrued)}</FormulaBtn>
          <span>−</span>
          <FormulaBtn onClick={() => setTabFromKpi("paid")}>Выплачено {formatCurrency(summary.paid)}</FormulaBtn>
          <span>−</span>
          <FormulaBtn onClick={() => setTabFromKpi("offsets")}>Зачёты {formatCurrency(summary.offsets)}</FormulaBtn>
          {Math.abs(summary.adjustments) > 0.009 && (
            <>
              <span>±</span>
              <FormulaBtn onClick={() => setBottomTab("ops")}>Корректировки {formatCurrency(summary.adjustments)}</FormulaBtn>
            </>
          )}
          <span>=</span>
          <span className={cn("font-semibold tabular-nums", closedBalance ? "text-foreground" : balancePositive ? "text-brand" : "text-red-600")}>
            {formatCurrency(summary.closingBalance)}
          </span>
        </div>
        <div className="flex min-w-[260px] items-center justify-between gap-3 rounded-2xl border border-brand/20 bg-brand/5 px-4 py-3">
          <div>
            <p className="text-[11px] text-muted-foreground">Доступно получить сегодня</p>
            <p className="text-lg font-bold tabular-nums text-brand">{formatCurrency(summary.availableToday)}</p>
          </div>
          <Button
            size="sm"
            disabled={!canManage || summary.availableToday <= 0 || saving}
            onClick={() => openQuote(rows.filter((r) => r.fastPayoutEligible).map((r) => r.tripId))}
          >
            <Banknote size={14} /> Получить деньги сейчас
          </Button>
        </div>
      </div>

      {(attentionCounts.overdue || attentionCounts.awaitingDocs || attentionCounts.discrepancy) > 0 && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-full border border-border px-3 py-1 text-xs hover:border-brand/40" onClick={() => { setFilter("attention"); setOverdue("yes"); }}>
            Просроченные выплаты — {attentionCounts.overdue}
          </button>
          <button type="button" className="rounded-full border border-border px-3 py-1 text-xs hover:border-brand/40" onClick={() => { setFilter("attention"); setStatus("awaiting_docs"); }}>
            Требуются документы — {attentionCounts.awaitingDocs}
          </button>
          <button type="button" className="rounded-full border border-border px-3 py-1 text-xs hover:border-brand/40" onClick={() => { setFilter("attention"); setDiscrepancy("yes"); }}>
            Финансовые расхождения — {attentionCounts.discrepancy}
          </button>
        </div>
      )}

      {financingGroups.some((g) => g.received > 0.009) && (
        <div className="grid gap-3 md:grid-cols-2">
          {financingGroups.map((g) => (
            <Link key={g.id} href={g.href} className="rounded-2xl border border-border bg-surface px-4 py-3 text-sm hover:border-brand/40">
              <p className="font-medium">{g.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Выдано {formatCurrency(g.received)} · Зачтено {formatCurrency(g.repaid)} · Осталось {formatCurrency(g.leftover)}
              </p>
            </Link>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <div className="relative min-w-[16rem] flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
            placeholder="Поиск: рейс, контейнер, маршрут, сумма, № счёта / УПД…"
            className="w-full rounded-xl border border-border bg-surface py-2.5 pl-9 pr-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
          />
          {showSuggestions && (
            <div className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-border bg-surface p-1 shadow-lg">
              <SuggestGroup title="Рейсы" items={suggestions.trips.map((t) => ({ key: t.tripId, label: `${t.orderNumber} · ${t.route}` }))} onPick={(label) => setSearch(label.split(" · ")[0])} />
              <SuggestGroup title="Контейнеры" items={suggestions.containers.map((v) => ({ key: v, label: v }))} onPick={setSearch} />
              <SuggestGroup title="Маршруты" items={suggestions.routes.map((v) => ({ key: v, label: v }))} onPick={setSearch} />
              <SuggestGroup title="Счета" items={suggestions.invoices.map((v) => ({ key: v, label: v }))} onPick={setSearch} />
              <SuggestGroup title="УПД" items={suggestions.upd.map((v) => ({ key: v, label: v }))} onPick={setSearch} />
            </div>
          )}
        </div>
        <FleetPeriodChips
          size="sm"
          period={chipPeriod}
          from={periodFrom}
          to={periodTo}
          onChange={(next) => {
            setChipPeriod(next.period);
            setPeriodFrom(next.from);
            setPeriodTo(next.to);
          }}
        />
        <select className={compactSelect} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Статус</option>
          {SETTLEMENT_STATUSES.map((id) => (
            <option key={id} value={id}>
              {SETTLEMENT_STATUS_LABELS[id]}
            </option>
          ))}
        </select>
        <select className={compactSelect} value={container} onChange={(e) => setContainer(e.target.value)}>
          <option value="">Контейнер</option>
          {facets.containers.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select className={compactSelect} value={route} onChange={(e) => setRoute(e.target.value)}>
          <option value="">Маршрут</option>
          {facets.routes.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <div className="relative">
          <button type="button" onClick={() => setMoreOpen((v) => !v)} className="inline-flex h-[42px] items-center gap-1.5 px-2 text-sm text-muted-foreground hover:text-brand">
            <SlidersHorizontal size={14} /> Ещё фильтры{extraFilterCount ? ` ${extraFilterCount}` : ""}
          </button>
          {moreOpen && (
            <div className="absolute right-0 top-11 z-30 w-72 space-y-2 rounded-xl border border-border bg-surface p-3 shadow-lg">
              <div className="flex gap-2">
                <input className={compactSelect + " w-full"} placeholder="Сумма от" value={amountFrom} onChange={(e) => setAmountFrom(e.target.value)} />
                <input className={compactSelect + " w-full"} placeholder="До" value={amountTo} onChange={(e) => setAmountTo(e.target.value)} />
              </div>
              <DateInput value={completedFrom} onChange={(e) => setCompletedFrom(e.target.value)} className="w-full" title="Рейс с" label="Дата рейса с" />
              <DateInput value={completedTo} onChange={(e) => setCompletedTo(e.target.value)} className="w-full" title="Рейс по" label="Дата рейса по" />
              <DateInput value={paidFrom} onChange={(e) => setPaidFrom(e.target.value)} className="w-full" title="Выплата с" label="Дата выплаты с" />
              <DateInput value={paidTo} onChange={(e) => setPaidTo(e.target.value)} className="w-full" title="Выплата по" label="Дата выплаты по" />
              <select className={compactSelect + " w-full"} value={hasInvoice} onChange={(e) => setHasInvoice(e.target.value)}>
                <option value="">Наличие счёта</option>
                <option value="yes">Есть</option>
                <option value="no">Нет</option>
              </select>
              <select className={compactSelect + " w-full"} value={hasUpd} onChange={(e) => setHasUpd(e.target.value)}>
                <option value="">Наличие УПД</option>
                <option value="yes">Есть</option>
                <option value="no">Нет</option>
              </select>
              <select className={compactSelect + " w-full"} value={hasFinancing} onChange={(e) => setHasFinancing(e.target.value)}>
                <option value="">Наличие финансирования</option>
                <option value="yes">Есть</option>
                <option value="no">Нет</option>
              </select>
              <select className={compactSelect + " w-full"} value={offsetType} onChange={(e) => setOffsetType(e.target.value)}>
                <option value="">Тип зачёта</option>
                {OFFSET_TYPES.map((id) => (
                  <option key={id} value={id}>
                    {SETTLEMENT_CATEGORY_LABELS[id]}
                  </option>
                ))}
              </select>
              <select className={compactSelect + " w-full"} value={overdue} onChange={(e) => setOverdue(e.target.value)}>
                <option value="">Просрочка</option>
                <option value="yes">Есть просрочка</option>
                <option value="no">Без просрочки</option>
              </select>
              <select className={compactSelect + " w-full"} value={fastPayout} onChange={(e) => setFastPayout(e.target.value)}>
                <option value="">Быстрая выплата</option>
                <option value="yes">Доступна</option>
                <option value="no">Недоступна</option>
              </select>
              <select className={compactSelect + " w-full"} value={attention} onChange={(e) => setAttention(e.target.value)}>
                <option value="">Требует внимания</option>
                <option value="yes">Да</option>
                <option value="no">Нет</option>
              </select>
              <select className={compactSelect + " w-full"} value={discrepancy} onChange={(e) => setDiscrepancy(e.target.value)}>
                <option value="">Расхождение</option>
                <option value="yes">Есть</option>
                <option value="no">Нет</option>
              </select>
              <select className={compactSelect + " w-full"} value={docsStatus} onChange={(e) => setDocsStatus(e.target.value)}>
                <option value="">Документы по рейсу</option>
                <option value="confirmed">Подтверждены</option>
                <option value="not_uploaded">Ждут документы</option>
                <option value="incomplete">Ждут документы</option>
                <option value="under_review">На проверке</option>
                <option value="needs_correction">Требуют исправления</option>
              </select>
              <select className={compactSelect + " w-full"} value={invoiceStatus} onChange={(e) => setInvoiceStatus(e.target.value)}>
                <option value="">Счёт</option>
                <option value="черновик">Черновик</option>
                <option value="отправлен">Отправлен</option>
                <option value="на проверке">На проверке</option>
                <option value="принят">Принят</option>
                <option value="требует исправления">Требует исправления</option>
              </select>
              <select className={compactSelect + " w-full"} value={updStatus} onChange={(e) => setUpdStatus(e.target.value)}>
                <option value="">УПД</option>
                <option value="черновик">Черновик</option>
                <option value="отправлен">Отправлен</option>
                <option value="на проверке">На проверке</option>
                <option value="принят">Принят</option>
                <option value="требует исправления">Требует исправления</option>
              </select>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={resetFilters}
          disabled={!hasActiveFilters}
          className="inline-flex h-[42px] items-center gap-1.5 px-2 text-sm text-muted-foreground hover:text-brand disabled:opacity-40"
        >
          <RotateCcw size={14} /> Сбросить
        </button>
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button key={c.key} type="button" className="rounded-full border border-border px-2.5 py-1 text-[11px]" onClick={c.clear}>
              {c.label} ×
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {SETTLEMENT_QUICK_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-medium",
              filter === f.id ? "border-brand bg-brand text-white" : "border-border text-muted-foreground hover:border-brand/40"
            )}
          >
            {f.label} ({counts[f.id] ?? 0})
          </button>
        ))}
      </div>

      {error && <div className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-2.5 text-sm text-orange-800">{error}</div>}

      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-sm">
          <span>Выбрано: {selected.length}</span>
          {canManage && eligibleSelected.length > 0 && (
            <Button size="sm" onClick={() => openQuote(eligibleSelected.map((r) => r.tripId))} disabled={saving}>
              Получить деньги сейчас ({eligibleSelected.length})
            </Button>
          )}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
          <table className="w-full min-w-[1280px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-3">
                  <input type="checkbox" className="accent-brand" checked={rows.length > 0 && rows.every((r) => selected.includes(r.tripId))} onChange={toggleAll} />
                </th>
                <th className="px-3 py-3 font-medium">№ рейса</th>
                <th className="px-3 py-3 font-medium">Контейнер</th>
                <th className="px-3 py-3 font-medium">Маршрут</th>
                <th className="px-3 py-3 font-medium">Дата завершения</th>
                <th className="px-3 py-3 font-medium">Начислено</th>
                <th className="px-3 py-3 font-medium">Финансирование / зачёты</th>
                <th className="px-3 py-3 font-medium">Выплачено</th>
                <th className="px-3 py-3 font-medium">Остаток</th>
                <th className="px-3 py-3 font-medium">Плановая дата выплаты</th>
                <th className="px-3 py-3 font-medium">Статус</th>
                <th className="px-3 py-3 font-medium">Действия</th>
              </tr>
            </thead>
            <tbody>
              {loading &&
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={`sk-${i}`}>
                    <td colSpan={12} className="px-3 py-3">
                      <div className="h-8 animate-pulse rounded-lg bg-muted/50" />
                    </td>
                  </tr>
                ))}
              {!loading &&
                rows.map((r) => (
                  <tr
                    key={r.tripId}
                    className={cn("cursor-pointer border-b border-border/60 hover:bg-surface-hover/70", activeTrip === r.tripId && "bg-brand/5")}
                    onClick={() => {
                      setActiveTrip(r.tripId);
                      setBottomTab("trip");
                    }}
                  >
                    <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        className="accent-brand"
                        checked={selected.includes(r.tripId)}
                        onChange={() => setSelected((prev) => (prev.includes(r.tripId) ? prev.filter((id) => id !== r.tripId) : [...prev, r.tripId]))}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <button type="button" className="font-medium text-brand hover:underline">
                        {r.orderNumber}
                      </button>
                    </td>
                    <td className="px-3 py-3">{r.container}</td>
                    <td className="max-w-[220px] truncate px-3 py-3" title={r.route}>
                      {r.route}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">{formatDate(r.completedAt)}</td>
                    <td className="px-3 py-3 tabular-nums">{formatCurrency(r.accrued)}</td>
                    <td className="px-3 py-3 tabular-nums">
                      {formatCurrency(r.offsets)}
                      {r.offsetBreakdown[0] && (
                        <div className="text-[11px] text-muted-foreground">{r.offsetBreakdown.map((o) => o.label).join(" · ")}</div>
                      )}
                    </td>
                    <td className="px-3 py-3 tabular-nums">{formatCurrency(r.paid)}</td>
                    <td className="px-3 py-3 tabular-nums font-medium">{formatCurrency(r.remaining)}</td>
                    <td className="px-3 py-3 text-xs">{payoutLabel(r)}</td>
                    <td className="px-3 py-3">
                      <Badge status={r.status} label={r.statusLabel} />
                    </td>
                    <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                      <div className="relative flex items-center gap-1">
                        <Link href={r.tripHref} className={ICON_BTN} title="Открыть рейс">
                          <ExternalLink size={14} />
                        </Link>
                        <Link href={r.docs.href} className={ICON_BTN} title="Документы">
                          <FileText size={14} />
                        </Link>
                        <button type="button" className={ICON_BTN} onClick={() => setMenuFor(menuFor === r.tripId ? null : r.tripId)}>
                          <MoreHorizontal size={14} />
                        </button>
                        {menuFor === r.tripId && (
                          <div className="absolute right-0 top-9 z-20 w-56 rounded-xl border border-border bg-surface p-1 shadow-lg">
                            {r.fastPayoutEligible && canManage && (
                              <button
                                type="button"
                                className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover"
                                onClick={() => {
                                  setMenuFor(null);
                                  openQuote([r.tripId]);
                                }}
                              >
                                Получить деньги сейчас
                              </button>
                            )}
                            {r.bankOpHref && (
                              <Link href={r.bankOpHref} className="block rounded-lg px-3 py-2 text-xs hover:bg-surface-hover">
                                Посмотреть операцию
                              </Link>
                            )}
                            <button
                              type="button"
                              className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover"
                              onClick={() => {
                                setActiveTrip(r.tripId);
                                setDiscOpen(true);
                                setMenuFor(null);
                              }}
                            >
                              Сообщить о расхождении
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              {!loading && !rows.length && (
                <tr>
                  <td colSpan={12} className="px-3 py-10 text-center text-sm text-muted-foreground">
                    <p className="font-medium text-foreground">По выбранным условиям ничего не найдено</p>
                    <p className="mt-1">Попробуйте изменить параметры или сбросить фильтры.</p>
                    <button type="button" className="mt-2 text-brand hover:underline" onClick={resetFilters}>
                      Сбросить фильтры
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <aside className="rounded-2xl border border-border bg-surface p-4">
          {!activeRow && <p className="text-sm text-muted-foreground">Выберите рейс, чтобы увидеть расшифровку взаиморасчёта.</p>}
          {activeRow && <TripSummary row={activeRow} detail={liveDetail} canManage={canManage} saving={saving} onPayout={() => openQuote([activeRow.tripId])} onDisc={() => setDiscOpen(true)} onFull={() => setFullOpen(true)} />}
        </aside>
      </div>

      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="mb-3 flex flex-wrap items-center gap-4 border-b border-border">
          <button
            type="button"
            className={cn("pb-2 text-sm", bottomTab === "trip" ? "border-b-2 border-brand font-semibold" : "text-muted-foreground")}
            onClick={() => setBottomTab("trip")}
          >
            Детализация рейса
          </button>
          <button
            type="button"
            className={cn("pb-2 text-sm", bottomTab === "ops" ? "border-b-2 border-brand font-semibold" : "text-muted-foreground")}
            onClick={() => setBottomTab("ops")}
          >
            Операции{activeTrip ? ` ${tripOpsAll.length}` : ""}
          </button>
        </div>
        {!activeTrip && (
          <div className="py-8 text-center">
            <p className="font-medium">Выберите рейс</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Выберите строку в таблице выше, чтобы увидеть начисления, зачёты, выплаты, документы и остаток.
            </p>
          </div>
        )}
        {activeTrip && detailLoading && (
          <div className="space-y-2 py-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-8 animate-pulse rounded-lg bg-muted/50" />
            ))}
          </div>
        )}
        {activeTrip && detailError && !detailLoading && (
          <div className="py-8 text-center text-sm">
            <p className="font-medium">Не удалось загрузить детализацию</p>
            <button type="button" className="mt-2 text-brand hover:underline" onClick={() => setDetailTick((n) => n + 1)}>
              Повторить
            </button>
          </div>
        )}
        {activeTrip && !detailLoading && !detailError && bottomTab === "trip" && activeRow && (
          <TripDetailBody row={activeRow} detail={liveDetail} canManage={canManage} saving={saving} onPayout={() => openQuote([activeRow.tripId])} />
        )}
        {activeTrip && !detailLoading && bottomTab === "ops" && (
          <div>
            <div className="mb-3 flex flex-wrap gap-2">
              <select className={compactSelect} value={opType} onChange={(e) => setOpType(e.target.value)}>
                <option value="">Тип операции</option>
                {Object.entries(OPERATION_TYPE_LABELS).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <OpsTable
              ops={tripOps}
              emptyTitle="По этому рейсу пока нет финансовых операций"
              emptyText="Начисления, выплаты, зачёты и корректировки появятся здесь после проведения соответствующих операций."
            />
          </div>
        )}
      </div>

      <DialogModal
        open={fullOpen}
        onClose={() => setFullOpen(false)}
        title={activeRow ? `Взаиморасчёт ${activeRow.orderNumber}` : "Детализация"}
        width={720}
      >
        {activeRow && <TripDetailBody row={activeRow} detail={liveDetail} canManage={canManage} saving={saving} onPayout={() => openQuote([activeRow.tripId])} />}
      </DialogModal>

      <DialogModal
        open={Boolean(quote)}
        onClose={() => setQuote(null)}
        title="Быстрая выплата"
        width={480}
        footer={
          quote ? (
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setQuote(null)}>
                Отмена
              </Button>
              <Button onClick={confirmPayout} disabled={saving || quote.net <= 0}>
                Вы получите сегодня {formatCurrency(quote.net)}
              </Button>
            </div>
          ) : null
        }
      >
        {quote && (
          <div className="space-y-2 text-sm">
            {quote.lines.map((l) => (
              <div key={l.label} className="flex justify-between gap-3">
                <span className="text-muted-foreground">{l.label}</span>
                <span className={cn("tabular-nums font-medium", moneyClass(l.amount))}>{formatCurrency(l.amount)}</span>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              Режим: {quote.mode === "automatic" ? "автоматическая выплата" : "по запросу перевозчика"}. Удержания не скрываются.{" "}
              <Link href="/carrier/bank" className="text-brand hover:underline">
                Номинальный счёт
              </Link>
            </p>
          </div>
        )}
      </DialogModal>

      <DialogModal
        open={discOpen}
        onClose={() => setDiscOpen(false)}
        title="Сообщить о расхождении"
        width={480}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDiscOpen(false)}>
              Отмена
            </Button>
            <Button onClick={submitDiscrepancy} disabled={saving}>
              Отправить
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-sm">
          <label className="block">
            <span className="mb-1 block text-muted-foreground">Спорная сумма, ₽</span>
            <input type="number" value={discAmount} onChange={(e) => setDiscAmount(e.target.value)} className="w-full rounded-xl border border-border px-3 py-2" />
          </label>
          <label className="block">
            <span className="mb-1 block text-muted-foreground">Описание ошибки</span>
            <textarea value={discText} onChange={(e) => setDiscText(e.target.value)} rows={4} className="w-full rounded-xl border border-border px-3 py-2" />
          </label>
          <label className="block">
            <span className="mb-1 block text-muted-foreground">Подтверждающий документ</span>
            <input type="file" onChange={(e) => setDiscFile(e.target.files?.[0] || null)} />
          </label>
        </div>
      </DialogModal>
    </div>
  );
}

function FormulaBtn({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="font-semibold tabular-nums text-foreground hover:text-brand">
      {children}
    </button>
  );
}

function Kpi({ title, value, hint, active, icon }: { title: string; value: number; hint: string; active?: boolean; icon?: ReactNode }) {
  return (
    <div className={cn("rounded-2xl border bg-surface px-4 py-3.5 shadow-sm", active ? "border-brand ring-2 ring-brand/20" : "border-border")}>
      <div className="flex items-start gap-2.5">
        {icon && <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand/10 text-brand">{icon}</span>}
        <div className="min-w-0">
          <p className="text-[11px] text-muted-foreground">{title}</p>
          <p className="mt-1 text-xl font-bold tabular-nums">{formatCurrency(value)}</p>
        </div>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>
    </div>
  );
}

function SuggestGroup({
  title,
  items,
  onPick,
}: {
  title: string;
  items: Array<{ key: string; label: string }>;
  onPick: (value: string) => void;
}) {
  if (!items.length) return null;
  return (
    <div className="p-1">
      <p className="px-2 py-1 text-[10px] uppercase tracking-wide text-muted-foreground">{title}</p>
      {items.map((item) => (
        <button key={item.key} type="button" className="block w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-surface-hover" onMouseDown={() => onPick(item.label)}>
          {item.label}
        </button>
      ))}
    </div>
  );
}

function Section({ title, total, children }: { title: string; total: number; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs font-semibold">
        <span>{title}</span>
        <span className={cn("tabular-nums", moneyClass(total))}>{formatCurrency(total)}</span>
      </div>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function Line({ label, amount, href }: { label: string; amount: number; href?: string | null }) {
  const inner = (
    <div className="flex justify-between gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn("tabular-nums", moneyClass(amount))}>{formatCurrency(amount)}</span>
    </div>
  );
  if (href) {
    return (
      <Link href={href} className="block hover:text-brand">
        {inner}
      </Link>
    );
  }
  return inner;
}

function NextActionBlock({ row }: { row: Row }) {
  const action = row.nextAction;
  if (!action && !row.unavailableReason) return null;
  return (
    <div className="rounded-xl border border-brand/20 bg-brand/5 px-3 py-2 text-xs">
      <p className="font-semibold">Следующее действие</p>
      <p className="mt-0.5">{action?.label || row.unavailableReason}</p>
      {action?.due && <p className="text-muted-foreground">до {formatDate(action.due)}</p>}
      {action?.owner && <p className="text-muted-foreground">Ответственный: {action.owner}</p>}
      {row.unavailableReason && action?.label !== row.unavailableReason && (
        <p className="mt-1 text-amber-800">{row.unavailableReason}</p>
      )}
    </div>
  );
}

function TripSummary({
  row,
  detail,
  canManage,
  saving,
  onPayout,
  onDisc,
  onFull,
}: {
  row: Row;
  detail: Detail | null;
  canManage: boolean;
  saving: boolean;
  onPayout: () => void;
  onDisc: () => void;
  onFull: () => void;
}) {
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-brand">{row.orderNumber}</p>
          <p className="text-xs text-muted-foreground">{row.route}</p>
          <p className="text-xs text-muted-foreground">{row.container}</p>
        </div>
        <Badge status={row.status} label={row.statusLabel} />
      </div>
      <Section title="Начисления" total={row.accrued}>
        <Line label="Перевозка" amount={row.transport} />
        <Line label="Простой" amount={row.idle} />
        <Line label="Доп. услуги" amount={row.extras} />
      </Section>
      <Section title="Зачёты и удержания" total={-row.offsets}>
        {row.offsetBreakdown.length ? row.offsetBreakdown.map((o) => <Line key={o.category} label={o.label} amount={-o.amount} href={o.href} />) : <p className="text-xs text-muted-foreground">Нет подтверждённых зачётов</p>}
      </Section>
      <div className="rounded-xl bg-brand/10 px-3 py-2.5">
        <p className="text-[11px] text-muted-foreground">Осталось получить</p>
        <p className="font-semibold text-brand">{formatCurrency(row.remaining)}</p>
      </div>
      <NextActionBlock row={row} />
      {row.fastPayoutEligible && canManage && (
        <Button className="w-full" size="sm" onClick={onPayout} disabled={saving}>
          Получить деньги сейчас
        </Button>
      )}
      <Button variant="secondary" className="w-full" size="sm" onClick={onFull}>
        Открыть полную детализацию
      </Button>
      <Button
        variant="secondary"
        className="w-full"
        size="sm"
        onClick={onDisc}
        disabled={Boolean(detail?.discrepancy && OPEN_DISCREPANCY_STATUSES.has(detail.discrepancy.status))}
      >
        <AlertTriangle size={14} /> Сообщить о расхождении
      </Button>
    </div>
  );
}

function TripDetailBody({
  row,
  detail,
  canManage,
  saving,
  onPayout,
}: {
  row: Row;
  detail: Detail | null;
  canManage: boolean;
  saving: boolean;
  onPayout: () => void;
}) {
  const payments = detail?.payments?.filter((p) => p.amount && p.method !== "fast_payout_fee") || [];
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-3 text-sm">
        <div>
          <p className="font-semibold">{row.orderNumber}</p>
          <p className="text-xs text-muted-foreground">
            {row.container} · {row.route}
          </p>
          <Badge status={row.status} label={row.statusLabel} />
        </div>
        <Section title="Начисления" total={row.accrued}>
          <Line label="Перевозка" amount={row.transport} />
          <Line label="Простой" amount={row.idle} />
          <Line label="Дополнительные услуги" amount={row.extras} />
        </Section>
        <Section title="Зачёты и удержания" total={-row.offsets}>
          {row.offsetBreakdown.length ? (
            row.offsetBreakdown.map((o) => <Line key={o.category} label={o.label} amount={-o.amount} href={o.href} />)
          ) : (
            <p className="text-xs text-muted-foreground">Нет подтверждённых зачётов</p>
          )}
        </Section>
        <Section title="Выплаты" total={-row.paid}>
          {payments.map((p) => (
            <Line key={p.id} label={`${formatDate(p.at)}${p.documentNumber ? ` · ${p.documentNumber}` : ""} · исполнен`} amount={-p.amount} href={p.bankOpHref} />
          ))}
          {!payments.length && <Line label="Выплачено" amount={-row.paid} href={row.bankOpHref} />}
        </Section>
        <div className="rounded-xl bg-brand/10 px-3 py-2.5">
          <p className="text-[11px] text-muted-foreground">{row.remaining <= 0.009 ? "Осталось получить" : "РУСИНВЕСТ должен вам"}</p>
          <p className="font-semibold text-brand">{formatCurrency(row.remaining)}</p>
        </div>
      </div>
      <div className="space-y-3 text-sm">
        <Link href={row.docs.href} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs hover:border-brand/40">
          <span>Документы по рейсу</span>
          <span className="text-muted-foreground">{row.docs.text}</span>
        </Link>
        {row.invoiceLabel && (
          <Link href="/carrier/invoices" className="block rounded-lg border border-border px-3 py-2 text-xs hover:border-brand/40">
            {row.invoiceLabel}
          </Link>
        )}
        {row.updLabel && (
          <Link href="/carrier/invoices" className="block rounded-lg border border-border px-3 py-2 text-xs hover:border-brand/40">
            {row.updLabel}
          </Link>
        )}
        <NextActionBlock row={row} />
        {row.fastPayoutEligible && canManage ? (
          <Button className="w-full" size="sm" onClick={onPayout} disabled={saving}>
            Получить деньги сейчас
          </Button>
        ) : (
          row.unavailableReason && <p className="text-xs text-amber-800">{row.unavailableReason}</p>
        )}
        {detail?.discrepancy && (
          <div className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs">
            <p className="font-medium">Разбирательство · {DISCREPANCY_STATUS_LABELS[detail.discrepancy.status] || detail.discrepancy.status}</p>
            <p>{detail.discrepancy.description}</p>
            {detail.discrepancy.assignedTo && <p>Ответственный: {detail.discrepancy.assignedTo}</p>}
            <ol className="mt-1 space-y-0.5 text-muted-foreground">
              {detail.discrepancy.events.map((e) => (
                <li key={e.id}>
                  {formatDateTime(e.at)} · {e.actor} · {DISCREPANCY_EVENT_LABELS[e.action] || e.action}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}

function OpsTable({ ops, emptyTitle, emptyText }: { ops: Operation[]; emptyTitle?: string; emptyText?: string }) {
  if (!ops.length) {
    return (
      <div className="py-6 text-center text-sm text-muted-foreground">
        <p className="font-medium text-foreground">{emptyTitle || "Нет операций"}</p>
        {emptyText && <p className="mt-1">{emptyText}</p>}
      </div>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="py-2 pr-3">Дата и время</th>
            <th className="py-2 pr-3">Тип операции</th>
            <th className="py-2 pr-3">Рейс / документ</th>
            <th className="py-2 pr-3">Описание</th>
            <th className="py-2 pr-3">Сумма</th>
            <th className="py-2 pr-3">Баланс после операции</th>
          </tr>
        </thead>
        <tbody>
          {ops.map((op) => (
            <tr key={op.id} className="border-t border-border/60">
              <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(op.at)}</td>
              <td className="py-2 pr-3">
                {op.typeLabel}
                <span className="block text-[11px] text-muted-foreground">{op.categoryLabel}</span>
              </td>
              <td className="py-2 pr-3">
                {op.tripId ? (
                  <Link href={`/carrier/trips/${op.tripId}`} className="text-brand hover:underline">
                    {op.orderNumber}
                  </Link>
                ) : (
                  "—"
                )}
              </td>
              <td className="max-w-[320px] truncate py-2 pr-3" title={op.description}>
                {op.href ? (
                  <Link href={op.href} className="hover:text-brand">
                    {op.description}
                  </Link>
                ) : (
                  op.description
                )}
                {op.bankOpHref && (
                  <Link href={op.bankOpHref} className="ml-2 text-[11px] text-brand hover:underline">
                    Посмотреть операцию
                  </Link>
                )}
              </td>
              <td className={cn("py-2 pr-3 tabular-nums", moneyClass(op.amount))}>{formatCurrency(op.amount)}</td>
              <td className="py-2 pr-3 tabular-nums font-medium">{formatCurrency(op.balanceAfter)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
