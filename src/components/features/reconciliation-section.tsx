"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Landmark,
  Loader2,
  Scale,
  Send,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, LoadingSpinner, Select, Textarea } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { FleetPeriodChips, periodChipCaption, rangeForFleetPeriod } from "@/components/features/fleet-period-chips";
import { type FleetSummaryPeriodKey } from "@/lib/fleet-summary-period";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import {
  DOCUMENT_TYPE_LABELS,
  HISTORY_FILTERS,
  RECONCILIATION_STATUS_FLOW,
  debtDirectionLabel,
  eventToneClass,
  formatReconciliationActNumber,
  formatReconciliationMoney,
  formatReconciliationUpdatedAt,
  formatSignedMoney,
  reconciliationSeriesNumber,
  getDiscrepancyStatusLabel,
  getReconciliationEventLabel,
  getReconciliationNextAction,
  getReconciliationRoleLabel,
  getReconciliationStatusBadge,
  getReconciliationStatusLabel,
  isPeriodToInFuture,
  roundMoney,
  type HistoryFilterId,
} from "@/lib/reconciliation-options";

type Party = {
  name: string;
  inn: string;
  kpp?: string;
  address?: string;
  phone?: string;
  email?: string;
  bank?: { bankName: string; bik: string; account: string; correspondentAccount?: string | null } | null;
};

type Line = {
  id?: string;
  sortOrder: number;
  lineKind: string;
  date: string | null;
  documentType: string | null;
  documentNumber: string | null;
  description: string;
  debit: number;
  credit: number;
  balance: number;
  href?: string | null;
  tripId?: string | null;
};

type TripRow = {
  id: string;
  orderNumber: string;
  route: string;
  amount: number;
  closingDocument: string | null;
  href: string;
};

type UnclosedTrip = { id: string; orderNumber: string; route: string; status: string; amount: number };

type Summary = {
  openingBalance: number;
  accruedAmount: number;
  paidAmount: number;
  adjustmentAmount: number;
  closingBalance: number;
  turnoverAmount: number;
  tripCount: number;
};

type ActListItem = {
  id: string;
  number: string | null;
  version: number;
  parentActId?: string | null;
  status: string;
  periodFrom: string;
  periodTo: string;
  openingBalance: number;
  turnoverAmount: number;
  closingBalance: number;
  tripCount: number;
  createdAt: string;
  hasOpenDiscrepancy?: boolean;
};

type ActDetail = {
  id: string;
  number: string | null;
  version: number;
  status: string;
  periodFrom: string;
  periodTo: string;
  contract: { id: string; number: string; title: string; signedAt: string | null } | null;
  summary: Summary;
  generatedAt: string;
  generatedByName: string;
  sentAt: string | null;
  sentTo: string | null;
  sentChannel?: string | null;
  agreedAt: string | null;
  agreedByName: string | null;
  statusChangedAt?: string | null;
  parties: { platform: Party; carrier: Party };
  lines: Line[];
  trips: TripRow[];
  discrepancies: Array<{
    id: string;
    status: string;
    amount: number;
    comment: string;
    fileName: string | null;
    hasFile: boolean;
    reportedByName: string;
    takenByName: string | null;
    takenAt: string | null;
    resolvedAt: string | null;
    resolutionNote: string | null;
    createdAt: string;
  }>;
  events: Array<{
    id: string;
    type: string;
    actorName: string;
    actorRole: string | null;
    actorOrg?: string | null;
    createdAt: string;
    version?: number | null;
    comment?: string | null;
    payload?: Record<string, unknown> | null;
  }>;
  warnings: { unclosedTrips?: UnclosedTrip[]; backdated?: boolean };
};

type Preview = {
  live: boolean;
  periodFrom: string;
  periodTo: string;
  contract: ActDetail["contract"];
  parties: { platform: Party; carrier: Party };
  summary: Summary;
  lines: Line[];
  trips: TripRow[];
  previousAct: { id: string; number: string | null; status: string; version: number; sameData: boolean } | null;
  warnings: { unclosedTrips: UnclosedTrip[]; backdated: boolean };
};

function docIcon(type: string | null) {
  if (type === "payment") return <Banknote size={14} className="text-emerald-600" />;
  if (type === "adjustment" || type === "offset") return <SlidersHorizontal size={14} className="text-amber-600" />;
  if (type === "upd" || type === "act" || type === "invoice" || type === "accrual") return <FileText size={14} className="text-sky-700" />;
  return <GitCompare size={14} className="text-muted-foreground" />;
}

function moneyClass(value: number, positiveGreen = false) {
  if (value < 0) return "text-red-600";
  if (positiveGreen && value > 0) return "text-emerald-600";
  return "";
}

function actGroupKey(item: ActListItem, byId: Map<string, ActListItem>) {
  let cur = item;
  const seen = new Set<string>();
  while (cur.parentActId && byId.get(cur.parentActId) && !seen.has(cur.id)) {
    seen.add(cur.id);
    cur = byId.get(cur.parentActId)!;
  }
  return reconciliationSeriesNumber(cur.number) || cur.id;
}

