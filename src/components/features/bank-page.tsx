"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowUpRight,
  Banknote,
  Bell,
  Check,
  ChevronDown,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  Fuel,
  Gauge,
  History,
  Landmark,
  Lock,
  Package,
  Percent,
  Plus,
  Route,
  Search,
  Settings,
  ShieldCheck,
  Truck,
  Users,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import { Button, Card, EmptyState, Input, LoadingSpinner } from "@/components/ui";
import { AnchoredPopover } from "@/components/ui/anchored-popover";
import { DateInput } from "@/components/ui/date-input";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { formatCurrency, formatDate, formatDateTime, cn } from "@/lib/utils";
import {
  HISTORY_PERIODS,
  LEDGER_EXPENSE_TYPES,
  LEDGER_INCOME_TYPES,
  LEDGER_TYPE_GROUPS,
  LEDGER_TYPES,
  ledgerTypeLabel,
  sameTypeSet,
} from "@/lib/nominal-account-types";

type Tx = {
  id: string;
  operationNumber: string;
  type: string;
  typeLabel: string;
  amount: number;
  occurredAt: string;
  counterparty: string | null;
  tripId: string | null;
  tripNumber: string | null;
  vehicleLabel: string | null;
  purpose: string;
  status: string;
  statusLabel: string;
  errorReason: string | null;
  source: string;
  sourceId: string;
  sourceUrl: string | null;
  balanceBefore: number;
  balanceAfter: number;
  hasDocument: boolean;
  documentName: string | null;
};

type Settlement = {
  id: string;
  label: string;
  companyName: string;
  bankName: string;
  bik: string;
  accountNumber: string;
  correspondentAccount: string | null;
  inn: string | null;
  isDefault: boolean;
};

type AccountPayload = {
  canViewFinance: boolean;
  canManageFinance: boolean;
  account: {
    id: string;
    title: string;
    balance: number;
    availableForWithdrawal: number;
    reservedAmount: number;
    financingDebt: number;
    workingCapital: { limit: number; used: number; available: number };
    tripMoney: { limit: number; used: number; reserved: number; available: number; paid: number };
    notifyOnOperations: boolean;
    notifyOnWithdrawals: boolean;
    notifyEmail: string | null;
    dailyWithdrawalLimit: number | null;
    singleOperationLimit: number | null;
    largeOperationThreshold: number;
    requireLargeOpConfirmation: boolean;
    company: { id: string; companyName: string; inn: string | null; address: string | null; city: string | null } | null;
  } | null;
  settlementAccounts: Settlement[];
  tripMoney?: { limit: number; used: number; reserved: number; available: number; paid: number };
  turnover: { inflow: number; outflow: number; net: number };
  transactions: Tx[];
  highlightId?: string | null;
  total: number;
  financeUsers: {
    id: string;
    fullName: string;
    email: string;
    role: string;
    canViewFinance: boolean;
    canManageFinance: boolean;
  }[];
  actionLog: { id: string; action: string; summary: string; createdAt: string; userName: string | null }[];
};

const TYPE_BADGE: Record<string, string> = {
  trip_income: "bg-emerald-50 text-emerald-700 ring-emerald-100",
  topup: "bg-emerald-50 text-emerald-700 ring-emerald-100",
  working_capital: "bg-orange-50 text-orange-700 ring-orange-100",
  withdrawal: "bg-amber-50 text-amber-800 ring-amber-100",
  gsm: "bg-violet-50 text-violet-700 ring-violet-100",
  platon: "bg-sky-50 text-sky-700 ring-sky-100",
  avtodor: "bg-cyan-50 text-cyan-700 ring-cyan-100",
  spare_parts: "bg-slate-100 text-slate-700 ring-slate-200",
  repair: "bg-rose-50 text-rose-700 ring-rose-100",
  trip_money: "bg-indigo-50 text-indigo-700 ring-indigo-100",
  repayment: "bg-blue-50 text-blue-700 ring-blue-100",
  offset: "bg-indigo-50 text-indigo-700 ring-indigo-100",
  commission: "bg-slate-100 text-slate-600 ring-slate-200",
  other: "bg-slate-100 text-slate-600 ring-slate-200",
};

function TypeIcon({ type, className }: { type: string; className?: string }) {
  const props = { size: 14, className };
  if (type === "trip_income") return <Truck {...props} />;
  if (type === "gsm") return <Fuel {...props} />;
  if (type === "platon" || type === "avtodor") return <Route {...props} />;
  if (type === "repair") return <Wrench {...props} />;
  if (type === "spare_parts") return <Package {...props} />;
  if (type === "working_capital" || type === "repayment") return <Banknote {...props} />;
  if (type === "commission") return <Percent {...props} />;
  if (type === "withdrawal") return <ArrowUpRight {...props} />;
  return <Wallet {...props} />;
}

function formatSigned(amount: number) {
  const formatted = formatCurrency(Math.abs(amount));
  if (amount > 0) return `+${formatted}`;
  if (amount < 0) return `−${formatted}`;
  return formatted;
}

function typeSelectionChips(types: string[]) {
  if (!types.length) return { chips: [] as { key: string; label: string; remove: string[] }[], extra: 0 };
  if (sameTypeSet(types, LEDGER_INCOME_TYPES)) {
    return { chips: [{ key: "__income__", label: "Все поступления", remove: [...LEDGER_INCOME_TYPES] }], extra: 0 };
  }
  if (sameTypeSet(types, LEDGER_EXPENSE_TYPES)) {
    return { chips: [{ key: "__expense__", label: "Все расходы", remove: [...LEDGER_EXPENSE_TYPES] }], extra: 0 };
  }
  const items = types.map((value) => ({ key: value, label: ledgerTypeLabel(value), remove: [value] }));
  if (items.length <= 2) return { chips: items, extra: 0 };
  return { chips: items.slice(0, 2), extra: items.length - 2 };
}

