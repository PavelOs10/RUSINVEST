"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Truck,
  X,
} from "lucide-react";
import { Badge, Button, Input, Select } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { DialogModal } from "@/components/ui/dialog-modal";
import { FileDropzone, type DropFile } from "@/components/ui/file-dropzone";
import { FleetPeriodChips } from "@/components/features/fleet-period-chips";
import { type FleetSummaryPeriodKey } from "@/lib/fleet-summary-period";
import { GenerateInvoiceButton } from "@/components/features/generate-invoice-button";
import { DocumentViewer } from "@/components/features/document-viewer";
import { DeletionBanner } from "@/components/features/trash-page";
import { formatOrderRoute, formatVehiclePlate } from "@/lib/order-options";
import { formatDate, formatDateTime } from "@/lib/utils";
import { rejectedDocumentHint } from "@/lib/document-status";
import {
  DOC_SLOT_STATUS_LABELS,
  FINANCIAL_READINESS_LABELS,
  ORIGINAL_STATE_OPTIONS,
  ORIGINAL_STATUS_OPTIONS,
  computeFinancialReadiness,
  computeTripKit,
  computeTripNextAction,
  customerNameFromOrder,
  shortPersonName,
  type FinancialReadiness,
  type KitDoc,
  type TripKitStatus,
} from "@/lib/trip-document-kit";
import { cn } from "@/lib/utils";

export type CarrierTripDoc = KitDoc & {
  id: string;
  documentType: string;
  fileName: string;
  mimeType?: string | null;
  verificationStatus?: string | null;
  reviewComment?: string | null;
  documentNumber?: string | null;
  title?: string | null;
  uploadedAt?: string | null;
  version?: number | null;
  originalStatus?: string | null;
  originalRequired?: boolean | null;
  courierService?: string | null;
  trackingNumber?: string | null;
  originalSentAt?: string | null;
  originalReceivedAt?: string | null;
  uploadedBy?: { fullName: string } | null;
  versions?: Array<{
    version: number;
    fileName: string;
    verificationStatus: string;
    uploadedAt?: string | Date | null;
  }>;
};

export type CarrierTripRow = {
  id: string;
  status: string;
  actualArrivalAt?: string | null;
  createdAt?: string | null;
  order: {
    orderNumber: string;
    orderDirection?: string | null;
    pickupCity: string;
    dropoffCity: string;
    portCode?: string | null;
    customsRegime?: string | null;
    customsAddress?: string | null;
    containerNumbers?: string[] | null;
    requiredDocumentTypes?: string[] | null;
    optionalDocumentTypes?: string[] | null;
    orderSource?: string | null;
    linkedPlatformOrderId?: string | null;
    pickupType?: string | null;
    returnContainerRequired?: boolean | null;
    specialRequirements?: string | null;
    externalCustomerName?: string | null;
    carrierCustomer?: { name?: string | null } | null;
    shipperCompany?: { companyName?: string | null } | null;
  };
  assignedDriver?: { fullName: string } | null;
  assignedVehicle?: { truckNumber: string; displayName?: string | null } | null;
  documents: CarrierTripDoc[];
  invoices?: Array<{ id: string; invoiceNumber: string; status: string; documentKind?: string | null; updNumber?: string | null }>;
};

type TabId = "all" | "incomplete" | "under_review" | "needs_correction" | "confirmed";

const TABS: { id: TabId; label: string; kit: TripKitStatus[] }[] = [
  { id: "all", label: "Все", kit: [] },
  { id: "incomplete", label: "Ждут документов", kit: ["not_uploaded", "incomplete"] },
  { id: "under_review", label: "На проверке", kit: ["under_review"] },
  { id: "needs_correction", label: "Требуют исправления", kit: ["needs_correction"] },
  { id: "confirmed", label: "Готовы", kit: ["confirmed"] },
];

const COLS = [
  { key: "orderNumber", label: "№ рейса / заявки", locked: true },
  { key: "container", label: "№ контейнера", locked: true },
  { key: "customer", label: "Заказчик", locked: false },
  { key: "driver", label: "Водитель", locked: false },
  { key: "vehicle", label: "ТС", locked: false },
  { key: "route", label: "Маршрут", locked: false },
  { key: "completed", label: "Дата завершения", locked: false },
  { key: "kit", label: "Комплект документов", locked: true },
  { key: "status", label: "Статус документов", locked: true },
  { key: "finance", label: "Финансовая готовность", locked: false },
  { key: "next", label: "Следующее действие", locked: false },
  { key: "actions", label: "Действия", locked: true },
] as const;

const FILTER_STORAGE = "rusinvest.trip-docs.v1";

function currentMonthRange() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { from: iso(from), to: iso(to) };
}

function applyPeriodPreset(preset: "today" | "week" | "month" | "quarter") {
  const now = new Date();
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (preset === "today") return { from: iso(now), to: iso(now) };
  if (preset === "week") {
    const from = new Date(now);
    from.setDate(now.getDate() - 6);
    return { from: iso(from), to: iso(now) };
  }
  if (preset === "month") return currentMonthRange();
  const qStart = Math.floor(now.getMonth() / 3) * 3;
  const from = new Date(now.getFullYear(), qStart, 1);
  const to = new Date(now.getFullYear(), qStart + 3, 0);
  return { from: iso(from), to: iso(to) };
}

function dataUpdatedLabel(d: Date) {
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const today = new Date();
  const sameDay =
    d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  return sameDay ? `Данные обновлены: сегодня, ${hh}:${mm}` : `Данные обновлены: ${formatDateTime(d)}`;
}