export function ReconciliationSection() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [canManage, setCanManage] = useState(true);
  const [canView, setCanView] = useState(true);
  const [organizations, setOrganizations] = useState<Array<{ id: string; companyName: string; inn: string | null; email?: string | null }>>([]);
  const [contracts, setContracts] = useState<Array<{ id: string; number: string; signedAt: string | null }>>([]);
  const [acts, setActs] = useState<ActListItem[]>([]);
  const [orgId, setOrgId] = useState("");
  const [contractId, setContractId] = useState("");
  const [fleetPeriod, setFleetPeriod] = useState<FleetSummaryPeriodKey>("month");
  const initialRange = rangeForFleetPeriod("month");
  const [periodFrom, setPeriodFrom] = useState(initialRange.from);
  const [periodTo, setPeriodTo] = useState(initialRange.to);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilterId>("all");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [act, setAct] = useState<ActDetail | null>(null);
  const [companyEmail, setCompanyEmail] = useState("");

  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [existingId, setExistingId] = useState<string | null>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const [sendTo, setSendTo] = useState("");
  const [discOpen, setDiscOpen] = useState(false);
  const [discAmount, setDiscAmount] = useState("");
  const [discComment, setDiscComment] = useState("");
  const [discFile, setDiscFile] = useState<File | null>(null);
  const [tripsOpen, setTripsOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [unclosedOpen, setUnclosedOpen] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(5);
  const [lastFinanceUpdatedAt, setLastFinanceUpdatedAt] = useState<string | null>(null);
  const [sendChannel, setSendChannel] = useState("email");
  const [edoOpen, setEdoOpen] = useState(false);
  const [generatedBanner, setGeneratedBanner] = useState<{ id: string; number: string } | null>(null);

  const loadList = useCallback(async () => {
    try {
      const res = await fetch("/api/reconciliation");
      const json = await res.json();
      if (!res.ok) {
        setCanView(res.status !== 403);
        setError(json.error || "Не удалось загрузить акты");
        return json;
      }
      setActs(json.acts || []);
      setOrganizations(json.organizations || []);
      setContracts(json.contracts || []);
      setCanManage(Boolean(json.permissions?.canManageFinance));
      setCanView(json.permissions?.canViewFinance !== false);
      setLastFinanceUpdatedAt(json.lastFinanceUpdatedAt || null);
      return json;
    } catch {
      setError("Не удалось загрузить акты");
      return null;
    }
  }, []);

  const loadPreview = useCallback(async () => {
    if (!periodFrom || !periodTo) return;
    const qs = new URLSearchParams({ periodFrom, periodTo });
    if (contractId) qs.set("contractId", contractId);
    const res = await fetch(`/api/reconciliation/preview?${qs}`);
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Не удалось рассчитать сводку");
      return;
    }
    setPreview(json.preview);
    setError("");
  }, [periodFrom, periodTo, contractId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const json = await loadList();
      if (cancelled) return;
      if (json?.organizations?.[0]?.id) setOrgId(json.organizations[0].id);
      if (json?.organizations?.[0]?.email) setCompanyEmail(json.organizations[0].email);
      if (json?.contracts?.length === 1) setContractId(json.contracts[0].id);
      else if (json?.contracts?.length > 1) setContractId((current: string) => current || "all");
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadList]);

  useEffect(() => {
    loadPreview();
  }, [loadPreview]);

  function applyFleetPeriod(next: { period: FleetSummaryPeriodKey; from: string; to: string }) {
    setFleetPeriod(next.period);
    setPeriodFrom(next.from);
    setPeriodTo(next.to);
    setAct(null);
  }

  async function openAct(id: string) {
    const res = await fetch(`/api/reconciliation/${id}`);
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Акт не найден");
      return;
    }
    const next = json.act as ActDetail;
    setAct(next);
    setPeriodFrom(next.periodFrom);
    setPeriodTo(next.periodTo);
    setFleetPeriod("custom");
    if (next.contract?.id) setContractId(next.contract.id);
  }

  async function generate(forceNewVersion = false) {
    if (!canManage) return;
    setSaving(true);
    setError("");
    const res = await fetch("/api/reconciliation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ periodFrom, periodTo, contractId, forceNewVersion }),
    });
    const json = await res.json();
    setSaving(false);
    if (res.status === 409 && json.code === "DUPLICATE") {
      setExistingId(json.existing?.id || null);
      setDuplicateOpen(true);
      return;
    }
    if (!res.ok) {
      setError(json.error || "Не удалось сформировать акт");
      return;
    }
    setNotice(`Акт ${formatReconciliationActNumber(json.act.number, json.act.version)} сформирован`);
    setGeneratedBanner({
      id: json.act.id,
      number: formatReconciliationActNumber(json.act.number, json.act.version),
    });
    setDuplicateOpen(false);
    await loadList();
    setAct(json.act);
  }

  async function sendAct(channel = sendChannel) {
    if (!act) return;
    setSaving(true);
    const res = await fetch(`/api/reconciliation/${act.id}/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipient: sendTo || companyEmail, channel }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Не удалось отправить");
      return;
    }
    setSendOpen(false);
    setEdoOpen(false);
    setNotice(`Акт отправлен: ${json.act.sentTo}`);
    setAct(json.act);
    loadList();
  }

  async function agreeAct() {
    if (!act) return;
    setSaving(true);
    const res = await fetch(`/api/reconciliation/${act.id}/agree`, { method: "POST" });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Не удалось согласовать");
      return;
    }
    setNotice("Акт подтверждён перевозчиком. Ожидается согласование РУСИНВЕСТ");
    setAct(json.act);
    loadList();
  }

  async function submitDiscrepancy() {
    if (!act) return;
    setSaving(true);
    const form = new FormData();
    form.set("amount", String(Number(discAmount.replace(",", ".")) || 0));
    form.set("comment", discComment);
    if (discFile) form.set("file", discFile);
    const res = await fetch(`/api/reconciliation/${act.id}/discrepancy`, { method: "POST", body: form });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Не удалось зафиксировать расхождение");
      return;
    }
    setDiscOpen(false);
    setDiscAmount("");
    setDiscComment("");
    setDiscFile(null);
    setNotice("Расхождение отправлено бухгалтеру РУСИНВЕСТ");
    setAct(json.act);
    loadList();
  }

  const view = useMemo(() => {
    if (act) {
      return {
        number: act.number,
        status: act.status,
        periodFrom: act.periodFrom,
        periodTo: act.periodTo,
        contract: act.contract,
        parties: act.parties,
        summary: act.summary,
        lines: act.lines,
        trips: act.trips,
        warnings: act.warnings,
        persisted: true as const,
      };
    }
    if (preview) {
      return {
        number: null as string | null,
        status: "draft",
        periodFrom: preview.periodFrom,
        periodTo: preview.periodTo,
        contract: preview.contract,
        parties: preview.parties,
        summary: preview.summary,
        lines: preview.lines,
        trips: preview.trips,
        warnings: preview.warnings,
        persisted: false as const,
      };
    }
    return null;
  }, [act, preview]);

  const actsById = useMemo(() => new Map(acts.map((item) => [item.id, item])), [acts]);

  const filteredActs = acts.filter((item) => {
    if (historyFilter === "all") return true;
    if (historyFilter === "pending_approval") return item.status === "sent" || item.status === "pending_approval";
    return item.status === historyFilter;
  });

  const periodCaption = periodChipCaption(fleetPeriod, periodFrom, periodTo);
  const generateDisabled =
    saving ||
    !canManage ||
    !periodFrom ||
    !periodTo ||
    periodFrom > periodTo ||
    isPeriodToInFuture(periodTo) ||
    (organizations.length > 1 && !orgId) ||
    (contracts.length > 0 && !contractId);

  const generateHint = !canManage
    ? "Нужны финансовые права"
    : periodFrom > periodTo
      ? "Дата начала позже даты окончания"
      : isPeriodToInFuture(periodTo)
        ? "Дата окончания не должна быть в будущем"
        : undefined;

  const direction = view ? debtDirectionLabel(view.summary.closingBalance) : null;
  const unclosed = view?.warnings?.unclosedTrips || [];

  if (!canView) {
    return (
      <Card>
        <EmptyState
          title="Нет доступа к акту сверки"
          description="Раздел доступен руководителю, бухгалтеру или сотруднику с финансовыми правами."
          icon={<FileSpreadsheet className="h-10 w-10 text-brand/50" />}
        />
      </Card>
    );
  }

  const visibleActs = filteredActs.slice(0, historyLimit);
  const hiddenActs = Math.max(0, filteredActs.length - visibleActs.length);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Акт сверки</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Сверка взаиморасчётов с РУСИНВЕСТ по подтверждённым документам и оплатам
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            Данные обновлены: {formatReconciliationUpdatedAt(lastFinanceUpdatedAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => document.getElementById("reconciliation-history")?.scrollIntoView({ behavior: "smooth" })}>
            История актов
          </Button>
          <Button onClick={() => generate(false)} disabled={generateDisabled} title={generateHint}>
            {saving ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />}
            Сформировать акт сверки
          </Button>
        </div>
      </div>

      {generatedBanner && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span>✓ Акт {generatedBanner.number} сформирован</span>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => openAct(generatedBanner.id)}>Открыть</Button>
            <a href={`/api/reconciliation/${generatedBanner.id}/pdf`} className="inline-flex">
              <Button size="sm" variant="outline" type="button"><Download size={14} /> Скачать PDF</Button>
            </a>
            <Button size="sm" onClick={() => { setSendTo(companyEmail); setSendOpen(true); }}>Отправить</Button>
          </div>
        </div>
      )}

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {notice && !generatedBanner && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[240px] flex-1">
            <div className="text-[11px] font-medium text-muted-foreground">Период</div>
            <div className="mt-1">
              <FleetPeriodChips
                period={fleetPeriod}
                from={periodFrom}
                to={periodTo}
                onChange={applyFleetPeriod}
              />
            </div>
          </div>
          {organizations.length > 1 && (
            <Select
              className="min-w-[220px]"
              label="Организация"
              value={orgId}
              onChange={(e) => setOrgId(e.target.value)}
              options={organizations.map((o) => ({ value: o.id, label: o.companyName }))}
            />
          )}
          {contracts.length > 0 && (
            <Select
              className="min-w-[240px]"
              label="Договор"
              value={contractId}
              onChange={(e) => { setContractId(e.target.value); setAct(null); }}
              options={[
                ...(contracts.length > 1 ? [{ value: "all", label: "Все договоры" }] : []),
                ...contracts.map((c) => ({
                  value: c.id,
                  label: `Дог. № ${c.number}${c.signedAt ? ` от ${formatDate(c.signedAt)}` : ""}`,
                })),
              ]}
            />
          )}
        </div>

        <div className="mt-4 rounded-xl border border-brand/20 bg-brand/5 px-4 py-3">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Выбранный период</div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <div className="text-lg font-semibold text-brand">{periodCaption}</div>
            <div className="text-sm text-muted-foreground">{formatDate(periodFrom)} — {formatDate(periodTo)}</div>
          </div>
        </div>

        {view && (
          <div className="mt-5 space-y-3">
            <div className="flex flex-wrap items-stretch gap-2">
              <SummaryChip icon={<Wallet size={16} />} label="Начальное сальдо" value={view.summary.openingBalance} />
              <ArrowRight size={16} className="hidden self-center text-muted-foreground lg:block" />
              <SummaryChip icon={<ArrowUpRight size={16} />} label="Начислено за перевозки" value={view.summary.accruedAmount} />
              <ArrowRight size={16} className="hidden self-center text-muted-foreground lg:block" />
              <SummaryChip icon={<Banknote size={16} />} label="Оплачено перевозчику" value={view.summary.paidAmount} tone="green" />
              <ArrowRight size={16} className="hidden self-center text-muted-foreground lg:block" />
              <SummaryChip icon={<Scale size={16} />} label="Корректировки / зачёты" value={view.summary.adjustmentAmount} tone="orange" />
              <ArrowRight size={16} className="hidden self-center text-muted-foreground lg:block" />
              <SummaryChip icon={<Landmark size={16} />} label="Конечное сальдо" value={view.summary.closingBalance} strong />
            </div>
            {direction && (
              <div
                className={cn(
                  "rounded-xl px-4 py-3 text-sm font-semibold",
                  direction.kind === "zero" && "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
                  direction.kind === "platform_owes" && "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
                  direction.kind === "carrier_owes" && "bg-red-50 text-red-800 dark:bg-red-500/15 dark:text-red-300"
                )}
              >
                <div className="text-[11px] font-medium uppercase tracking-wide opacity-70">Текущее сальдо</div>
                <div className="mt-0.5">{direction.text}</div>
              </div>
            )}
          </div>
        )}
      </Card>

      {loading ? (
        <LoadingSpinner />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-4">
            <Card>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">Предпросмотр акта сверки</h2>
                  {act && (
                    <p className="mt-1 font-mono text-sm font-semibold text-brand">
                      {formatReconciliationActNumber(act.number, act.version)}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {view && (
                    <span title={statusTooltip(act)}>
                      <Badge status={getReconciliationStatusBadge(view.status)} label={getReconciliationStatusLabel(view.status)} />
                    </span>
                  )}
                </div>
              </div>

              {view && (
                <div className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  <InfoField label="Период" value={`${formatDate(view.periodFrom)} — ${formatDate(view.periodTo)}`} />
                  <InfoField label="Контрагент" value={view.parties?.carrier?.name || "—"} />
                  <InfoField label="Рейсов в акте" value={String(view.summary.tripCount)} />
                  <InfoField label="Договор" value={view.contract ? `№ ${view.contract.number}` : "Все договоры"} />
                </div>
              )}

              {view && (
                <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
                  <SummaryChip label="Начальное сальдо" value={view.summary.openingBalance} />
                  <SummaryChip label="Начислено / оборот" value={view.summary.accruedAmount} />
                  <SummaryChip label="Оплачено / списано" value={view.summary.paidAmount} tone="green" />
                  <SummaryChip label="Конечное сальдо" value={view.summary.closingBalance} strong />
                </div>
              )}

              {direction && view && (
                <div className="mb-4 text-sm font-semibold">{direction.text}</div>
              )}

              {view?.parties && (
                <div className="mb-4 grid gap-3 md:grid-cols-2">
                  <PartyCard title="РУСИНВЕСТ" party={view.parties.platform} />
                  <PartyCard title="Перевозчик" party={view.parties.carrier} />
                </div>
              )}

              {!view || view.lines.length === 0 ? (
                <EmptyState title="Нет операций за период" icon={<FileSpreadsheet className="h-10 w-10 text-brand/50" />} />
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full min-w-[760px] text-sm">
                    <thead>
                      <tr className="border-b border-border bg-surface-elevated text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                        <th className="px-3 py-2">Дата</th>
                        <th className="px-3 py-2">Документ</th>
                        <th className="px-3 py-2">№ документа</th>
                        <th className="px-3 py-2">Содержание операции</th>
                        <th className="px-3 py-2 text-right">Начисление</th>
                        <th className="px-3 py-2 text-right">Оплата / списание</th>
                        <th className="px-3 py-2 text-right">Остаток</th>
                      </tr>
                    </thead>
                    <tbody>
                      {view.lines.map((line) => {
                        const isEdge = line.lineKind === "opening" || line.lineKind === "closing";
                        const isAdj = line.lineKind === "adjustment";
                        const isPay = line.lineKind === "payment";
                        return (
                          <tr
                            key={`${line.sortOrder}-${line.documentNumber || line.lineKind}`}
                            className={cn(
                              "border-b border-border/60",
                              isEdge && "bg-slate-50 font-medium dark:bg-slate-800/40",
                              isAdj && "bg-amber-50/70 dark:bg-amber-500/10",
                              isPay && "bg-emerald-50/40 dark:bg-emerald-500/5"
                            )}
                          >
                            <td className="px-3 py-2 text-muted-foreground">{line.date ? formatDate(line.date) : "—"}</td>
                            <td className="px-3 py-2">
                              <span className="inline-flex items-center gap-1.5">
                                {docIcon(line.documentType)}
                                {DOCUMENT_TYPE_LABELS[line.documentType || ""] || line.documentType || "—"}
                              </span>
                            </td>
                            <td className="px-3 py-2 font-mono text-xs">
                              {line.href ? (
                                <Link href={line.href} className="text-brand hover:underline">
                                  {line.documentNumber || "открыть"}
                                </Link>
                              ) : (
                                line.documentNumber || "—"
                              )}
                            </td>
                            <td className={cn("px-3 py-2", isEdge && "font-medium")}>
                              {line.href && !isEdge ? (
                                <Link href={line.href} className="hover:text-brand hover:underline">{line.description}</Link>
                              ) : (
                                line.description
                              )}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">{line.debit ? formatReconciliationMoney(line.debit) : "—"}</td>
                            <td className={cn("px-3 py-2 text-right tabular-nums", line.credit ? "text-emerald-700" : "")}>
                              {line.credit ? formatReconciliationMoney(line.credit) : "—"}
                            </td>
                            <td className={cn("px-3 py-2 text-right tabular-nums font-medium", moneyClass(line.balance))}>
                              {formatSignedMoney(line.balance)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setDetailOpen(true)} disabled={!view}>
                  Открыть детализацию
                </Button>
                {act && (
                  <a href={`/api/reconciliation/${act.id}/pdf`} className="inline-flex">
                    <Button variant="outline" size="sm" type="button">
                      <Download size={14} /> Скачать PDF
                    </Button>
                  </a>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!act || !canManage}
                  onClick={() => {
                    setSendTo(act?.sentTo || companyEmail);
                    setSendOpen(true);
                  }}
                >
                  <Send size={14} /> Отправить
                </Button>
                <Button variant="outline" size="sm" disabled={!act || !canManage} onClick={() => setDiscOpen(true)}>
                  <AlertTriangle size={14} /> Сообщить о расхождении
                </Button>
                {act && act.status === "sent" && (
                  <Button variant="secondary" size="sm" disabled={!canManage || saving} onClick={agreeAct}>
                    <CheckCircle2 size={14} /> Подтвердить перевозчиком
                  </Button>
                )}
              </div>

              {act && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-elevated px-4 py-3">
                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Следующее действие</div>
                    <div className="mt-0.5 text-sm font-semibold">
                      {getReconciliationNextAction(
                        act.status,
                        act.discrepancies.some((d) => d.status !== "resolved" && d.status !== "rejected")
                      )}
                    </div>
                  </div>
                  {["generated", "sent", "pending_approval", "agreed"].includes(act.status) && (
                    <Button
                      onClick={() => {
                        setSendChannel("edo");
                        setSendTo(act.sentTo || companyEmail);
                        setEdoOpen(true);
                      }}
                    >
                      Перейти к подписанию (ЭДО)
                    </Button>
                  )}
                </div>
              )}

              {unclosed.length > 0 && (
                <div className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <div>
                    Обнаружен{unclosed.length === 1 ? "" : "о"} {unclosed.length} {unclosed.length === 1 ? "рейс" : unclosed.length < 5 ? "рейса" : "рейсов"} без финальных закрывающих документов. После закрытия документов суммы акта могут измениться.
                  </div>
                  <button type="button" className="shrink-0 font-medium underline" onClick={() => setUnclosedOpen(true)}>
                    Показать рейсы
                  </button>
                </div>
              )}
              {view?.warnings?.backdated && (
                <div className="mt-3 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900">
                  После последнего акта появились операции задним числом. Рекомендуем сформировать новую версию.
                </div>
              )}
            </Card>

            {act && act.discrepancies.length > 0 && (
              <Card title="Расхождения">
                <div className="space-y-3">
                  {act.discrepancies.map((d) => (
                    <div key={d.id} className="rounded-xl border border-orange-200 bg-orange-50/60 px-3 py-3 dark:border-orange-500/30 dark:bg-orange-500/10">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge status="needs_data" label={getDiscrepancyStatusLabel(d.status)} />
                        <span className="text-sm font-semibold">{formatReconciliationMoney(d.amount)}</span>
                      </div>
                      <p className="mt-2 text-sm">{d.comment}</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {d.reportedByName} · {formatDateTime(d.createdAt)}
                        {d.takenByName ? ` · в работе: ${d.takenByName}` : ""}
                      </p>
                      {d.resolutionNote && <p className="mt-1 text-xs text-muted-foreground">Итог: {d.resolutionNote}</p>}
                      {d.hasFile && (
                        <a className="mt-1 inline-block text-xs text-brand underline" href={`/api/reconciliation/${act.id}/discrepancy/${d.id}/file`}>
                          {d.fileName || "Вложение"}
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {act && (
              <Card title="История обработки">
                <div className="mb-3 rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm">
                  <div>Текущий статус: <span className="font-semibold">{getReconciliationStatusLabel(act.status)}</span></div>
                  <div className="text-xs text-muted-foreground">Следующее действие: {getReconciliationNextAction(act.status, act.discrepancies.some((d) => d.status === "reported" || d.status === "in_progress"))}</div>
                </div>
                {act.events.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Событий пока нет</p>
                ) : (
                  <ol className="relative space-y-3 border-l border-border pl-4">
                    {act.events.map((event) => {
                      const payload = event.payload || {};
                      return (
                        <li key={event.id} className={cn("relative rounded-xl border px-3 py-2.5", eventToneClass(event.type))}>
                          <span className="absolute -left-[21px] top-3 h-2.5 w-2.5 rounded-full bg-brand" />
                          <div className="text-sm font-medium">{getReconciliationEventLabel(event.type)}</div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {formatDateTime(event.createdAt)} · {event.actorName} · {event.actorOrg || actorKind(event.actorRole)} · {getReconciliationRoleLabel(event.actorRole)}
                            {event.version ? ` · v${event.version}` : ""}
                          </div>
                          {event.type === "sent" && (
                            <div className="mt-1 text-xs">
                              Кому: {String(payload.recipient || act.sentTo || "—")} · канал: {String(payload.channel || act.sentChannel || "email")}
                            </div>
                          )}
                          {event.type === "discrepancy_reported" && (
                            <div className="mt-1 text-xs">
                              Сумма {formatReconciliationMoney(Number(payload.amount || 0))}
                              {event.comment ? ` · ${event.comment}` : payload.comment ? ` · ${String(payload.comment)}` : ""}
                              {payload.fileName ? ` · файл: ${String(payload.fileName)}` : ""}
                            </div>
                          )}
                          {event.comment && event.type !== "discrepancy_reported" && (
                            <div className="mt-1 text-xs">{event.comment}</div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </Card>
            )}
          </div>

          <div className="space-y-4">
            <Card title="История актов" compact>
              <div id="reconciliation-history" />
              <div className="mb-3 flex flex-wrap gap-1">
                {HISTORY_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => { setHistoryFilter(f.id); setHistoryLimit(5); }}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[11px] font-medium",
                      historyFilter === f.id ? "bg-brand text-white" : "bg-surface-elevated text-muted-foreground"
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {filteredActs.length === 0 ? (
                <p className="px-1 py-6 text-center text-xs text-muted-foreground">Актов пока нет</p>
              ) : (
                <div className="space-y-2">
                  {visibleActs.map((item) => (
                    <article
                      key={item.id}
                      className={cn(
                        "overflow-hidden rounded-xl border transition-colors",
                        act?.id === item.id ? "border-brand bg-brand/5" : "border-border hover:bg-surface-hover"
                      )}
                    >
                      <button type="button" onClick={() => openAct(item.id)} className="w-full px-3 py-2.5 text-left">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold">
                            {formatReconciliationActNumber(item.number, item.version)}
                          </span>
                          <Badge status={getReconciliationStatusBadge(item.status)} label={getReconciliationStatusLabel(item.status)} />
                        </div>
                        <div className="mt-1 text-[11px] text-muted-foreground">
                          {formatDate(item.periodFrom)} — {formatDate(item.periodTo)} · {item.tripCount} рейс.
                        </div>
                        {acts.filter((a) => actGroupKey(a, actsById) === actGroupKey(item, actsById)).length > 1 && (
                          <div className="mt-1 text-[11px] text-brand">
                            История версий: {acts
                              .filter((a) => actGroupKey(a, actsById) === actGroupKey(item, actsById))
                              .sort((a, b) => a.version - b.version)
                              .map((a) => `v${a.version}`)
                              .join(", ")}
                          </div>
                        )}
                        <div className="mt-2 grid grid-cols-3 gap-1 text-[11px]">
                          <div>
                            <div className="text-muted-foreground">Нач.</div>
                            <div className="tabular-nums">{formatReconciliationMoney(item.openingBalance)}</div>
                          </div>
                          <div>
                            <div className="text-muted-foreground">Оборот</div>
                            <div className="tabular-nums">{formatReconciliationMoney(item.turnoverAmount)}</div>
                          </div>
                          <div>
                            <div className="text-muted-foreground">Кон.</div>
                            <div className="font-medium tabular-nums">{formatReconciliationMoney(item.closingBalance)}</div>
                          </div>
                        </div>
                        <div className="mt-1 text-[11px] text-muted-foreground">Сформирован {formatDateTime(item.createdAt)}</div>
                      </button>
                      <div className="flex flex-wrap gap-2 border-t border-border/60 px-3 py-2">
                        <Button size="sm" variant="secondary" onClick={() => openAct(item.id)}>
                          <FileText size={14} /> Открыть
                        </Button>
                        <a href={`/api/reconciliation/${item.id}/pdf`} className="inline-flex">
                          <Button size="sm" variant="secondary" type="button">
                            <Download size={14} /> PDF
                          </Button>
                        </a>
                        <Button
                          size="sm"
                          disabled={!canManage}
                          onClick={() => {
                            openAct(item.id).then(() => {
                              setSendTo(companyEmail);
                              setSendOpen(true);
                            });
                          }}
                        >
                          <Send size={14} /> Отправить
                        </Button>
                      </div>
                    </article>
                  ))}
                  {hiddenActs > 0 && (
                    <button
                      type="button"
                      className="w-full rounded-lg py-2 text-center text-xs font-medium text-brand hover:underline"
                      onClick={() => setHistoryLimit(filteredActs.length)}
                    >
                      Показать всю историю ({hiddenActs})
                    </button>
                  )}
                </div>
              )}
            </Card>

            <Card title="Статус текущего акта" compact>
              {act && (
                <div className="mb-3 space-y-1 rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm">
                  <div>Текущий статус: <span className="font-semibold">{getReconciliationStatusLabel(act.status)}</span></div>
                  <div className="text-xs text-muted-foreground">{formatDateTime(act.statusChangedAt || act.generatedAt)}</div>
                  <div className="text-xs">Текущая версия: v{act.version}</div>
                  <div className="text-xs text-muted-foreground">Следующее действие: {getReconciliationNextAction(act.status, act.discrepancies.some((d) => d.status === "reported" || d.status === "in_progress"))}</div>
                </div>
              )}
              <ol className="space-y-2.5">
                {RECONCILIATION_STATUS_FLOW.map((step) => {
                  const current = view?.status || "draft";
                  const state = stepState(step, current);
                  return (
                    <li key={step} className="flex items-start gap-2.5">
                      <span
                        className={cn(
                          "mt-0.5 flex h-5 w-5 items-center justify-center rounded-full border text-[10px]",
                          state === "done" && "border-emerald-500 bg-emerald-500 text-white",
                          state === "current" && "border-amber-500 bg-amber-500 text-white",
                          state === "todo" && "border-border text-muted-foreground"
                        )}
                      >
                        {state === "done" ? <Check size={11} /> : null}
                      </span>
                      <div>
                        <div className={cn("text-sm", state === "current" && "font-semibold")}>{getReconciliationStatusLabel(step)}</div>
                        {act && stepStamp(act, step) && <div className="text-[11px] text-muted-foreground">{stepStamp(act, step)}</div>}
                      </div>
                    </li>
                  );
                })}
              </ol>
              {(view?.status === "discrepancy") && (
                <div className="mt-3 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-900">
                  Альтернативная ветка: есть расхождения. После исправления формируется новая версия акта.
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      <DialogModal
        open={duplicateOpen}
        onClose={() => setDuplicateOpen(false)}
        title="Акт уже сформирован"
        footer={
          <>
            <Button variant="secondary" onClick={() => { if (existingId) openAct(existingId); setDuplicateOpen(false); }}>Открыть существующий</Button>
            <Button onClick={() => generate(true)} disabled={saving}>Создать новую версию</Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          За этот период уже есть актуальный акт, финансовые данные не изменились. Можно открыть его или сформировать новую версию.
        </p>
      </DialogModal>

      <DialogModal
        open={sendOpen}
        onClose={() => setSendOpen(false)}
        title="Отправить акт сверки"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSendOpen(false)}>Отмена</Button>
            <Button onClick={() => void sendAct()} disabled={saving}><Send size={14} /> Отправить</Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-muted-foreground">Отправка фиксирует получателя, канал, дату и пользователя. Акт перейдёт в статус «Отправлен».</p>
        <label className="text-sm font-medium">Канал</label>
        <select
          className="mt-1.5 mb-3 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm"
          value={sendChannel}
          onChange={(e) => setSendChannel(e.target.value)}
        >
          <option value="email">Электронная почта</option>
          <option value="in_app">В системе</option>
          <option value="edo">ЭДО (Диадок / СБИС)</option>
        </select>
        {sendChannel === "email" && (
          <>
            <label className="text-sm font-medium">Получатель</label>
            <input
              className="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm"
              value={sendTo}
              onChange={(e) => setSendTo(e.target.value)}
              placeholder="email@company.ru"
            />
          </>
        )}
      </DialogModal>

      <DialogModal
        open={edoOpen}
        onClose={() => setEdoOpen(false)}
        title="Подписание через ЭДО"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEdoOpen(false)}>Отмена</Button>
            <Button
              onClick={async () => {
                setSendChannel("edo");
                await sendAct("edo");
                setEdoOpen(false);
              }}
              disabled={saving || !act}
            >
              Подготовить отправку в ЭДО
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted-foreground">
          Акт будет подготовлен к отправке в систему электронного документооборота (Диадок / СБИС).
          Платформа фиксирует канал «ЭДО», получателя и дату — внешний оператор подключает подпись с вашей стороны.
        </p>
      </DialogModal>

      <DialogModal
        open={discOpen}
        onClose={() => setDiscOpen(false)}
        title="Сообщить о расхождении"
        width={520}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDiscOpen(false)}>Отмена</Button>
            <Button onClick={submitDiscrepancy} disabled={saving || !discComment.trim()}>Отправить</Button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="block text-sm font-medium">Сумма расхождения, ₽</label>
          <input
            className="w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm"
            value={discAmount}
            onChange={(e) => setDiscAmount(e.target.value)}
            placeholder="0,00"
          />
          <Textarea label="Комментарий" value={discComment} onChange={(e) => setDiscComment(e.target.value)} placeholder="Что не сходится и на какую операцию" />
          <label className="block text-sm font-medium">Свой акт / выписка (необязательно)</label>
          <label className="flex cursor-pointer flex-col items-center rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground transition-colors hover:border-brand/40">
            <input type="file" className="hidden" onChange={(e) => setDiscFile(e.target.files?.[0] || null)} />
            {discFile ? discFile.name : "Приложить акт, выписку или документ"}
          </label>
        </div>
      </DialogModal>

      <ResizableModal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title="Детализация операций"
        subtitle={view ? `${formatDate(view.periodFrom)} — ${formatDate(view.periodTo)}` : undefined}
        storageKey="reconciliation-detail"
      >
        <OperationsTable lines={view?.lines || []} />
      </ResizableModal>

      <ResizableModal
        open={tripsOpen}
        onClose={() => setTripsOpen(false)}
        title="Перевозки, вошедшие в сверку"
        storageKey="reconciliation-trips"
      >
        <TripsTable trips={act?.trips || view?.trips || []} />
      </ResizableModal>

      <DialogModal open={unclosedOpen} onClose={() => setUnclosedOpen(false)} title="Незакрытые рейсы" width={640}>
        <TripsTable
          trips={unclosed.map((t) => ({
            id: t.id,
            orderNumber: t.orderNumber,
            route: t.route,
            amount: t.amount,
            closingDocument: t.status,
            href: `/carrier/trips/${t.id}`,
          }))}
        />
      </DialogModal>
    </div>
  );
}

function SummaryChip({
  label,
  value,
  tone,
  strong,
  icon,
}: {
  label: string;
  value: number;
  tone?: "green" | "orange";
  strong?: boolean;
  icon?: ReactNode;
}) {
  return (
    <div className="min-w-[132px] flex-1 rounded-xl border border-border bg-surface-elevated px-3 py-2.5">
      <div className="flex items-center gap-2">
        {icon && (
          <span className={cn(
            "inline-flex h-8 w-8 items-center justify-center rounded-lg",
            tone === "green" ? "bg-emerald-50 text-emerald-700" : tone === "orange" ? "bg-amber-50 text-amber-700" : "bg-brand/10 text-brand"
          )}>
            {icon}
          </span>
        )}
        <div className="text-[11px] text-muted-foreground">{label}</div>
      </div>
      <div
        className={cn(
          "mt-0.5 tabular-nums",
          strong ? "text-lg font-bold" : "text-base font-semibold",
          tone === "green" && "text-emerald-700 dark:text-emerald-400",
          tone === "orange" && "text-amber-700 dark:text-amber-400"
        )}
      >
        {roundMoney(value) === 0 ? "0,00 ₽" : formatReconciliationMoney(value)}
      </div>
    </div>
  );
}

function InfoField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-sm font-medium">{value}</div>
    </div>
  );
}

function statusTooltip(act: ActDetail | null) {
  if (!act) return undefined;
  const last = act.events[act.events.length - 1];
  if (!last) return `${getReconciliationStatusLabel(act.status)} · ${act.generatedByName}`;
  return `${getReconciliationEventLabel(last.type)} · ${last.actorName} · ${formatDateTime(last.createdAt)}`;
}

function actorKind(role?: string | null) {
  if (role === "admin" || role === "dispatcher") return "РУСИНВЕСТ";
  if (role === "carrier_owner") return "Перевозчик";
  return "Система";
}

function PartyCard({ title, party }: { title: string; party: Party }) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3">
      <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Building2 size={12} /> {title}
      </div>
      <div className="text-sm font-semibold">{party.name}</div>
      <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
        {party.inn && <div>ИНН {party.inn}{party.kpp ? ` / КПП ${party.kpp}` : ""}</div>}
        {party.address && <div>{party.address}</div>}
        {party.bank && <div>{party.bank.bankName}, р/с {party.bank.account}</div>}
      </div>
    </div>
  );
}

function OperationsTable({ lines }: { lines: Line[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
            <th className="px-2 py-2">Дата</th>
            <th className="px-2 py-2">Документ</th>
            <th className="px-2 py-2">№</th>
            <th className="px-2 py-2">Содержание</th>
            <th className="px-2 py-2 text-right">Начисление</th>
            <th className="px-2 py-2 text-right">Оплата</th>
            <th className="px-2 py-2 text-right">Остаток</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={`${line.sortOrder}-${line.documentNumber}`} className="border-b border-border/50">
              <td className="px-2 py-2">{line.date ? formatDate(line.date) : "—"}</td>
              <td className="px-2 py-2">{DOCUMENT_TYPE_LABELS[line.documentType || ""] || line.documentType || "—"}</td>
              <td className="px-2 py-2 font-mono text-xs">
                {line.href ? <Link href={line.href} className="text-brand hover:underline">{line.documentNumber || "открыть"}</Link> : line.documentNumber || "—"}
              </td>
              <td className="px-2 py-2">{line.description}</td>
              <td className="px-2 py-2 text-right">{line.debit ? formatReconciliationMoney(line.debit) : "—"}</td>
              <td className="px-2 py-2 text-right">{line.credit ? formatReconciliationMoney(line.credit) : "—"}</td>
              <td className={cn("px-2 py-2 text-right", moneyClass(line.balance))}>{formatSignedMoney(line.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TripsTable({ trips }: { trips: TripRow[] }) {
  if (!trips.length) return <p className="text-sm text-muted-foreground">В сверку не вошло ни одной перевозки.</p>;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
          <th className="py-2">Номер</th>
          <th className="py-2">Маршрут</th>
          <th className="py-2 text-right">Сумма</th>
          <th className="py-2">Закрывающий документ</th>
        </tr>
      </thead>
      <tbody>
        {trips.map((trip) => (
          <tr key={trip.id} className="border-b border-border/50">
            <td className="py-2"><Link href={trip.href} className="text-brand hover:underline">{trip.orderNumber}</Link></td>
            <td className="py-2">{trip.route}</td>
            <td className="py-2 text-right">{formatReconciliationMoney(trip.amount)}</td>
            <td className="py-2">{trip.closingDocument || "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function stepState(step: string, status: string): "done" | "current" | "todo" {
  const flow = ["generated", "sent", "pending_approval", "agreed", "signed"];
  if (status === "cancelled") return "todo";
  if (status === "draft") return step === "generated" ? "current" : "todo";
  if (status === "discrepancy") {
    if (["generated", "sent", "pending_approval"].includes(step)) return "done";
    if (step === "pending_approval") return "done";
    return "todo";
  }
  const mapped = status === "draft" ? "generated" : status;
  const si = flow.indexOf(step);
  const ci = flow.indexOf(mapped);
  if (si < 0 || ci < 0) return "todo";
  if (si < ci) return "done";
  if (si === ci) return "current";
  return "todo";
}

function stepStamp(act: ActDetail, step: string) {
  if (step === "generated") return formatDateTime(act.generatedAt);
  if (step === "sent" && act.sentAt) return formatDateTime(act.sentAt);
  if (step === "pending_approval") {
    const confirmed = act.events.find((e) => e.type === "carrier_confirmed");
    return confirmed ? formatDateTime(confirmed.createdAt) : "";
  }
  if (step === "agreed" && act.agreedAt) return formatDateTime(act.agreedAt);
  return "";
}