function maskAccount(n: string) {
  const digits = n.replace(/\s/g, "");
  if (digits.length < 8) return digits;
  return `${digits.slice(0, 4)} ${digits.slice(4, 8)} •••• ${digits.slice(-4)}`;
}

export function BankPage() {
  const [data, setData] = useState<AccountPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [historyPeriod, setHistoryPeriod] = useState("");
  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");
  const [turnoverPeriod, setTurnoverPeriod] = useState<"month" | "custom">("month");
  const [turnoverFrom, setTurnoverFrom] = useState("");
  const [turnoverTo, setTurnoverTo] = useState("");
  const [take, setTake] = useState(5);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [settlementId, setSettlementId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [banner, setBanner] = useState<{ tone: "ok" | "wait" | "err"; text: string } | null>(null);
  const [selected, setSelected] = useState<Tx | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"requisites" | "notify" | "limits" | "users" | "confirm">("requisites");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const amountRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);

  const query = useMemo(() => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set("q", q.trim());
    if (types.length) sp.set("types", types.join(","));
    sp.set("period", turnoverPeriod);
    if (turnoverPeriod === "custom" && turnoverFrom) sp.set("turnoverFrom", turnoverFrom);
    if (turnoverPeriod === "custom" && turnoverTo) sp.set("turnoverTo", turnoverTo);
    if (historyPeriod) sp.set("historyPeriod", historyPeriod);
    if (historyPeriod === "custom" && historyFrom) sp.set("from", historyFrom);
    if (historyPeriod === "custom" && historyTo) sp.set("to", historyTo);
    sp.set("take", String(take));
    if (typeof window !== "undefined") {
      const page = new URLSearchParams(window.location.search);
      if (page.get("sourceId")) sp.set("sourceId", page.get("sourceId") || "");
      if (page.get("source")) sp.set("source", page.get("source") || "");
    }
    return sp.toString();
  }, [q, types, turnoverPeriod, turnoverFrom, turnoverTo, historyPeriod, historyFrom, historyTo, take]);

  const load = useCallback(async () => {
    const res = await fetch(`/api/bank?${query}`);
    const json = await res.json();
    if (res.ok) {
      setData(json);
    }
    setLoading(false);
  }, [query]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  useEffect(() => {
    if (!data?.highlightId || selected) return;
    const hit = data.transactions.find((t) => t.id === data.highlightId);
    if (hit) setSelected(hit);
  }, [data, selected]);

  useEffect(() => {
    const accounts = data?.settlementAccounts || [];
    if (!accounts.length) {
      setSettlementId("");
      return;
    }
    setSettlementId((prev) => {
      if (prev && accounts.some((s) => s.id === prev)) return prev;
      return (accounts.find((s) => s.isDefault) || accounts[0]).id;
    });
  }, [data]);

  const account = data?.account;
  const available = account?.availableForWithdrawal ?? 0;
  const tm = account?.tripMoney ?? data?.tripMoney;
  const tmPct = tm && tm.limit > 0 ? Math.min(100, Math.round((tm.used / tm.limit) * 100)) : 0;
  const selectedSettlement = data?.settlementAccounts.find((s) => s.id === settlementId) || data?.settlementAccounts[0];

  function setTypeFilter(next: string[]) {
    setTake(5);
    setTypes(next);
  }

  function parseAmount() {
    const n = Number(String(withdrawAmount).replace(/\s/g, "").replace(",", "."));
    return n;
  }

  async function submitWithdraw() {
    const amount = parseAmount();
    setError("");
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Сумма вывода должна быть больше нуля");
      return;
    }
    if (amount > available) {
      setError("Сумма вывода не может превышать «Доступно к выводу»");
      return;
    }
    if (account?.requireLargeOpConfirmation && amount >= account.largeOperationThreshold && !confirmOpen) {
      setConfirmOpen(true);
      return;
    }
    setConfirmOpen(false);
    setSaving(true);
    const res = await fetch("/api/bank/withdraw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount, settlementAccountId: settlementId || undefined }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Не удалось создать вывод");
      setBanner({ tone: "err", text: json.error || "Ошибка вывода средств" });
      return;
    }
    setWithdrawAmount("");
    const st = json.transaction?.statusLabel || "В обработке";
    setBanner({ tone: "wait", text: `Вывод средств создан · статус: ${st}` });
    await load();
  }

  function exportUrl(format: "xlsx" | "csv") {
    const sp = new URLSearchParams(query);
    sp.delete("take");
    sp.set("format", format);
    return `/api/bank/export?${sp.toString()}`;
  }

  if (loading && !data) return <LoadingSpinner />;

  if (data && !data.canViewFinance) {
    return (
      <Card>
        <EmptyState
          title="Финансовые данные скрыты"
          description="У вашей учётной записи нет права просматривать номинальный счёт."
          icon={<Lock className="h-10 w-10 text-brand/50" />}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">РУСИНВЕСТ Банк</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">Номинальный счёт</p>
      </div>

      {banner && (
        <div
          className={cn(
            "flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm",
            banner.tone === "wait" && "border-amber-200 bg-amber-50 text-amber-900",
            banner.tone === "ok" && "border-emerald-200 bg-emerald-50 text-emerald-800",
            banner.tone === "err" && "border-red-200 bg-red-50 text-red-800"
          )}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-current/70 hover:text-current" aria-label="Закрыть">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl bg-brand p-4 text-white shadow-md shadow-brand/20">
              <div className="flex items-center gap-2 text-white/80">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                  <Wallet size={16} />
                </span>
                <span className="text-xs font-medium">Общий баланс</span>
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight">{formatCurrency(account?.balance ?? 0)}</p>
              <p className="mt-1 text-xs text-white/70">на номинальном счёте</p>
            </div>
            <KpiCard icon={<Lock size={16} />} label="Доступно к выводу" value={available} hint="на расчётный счёт" />
            <KpiCard icon={<Lock size={16} />} label="Зарезервировано" value={account?.reservedAmount ?? 0} hint="под рейсы и операции" />
            <KpiCard icon={<Lock size={16} />} label="Задолженность по финансированию" value={account?.financingDebt ?? 0} hint="к погашению" />
          </div>

          <Card className="overflow-visible">
            <div className="flex flex-col gap-3 xl:flex-row xl:flex-nowrap xl:items-end">
              <div className="shrink-0 space-y-1.5">
                <span className="block h-[18px]" aria-hidden />
                <p className="flex h-[52px] items-center whitespace-nowrap text-sm font-semibold">Вывести средства</p>
              </div>
              <div className="min-w-0 flex-1">
                <SettlementPicker
                  accounts={data?.settlementAccounts || []}
                  value={settlementId}
                  onChange={setSettlementId}
                  disabled={!data?.canManageFinance}
                  onAdd={() => {
                    setSettingsTab("requisites");
                    setSettingsOpen(true);
                  }}
                />
              </div>
              <div className="shrink-0 space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Доступно к выводу</p>
                <p className="flex h-[52px] items-center whitespace-nowrap text-lg font-semibold text-emerald-700">
                  {formatCurrency(available)}
                </p>
              </div>
              <div ref={amountRef} className="w-full min-w-0 sm:w-52">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Сумма вывода</span>
                  <input
                    inputMode="decimal"
                    placeholder="Введите сумму"
                    value={withdrawAmount}
                    onChange={(e) => {
                      setWithdrawAmount(e.target.value);
                      setError("");
                    }}
                    disabled={!data?.canManageFinance}
                    className="h-[52px] w-full rounded-xl border border-border bg-surface px-4 text-sm shadow-sm placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-60"
                  />
                </label>
              </div>
              <div className="shrink-0 space-y-1.5">
                <span className="block h-[18px]" aria-hidden />
                <Button
                  className="h-[52px] whitespace-nowrap px-5"
                  onClick={() => void submitWithdraw()}
                  disabled={saving || !data?.canManageFinance || !(data?.settlementAccounts || []).length}
                >
                  <ArrowUpRight size={16} /> Вывести средства
                </Button>
              </div>
            </div>
            {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
            {!(data?.settlementAccounts || []).length && (
              <p className="mt-2 text-xs text-muted-foreground">
                Сначала укажите расчётный счёт компании — нажмите поле слева или откройте настройки.
              </p>
            )}
          </Card>

          <div ref={historyRef}>
            <Card>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <h2 className="mr-auto shrink-0 text-base font-semibold">История операций</h2>
                <div className="relative min-w-[180px] flex-1 sm:max-w-[240px]">
                  <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    className="h-9 w-full rounded-lg border border-border bg-surface py-1.5 pl-8 pr-3 text-sm"
                    placeholder="Рейс, заявка, ТС, ИНН, сумма…"
                    value={q}
                    onChange={(e) => {
                      setQ(e.target.value);
                      setTake(5);
                    }}
                  />
                </div>
                <TypeFilterDropdown types={types} onChange={setTypeFilter} />
                <PeriodFilterDropdown
                  period={historyPeriod}
                  from={historyFrom}
                  to={historyTo}
                  onChange={(next) => {
                    setTake(5);
                    setHistoryPeriod(next.period);
                    if (next.from !== undefined) setHistoryFrom(next.from);
                    if (next.to !== undefined) setHistoryTo(next.to);
                  }}
                />
                <a href={exportUrl("xlsx")}>
                  <Button type="button" variant="secondary" size="sm" className="h-9">
                    <FileSpreadsheet size={14} /> Excel
                  </Button>
                </a>
                <a href={exportUrl("csv")}>
                  <Button type="button" variant="ghost" size="sm" className="h-9">
                    <FileText size={14} /> CSV
                  </Button>
                </a>
              </div>

              {!data?.transactions.length ? (
                <EmptyState title="Операций по выбранным фильтрам нет" icon={<Landmark className="h-10 w-10 text-brand/50" />} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                        <th className="px-2 py-2 font-medium">Дата и время</th>
                        <th className="px-2 py-2 font-medium">Тип операции</th>
                        <th className="px-2 py-2 font-medium">Контрагент / ТС</th>
                        <th className="px-2 py-2 font-medium">Назначение</th>
                        <th className="px-2 py-2 text-right font-medium">Сумма</th>
                        <th className="px-2 py-2 font-medium">Статус</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.transactions.map((tx) => (
                        <tr
                          key={tx.id}
                          className="cursor-pointer border-b border-border/60 transition-colors hover:bg-surface-hover/60"
                          onClick={() => setSelected(tx)}
                        >
                          <td className="whitespace-nowrap px-2 py-3 text-muted-foreground">{formatDateTime(tx.occurredAt)}</td>
                          <td className="px-2 py-3">
                            <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1", TYPE_BADGE[tx.type] || TYPE_BADGE.other)}>
                              <TypeIcon type={tx.type} />
                              {tx.typeLabel}
                            </span>
                          </td>
                          <td className="px-2 py-3">
                            <div className="font-medium">{tx.counterparty || "—"}</div>
                            <div className="text-xs text-muted-foreground">
                              {[tx.tripNumber ? `Рейс ${tx.tripNumber}` : null, tx.vehicleLabel].filter(Boolean).join(" · ") || "—"}
                            </div>
                          </td>
                          <td className="max-w-[240px] truncate px-2 py-3 text-muted-foreground" title={tx.purpose}>
                            {tx.purpose}
                          </td>
                          <td className={cn("whitespace-nowrap px-2 py-3 text-right font-semibold", tx.amount > 0 ? "text-emerald-600" : "text-red-600")}>
                            {formatSigned(tx.amount)}
                          </td>
                          <td className="px-2 py-3">
                            <StatusPill status={tx.status} label={tx.statusLabel} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {(data?.total || 0) > take && (
                <div className="mt-4 flex justify-center">
                  <Button type="button" variant="secondary" onClick={() => setTake((n) => n + 5)}>
                    Показать ещё 5 операций
                  </Button>
                </div>
              )}
            </Card>
          </div>
        </div>

        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Доступное финансирование</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Деньги на рейс</p>
                <p className="mt-1 text-2xl font-bold">
                  {formatCurrency(tm && tm.limit > 0 ? tm.available : (tm?.used ?? 0))}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tm && tm.limit > 0 ? `Лимит ${formatCurrency(tm.limit)}` : "Лимит не задан"}
                </p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
                <CreditCard size={18} />
              </span>
            </div>
            {tm && tm.limit > 0 && (
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-hover">
                <div className="h-full rounded-full bg-brand" style={{ width: `${tmPct}%` }} />
              </div>
            )}
            <div className="mt-3 flex justify-between text-xs">
              <div>
                <p className="text-muted-foreground">Использовано</p>
                <p className="font-semibold">{formatCurrency(tm?.used ?? 0)}</p>
              </div>
              <div className="text-right">
                <p className="text-muted-foreground">Доступно</p>
                <p className="font-semibold text-emerald-700">{formatCurrency(tm?.available ?? 0)}</p>
              </div>
            </div>
            <Link
              href="/carrier/financing/express"
              className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-brand px-3 py-2.5 text-sm font-medium text-white hover:bg-brand-light"
            >
              Деньги на рейс <ArrowUpRight size={16} />
            </Link>
          </Card>

          <Card>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Оборот за период</h3>
              <select
                className="rounded-lg border border-border bg-surface px-2 py-1 text-xs"
                value={turnoverPeriod}
                onChange={(e) => setTurnoverPeriod(e.target.value as "month" | "custom")}
              >
                <option value="month">Этот месяц</option>
                <option value="custom">Произвольный период</option>
              </select>
            </div>
            {turnoverPeriod === "custom" && (
              <div className="mb-3 grid grid-cols-2 gap-2">
                <DateInput label="С" value={turnoverFrom} onChange={(e) => setTurnoverFrom(e.target.value)} />
                <DateInput label="По" value={turnoverTo} onChange={(e) => setTurnoverTo(e.target.value)} />
              </div>
            )}
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Поступления</span>
                <span className="font-semibold text-emerald-600">{formatCurrency(data?.turnover.inflow ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Списания</span>
                <span className="font-semibold text-red-600">{formatCurrency(data?.turnover.outflow ?? 0)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2">
                <span className="font-medium">Разница</span>
                <span className="font-bold">{formatCurrency(data?.turnover.net ?? 0)}</span>
              </div>
            </div>
          </Card>

          <Card>
            <h3 className="mb-3 text-sm font-semibold">Быстрые действия</h3>
            <div className="grid grid-cols-3 gap-2">
              <QuickAction icon={<ArrowUpRight size={16} />} label="Вывести средства" onClick={() => amountRef.current?.querySelector("input")?.focus()} />
              <Link href="/carrier/financing/working-capital" className="block">
                <QuickAction icon={<CreditCard size={16} />} label="Оборотные средства" />
              </Link>
              <QuickAction icon={<History size={16} />} label="История операций" onClick={() => historyRef.current?.scrollIntoView({ behavior: "smooth" })} />
            </div>
          </Card>

          <Card>
            <h3 className="mb-3 text-sm font-semibold">Настройки счёта</h3>
            <div className="space-y-1">
              <SettingsRow icon={<Landmark size={16} />} label="Реквизиты и счёт для вывода" onClick={() => { setSettingsTab("requisites"); setSettingsOpen(true); }} />
              <SettingsRow icon={<Bell size={16} />} label="Уведомления" onClick={() => { setSettingsTab("notify"); setSettingsOpen(true); }} />
              <SettingsRow icon={<Gauge size={16} />} label="Лимиты операций" onClick={() => { setSettingsTab("limits"); setSettingsOpen(true); }} />
              <SettingsRow icon={<Users size={16} />} label="Пользователи и доступ" onClick={() => { setSettingsTab("users"); setSettingsOpen(true); }} />
              <SettingsRow icon={<ShieldCheck size={16} />} label="Подтверждение операций" onClick={() => { setSettingsTab("confirm"); setSettingsOpen(true); }} />
            </div>
          </Card>
        </div>
      </div>

      {selected && (
        <OperationDrawer
          tx={selected}
          onClose={() => setSelected(null)}
        />
      )}

      <ResizableModal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Подтверждение крупной операции"
        storageKey="nominal-large-op"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>Отмена</Button>
            <Button onClick={() => void submitWithdraw()} disabled={saving}>Подтвердить вывод</Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          Сумма {formatCurrency(parseAmount() || 0)} превышает порог крупной операции{" "}
          {formatCurrency(account?.largeOperationThreshold ?? 0)}. Подтвердите вывод на счёт {selectedSettlement ? maskAccount(selectedSettlement.accountNumber) : "—"}.
        </p>
      </ResizableModal>

      {settingsOpen && account && (
        <SettingsDrawer
          tab={settingsTab}
          onTab={setSettingsTab}
          data={data}
          canManage={Boolean(data?.canManageFinance)}
          onClose={() => setSettingsOpen(false)}
          onSaved={() => void load()}
        />
      )}
    </div>
  );
}

function TypeFilterDropdown({ types, onChange }: { types: string[]; onChange: (next: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLDivElement>(null);
  const { chips, extra } = typeSelectionChips(types);
  const allIncome = sameTypeSet(types, LEDGER_INCOME_TYPES);
  const allExpense = sameTypeSet(types, LEDGER_EXPENSE_TYPES);

  function toggleValue(value: string) {
    onChange(types.includes(value) ? types.filter((t) => t !== value) : [...types, value]);
  }

  return (
    <>
      <div
        ref={btnRef}
        className={cn(
          "inline-flex h-9 max-w-[280px] items-center gap-1 rounded-lg border bg-surface px-1.5 text-xs font-medium",
          types.length ? "border-brand/40 text-foreground" : "border-border text-muted-foreground"
        )}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={cn("overflow-hidden py-1 pl-1 text-left", !chips.length && "min-w-0 flex-1")}
        >
          {!chips.length && <span className="truncate">Тип операции</span>}
        </button>
        {chips.map((chip) => (
          <span
            key={chip.key}
            className="inline-flex max-w-[130px] shrink-0 items-center gap-0.5 rounded-full bg-brand/10 py-0.5 pl-1.5 pr-0.5 text-[11px] font-medium text-brand"
          >
            <span className="truncate">{chip.label}</span>
            <button
              type="button"
              className="rounded-full p-0.5 hover:bg-brand/15"
              onClick={() => onChange(types.filter((t) => !chip.remove.includes(t)))}
              aria-label={`Убрать ${chip.label}`}
            >
              <X size={10} />
            </button>
          </span>
        ))}
        {extra > 0 && <span className="shrink-0 text-[11px] text-muted-foreground">+{extra}</span>}
        <button type="button" onClick={() => setOpen((v) => !v)} className="shrink-0 p-0.5 text-muted-foreground" aria-label="Тип операции">
          <ChevronDown size={14} className={cn("transition-transform", open && "rotate-180")} />
        </button>
      </div>
      <AnchoredPopover
        anchorRef={btnRef}
        open={open}
        onClose={() => setOpen(false)}
        matchAnchorWidth={false}
        minWidth={280}
        className="max-h-[min(70vh,420px)] overflow-y-auto p-2"
      >
        <div className="mb-2 flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => onChange([])}
            className={cn(
              "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors",
              !types.length ? "bg-brand text-white" : "bg-surface-hover text-muted-foreground hover:text-foreground"
            )}
          >
            Все операции
          </button>
          <button
            type="button"
            onClick={() => onChange([...LEDGER_INCOME_TYPES])}
            className={cn(
              "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors",
              allIncome ? "bg-brand text-white" : "bg-surface-hover text-muted-foreground hover:text-foreground"
            )}
          >
            Все поступления
          </button>
          <button
            type="button"
            onClick={() => onChange([...LEDGER_EXPENSE_TYPES])}
            className={cn(
              "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors",
              allExpense ? "bg-brand text-white" : "bg-surface-hover text-muted-foreground hover:text-foreground"
            )}
          >
            Все расходы
          </button>
        </div>
        {LEDGER_TYPE_GROUPS.map((group) => (
          <div key={group.value} className="mb-2">
            <p className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</p>
            <div className="space-y-0.5">
              {LEDGER_TYPES.filter((t) => t.group === group.value).map((t) => {
                const checked = types.includes(t.value);
                return (
                  <button
                    key={t.value}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleValue(t.value)}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
                      checked
                        ? "bg-brand/10 font-medium text-foreground hover:bg-brand/15"
                        : "text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                    )}
                  >
                    <span className="min-w-0 truncate">{t.label}</span>
                    <Check
                      size={15}
                      strokeWidth={3}
                      className={cn("shrink-0 text-brand transition-opacity", checked ? "opacity-100" : "opacity-0")}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <button
          type="button"
          className="w-full rounded-lg px-2.5 py-2 text-left text-xs text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
          onClick={() => onChange([])}
        >
          Очистить фильтр
        </button>
      </AnchoredPopover>
    </>
  );
}

function PeriodFilterDropdown({
  period,
  from,
  to,
  onChange,
}: {
  period: string;
  from: string;
  to: string;
  onChange: (next: { period: string; from?: string; to?: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLDivElement>(null);
  const periodLabel = HISTORY_PERIODS.find((p) => p.value === period)?.label;
  const customLabel =
    period === "custom" && from && to ? `${formatDate(from)} – ${formatDate(to)}` : periodLabel;
  const label = period ? customLabel || "Период" : "Период";

  return (
    <>
      <div
        ref={btnRef}
        className={cn(
          "inline-flex h-9 max-w-[220px] items-center gap-1 rounded-lg border bg-surface px-1.5 text-xs font-medium",
          period ? "border-brand/40 text-foreground" : "border-border text-muted-foreground"
        )}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="min-w-0 flex-1 truncate px-1 py-1 text-left"
        >
          {label}
        </button>
        {period ? (
          <button
            type="button"
            className="rounded-full p-0.5 hover:bg-surface-hover"
            onClick={() => onChange({ period: "", from: "", to: "" })}
            aria-label="Сбросить период"
          >
            <X size={12} />
          </button>
        ) : (
          <button type="button" onClick={() => setOpen((v) => !v)} className="p-0.5" aria-label="Период">
            <ChevronDown size={14} className={cn("transition-transform", open && "rotate-180")} />
          </button>
        )}
      </div>
      <AnchoredPopover
        anchorRef={btnRef}
        open={open}
        onClose={() => setOpen(false)}
        matchAnchorWidth={false}
        minWidth={260}
        className="p-2"
      >
        <button
          type="button"
          className={cn(
            "mb-1 w-full rounded-lg px-2 py-1.5 text-left text-sm",
            !period ? "bg-brand/10 font-medium text-brand" : "hover:bg-surface-hover"
          )}
          onClick={() => {
            onChange({ period: "", from: "", to: "" });
            setOpen(false);
          }}
        >
          Вся история
        </button>
        {HISTORY_PERIODS.map((p) => (
          <button
            key={p.value}
            type="button"
            className={cn(
              "w-full rounded-lg px-2 py-1.5 text-left text-sm",
              period === p.value ? "bg-brand/10 font-medium text-brand" : "hover:bg-surface-hover"
            )}
            onClick={() => {
              if (p.value === "custom") {
                onChange({ period: "custom" });
                return;
              }
              onChange({ period: p.value, from: "", to: "" });
              setOpen(false);
            }}
          >
            {p.label}
          </button>
        ))}
        {period === "custom" && (
          <div className="mt-2 grid grid-cols-2 gap-2 border-t border-border pt-2">
            <DateInput
              label="С"
              value={from}
              onChange={(e) => onChange({ period: "custom", from: e.target.value })}
            />
            <DateInput
              label="По"
              value={to}
              onChange={(e) => onChange({ period: "custom", to: e.target.value })}
            />
          </div>
        )}
      </AnchoredPopover>
    </>
  );
}

function SettlementPicker({
  accounts,
  value,
  onChange,
  disabled,
  onAdd,
}: {
  accounts: Settlement[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  onAdd?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 320 });
  const selected = accounts.find((s) => s.id === value) || accounts[0] || null;

  const updatePos = useCallback(() => {
    if (!btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const width = Math.max(r.width, 280);
    const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
    const estimated = 8 + accounts.length * 52 + (onAdd ? 44 : 0);
    const openUp = r.bottom + 6 + estimated > window.innerHeight && r.top > estimated;
    const top = openUp ? Math.max(8, r.top - estimated - 6) : r.bottom + 6;
    setPos({ top, left, width });
  }, [accounts.length, onAdd]);

  useEffect(() => {
    if (!open) return;
    updatePos();
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", updatePos);
    window.addEventListener("scroll", updatePos, true);
    return () => {
      window.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", updatePos);
      window.removeEventListener("scroll", updatePos, true);
    };
  }, [open, updatePos]);

  return (
    <div className="space-y-1.5">
      <span className="text-xs font-medium text-muted-foreground">Расчётный счёт</span>
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled || (accounts.length === 0 && !onAdd)}
        onClick={() => {
          if (accounts.length === 0 && onAdd) {
            onAdd();
            return;
          }
          updatePos();
          setOpen((v) => !v);
        }}
        className={cn(
          "flex h-[52px] w-full items-center gap-3 rounded-xl border border-border bg-surface px-3 py-1.5 text-left shadow-sm transition-all",
          "hover:border-brand/40 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15",
          "disabled:cursor-not-allowed disabled:opacity-60"
        )}
      >
        <div className="min-w-0 flex-1 leading-tight">
          {selected ? (
            <>
              <div className="truncate text-sm font-medium">{selected.companyName}</div>
              <div className="truncate font-mono text-[11px] text-muted-foreground">{maskAccount(selected.accountNumber)}</div>
            </>
          ) : (
            <span className="text-sm text-muted-foreground">Указать расчётный счёт</span>
          )}
        </div>
        <ChevronDown size={16} className={cn("shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="fixed z-[80] overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-xl"
            style={{ top: pos.top, left: pos.left, width: pos.width }}
          >
            {accounts.map((s) => (
              <button
                key={s.id}
                type="button"
                className={cn(
                  "flex w-full flex-col items-start px-3 py-2 text-left hover:bg-surface-hover",
                  s.id === selected?.id && "bg-brand/5"
                )}
                onClick={() => {
                  onChange(s.id);
                  setOpen(false);
                }}
              >
                <span className="text-sm font-medium">{s.companyName}</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {maskAccount(s.accountNumber)}
                  {s.isDefault ? " · основной" : ""}
                </span>
              </button>
            ))}
            {onAdd && (
              <button
                type="button"
                className="flex w-full items-center gap-2 border-t border-border px-3 py-2 text-left text-sm text-brand hover:bg-surface-hover"
                onClick={() => {
                  setOpen(false);
                  onAdd();
                }}
              >
                <Plus size={14} /> Добавить или изменить счёт
              </button>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}

function KpiCard({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: number; hint: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
      <div className="flex items-center gap-2 text-muted-foreground">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-hover">{icon}</span>
        <span className="text-xs font-medium">{label}</span>
      </div>
      <p className="mt-3 text-2xl font-bold tracking-tight">{formatCurrency(value)}</p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function StatusPill({ status, label }: { status: string; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
        status === "executed" && "bg-emerald-50 text-emerald-700",
        status === "processing" && "bg-amber-50 text-amber-800",
        status === "rejected" && "bg-red-50 text-red-700"
      )}
    >
      {label}
    </span>
  );
}

function QuickAction({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick?: () => void }) {
  const className =
    "flex w-full flex-col items-start gap-2 rounded-xl border border-border bg-surface-elevated px-3 py-3 text-left text-xs font-medium hover:border-brand/40 hover:bg-surface-hover";
  const inner = (
    <>
      <span className="text-brand">{icon}</span>
      {label}
    </>
  );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={className}>
        {inner}
      </button>
    );
  }
  return <div className={className}>{inner}</div>;
}

function SettingsRow({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm hover:bg-surface-hover"
    >
      <span className="text-muted-foreground">{icon}</span>
      <span className="flex-1">{label}</span>
      <Settings size={14} className="text-muted-foreground/60" />
    </button>
  );
}

function OperationDrawer({ tx, onClose }: { tx: Tx; onClose: () => void }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const rows: [string, React.ReactNode][] = [
    ["Номер операции", tx.operationNumber],
    ["Тип", tx.typeLabel],
    ["Источник", tx.source],
    ["Сумма", <span key="a" className={tx.amount > 0 ? "text-emerald-600" : "text-red-600"}>{formatSigned(tx.amount)}</span>],
    ["Дата и время", formatDateTime(tx.occurredAt)],
    ["Контрагент", tx.counterparty || "—"],
    ["Рейс", tx.tripNumber || "—"],
    ["ТС", tx.vehicleLabel || "—"],
    ["Назначение", tx.purpose || "—"],
    ["Статус", <StatusPill key="s" status={tx.status} label={tx.statusLabel} />],
    ["Баланс до операции", formatCurrency(tx.balanceBefore)],
    ["Баланс после операции", formatCurrency(tx.balanceAfter)],
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} aria-label="Закрыть" />
      <aside className="relative flex h-full w-full max-w-lg flex-col bg-surface shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <p className="text-xs text-muted-foreground">Операция</p>
            <h2 className="text-lg font-semibold">{tx.operationNumber}</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-surface-hover" aria-label="Закрыть">
            <X size={18} />
          </button>
        </header>
        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-4 border-b border-border/60 py-2 text-sm">
              <span className="text-muted-foreground">{label}</span>
              <span className="max-w-[60%] text-right font-medium">{value}</span>
            </div>
          ))}
          {tx.errorReason && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              Причина ошибки: {tx.errorReason}
            </div>
          )}
        </div>
        <footer className="flex flex-wrap gap-2 border-t border-border p-4">
          {tx.hasDocument && (
            <a href={`/api/bank/transactions/${tx.id}/document`} className="inline-flex">
              <Button type="button" variant="secondary">
                <Download size={16} /> Скачать документ
              </Button>
            </a>
          )}
          {tx.sourceUrl && (
            <Link href={tx.sourceUrl} className="inline-flex">
              <Button type="button" variant="secondary">Открыть исходный объект</Button>
            </Link>
          )}
          <Button variant="ghost" onClick={onClose}>Закрыть</Button>
        </footer>
      </aside>
    </div>
  );
}

function SettingsDrawer({
  tab,
  onTab,
  data,
  canManage,
  onClose,
  onSaved,
}: {
  tab: "requisites" | "notify" | "limits" | "users" | "confirm";
  onTab: (t: "requisites" | "notify" | "limits" | "users" | "confirm") => void;
  data: AccountPayload | null;
  canManage: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const account = data?.account;
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [notifyEmail, setNotifyEmail] = useState(account?.notifyEmail || "");
  const [notifyOps, setNotifyOps] = useState(account?.notifyOnOperations ?? true);
  const [notifyWd, setNotifyWd] = useState(account?.notifyOnWithdrawals ?? true);
  const [daily, setDaily] = useState(account?.dailyWithdrawalLimit != null ? String(account.dailyWithdrawalLimit) : "");
  const [single, setSingle] = useState(account?.singleOperationLimit != null ? String(account.singleOperationLimit) : "");
  const [threshold, setThreshold] = useState(String(account?.largeOperationThreshold ?? 500000));
  const [requireConfirm, setRequireConfirm] = useState(account?.requireLargeOpConfirmation ?? true);
  const [edit, setEdit] = useState<Settlement | null>(data?.settlementAccounts.find((s) => s.isDefault) || data?.settlementAccounts[0] || null);
  const [addingNew, setAddingNew] = useState(false);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  async function patchSettings(body: Record<string, unknown>) {
    setSaving(true);
    setMsg("");
    const res = await fetch("/api/bank", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setSaving(false);
    if (!res.ok) {
      setMsg((await res.json()).error || "Не удалось сохранить");
      return;
    }
    setMsg("Сохранено");
    onSaved();
  }

  async function saveRequisites() {
    if (!edit) return;
    setSaving(true);
    const res = await fetch(`/api/bank/settlement-accounts/${edit.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(edit),
    });
    setSaving(false);
    if (!res.ok) {
      setMsg((await res.json()).error || "Не удалось сохранить реквизиты");
      return;
    }
    setMsg("Реквизиты сохранены");
    onSaved();
  }

  const tabs = [
    { id: "requisites" as const, label: "Реквизиты" },
    { id: "notify" as const, label: "Уведомления" },
    { id: "limits" as const, label: "Лимиты" },
    { id: "users" as const, label: "Доступ" },
    { id: "confirm" as const, label: "Подтверждение" },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} aria-label="Закрыть" />
      <aside className="relative flex h-full w-full max-w-xl flex-col bg-surface shadow-2xl">
        <header className="border-b border-border px-5 py-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Номинальный счёт</p>
              <h2 className="text-lg font-semibold">Настройки счёта</h2>
            </div>
            <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-surface-hover" aria-label="Закрыть">
              <X size={18} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onTab(t.id)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium",
                  tab === t.id ? "bg-brand text-white" : "bg-surface-hover text-muted-foreground"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </header>
        <div className="flex-1 overflow-y-auto p-5">
          {tab === "requisites" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-surface-elevated p-4 text-sm">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Компания-владелец</p>
                <p className="mt-1 font-semibold">{account?.company?.companyName}</p>
                <p className="text-muted-foreground">ИНН {account?.company?.inn || "—"}</p>
                <p className="text-muted-foreground">{[account?.company?.city, account?.company?.address].filter(Boolean).join(", ") || "—"}</p>
              </div>
              <div className="space-y-2">
                {(data?.settlementAccounts || []).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setAddingNew(false);
                      setEdit(s);
                    }}
                    className={cn(
                      "flex w-full items-start justify-between rounded-xl border px-3 py-2 text-left",
                      !addingNew && edit?.id === s.id
                        ? "border-brand bg-brand/5"
                        : "border-border hover:bg-surface-hover"
                    )}
                  >
                    <span>
                      <span className="block text-sm font-medium">{s.companyName}</span>
                      <span className="font-mono text-xs text-muted-foreground">{maskAccount(s.accountNumber)}</span>
                    </span>
                    {s.isDefault && <span className="text-[10px] uppercase text-muted-foreground">основной</span>}
                  </button>
                ))}
                {canManage && (
                  <Button
                    variant="secondary"
                    className="w-full"
                    onClick={() => {
                      setAddingNew(true);
                      setEdit({
                        id: "",
                        label: "Новый счёт",
                        companyName: data?.account?.company?.companyName || "",
                        bankName: "",
                        bik: "",
                        accountNumber: "",
                        correspondentAccount: "",
                        inn: data?.account?.company?.inn || null,
                        isDefault: false,
                      });
                    }}
                  >
                    <Plus size={14} /> Добавить расчётный счёт
                  </Button>
                )}
              </div>
              {edit && (
                <div className="space-y-3">
                  <p className="text-sm font-medium">{addingNew ? "Новый расчётный счёт" : "Редактирование"}</p>
                  <Input label="Название" value={edit.label} onChange={(e) => setEdit({ ...edit, label: e.target.value })} disabled={!canManage} />
                  <Input label="Получатель" value={edit.companyName} onChange={(e) => setEdit({ ...edit, companyName: e.target.value })} disabled={!canManage} />
                  <Input label="Банк" value={edit.bankName} onChange={(e) => setEdit({ ...edit, bankName: e.target.value })} disabled={!canManage} />
                  <Input label="БИК" value={edit.bik} onChange={(e) => setEdit({ ...edit, bik: e.target.value })} disabled={!canManage} />
                  <Input label="Расчётный счёт" value={edit.accountNumber} onChange={(e) => setEdit({ ...edit, accountNumber: e.target.value })} disabled={!canManage} />
                  <Input label="Корр. счёт" value={edit.correspondentAccount || ""} onChange={(e) => setEdit({ ...edit, correspondentAccount: e.target.value })} disabled={!canManage} />
                  <Button
                    onClick={() => {
                      if (addingNew) {
                        void (async () => {
                          setSaving(true);
                          setMsg("");
                          const { id: _id, ...body } = edit;
                          const res = await fetch("/api/bank/settlement-accounts", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(body),
                          });
                          const payload = await res.json().catch(() => ({}));
                          setSaving(false);
                          if (!res.ok) {
                            setMsg(payload.error || "Не удалось добавить счёт");
                            return;
                          }
                          setAddingNew(false);
                          if (payload.settlementAccount) setEdit(payload.settlementAccount);
                          setMsg("Счёт добавлен");
                          onSaved();
                        })();
                        return;
                      }
                      void saveRequisites();
                    }}
                    disabled={saving || !canManage}
                  >
                    {addingNew ? "Добавить счёт" : "Сохранить реквизиты"}
                  </Button>
                </div>
              )}
            </div>
          )}
          {tab === "notify" && (
            <div className="space-y-3">
              <Input label="E-mail уведомлений" type="email" value={notifyEmail} onChange={(e) => setNotifyEmail(e.target.value)} disabled={!canManage} />
              <label className="flex items-center gap-3 rounded-xl border border-border p-3 text-sm">
                <input type="checkbox" className="accent-[var(--brand)]" checked={notifyOps} onChange={(e) => setNotifyOps(e.target.checked)} disabled={!canManage} />
                Уведомлять о каждой операции
              </label>
              <label className="flex items-center gap-3 rounded-xl border border-border p-3 text-sm">
                <input type="checkbox" className="accent-[var(--brand)]" checked={notifyWd} onChange={(e) => setNotifyWd(e.target.checked)} disabled={!canManage} />
                Уведомлять о выводе средств
              </label>
              <Button
                disabled={saving || !canManage}
                onClick={() => void patchSettings({ notifyEmail, notifyOnOperations: notifyOps, notifyOnWithdrawals: notifyWd })}
              >
                Сохранить уведомления
              </Button>
            </div>
          )}
          {tab === "limits" && (
            <div className="space-y-3">
              <Input label="Дневной лимит вывода, ₽" value={daily} onChange={(e) => setDaily(e.target.value)} disabled={!canManage} placeholder="Без ограничения" />
              <Input label="Лимит одной операции, ₽" value={single} onChange={(e) => setSingle(e.target.value)} disabled={!canManage} placeholder="Без ограничения" />
              <Button
                disabled={saving || !canManage}
                onClick={() =>
                  void patchSettings({
                    dailyWithdrawalLimit: daily === "" ? null : Number(daily),
                    singleOperationLimit: single === "" ? null : Number(single),
                  })
                }
              >
                Сохранить лимиты
              </Button>
            </div>
          )}
          {tab === "users" && (
            <div className="space-y-2">
              {(data?.financeUsers || []).map((u) => (
                <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3">
                  <div>
                    <p className="text-sm font-medium">{u.fullName}</p>
                    <p className="text-xs text-muted-foreground">{u.email}</p>
                  </div>
                  <div className="flex gap-3 text-xs">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        className="accent-[var(--brand)]"
                        checked={u.canViewFinance}
                        disabled={!canManage}
                        onChange={async (e) => {
                          await fetch("/api/bank/users", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ userId: u.id, canViewFinance: e.target.checked }),
                          });
                          onSaved();
                        }}
                      />
                      Просмотр
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        className="accent-[var(--brand)]"
                        checked={u.canManageFinance}
                        disabled={!canManage}
                        onChange={async (e) => {
                          await fetch("/api/bank/users", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ userId: u.id, canManageFinance: e.target.checked }),
                          });
                          onSaved();
                        }}
                      />
                      Управление
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}
          {tab === "confirm" && (
            <div className="space-y-3">
              <Input label="Порог крупной операции, ₽" value={threshold} onChange={(e) => setThreshold(e.target.value)} disabled={!canManage} />
              <label className="flex items-center gap-3 rounded-xl border border-border p-3 text-sm">
                <input type="checkbox" className="accent-[var(--brand)]" checked={requireConfirm} onChange={(e) => setRequireConfirm(e.target.checked)} disabled={!canManage} />
                Требовать подтверждение крупных операций
              </label>
              <Button
                disabled={saving || !canManage}
                onClick={() =>
                  void patchSettings({
                    largeOperationThreshold: Number(threshold),
                    requireLargeOpConfirmation: requireConfirm,
                  })
                }
              >
                Сохранить
              </Button>
            </div>
          )}

          {msg && <p className="mt-4 text-sm text-emerald-700">{msg}</p>}

          {!!data?.actionLog?.length && (
            <div className="mt-8">
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Журнал действий</p>
              <div className="space-y-2">
                {data.actionLog.slice(0, 8).map((row) => (
                  <div key={row.id} className="rounded-lg bg-surface-elevated px-3 py-2 text-xs">
                    <p className="font-medium">{row.summary}</p>
                    <p className="text-muted-foreground">
                      {formatDateTime(row.createdAt)}
                      {row.userName ? ` · ${row.userName}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