function kitOf(trip: CarrierTripRow, deadlineHours: number) {
  return computeTripKit({
    order: trip.order,
    documents: trip.documents,
    completedAt: trip.actualArrivalAt,
    deadlineHours,
  });
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function CarrierTripDocumentsPage({
  trips,
  deadlineHours,
  blockPayment,
  canReview,
  invoicesMode,
  initialTripId,
}: {
  trips: CarrierTripRow[];
  deadlineHours: number;
  blockPayment: boolean;
  canReview?: boolean;
  invoicesMode?: boolean;
  initialTripId?: string;
}) {
  const month = currentMonthRange();
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<TabId>(invoicesMode ? "confirmed" : "all");
  const [selected, setSelected] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(initialTripId || null);
  const [preview, setPreview] = useState<{ id: string; fileName: string; mimeType?: string | null; version?: number | null } | null>(null);
  const [dateFrom, setDateFrom] = useState(month.from);
  const [dateTo, setDateTo] = useState(month.to);
  const [docPeriod, setDocPeriod] = useState<FleetSummaryPeriodKey>("month");
  const [customer, setCustomer] = useState("");
  const [route, setRoute] = useState("");
  const [status, setStatus] = useState("");
  const [driverFilter, setDriverFilter] = useState("");
  const [vehicleFilter, setVehicleFilter] = useState("");
  const [financeFilter, setFinanceFilter] = useState("");
  const [originalFilter, setOriginalFilter] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [rejectedOnly, setRejectedOnly] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [colsOpen, setColsOpen] = useState(false);
  const [visible, setVisible] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(COLS.map((c) => [c.key, true]))
  );
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [sortKey, setSortKey] = useState<"completed" | "kit" | "status" | "due">("due");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deadline, setDeadline] = useState(String(deadlineHours));
  const [blockPay, setBlockPay] = useState(blockPayment);
  const [savingSettings, setSavingSettings] = useState(false);
  const [rejectFor, setRejectFor] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(() => new Date());
  const restored = useRef(false);

  const enriched = useMemo(
    () =>
      trips.map((trip) => {
        const kit = kitOf(trip, deadlineHours);
        const finance = computeFinancialReadiness({ kitStatus: kit.kitStatus, invoices: trip.invoices });
        const nextAction = computeTripNextAction({
          kitStatus: kit.kitStatus,
          slots: kit.slots,
          overdueLabel: kit.overdueLabel,
          completedAt: trip.actualArrivalAt,
          deadlineHours,
          ownerDriver: shortPersonName(trip.assignedDriver?.fullName) || null,
          finance,
        });
        return {
          trip,
          kit,
          finance,
          financeLabel: FINANCIAL_READINESS_LABELS[finance],
          nextAction,
          customer: customerNameFromOrder(trip.order),
          containers: (trip.order.containerNumbers || []).filter(Boolean).join(", "),
          route: formatOrderRoute(trip.order),
          vehicle: formatVehiclePlate(trip.assignedVehicle),
          driver: trip.assignedDriver?.fullName || "",
          driverShort: shortPersonName(trip.assignedDriver?.fullName),
        };
      }),
    [trips, deadlineHours]
  );

  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const raw = sessionStorage.getItem(FILTER_STORAGE);
      if (!raw) return;
      const saved = JSON.parse(raw) as Record<string, unknown>;
      if (typeof saved.search === "string") setSearch(saved.search);
      if (typeof saved.tab === "string") setTab(saved.tab as TabId);
      if (typeof saved.dateFrom === "string") setDateFrom(saved.dateFrom);
      if (typeof saved.dateTo === "string") setDateTo(saved.dateTo);
      if (typeof saved.customer === "string") setCustomer(saved.customer);
      if (typeof saved.route === "string") setRoute(saved.route);
      if (typeof saved.status === "string") setStatus(saved.status);
      if (typeof saved.driverFilter === "string") setDriverFilter(saved.driverFilter);
      if (typeof saved.vehicleFilter === "string") setVehicleFilter(saved.vehicleFilter);
      if (typeof saved.financeFilter === "string") setFinanceFilter(saved.financeFilter);
      if (typeof saved.originalFilter === "string") setOriginalFilter(saved.originalFilter);
      if (typeof saved.overdueOnly === "boolean") setOverdueOnly(saved.overdueOnly);
      if (typeof saved.rejectedOnly === "boolean") setRejectedOnly(saved.rejectedOnly);
      if (typeof saved.page === "number") setPage(saved.page);
      if (typeof saved.pageSize === "number") setPageSize(saved.pageSize);
      if (saved.visible && typeof saved.visible === "object") setVisible(saved.visible as Record<string, boolean>);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        FILTER_STORAGE,
        JSON.stringify({
          search,
          tab,
          dateFrom,
          dateTo,
          customer,
          route,
          status,
          driverFilter,
          vehicleFilter,
          financeFilter,
          originalFilter,
          overdueOnly,
          rejectedOnly,
          page,
          pageSize,
          visible,
        })
      );
    } catch {
      /* ignore */
    }
  }, [
    search,
    tab,
    dateFrom,
    dateTo,
    customer,
    route,
    status,
    driverFilter,
    vehicleFilter,
    financeFilter,
    originalFilter,
    overdueOnly,
    rejectedOnly,
    page,
    pageSize,
    visible,
  ]);

  const inPeriod = useMemo(() => {
    return enriched.filter((row) => {
      const day = (row.trip.actualArrivalAt || row.trip.createdAt || "").slice(0, 10);
      if (dateFrom && day && day < dateFrom) return false;
      if (dateTo && day && day > dateTo) return false;
      if (dateFrom && !day) return false;
      return true;
    });
  }, [enriched, dateFrom, dateTo]);

  const scoped = useMemo(() => {
    return inPeriod.filter((row) => {
      if (invoicesMode && !row.kit.financeReady && !row.trip.invoices?.length) return false;
      if (customer && row.customer !== customer) return false;
      if (route && row.route !== route) return false;
      if (driverFilter && row.driver !== driverFilter) return false;
      if (vehicleFilter && row.vehicle !== vehicleFilter) return false;
      if (financeFilter && row.finance !== financeFilter) return false;
      if (originalFilter && row.kit.originalState !== originalFilter) return false;
      if (overdueOnly && !row.kit.overdueHours) return false;
      if (rejectedOnly && row.kit.kitStatus !== "needs_correction") return false;
      return true;
    });
  }, [inPeriod, invoicesMode, customer, route, driverFilter, vehicleFilter, financeFilter, originalFilter, overdueOnly, rejectedOnly]);

  const kpi = useMemo(() => {
    const total = scoped.length;
    const confirmed = scoped.filter((r) => r.kit.kitStatus === "confirmed").length;
    const waiting = scoped.filter((r) => r.kit.kitStatus === "not_uploaded" || r.kit.kitStatus === "incomplete").length;
    const review = scoped.filter((r) => r.kit.kitStatus === "under_review").length;
    const fix = scoped.filter((r) => r.kit.kitStatus === "needs_correction").length;
    const readyForInvoice = scoped.filter((r) => r.finance === "ready_for_invoice").length;
    const pct = (n: number) => (total ? Math.round((n / total) * 100) : null);
    return { total, confirmed, waiting, review, fix, readyForInvoice, pct };
  }, [scoped]);

  const customers = useMemo(() => [...new Set(inPeriod.map((r) => r.customer).filter(Boolean))], [inPeriod]);
  const routes = useMemo(() => [...new Set(inPeriod.map((r) => r.route).filter(Boolean))], [inPeriod]);
  const drivers = useMemo(() => [...new Set(inPeriod.map((r) => r.driver).filter(Boolean))], [inPeriod]);
  const vehicles = useMemo(() => [...new Set(inPeriod.map((r) => r.vehicle).filter(Boolean))], [inPeriod]);

  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scoped;
    return scoped.filter((row) => {
      const hay = [
        row.trip.order.orderNumber,
        row.containers,
        row.customer,
        row.driver,
        row.vehicle,
        row.route,
        row.kit.kitStatusLabel,
        ...row.trip.documents.flatMap((d) => [d.documentNumber, d.fileName, d.title, d.documentType]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [scoped, search]);

  const filtered = useMemo(() => {
    let list = searched;
    if (tab !== "all") {
      const spec = TABS.find((t) => t.id === tab);
      if (spec?.kit.length) list = list.filter((row) => spec.kit.includes(row.kit.kitStatus));
    }
    if (status) list = list.filter((row) => row.kit.kitStatus === status);
    const copy = [...list];
    copy.sort((a, b) => {
      if (sortKey === "kit") return b.kit.ready / Math.max(1, b.kit.total) - a.kit.ready / Math.max(1, a.kit.total);
      if (sortKey === "status") return a.kit.kitStatus.localeCompare(b.kit.kitStatus);
      if (sortKey === "due") {
        const ao = a.kit.overdueHours || (a.kit.kitStatus === "needs_correction" ? 1 : 0);
        const bo = b.kit.overdueHours || (b.kit.kitStatus === "needs_correction" ? 1 : 0);
        if (ao !== bo) return bo - ao;
      }
      return String(b.trip.actualArrivalAt || "").localeCompare(String(a.trip.actualArrivalAt || ""));
    });
    return copy;
  }, [searched, tab, status, sortKey]);

  useEffect(() => {
    setPage(0);
    setUpdatedAt(new Date());
  }, [search, tab, status, customer, route, dateFrom, dateTo, driverFilter, vehicleFilter, financeFilter, originalFilter, overdueOnly, rejectedOnly]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const slice = filtered.slice(page * pageSize, page * pageSize + pageSize);
  const openRow = enriched.find((r) => r.trip.id === openId) || null;

  useEffect(() => {
    if (!openRow) return;
    const belongs = Boolean(preview && openRow.trip.documents.some((d) => d.id === preview.id));
    if (belongs) return;
    const first = openRow.kit.slots.find((s) => s.doc)?.doc as CarrierTripDoc | undefined;
    if (first?.id) {
      setPreview({
        id: first.id,
        fileName: first.fileName || "",
        mimeType: first.mimeType,
        version: first.version,
      });
    }
  }, [openId, openRow, preview]);

  function toggleAll(on: boolean) {
    setSelected(on ? filtered.map((r) => r.trip.id) : []);
  }

  async function zipDocs(ids: string[], name = "documents.zip") {
    const res = await fetch("/api/documents/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (!res.ok) return;
    downloadBlob(await res.blob(), name);
  }

  async function zipTrip(tripId: string, orderNumber: string) {
    const res = await fetch("/api/documents/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tripId }),
    });
    if (!res.ok) return;
    downloadBlob(await res.blob(), `${orderNumber}_documents.zip`);
  }

  function exportExcel(ids: string[]) {
    const tripIds = (ids.length ? ids : filtered.map((r) => r.trip.id)).join(",");
    window.location.assign(`/api/documents/bulk?format=xlsx&tripIds=${encodeURIComponent(tripIds)}`);
  }

  async function approveSet(tripId: string) {
    const res = await fetch("/api/documents/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "approve_set", tripId }),
    });
    if (res.ok) window.location.reload();
  }

  async function review(id: string, verificationStatus: string, reviewComment?: string) {
    const res = await fetch(`/api/documents/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "review", verificationStatus, reviewComment }),
    });
    if (res.ok) window.location.reload();
  }

  async function saveOriginals(id: string, payload: Record<string, string | boolean>) {
    const res = await fetch(`/api/documents/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "originals", ...payload }),
    });
    if (res.ok && payload.originalRequired !== undefined) window.location.reload();
  }

  async function saveSettings() {
    setSavingSettings(true);
    await fetch("/api/companies/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tripDocumentDeadlineHours: Number(deadline) || 72,
        blockPaymentUntilDocsConfirmed: blockPay,
      }),
    });
    setSavingSettings(false);
    setSettingsOpen(false);
    window.location.reload();
  }

  function resetFilters() {
    const range = currentMonthRange();
    setSearch("");
    setTab("all");
    setDateFrom(range.from);
    setDateTo(range.to);
    setCustomer("");
    setRoute("");
    setStatus("");
    setDriverFilter("");
    setVehicleFilter("");
    setFinanceFilter("");
    setOriginalFilter("");
    setOverdueOnly(false);
    setRejectedOnly(false);
  }

  function setTabFromKpi(next: TabId) {
    setTab((cur) => (cur === next && next !== "all" ? "all" : next));
  }

  const extraFilterCount = [
    driverFilter,
    vehicleFilter,
    financeFilter,
    originalFilter,
    overdueOnly ? "1" : "",
    rejectedOnly ? "1" : "",
  ].filter(Boolean).length;
  const hasFilters =
    Boolean(search || customer || route || status || extraFilterCount) ||
    dateFrom !== currentMonthRange().from ||
    dateTo !== currentMonthRange().to ||
    tab !== "all";

  const chips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (customer) chips.push({ key: "customer", label: `Заказчик: ${customer}`, clear: () => setCustomer("") });
  if (route) chips.push({ key: "route", label: `Маршрут: ${route}`, clear: () => setRoute("") });
  if (status) {
    const label = TABS.find((t) => t.kit.includes(status as TripKitStatus))?.label || status;
    chips.push({ key: "status", label: `Статус: ${label}`, clear: () => setStatus("") });
  }
  if (driverFilter) chips.push({ key: "driver", label: `Водитель: ${driverFilter}`, clear: () => setDriverFilter("") });
  if (vehicleFilter) chips.push({ key: "vehicle", label: `ТС: ${vehicleFilter}`, clear: () => setVehicleFilter("") });
  if (financeFilter) {
    chips.push({
      key: "finance",
      label: `Финансы: ${FINANCIAL_READINESS_LABELS[financeFilter as FinancialReadiness] || financeFilter}`,
      clear: () => setFinanceFilter(""),
    });
  }
  if (originalFilter) {
    chips.push({
      key: "original",
      label: `Оригинал: ${ORIGINAL_STATE_OPTIONS.find((o) => o.value === originalFilter)?.label || originalFilter}`,
      clear: () => setOriginalFilter(""),
    });
  }
  if (overdueOnly) chips.push({ key: "overdue", label: "Просроченные документы", clear: () => setOverdueOnly(false) });
  if (rejectedOnly) chips.push({ key: "rejected", label: "Есть отклонённые", clear: () => setRejectedOnly(false) });
  if (dateFrom || dateTo) {
    chips.push({
      key: "period",
      label: `Период: ${dateFrom || "…"} — ${dateTo || "…"}`,
      clear: () => {
        const range = currentMonthRange();
        setDateFrom(range.from);
        setDateTo(range.to);
      },
    });
  }

  const title = "Документы по рейсам";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Контроль полного комплекта документов по каждому рейсу</p>
          <p className="mt-1 text-[11px] text-muted-foreground">{dataUpdatedLabel(updatedAt)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-end gap-2">
            <div>
              <div className="text-[11px] font-medium text-muted-foreground">Период</div>
              <div className="mt-1">
                <FleetPeriodChips
                  size="sm"
                  period={docPeriod}
                  from={dateFrom}
                  to={dateTo}
                  onChange={(next) => {
                    setDocPeriod(next.period);
                    setDateFrom(next.from);
                    setDateTo(next.to);
                  }}
                />
              </div>
            </div>
          </div>
          <div className="relative self-end pb-0.5">
            <Button variant="secondary" size="sm" onClick={() => setExportOpen((v) => !v)}>
              <FileSpreadsheet size={14} /> Экспорт <ChevronDown size={14} />
            </Button>
            {exportOpen && (
              <div className="absolute right-0 top-9 z-20 w-56 rounded-xl border border-border bg-surface p-1 shadow-lg">
                <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => { exportExcel(selected); setExportOpen(false); }}>
                  Excel
                </button>
                <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => { exportExcel(filtered.map((r) => r.trip.id)); setExportOpen(false); }}>
                  Сформировать реестр
                </button>
                <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => { exportExcel(selected.length ? selected : filtered.map((r) => r.trip.id)); setExportOpen(false); }}>
                  Скачать реестр
                </button>
              </div>
            )}
          </div>
          <Button size="sm" className="self-end" onClick={() => (openId ? setManualOpen(true) : setOpenId(filtered[0]?.trip.id || trips[0]?.id || null))}>
            <Plus size={14} /> Добавить вручную
          </Button>
          <Button variant="secondary" size="sm" className="self-end" onClick={() => setSettingsOpen(true)}>
            <Settings2 size={14} /> Срок и выплаты
          </Button>
        </div>
      </div>

      {!invoicesMode && (
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-5">
          <KpiCard
            label="Всего завершённых рейсов"
            value={kpi.total}
            icon={<Truck size={20} />}
            tone="slate"
            active={tab === "all"}
            onClick={() => setTabFromKpi("all")}
          />
          <KpiCard
            label="Комплект готов"
            value={kpi.confirmed}
            hint={kpi.pct(kpi.confirmed) == null ? "—" : `${kpi.pct(kpi.confirmed)}%`}
            hintTitle={kpi.total ? `${kpi.confirmed} из ${kpi.total} завершённых рейсов` : undefined}
            extra={kpi.readyForInvoice ? `К счёту/УПД — ${kpi.readyForInvoice}` : undefined}
            bar={kpi.pct(kpi.confirmed) ?? 0}
            icon={<CheckCircle2 size={20} />}
            tone="green"
            active={tab === "confirmed"}
            onClick={() => setTabFromKpi("confirmed")}
          />
          <KpiCard
            label="Ждут документов"
            value={kpi.waiting}
            hint={kpi.pct(kpi.waiting) == null ? "—" : `${kpi.pct(kpi.waiting)}%`}
            hintTitle={kpi.total ? `${kpi.waiting} из ${kpi.total} завершённых рейсов` : undefined}
            bar={kpi.pct(kpi.waiting) ?? 0}
            icon={<Clock size={20} />}
            tone="orange"
            active={tab === "incomplete"}
            onClick={() => setTabFromKpi("incomplete")}
          />
          <KpiCard
            label="На проверке"
            value={kpi.review}
            hint={kpi.pct(kpi.review) == null ? "—" : `${kpi.pct(kpi.review)}%`}
            hintTitle={kpi.total ? `${kpi.review} из ${kpi.total} завершённых рейсов` : undefined}
            bar={kpi.pct(kpi.review) ?? 0}
            icon={<Search size={20} />}
            tone="blue"
            active={tab === "under_review"}
            onClick={() => setTabFromKpi("under_review")}
          />
          <KpiCard
            label="Требуют исправления"
            value={kpi.fix}
            hint={kpi.pct(kpi.fix) == null ? "—" : `${kpi.pct(kpi.fix)}%`}
            hintTitle={kpi.total ? `${kpi.fix} из ${kpi.total} завершённых рейсов` : undefined}
            bar={kpi.pct(kpi.fix) ?? 0}
            icon={<AlertTriangle size={20} />}
            tone="red"
            active={tab === "needs_correction"}
            onClick={() => setTabFromKpi("needs_correction")}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!invoicesMode &&
          TABS.map((t) => {
            const count =
              t.id === "all"
                ? kpi.total
                : t.id === "incomplete"
                  ? kpi.waiting
                  : t.id === "under_review"
                    ? kpi.review
                    : t.id === "needs_correction"
                      ? kpi.fix
                      : kpi.confirmed;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-medium",
                  tab === t.id ? "border-brand bg-brand/10 text-brand" : "border-border text-muted-foreground hover:border-brand/40"
                )}
              >
                {t.label} ({count})
              </button>
            );
          })}
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div className="relative min-w-[16rem] flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по № рейса, контейнеру, ТС, водителю, заказчику, № ТТН/ТН/CMR…"
            className="w-full rounded-xl border border-border bg-surface py-2.5 pl-9 pr-3 text-sm"
          />
        </div>
        <Select
          options={[{ value: "", label: "Заказчик" }, ...customers.map((c) => ({ value: c, label: c }))]}
          value={customer}
          onChange={(e) => setCustomer(e.target.value)}
        />
        <Select
          options={[{ value: "", label: "Маршрут" }, ...routes.slice(0, 40).map((c) => ({ value: c, label: c }))]}
          value={route}
          onChange={(e) => setRoute(e.target.value)}
        />
        <Select
          options={[
            { value: "", label: "Статус документов" },
            { value: "not_uploaded", label: "Ждут документы" },
            { value: "incomplete", label: "Ждут документы" },
            { value: "under_review", label: "На проверке" },
            { value: "needs_correction", label: "Требуют исправления" },
            { value: "confirmed", label: "Комплект подтверждён" },
          ]}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        />
        <div className="relative">
          <Button variant="ghost" size="sm" onClick={() => setMoreOpen((v) => !v)}>
            <SlidersHorizontal size={14} /> Ещё фильтры{extraFilterCount ? ` ${extraFilterCount}` : ""}
          </Button>
          {moreOpen && (
            <div className="absolute right-0 top-10 z-30 w-[22rem] space-y-2 rounded-xl border border-border bg-surface p-3 shadow-lg">
              <Select options={[{ value: "", label: "Водитель" }, ...drivers.map((c) => ({ value: c, label: c }))]} value={driverFilter} onChange={(e) => setDriverFilter(e.target.value)} />
              <Select options={[{ value: "", label: "ТС" }, ...vehicles.map((c) => ({ value: c, label: c }))]} value={vehicleFilter} onChange={(e) => setVehicleFilter(e.target.value)} />
              <Select
                options={[
                  { value: "", label: "Финансовая готовность" },
                  ...Object.entries(FINANCIAL_READINESS_LABELS).map(([value, label]) => ({ value, label })),
                ]}
                value={financeFilter}
                onChange={(e) => setFinanceFilter(e.target.value)}
              />
              <Select
                options={[{ value: "", label: "Состояние оригиналов" }, ...ORIGINAL_STATE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))]}
                value={originalFilter}
                onChange={(e) => setOriginalFilter(e.target.value)}
              />
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" className="accent-brand" checked={overdueOnly} onChange={(e) => setOverdueOnly(e.target.checked)} />
                Просроченные документы
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" className="accent-brand" checked={rejectedOnly} onChange={(e) => setRejectedOnly(e.target.checked)} />
                Есть отклонённые документы
              </label>
            </div>
          )}
        </div>
        <Button variant="secondary" size="sm" onClick={resetFilters} disabled={!hasFilters}>
          Сбросить всё
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setColsOpen((v) => !v)}>
          Настроить колонки
        </Button>
        <Select
          options={[
            { value: "due", label: "Сначала требующие действий" },
            { value: "completed", label: "По дате завершения" },
            { value: "kit", label: "По комплектности" },
            { value: "status", label: "По статусу" },
          ]}
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as typeof sortKey)}
        />
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.clear}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px]"
            >
              {chip.label} <X size={11} />
            </button>
          ))}
        </div>
      )}

      {colsOpen && (
        <div className="flex flex-wrap gap-3 rounded-xl border border-border bg-surface px-3 py-2 text-xs">
          {COLS.map((c) => (
            <label key={c.key} className={cn("flex items-center gap-1.5", c.locked && "opacity-60")}>
              <input
                type="checkbox"
                disabled={c.locked}
                checked={visible[c.key] !== false}
                onChange={(e) => setVisible((v) => ({ ...v, [c.key]: e.target.checked }))}
              />
              {c.label}
            </label>
          ))}
        </div>
      )}

      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-sm">
          <span>Выбрано: {selected.length}</span>
          <div className="relative">
            <Button variant="secondary" size="sm" onClick={() => setBulkOpen((v) => !v)}>
              Массовые действия <ChevronDown size={14} />
            </Button>
            {bulkOpen && (
              <div className="absolute left-0 top-9 z-20 w-56 rounded-xl border border-border bg-surface p-1 shadow-lg">
                <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => { void zipSelected(enriched, selected, zipDocs); setBulkOpen(false); }}>
                  Скачать выбранные документы
                </button>
                <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => { void zipSelected(enriched, selected, zipDocs); setBulkOpen(false); }}>
                  Скачать ZIP ({selected.length})
                </button>
                <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => { exportExcel(selected); setBulkOpen(false); }}>
                  Сформировать реестр
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
        <table className="w-full min-w-[1280px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-muted-foreground">
              <th className="px-3 py-3">
                <input
                  type="checkbox"
                  disabled={!filtered.length}
                  checked={filtered.length > 0 && selected.length === filtered.length}
                  onChange={(e) => toggleAll(e.target.checked)}
                />
              </th>
              {visible.orderNumber !== false && <th className="px-3 py-3 font-medium">№ рейса / заявки</th>}
              {visible.container !== false && <th className="px-3 py-3 font-medium">№ контейнера</th>}
              {visible.customer !== false && <th className="px-3 py-3 font-medium">Заказчик</th>}
              {visible.driver !== false && <th className="px-3 py-3 font-medium">Водитель</th>}
              {visible.vehicle !== false && <th className="px-3 py-3 font-medium">ТС</th>}
              {visible.route !== false && <th className="px-3 py-3 font-medium">Маршрут</th>}
              {visible.completed !== false && <th className="px-3 py-3 font-medium">Дата завершения</th>}
              {visible.kit !== false && <th className="px-3 py-3 font-medium">Комплект документов</th>}
              {visible.status !== false && <th className="px-3 py-3 font-medium">Статус документов</th>}
              {visible.finance !== false && <th className="px-3 py-3 font-medium">Финансовая готовность</th>}
              {visible.next !== false && <th className="px-3 py-3 font-medium">Следующее действие</th>}
              {visible.actions !== false && <th className="px-3 py-3 font-medium">Действия</th>}
            </tr>
          </thead>
          <tbody>
            {slice.map((row) => {
              const active = openId === row.trip.id;
              const ratio = row.kit.total ? Math.round((row.kit.ready / row.kit.total) * 100) : 0;
              return (
                <tr
                  key={row.trip.id}
                  className={cn(
                    "cursor-pointer border-b border-border/60 align-top hover:bg-surface-hover/60",
                    active && "bg-brand/5",
                    row.kit.attention && "bg-orange-50/40 dark:bg-orange-500/5"
                  )}
                  onClick={() => {
                    setOpenId(row.trip.id);
                    const first = row.kit.slots.find((s) => s.doc)?.doc as CarrierTripDoc | undefined;
                    if (first?.id) {
                      setPreview({
                        id: first.id,
                        fileName: first.fileName || "",
                        mimeType: first.mimeType,
                        version: first.version,
                      });
                    } else {
                      setPreview(null);
                    }
                  }}
                >
                  <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={selected.includes(row.trip.id)}
                      onChange={(e) =>
                        setSelected((prev) => (e.target.checked ? [...prev, row.trip.id] : prev.filter((id) => id !== row.trip.id)))
                      }
                    />
                  </td>
                  {visible.orderNumber !== false && (
                    <td className="px-3 py-3">
                      <Link href={`/carrier/trips/${row.trip.id}`} className="font-medium text-brand hover:underline" onClick={(e) => e.stopPropagation()}>
                        {row.trip.order.orderNumber}
                      </Link>
                    </td>
                  )}
                  {visible.container !== false && (
                    <td className="px-3 py-3">
                      {row.containers ? (
                        <button
                          type="button"
                          className="font-medium"
                          title="Скопировать"
                          onClick={(e) => {
                            e.stopPropagation();
                            void navigator.clipboard?.writeText(row.containers);
                          }}
                        >
                          {row.containers}
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                  )}
                  {visible.customer !== false && (
                    <td className="max-w-[12rem] truncate px-3 py-3" title={row.customer}>
                      {row.customer || "—"}
                    </td>
                  )}
                  {visible.driver !== false && (
                    <td className="px-3 py-3">
                      {row.driverShort ? (
                        <Link href="/carrier/fleet" className="hover:underline" onClick={(e) => e.stopPropagation()}>
                          {row.driverShort}
                        </Link>
                      ) : (
                        "Не назначен"
                      )}
                    </td>
                  )}
                  {visible.vehicle !== false && (
                    <td className="px-3 py-3">
                      <Link href="/carrier/fleet" className="hover:underline" onClick={(e) => e.stopPropagation()}>
                        {row.vehicle || "—"}
                      </Link>
                    </td>
                  )}
                  {visible.route !== false && (
                    <td className="max-w-[14rem] truncate px-3 py-3" title={row.route}>
                      {row.route}
                    </td>
                  )}
                  {visible.completed !== false && (
                    <td className="px-3 py-3 whitespace-nowrap">{formatDateTime(row.trip.actualArrivalAt)}</td>
                  )}
                  {visible.kit !== false && (
                    <td className="px-3 py-3">
                      <div className="min-w-[8rem]">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium">{row.kit.kitCount}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn(
                              "h-full rounded-full",
                              row.kit.kitStatus === "confirmed"
                                ? "bg-emerald-500"
                                : row.kit.kitStatus === "needs_correction"
                                  ? "bg-red-500"
                                  : row.kit.kitStatus === "under_review"
                                    ? "bg-blue-500"
                                    : "bg-amber-500"
                            )}
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                      </div>
                    </td>
                  )}
                  {visible.status !== false && (
                    <td className="px-3 py-3">
                      <Badge status={row.kit.kitStatus} label={row.kit.kitStatusLabel} />
                    </td>
                  )}
                  {visible.finance !== false && (
                    <td className="px-3 py-3">
                      <Badge
                        status={row.finance === "upd_created" || row.finance === "invoice_created" ? "confirmed" : row.finance === "ready_for_invoice" ? "under_review" : "incomplete"}
                        label={row.financeLabel}
                      />
                    </td>
                  )}
                  {visible.next !== false && (
                    <td className="px-3 py-3">
                      <p className="text-xs font-medium">{row.nextAction.label}</p>
                      {row.nextAction.overdueLabel ? (
                        <p className="text-[11px] text-red-600">{row.nextAction.overdueLabel}</p>
                      ) : row.nextAction.dueLabel ? (
                        <p className="text-[11px] text-muted-foreground">{row.nextAction.dueLabel}</p>
                      ) : null}
                      <p className="text-[11px] text-muted-foreground">{row.nextAction.owner}</p>
                    </td>
                  )}
                  {visible.actions !== false && (
                    <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                      <div className="relative flex items-center gap-1">
                        <button
                          type="button"
                          className={ICON_BTN}
                          title="Просмотреть"
                          onClick={() => {
                            setOpenId(row.trip.id);
                            const first = row.kit.slots.find((s) => s.doc)?.doc;
                            if (first?.id) setPreview({ id: first.id, fileName: first.fileName || "", mimeType: (first as CarrierTripDoc).mimeType, version: first.version });
                          }}
                        >
                          <Eye size={15} />
                        </button>
                        <button type="button" className={ICON_BTN} title="Ещё" onClick={() => setMenuFor(menuFor === row.trip.id ? null : row.trip.id)}>
                          <MoreHorizontal size={15} />
                        </button>
                        {menuFor === row.trip.id && (
                          <div className="absolute right-0 top-8 z-20 w-52 rounded-xl border border-border bg-surface p-1 shadow-lg">
                            <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => void zipTrip(row.trip.id, row.trip.order.orderNumber)}>
                              Скачать комплект ZIP
                            </button>
                            <Link href={`/carrier/trips/${row.trip.id}`} className="block rounded-lg px-3 py-2 text-xs hover:bg-surface-hover">
                              Открыть рейс
                            </Link>
                            <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-surface-hover" onClick={() => setOpenId(row.trip.id)}>
                              История документов
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!slice.length && (
          <div className="px-4 py-10 text-center">
            {trips.length === 0 ? (
              <>
                <p className="font-medium">Завершённых рейсов пока нет</p>
                <p className="mt-1 text-sm text-muted-foreground">После завершения рейса он появится здесь для контроля комплекта документов.</p>
              </>
            ) : hasFilters ? (
              <>
                <p className="font-medium">По выбранным фильтрам ничего не найдено</p>
                <p className="mt-1 text-sm text-muted-foreground">Попробуйте изменить параметры поиска или сбросить фильтры.</p>
                <Button className="mt-3" size="sm" variant="secondary" onClick={resetFilters}>
                  Сбросить фильтры
                </Button>
              </>
            ) : (
              <p className="text-muted-foreground">Рейсов не найдено</p>
            )}
          </div>
        )}
        {filtered.length > 0 && (
          <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2">
            <select
              className="rounded-lg border border-border bg-surface px-2 py-1 text-xs"
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
            >
              {[10, 20, 50].map((n) => (
                <option key={n} value={n}>
                  {n} строк
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1">
              {Array.from({ length: Math.min(pages, 8) }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPage(i)}
                  className={cn(
                    "h-8 min-w-8 rounded-lg px-2 text-xs",
                    page === i ? "bg-brand text-white" : "text-muted-foreground hover:bg-surface-hover"
                  )}
                >
                  {i + 1}
                </button>
              ))}
              {pages > 8 && <span className="px-2 text-xs text-muted-foreground">… {pages}</span>}
            </div>
          </div>
        )}
      </div>

      {openRow && (
        <TripKitPanel
          row={openRow}
          preview={preview}
          setPreview={setPreview}
          canReview={canReview}
          onClose={() => {
            setOpenId(null);
            setPreview(null);
          }}
          onApproveSet={() => void approveSet(openRow.trip.id)}
          onReview={(id, status) => {
            if (status === "rejected") {
              setRejectFor(id);
              setRejectReason("");
              return;
            }
            void review(id, status);
          }}
          onOriginals={saveOriginals}
          onZip={() => void zipTrip(openRow.trip.id, openRow.trip.order.orderNumber)}
        />
      )}

      <DialogModal open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Срок документов и выплата">
        <div className="space-y-3">
          <Input
            label="Норматив сдачи после завершения рейса, часов"
            type="number"
            min={1}
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
          />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 accent-brand" checked={blockPay} onChange={(e) => setBlockPay(e.target.checked)} />
            Блокировать выплату, пока комплект не подтверждён. Выключите, если возможны моментальные выплаты до оригиналов.
          </label>
          <Button type="button" onClick={() => void saveSettings()} disabled={savingSettings}>
            {savingSettings ? "Сохранение…" : "Сохранить"}
          </Button>
        </div>
      </DialogModal>

      <DialogModal open={manualOpen} onClose={() => setManualOpen(false)} title="Добавить вручную">
        <p className="mb-3 text-sm text-muted-foreground">
          Документы живут внутри рейса. Выберите рейс в таблице, затем перетащите файл.
        </p>
        {openRow ? (
          <FileDropzone
            files={[]}
            onChange={(files) => {
              const file = files.find((f) => f.file)?.file;
              if (!file || !openRow) return;
              const type = openRow.kit.slots.find((s) => s.required && !s.doc)?.type || "other";
              const fd = new FormData();
              fd.append("file", file);
              fd.append("entityType", "trip");
              fd.append("entityId", openRow.trip.id);
              fd.append("tripId", openRow.trip.id);
              fd.append("documentType", type);
              void fetch("/api/documents", { method: "POST", body: fd }).then((res) => {
                if (res.ok) window.location.reload();
              });
            }}
            label="Перетащите файлы сюда или нажмите для выбора"
          />
        ) : (
          <p className="text-sm">Сначала выберите рейс в таблице.</p>
        )}
      </DialogModal>

      <DialogModal open={Boolean(rejectFor)} onClose={() => setRejectFor(null)} title="Причина отклонения">
        <div className="space-y-3">
          <textarea
            className="min-h-[96px] w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
            placeholder="Например: Нечитаемое фото — загрузите повторно"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
          <Button
            type="button"
            variant="danger"
            disabled={!rejectReason.trim()}
            onClick={() => {
              if (!rejectFor) return;
              void review(rejectFor, "rejected", rejectReason.trim());
              setRejectFor(null);
            }}
          >
            Отклонить
          </Button>
        </div>
      </DialogModal>
    </div>
  );
}

const ICON_BTN =
  "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:border-brand/40 hover:text-brand";

function zipSelected(
  enriched: Array<{ trip: CarrierTripRow }>,
  selected: string[],
  zipDocs: (ids: string[], name?: string) => Promise<void>
) {
  const ids = enriched.filter((r) => selected.includes(r.trip.id)).flatMap((r) => r.trip.documents.map((d) => d.id));
  return zipDocs(ids);
}

function KpiCard({
  label,
  value,
  hint,
  hintTitle,
  extra,
  bar,
  icon,
  tone,
  active,
  onClick,
}: {
  label: string;
  value: number;
  hint?: string;
  hintTitle?: string;
  extra?: string;
  bar?: number;
  icon: React.ReactNode;
  tone: "slate" | "green" | "orange" | "blue" | "red";
  active?: boolean;
  onClick: () => void;
}) {
  const tones = {
    slate: "bg-slate-100 text-slate-700",
    green: "bg-emerald-50 text-emerald-700",
    orange: "bg-amber-50 text-amber-800",
    blue: "bg-blue-50 text-blue-700",
    red: "bg-red-50 text-red-700",
  };
  const bars = { slate: "bg-slate-400", green: "bg-emerald-500", orange: "bg-amber-500", blue: "bg-blue-500", red: "bg-red-500" };
  return (
    <button
      type="button"
      onClick={onClick}
      title={hintTitle}
      className={cn(
        "rounded-2xl border bg-surface px-3 py-2.5 text-left shadow-sm",
        active ? "border-brand ring-2 ring-brand/20" : "border-border hover:border-brand/30"
      )}
    >
      <div className="flex items-start gap-2">
        <span className={cn("flex h-8 w-8 items-center justify-center rounded-xl", tones[tone])}>{icon}</span>
        <span className="min-w-0">
          <span className="block text-[11px] leading-tight text-muted-foreground">{label}</span>
          <span className="text-lg font-bold tabular-nums">
            {value}
            {hint ? <span className="ml-1 text-xs font-medium text-muted-foreground">{hint}</span> : null}
          </span>
          {extra ? <span className="block text-[11px] text-muted-foreground">{extra}</span> : null}
        </span>
      </div>
      {bar != null && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
          <div className={cn("h-full rounded-full", bars[tone])} style={{ width: `${bar}%` }} />
        </div>
      )}
    </button>
  );
}

function TripKitPanel({
  row,
  preview,
  setPreview,
  canReview,
  onClose,
  onApproveSet,
  onReview,
  onOriginals,
  onZip,
}: {
  row: {
    trip: CarrierTripRow;
    kit: ReturnType<typeof computeTripKit>;
    customer: string;
    containers: string;
    route: string;
    vehicle: string;
    driver: string;
    finance?: FinancialReadiness;
    financeLabel?: string;
    nextAction?: ReturnType<typeof computeTripNextAction>;
  };
  preview: { id: string; fileName: string; mimeType?: string | null; version?: number | null } | null;
  setPreview: (v: { id: string; fileName: string; mimeType?: string | null; version?: number | null } | null) => void;
  canReview?: boolean;
  onClose: () => void;
  onApproveSet: () => void;
  onReview: (id: string, status: string) => void;
  onOriginals: (id: string, payload: Record<string, string | boolean>) => void;
  onZip: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadType, setUploadType] = useState<string>("");
  const [replaceId, setReplaceId] = useState<string>("");
  const [dup, setDup] = useState<{ file: File; documentType: string; replaceDocId?: string; info: { id: string; fileName: string; documentType: string } } | null>(null);
  const [dropFiles, setDropFiles] = useState<DropFile[]>([]);

  async function uploadFile(file: File, documentType: string, replaceDocId?: string, duplicateAction?: string) {
    const fd = new FormData();
    fd.append("file", file);
    if (duplicateAction) fd.append("duplicateAction", duplicateAction);
    if (replaceDocId) {
      const res = await fetch(`/api/documents/${replaceDocId}`, { method: "PATCH", body: fd });
      if (res.status === 409) {
        const data = await res.json().catch(() => ({}));
        setDup({ file, documentType, replaceDocId, info: data.duplicate });
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "Не удалось заменить файл");
        return;
      }
    } else {
      fd.append("entityType", "trip");
      fd.append("entityId", row.trip.id);
      fd.append("tripId", row.trip.id);
      fd.append("documentType", documentType);
      const res = await fetch("/api/documents", { method: "POST", body: fd });
      if (res.status === 409) {
        const data = await res.json().catch(() => ({}));
        setDup({ file, documentType, info: data.duplicate });
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "Не удалось загрузить файл");
        return;
      }
    }
    window.location.reload();
  }

  return (
    <>
    {row.trip.documents.some((d) => d.markedForDeletion) && (
      <DeletionBanner />
    )}
    <div className="grid gap-3 rounded-2xl border border-border bg-surface p-4 lg:grid-cols-[minmax(16rem,0.9fr)_minmax(22rem,1.1fr)_minmax(22rem,1.2fr)]">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-lg font-bold">{row.trip.order.orderNumber}</p>
            <Badge status={row.kit.kitStatus} label={row.kit.kitStatusLabel} />
            {row.financeLabel && <p className="mt-1 text-xs text-muted-foreground">Финансы: {row.financeLabel}</p>}
            {row.nextAction && (
              <p className="mt-1 text-xs">
                Следующее действие: {row.nextAction.label}
                {row.nextAction.dueLabel ? ` · ${row.nextAction.dueLabel}` : ""}
                {row.nextAction.owner ? ` · ${row.nextAction.owner}` : ""}
              </p>
            )}
          </div>
          <button type="button" className="rounded-lg p-1 text-muted-foreground hover:bg-surface-hover" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <dl className="space-y-1.5 text-sm">
          <Row label="Завершён" value={formatDate(row.trip.actualArrivalAt)} />
          <Row label="Маршрут" value={row.route} />
          <Row label="Заказчик" value={row.customer || "—"} />
          <Row label="Водитель" value={row.driver || "—"} />
          <Row label="ТС" value={row.vehicle} />
          <Row label="Контейнер" value={row.containers || "—"} />
          <Row label="Документы" value={`Документы ${row.kit.ready}/${row.kit.total} · ${row.kit.kitStatus === "confirmed" ? "подтверждены" : row.kit.kitStatus === "incomplete" || row.kit.kitStatus === "not_uploaded" ? "требуется загрузка" : row.kit.kitStatusLabel.toLowerCase()}`} />
          {row.kit.overdueLabel && <p className="text-xs text-red-600">{row.kit.overdueLabel}</p>}
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={onZip}>
            <Download size={14} /> Скачать комплект ZIP
          </Button>
          {(canReview || row.trip.order.orderSource === "carrier_own") &&
            (row.kit.kitStatus === "under_review" || row.kit.kitStatus === "incomplete") &&
            row.kit.ready === row.kit.total &&
            row.kit.total > 0 && (
            <Button size="sm" onClick={onApproveSet}>
              Подтвердить весь комплект
            </Button>
          )}
          {row.kit.financeReady &&
            (row.trip.invoices?.[0] ? (
              <Link href="/carrier/finance" className="text-sm text-brand hover:underline">
                {row.trip.invoices[0].invoiceNumber}
              </Link>
            ) : (
              <GenerateInvoiceButton tripId={row.trip.id} />
            ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <p className="mb-2 text-sm font-semibold">Комплект документов ({row.kit.kitCount})</p>
        <FileDropzone
          files={dropFiles}
          onChange={(files) => {
            const next = files.filter((f) => f.file);
            setDropFiles(next);
            const file = next[0]?.file;
            if (file) {
              const firstMissing = row.kit.slots.find((s) => s.required && !s.doc)?.type || row.kit.slots[0]?.type || "other";
              void uploadFile(file, uploadType || firstMissing, replaceId || undefined);
            }
          }}
          label="Перетащите файлы сюда или нажмите для выбора"
        />
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="pb-2 pr-2">Документ</th>
              <th className="pb-2 pr-2">Статус</th>
              <th className="pb-2 pr-2">Загружен</th>
              <th className="pb-2 pr-2">Версия</th>
              <th className="pb-2 pr-2">Просмотр</th>
              <th className="pb-2">Скачать</th>
            </tr>
          </thead>
          <tbody>
            {row.kit.slots.map((slot) => {
              const doc = slot.doc as CarrierTripDoc | null;
              return (
                <tr key={slot.type} className="border-t border-border/60 align-top">
                  <td className="py-2 pr-2">
                    <div className="font-medium">{slot.label}</div>
                    {slot.required ? (
                      <span className="text-[10px] uppercase text-brand">обяз.</span>
                    ) : (
                      <span className="text-[10px] text-muted-foreground">необяз.</span>
                    )}
                    {doc ? (
                      <button
                        type="button"
                        className="ml-1 text-[10px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                        onClick={() => void onOriginals(doc.id, { originalRequired: !slot.originalRequired })}
                      >
                        {slot.originalRequired ? "оригинал требуется" : "оригинал не требуется"}
                      </button>
                    ) : slot.originalRequired ? (
                      <span className="ml-1 text-[10px] text-muted-foreground">оригинал требуется</span>
                    ) : (
                      <span className="ml-1 text-[10px] text-muted-foreground">оригинал не требуется</span>
                    )}
                    {doc?.reviewComment && slot.status === "rejected" && (
                      <p className="mt-1 text-[11px] text-red-600">{rejectedDocumentHint(doc.reviewComment)}</p>
                    )}
                    {doc && (
                      <select
                        className="mt-1 w-full rounded-lg border border-border bg-background px-1 py-0.5 text-[11px]"
                        value={doc.originalStatus || "scan_received"}
                        onChange={(e) => void onOriginals(doc.id, { originalStatus: e.target.value })}
                      >
                        {ORIGINAL_STATUS_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    )}
                    {doc?.originalStatus === "original_sent" && (
                      <div className="mt-1 space-y-1">
                        <input
                          className="w-full rounded-lg border border-border px-1 py-0.5 text-[11px]"
                          placeholder="Служба доставки"
                          defaultValue={doc.courierService || ""}
                          onBlur={(e) =>
                            void onOriginals(doc.id, {
                              originalStatus: "original_sent",
                              courierService: e.target.value,
                              trackingNumber: doc.trackingNumber || "",
                            })
                          }
                        />
                        <input
                          className="w-full rounded-lg border border-border px-1 py-0.5 text-[11px]"
                          placeholder="Трек-номер"
                          defaultValue={doc.trackingNumber || ""}
                          onBlur={(e) =>
                            void onOriginals(doc.id, {
                              originalStatus: "original_sent",
                              courierService: doc.courierService || "",
                              trackingNumber: e.target.value,
                            })
                          }
                        />
                        {doc.originalSentAt && (
                          <p className="text-[10px] text-muted-foreground">Отправлен {formatDate(doc.originalSentAt)}</p>
                        )}
                      </div>
                    )}
                    {doc?.originalStatus === "original_received" && doc.originalReceivedAt && (
                      <p className="mt-1 text-[10px] text-muted-foreground">Получен {formatDate(doc.originalReceivedAt)}</p>
                    )}
                  </td>
                  <td className="py-2 pr-2">
                    <Badge status={slot.status} label={slot.statusLabel} />
                    {(canReview || row.trip.order.orderSource === "carrier_own") &&
                      doc &&
                      (slot.status === "under_review" || slot.status === "uploaded") && (
                        <div className="mt-1 flex flex-col gap-0.5">
                          <button
                            type="button"
                            className="text-left text-[11px] text-emerald-700 hover:underline"
                            onClick={() => onReview(doc.id, "approved")}
                          >
                            Подтвердить
                          </button>
                          <button
                            type="button"
                            className="text-left text-[11px] text-red-600 hover:underline"
                            onClick={() => onReview(doc.id, "rejected")}
                          >
                            Отклонить
                          </button>
                        </div>
                      )}
                    {(slot.status === "rejected" || slot.status === "replacement_required") && (
                      <button
                        type="button"
                        className="mt-1 block text-[11px] text-brand hover:underline"
                        onClick={() => {
                          setReplaceId(doc?.id || "");
                          setUploadType(slot.type);
                          fileRef.current?.click();
                        }}
                      >
                        Исправить / загрузить заново
                      </button>
                    )}
                    {!doc && slot.required && (
                      <button
                        type="button"
                        className="mt-1 inline-flex rounded-lg border border-brand/30 bg-brand/5 px-2 py-1 text-[11px] font-medium text-brand hover:bg-brand/10"
                        onClick={() => {
                          setReplaceId("");
                          setUploadType(slot.type);
                          fileRef.current?.click();
                        }}
                      >
                        Загрузить {slot.label}
                      </button>
                    )}
                  </td>
                  <td className="py-2 pr-2 whitespace-nowrap">{doc?.uploadedAt ? formatDateTime(doc.uploadedAt) : "—"}</td>
                  <td className="py-2 pr-2">
                    {doc ? `v${doc.version || 1}` : "—"}
                    {doc && (doc as CarrierTripDoc).uploadedBy?.fullName && (
                      <div className="text-[10px] text-muted-foreground">{(doc as CarrierTripDoc).uploadedBy?.fullName}</div>
                    )}
                    {doc && (doc as CarrierTripDoc).versions && (doc as CarrierTripDoc).versions!.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-[10px] text-muted-foreground">
                        {(doc as CarrierTripDoc).versions!.map((ver) => (
                          <li key={ver.version}>
                            v{ver.version} — {DOC_SLOT_STATUS_LABELS[ver.verificationStatus] || ver.verificationStatus}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="py-2 pr-2">
                    {doc ? (
                      <button
                        type="button"
                        className={ICON_BTN}
                        title="Просмотреть"
                        onClick={() => setPreview({ id: doc.id, fileName: doc.fileName, mimeType: doc.mimeType, version: doc.version })}
                      >
                        <Eye size={14} />
                      </button>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-2">
                    {doc ? (
                      <a href={`/api/documents/${doc.id}?download=1`} download={doc.fileName} className={ICON_BTN} title="Скачать">
                        <Download size={14} />
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,image/*"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file && (uploadType || replaceId)) void uploadFile(file, uploadType, replaceId || undefined);
            e.target.value = "";
          }}
        />
      </div>

      <div className="min-h-[420px]">
        {preview ? (
          <DocumentViewer documentId={preview.id} fileName={preview.fileName} mimeType={preview.mimeType} version={preview.version} />
        ) : (
          <div className="flex h-full min-h-[420px] items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
            Нажмите «Просмотреть» у документа — файл откроется здесь, без скачивания
          </div>
        )}
      </div>
    </div>
    {dup && (
      <DialogModal open onClose={() => setDup(null)} title="Похожий файл уже есть">
        <div className="space-y-3 text-sm">
          <p>
            Файл уже загружен как {dup.info.fileName}. Выберите действие.
          </p>
          <div className="flex flex-col gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setPreview({ id: dup.info.id, fileName: dup.info.fileName });
                setDup(null);
              }}
            >
              Открыть существующий
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                void uploadFile(dup.file, dup.documentType, dup.info.id, "version");
                setDup(null);
              }}
            >
              Загрузить как новую версию
            </Button>
            <Button
              onClick={() => {
                void uploadFile(dup.file, dup.documentType, dup.replaceDocId, "force");
                setDup(null);
              }}
            >
              Всё равно добавить
            </Button>
          </div>
        </div>
      </DialogModal>
    )}
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
