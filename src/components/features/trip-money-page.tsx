"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  Clock3,
  Download,
  FileText,
  Info,
  Search,
  SlidersHorizontal,
  Wallet,
  X,
} from "lucide-react";
import { Logo } from "@/components/ui/logo";
import { Badge, Button, Card, Input, LoadingSpinner, Select } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { DialogModal } from "@/components/ui/dialog-modal";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { TRIP_STATUS_LABELS } from "@/lib/constants";
import {
  fillSupplierPurpose,
  REPAIR_LIKE_CATEGORIES,
  roundMoney,
  TRIP_MONEY_CATEGORIES,
  TRIP_MONEY_STATUS_TONE,
  tripMoneyCategoryLabel,
  tripMoneySourceLabel,
  tripMoneyStatusLabel,
  type TripMoneyPaymentDto,
  type TripMoneyRequestDto,
  type TripMoneyRowDto,
  type TripMoneySettingsDto,
  type TripMoneySettlementDto,
  type TripMoneySupplierDto,
} from "@/lib/trip-money";

type Profile = {
  companyName: string;
  fullName: string;
  role: string;
  canCreate: boolean;
};

type TripDetail = {
  trip: TripMoneyRowDto;
  requests: TripMoneyRequestDto[];
  expenses: TripMoneyRequestDto[];
  payments: TripMoneyPaymentDto[];
  settlement: TripMoneySettlementDto;
};

const FIELD =
  "w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-foreground shadow-sm transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15";

const RESERVED_STATUSES = new Set(["pending_review", "needs_data", "to_pay"]);

function money(value: number) {
  return formatCurrency(value);
}

function leftoverAfterPaid(trip: TripMoneyRowDto) {
  return trip.remaining ?? roundMoney(Math.max(0, trip.approved - trip.paid));
}

function spendableForNew(trip: TripMoneyRowDto, editing: TripMoneyRequestDto | null) {
  const addBack = editing && RESERVED_STATUSES.has(editing.status) ? editing.amount : 0;
  return roundMoney(Math.max(0, trip.available + addBack));
}

function isDrawerEditable(status: string) {
  return status === "draft" || status === "needs_data";
}

function StatusPill({ status }: { status: string }) {
  return <Badge status={TRIP_MONEY_STATUS_TONE[status] || status} label={tripMoneyStatusLabel(status)} />;
}

function FileLink({
  requestId,
  kind,
  name,
}: {
  requestId: string;
  kind: "basis" | "payment";
  name?: string | null;
}) {
  if (!name) return <span className="text-muted-foreground">—</span>;
  return (
    <a
      href={`/api/trip-money/files/${requestId}?kind=${kind}`}
      className="inline-flex max-w-[220px] items-center gap-1.5 text-brand hover:underline"
      onClick={(e) => e.stopPropagation()}
    >
      <FileText size={14} className="shrink-0" />
      <span className="truncate">{name}</span>
      <Download size={12} className="shrink-0 opacity-70" />
    </a>
  );
}

export function TripMoneyPage({
  companyName = "",
  fullName = "",
  role,
  initialTripId,
  embedded = false,
}: {
  companyName?: string;
  fullName?: string;
  role: string;
  initialTripId?: string;
  embedded?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [profile, setProfile] = useState<Profile>({ companyName, fullName, role, canCreate: true });
  const [settings, setSettings] = useState<TripMoneySettingsDto | null>(null);
  const [trips, setTrips] = useState<TripMoneyRowDto[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(initialTripId || null);
  const [detail, setDetail] = useState<TripDetail | null>(null);
  const [tab, setTab] = useState<"expenses" | "payments" | "requests">("expenses");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [moreFilters, setMoreFilters] = useState(false);
  const [onlyRemainder, setOnlyRemainder] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [editingReq, setEditingReq] = useState<TripMoneyRequestDto | null>(null);
  const [viewReq, setViewReq] = useState<TripMoneyRequestDto | null>(null);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const tabsRef = useRef<HTMLDivElement>(null);
  const openedRequestRef = useRef<string | null>(null);

  const loadList = useCallback(async () => {
    const res = await fetch("/api/trip-money");
    const json = await res.json();
    if (!res.ok) {
      setTrips([]);
      setError(json.error || "Не удалось загрузить рейсы");
      return;
    }
    setProfile(json.profile);
    setSettings(json.settings);
    setTrips(json.trips || []);
    setError("");
  }, []);

  const loadDetail = useCallback(async (tripId: string) => {
    setDetailError("");
    const res = await fetch(`/api/trip-money/${tripId}`);
    const json = await res.json();
    if (!res.ok) {
      setDetail(null);
      setDetailError(json.error || "Не удалось загрузить рейс");
      return;
    }
    setDetail({
      trip: json.trip,
      requests: json.requests || [],
      expenses: json.expenses || [],
      payments: json.payments || [],
      settlement: json.settlement,
    });
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!trips) return;
    if (embedded) {
      if (initialTripId) setSelectedId(initialTripId);
      return;
    }
    const fromUrl = searchParams.get("tripId") || initialTripId;
    if (fromUrl && trips.some((t) => t.tripId === fromUrl)) {
      setSelectedId(fromUrl);
      return;
    }
    if (!selectedId && trips.length) setSelectedId(trips[0].tripId);
  }, [trips, initialTripId, searchParams, selectedId, embedded]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  useEffect(() => {
    const rid = searchParams.get("requestId");
    if (!rid || !detail || openedRequestRef.current === rid) return;
    const found = detail.requests.find((r) => r.id === rid);
    if (!found) return;
    openedRequestRef.current = rid;
    if (isDrawerEditable(found.status)) {
      setEditingReq(found);
      setPayOpen(true);
    } else {
      setViewReq(found);
    }
    setTab("requests");
  }, [detail, searchParams]);

  function openRequest(r: TripMoneyRequestDto) {
    if (isDrawerEditable(r.status)) {
      setViewReq(null);
      setEditingReq(r);
      setPayOpen(true);
      return;
    }
    setViewReq(r);
  }

  function openNewExpense() {
    setEditingReq(null);
    setPayOpen(true);
  }

  function closePayDrawer() {
    setPayOpen(false);
    setEditingReq(null);
  }

  const selected = useMemo(
    () => trips?.find((t) => t.tripId === selectedId) || detail?.trip || null,
    [trips, selectedId, detail]
  );

  const filtered = useMemo(() => {
    const list = trips || [];
    const q = search.trim().toLowerCase();
    return list.filter((t) => {
      if (statusFilter && t.tripStatus !== statusFilter) return false;
      if (onlyRemainder && leftoverAfterPaid(t) <= 0) return false;
      if (dateFrom && t.loadingDate && t.loadingDate.slice(0, 10) < dateFrom) return false;
      if (dateTo && t.loadingDate && t.loadingDate.slice(0, 10) > dateTo) return false;
      if (!q) return true;
      return [t.orderNumber, t.route, t.container, t.vehicleLabel, t.trailerLabel]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [trips, search, statusFilter, dateFrom, dateTo, onlyRemainder]);

  function selectTrip(id: string) {
    setSelectedId(id);
    if (embedded) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("tripId", id);
    router.replace(`?${params.toString()}`, { scroll: false });
  }

  const canPay = Boolean(selected?.availableForService && profile.canCreate);
  const paidPct = selected && selected.approved > 0 ? Math.min(100, (selected.paid / selected.approved) * 100) : 0;
  const reservedPct =
    selected && selected.approved > 0 ? Math.min(100 - paidPct, (selected.reserved / selected.approved) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          {!embedded && <Logo variant="full" width={180} height={40} />}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">{embedded ? "Финансирование рейса" : "Деньги на рейс"}</h1>
              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30">
                Оплата подтверждённых расходов
              </span>
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {embedded
                ? "РУСИНВЕСТ может оплатить подтверждённые расходы, необходимые для выполнения данного рейса, напрямую поставщику. Оплаченная сумма будет учтена при окончательном расчёте за перевозку."
                : "Свободные денежные средства перевозчику не выдаются"}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {trips === null && !selected ? (
        <LoadingSpinner />
      ) : !embedded && trips && trips.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">
            Пока нет рейсов РУСИНВЕСТ, по которым доступна оплата подтверждённых расходов. Когда диспетчер назначит
            рейс и РУСИНВЕСТ установит лимит, он появится здесь.
          </p>
        </Card>
      ) : selected ? (
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">Рейс {selected.orderNumber}</h2>
                <Badge status={selected.tripStatus} label={TRIP_STATUS_LABELS[selected.tripStatus] || selected.tripStatus} />
              </div>
              <p className="mt-1 text-sm text-foreground">{selected.route}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Тягач: {selected.vehicleLabel}
                {selected.trailerLabel ? ` · Полуприцеп: ${selected.trailerLabel}` : ""}
                {selected.container !== "—" ? ` · ${selected.container}` : ""}
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:min-w-[220px]">
              <Button
                className="w-full"
                disabled={!canPay}
                title={!selected.availableForService ? selected.unavailableReason || undefined : undefined}
                onClick={openNewExpense}
              >
                <Wallet size={16} /> Запросить оплату расходов
              </Button>
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => {
                  setTab("payments");
                  tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              >
                <Clock3 size={16} /> История оплат
              </Button>
            </div>
          </div>

          {!selected.availableForService && selected.unavailableReason && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <Info size={16} className="mt-0.5 shrink-0" />
              {selected.unavailableReason}
            </div>
          )}

          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">Стоимость перевозки</p>
              <p className="mt-1 text-2xl font-bold tracking-tight">{money(detail?.settlement.accrued ?? selected.accrued)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Оплачено расходов</p>
              <p className="mt-1 text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
                {money(selected.paid)}
              </p>
              <p className="text-xs text-muted-foreground">
                только фактически оплаченные РУСИНВЕСТ суммы
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">К выплате перевозчику</p>
              <p className="mt-1 text-2xl font-bold tracking-tight text-sky-600 dark:text-sky-400">
                {money(detail?.settlement.due ?? leftoverAfterPaid(selected))}
              </p>
              <p className="text-xs text-muted-foreground">ставка минус оплаченные расходы</p>
              {detail?.settlement.otherPaid ? (
                <p className="text-xs text-muted-foreground">
                  По другим взаиморасчётам уже выплачено {money(detail.settlement.otherPaid)} ₽
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
            <div className="flex h-full">
              <div className="h-full bg-emerald-500" style={{ width: `${paidPct}%` }} />
              <div className="h-full bg-amber-400" style={{ width: `${reservedPct}%` }} />
            </div>
          </div>
          {selected.reserved > 0 && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              В резерве по активным заявкам: {money(selected.reserved)}
            </p>
          )}
          {selected.available != null && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              Доступно для новых запросов: {money(selected.available)} (лимит задаёт администратор платформы)
            </p>
          )}

          {detail?.settlement && (
            <p className="mt-3 text-xs text-muted-foreground">
              Начислено за рейс {money(detail.settlement.accrued)} → оплачено РУСИНВЕСТ по расходам{" "}
              {money(detail.settlement.paidByRusinvest)} → итог к выплате / зачёту {money(detail.settlement.due)}
            </p>
          )}

          <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
            <Info size={14} className="mt-0.5 shrink-0" />
            РУСИНВЕСТ оплачивает подтверждённый расход напрямую поставщику или через партнёра. На карту или расчётный
            счёт перевозчика средства в этом сценарии не перечисляются.
          </p>
        </div>
      ) : embedded && selectedId && !detailError ? (
        <LoadingSpinner />
      ) : embedded ? (
        <Card>
          <p className="text-sm text-muted-foreground">
            {detailError ||
              "Не удалось открыть финансирование по этому рейсу. Раздел доступен только для заявок РУСИНВЕСТ, принятых через платформу."}
          </p>
        </Card>
      ) : null}

      {!embedded && trips && trips.length > 0 && (
        <Card title="Список рейсов">
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1">
              <Input
                icon={<Search size={16} />}
                placeholder="Поиск по рейсу, контейнеру, маршруту, ТС..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select
              label="Статус рейса"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: "", label: "Все статусы" },
                ...Object.entries(TRIP_STATUS_LABELS).map(([value, label]) => ({ value, label })),
              ]}
            />
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground/80">Период загрузки</label>
              <div className="flex items-center gap-2">
                <DateInput value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-[148px]" inputClassName={FIELD} />
                <span className="text-muted-foreground">—</span>
                <DateInput value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-[148px]" inputClassName={FIELD} />
              </div>
            </div>
            <Button variant="secondary" type="button" onClick={() => setMoreFilters((v) => !v)}>
              <SlidersHorizontal size={16} /> Ещё фильтры
            </Button>
          </div>
          {moreFilters && (
            <label className="mb-4 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={onlyRemainder} onChange={(e) => setOnlyRemainder(e.target.checked)} />
              Только с доступным остатком
            </label>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="px-3 py-2">Рейс</th>
                  <th className="px-3 py-2">Маршрут</th>
                  <th className="px-3 py-2">Контейнер</th>
                  <th className="px-3 py-2">ТС</th>
                  <th className="px-3 py-2 text-right">Одобрено</th>
                  <th className="px-3 py-2 text-right">Оплачено РУСИНВЕСТ</th>
                  <th className="px-3 py-2 text-right">Остаток</th>
                  <th className="px-3 py-2">Статус</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((t) => {
                  const active = t.tripId === selectedId;
                  return (
                    <tr
                      key={t.tripId}
                      onClick={() => selectTrip(t.tripId)}
                      className={cn(
                        "cursor-pointer border-b border-border/60 transition-colors",
                        active ? "bg-brand/5" : "hover:bg-surface-hover"
                      )}
                    >
                      <td className="relative px-3 py-3 font-medium">
                        {active && <span className="absolute bottom-2 left-0 top-2 w-1 rounded-full bg-brand" />}
                        {t.orderNumber}
                      </td>
                      <td className="px-3 py-3">{t.route}</td>
                      <td className="px-3 py-3">{t.container}</td>
                      <td className="px-3 py-3">{t.vehicleLabel}</td>
                      <td className="px-3 py-3 text-right">{money(t.approved)}</td>
                      <td className="px-3 py-3 text-right">
                        {money(t.paid)}
                        <div className="text-[11px] text-muted-foreground">
                          {t.approved > 0 ? `${Math.round((t.paid / t.approved) * 100)}%` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-medium text-sky-700 dark:text-sky-400">
                        {money(leftoverAfterPaid(t))}
                        {t.reserved > 0 && (
                          <div className="text-[11px] font-normal text-muted-foreground">
                            в резерве {money(t.reserved)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <Badge status={t.tripStatus} label={TRIP_STATUS_LABELS[t.tripStatus] || t.tripStatus} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">Нет рейсов по заданным условиям</p>
            )}
          </div>
        </Card>
      )}

      {selected && (
        <div ref={tabsRef} className="rounded-2xl border border-border bg-surface shadow-sm">
          <div className="flex gap-1 overflow-x-auto border-b border-border px-2">
            {[
              { id: "expenses", label: "История расходов по рейсу" },
              { id: "payments", label: "История оплат" },
              { id: "requests", label: "Заявки на оплату" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={cn(
                  "relative whitespace-nowrap px-4 py-3 text-sm font-medium transition-colors",
                  tab === item.id ? "text-brand" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {item.label}
                {tab === item.id && <span className="absolute bottom-0 left-3 right-3 h-0.5 rounded-full bg-brand" />}
              </button>
            ))}
          </div>
          <div className="p-4">
            {!detail ? (
              <LoadingSpinner />
            ) : tab === "expenses" ? (
              <ExpenseTable rows={detail.expenses} onOpen={openRequest} />
            ) : tab === "payments" ? (
              <PaymentsTable rows={detail.payments} />
            ) : (
              <RequestsTable rows={detail.requests} onOpen={openRequest} />
            )}
          </div>
        </div>
      )}

      <PayExpenseDrawer
        open={payOpen}
        onClose={closePayDrawer}
        trip={selected}
        editing={editingReq}
        canCreate={profile.canCreate}
        allowOverLimit={settings?.allowOverLimitApproval ?? false}
        onSaved={async (tripId) => {
          closePayDrawer();
          await loadList();
          await loadDetail(tripId);
          setTab("requests");
        }}
      />

      <RequestCardModal
        request={viewReq}
        canCreate={profile.canCreate}
        onClose={() => setViewReq(null)}
        onChanged={async () => {
          if (!selectedId) return;
          await loadList();
          await loadDetail(selectedId);
        }}
      />
    </div>
  );
}

function ExpenseTable({
  rows,
  onOpen,
}: {
  rows: TripMoneyRequestDto[];
  onOpen: (r: TripMoneyRequestDto) => void;
}) {
  if (!rows.length) {
    return <p className="py-6 text-center text-sm text-muted-foreground">По этому рейсу ещё нет расходов к учёту</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-muted-foreground">
            <th className="px-2 py-2">Дата</th>
            <th className="px-2 py-2">Категория</th>
            <th className="px-2 py-2">Поставщик / получатель</th>
            <th className="px-2 py-2">Назначение</th>
            <th className="px-2 py-2 text-right">Сумма</th>
            <th className="px-2 py-2">Статус</th>
            <th className="px-2 py-2">Документ-основание</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              className="cursor-pointer border-t border-border/60 hover:bg-surface-hover"
              onClick={() => onOpen(r)}
            >
              <td className="px-2 py-2.5 whitespace-nowrap">{formatDate(r.createdAt)}</td>
              <td className="px-2 py-2.5">{tripMoneyCategoryLabel(r.category)}</td>
              <td className="px-2 py-2.5">{r.supplierName}</td>
              <td className="max-w-[240px] truncate px-2 py-2.5">{r.paymentPurpose}</td>
              <td className="px-2 py-2.5 text-right font-medium">{money(r.amount)}</td>
              <td className="px-2 py-2.5">
                <StatusPill status={r.status} />
              </td>
              <td className="px-2 py-2.5">
                {r.hasBasisFile ? (
                  <FileLink requestId={r.id} kind="basis" name={r.basisFileName} />
                ) : r.basisUrl ? (
                  <a href={r.basisUrl} className="text-brand hover:underline" onClick={(e) => e.stopPropagation()}>
                    Ссылка
                  </a>
                ) : (
                  "—"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PaymentsTable({
  rows,
}: {
  rows: TripMoneyPaymentDto[];
}) {
  if (!rows.length) {
    return <p className="py-6 text-center text-sm text-muted-foreground">Фактических оплат по рейсу пока нет</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-muted-foreground">
            <th className="px-2 py-2">Дата</th>
            <th className="px-2 py-2">Получатель</th>
            <th className="px-2 py-2 text-right">Сумма</th>
            <th className="px-2 py-2">Источник оплаты</th>
            <th className="px-2 py-2">Платёжный документ</th>
            <th className="px-2 py-2">Статус</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id} className="border-t border-border/60">
              <td className="px-2 py-2.5 whitespace-nowrap">{formatDateTime(p.paidAt)}</td>
              <td className="px-2 py-2.5">
                {p.recipientName}
                {p.recipientInn && <div className="text-[11px] text-muted-foreground">ИНН {p.recipientInn}</div>}
              </td>
              <td className="px-2 py-2.5 text-right font-medium">{money(p.amount)}</td>
              <td className="px-2 py-2.5">{tripMoneySourceLabel(p.paymentSource)}</td>
              <td className="px-2 py-2.5">
                {p.hasPaymentDoc ? (
                  <FileLink requestId={p.requestId} kind="payment" name={p.paymentDocName || p.paymentDocNumber} />
                ) : (
                  p.paymentDocNumber || "—"
                )}
              </td>
              <td className="px-2 py-2.5">
                <StatusPill status={p.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RequestsTable({
  rows,
  onOpen,
}: {
  rows: TripMoneyRequestDto[];
  onOpen: (r: TripMoneyRequestDto) => void;
}) {
  if (!rows.length) {
    return <p className="py-6 text-center text-sm text-muted-foreground">Заявок на оплату по рейсу пока нет</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-muted-foreground">
            <th className="px-2 py-2">Заявка</th>
            <th className="px-2 py-2">Создана</th>
            <th className="px-2 py-2">Категория</th>
            <th className="px-2 py-2">Поставщик</th>
            <th className="px-2 py-2 text-right">Сумма</th>
            <th className="px-2 py-2">Статус</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              className="cursor-pointer border-t border-border/60 hover:bg-surface-hover"
              onClick={() => onOpen(r)}
            >
              <td className="px-2 py-2.5 font-medium text-brand">{r.number}</td>
              <td className="px-2 py-2.5 whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
              <td className="px-2 py-2.5">{tripMoneyCategoryLabel(r.category)}</td>
              <td className="px-2 py-2.5">{r.supplierName}</td>
              <td className="px-2 py-2.5 text-right font-medium">{money(r.amount)}</td>
              <td className="px-2 py-2.5">
                <StatusPill status={r.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RequestCardModal({
  request,
  canCreate,
  onClose,
  onChanged,
}: {
  request: TripMoneyRequestDto | null;
  canCreate: boolean;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setFile(null);
    setError("");
  }, [request?.id]);

  if (!request) return null;

  const canCancel = canCreate && !["paid", "cancelled", "rejected"].includes(request.status);
  const canSubmitDraft = canCreate && request.status === "draft";
  const canResubmit = canCreate && request.status === "needs_data";

  async function patch(action: "submit" | "cancel") {
    if (!request) return;
    setBusy(true);
    setError("");
    const form = new FormData();
    form.set("action", action);
    if (file) form.set("file", file);
    const res = await fetch(`/api/trip-money/requests/${request.id}`, { method: "PATCH", body: form });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error || "Не удалось обновить заявку");
      return;
    }
    await onChanged();
    onClose();
  }

  return (
    <DialogModal
      open={!!request}
      onClose={onClose}
      title={`Заявка ${request.number}`}
      width={560}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {canCancel && (
            <Button variant="danger" disabled={busy} onClick={() => void patch("cancel")}>
              Отменить заявку
            </Button>
          )}
          {canSubmitDraft && (
            <Button disabled={busy} onClick={() => void patch("submit")}>
              Отправить на согласование
            </Button>
          )}
          {canResubmit && (
            <Button disabled={busy} onClick={() => void patch("submit")}>
              Отправить повторно
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Закрыть
          </Button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <StatusPill status={request.status} />
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface-elevated p-3">
          <div>
            <p className="text-xs text-muted-foreground">Категория</p>
            <p className="font-medium">{tripMoneyCategoryLabel(request.category)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Сумма</p>
            <p className="font-semibold">{money(request.amount)}</p>
          </div>
          <div className="col-span-2">
            <p className="text-xs text-muted-foreground">Поставщик / получатель</p>
            <p className="font-medium">{request.supplierName}</p>
            {request.supplierInn && <p className="text-xs text-muted-foreground">ИНН {request.supplierInn}</p>}
          </div>
          <div className="col-span-2">
            <p className="text-xs text-muted-foreground">Назначение платежа</p>
            <p>{request.paymentPurpose}</p>
          </div>
        </div>
        {request.relatedWorks && (
          <p>
            <span className="text-xs text-muted-foreground">Связанные работы / запчасти: </span>
            {request.relatedWorks}
          </p>
        )}
        {request.comment && <p className="text-muted-foreground">{request.comment}</p>}
        {request.rejectionReason && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">{request.rejectionReason}</p>
        )}
        {request.needsDataComment && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
            {request.needsDataComment}
          </p>
        )}
        {request.payment && (
          <div className="rounded-xl border border-border bg-surface-elevated p-3 text-sm">
            <p className="text-xs text-muted-foreground">Платёжная операция</p>
            <p className="mt-1 font-medium">
              {money(request.payment.amount)} · {tripMoneySourceLabel(request.payment.paymentSource)} ·{" "}
              {formatDateTime(request.payment.paidAt)}
            </p>
            {request.payment.payerLegalName && (
              <p className="text-xs text-muted-foreground">
                Плательщик: {request.payment.payerLegalName}
                {request.payment.payerInn ? ` · ИНН ${request.payment.payerInn}` : ""}
              </p>
            )}
            {request.payment.confirmedByName && (
              <p className="text-xs text-muted-foreground">Подтвердил: {request.payment.confirmedByName}</p>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          {request.hasBasisFile && <FileLink requestId={request.id} kind="basis" name={request.basisFileName} />}
          {request.basisUrl && (
            <a href={request.basisUrl} className="text-brand hover:underline" target="_blank" rel="noreferrer">
              Ссылка-основание
            </a>
          )}
          {request.payment?.hasPaymentDoc && (
            <FileLink
              requestId={request.id}
              kind="payment"
              name={request.payment.paymentDocName || request.payment.paymentDocNumber}
            />
          )}
        </div>
        {canResubmit && (
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground/80">Дополнить документ-основание</label>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="block w-full cursor-pointer rounded-xl border border-border bg-surface px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand/15 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand"
            />
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </DialogModal>
  );
}

function PayExpenseDrawer({
  open,
  onClose,
  trip,
  editing,
  canCreate,
  allowOverLimit,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  trip: TripMoneyRowDto | null;
  editing: TripMoneyRequestDto | null;
  canCreate: boolean;
  allowOverLimit: boolean;
  onSaved: (tripId: string) => Promise<void>;
}) {
  const [category, setCategory] = useState("gsm");
  const [amount, setAmount] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [suppliers, setSuppliers] = useState<TripMoneySupplierDto[]>([]);
  const [otherName, setOtherName] = useState("");
  const [supplierInn, setSupplierInn] = useState("");
  const [purpose, setPurpose] = useState("");
  const [comment, setComment] = useState("");
  const [relatedWorks, setRelatedWorks] = useState("");
  const [basisUrl, setBasisUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setCategory(editing?.category || "gsm");
    setAmount(editing ? String(editing.amount) : "");
    setSupplierId("");
    setOtherName(editing?.supplierName || "");
    setSupplierInn(editing?.supplierInn || "");
    setPurpose(editing?.paymentPurpose || "");
    setComment(editing?.comment || "");
    setRelatedWorks(editing?.relatedWorks || "");
    setBasisUrl(editing?.basisUrl || "");
    setFile(null);
    setError("");
  }, [open, trip?.tripId, editing?.id]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/trip-money/suppliers?category=${encodeURIComponent(category)}`);
      const json = await res.json();
      if (!cancelled) setSuppliers((json.suppliers || []) as TripMoneySupplierDto[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, category]);

  useEffect(() => {
    if (!open || !editing || !suppliers.length || supplierId) return;
    if (category !== editing.category) return;
    const match =
      suppliers.find((s) => s.name === editing.supplierName) ||
      suppliers.find((s) => s.inn && s.inn === editing.supplierInn) ||
      suppliers.find((s) => !s.isRusinvestPartner);
    if (!match) return;
    setSupplierId(match.id);
    if (!match.isRusinvestPartner) {
      setOtherName(editing.supplierName);
      setSupplierInn(editing.supplierInn || "");
      setPurpose(editing.paymentPurpose);
    } else {
      setSupplierInn(match.inn || editing.supplierInn || "");
      setPurpose(editing.paymentPurpose || fillSupplierPurpose(match.paymentPurposeTemplate, trip?.orderNumber || ""));
    }
  }, [open, editing, suppliers, supplierId, category, trip?.orderNumber]);

  if (!open || !trip) return null;

  const selectedSupplier = suppliers.find((s) => s.id === supplierId) || null;
  const partnerLocked = Boolean(selectedSupplier?.isRusinvestPartner);
  const amountNum = Number(String(amount).replace(",", "."));
  const remaining = leftoverAfterPaid(trip);
  const spendable = spendableForNew(trip, editing);
  const overSubmit = Number.isFinite(amountNum) && amountNum > spendable + 0.009;
  const overDraft = Number.isFinite(amountNum) && amountNum > remaining + 0.009;
  const isNeedsData = editing?.status === "needs_data";
  const resolvedName = partnerLocked ? selectedSupplier!.name : otherName.trim();

  function applySupplier(id: string) {
    setSupplierId(id);
    const s = suppliers.find((x) => x.id === id);
    if (!s) return;
    if (s.isRusinvestPartner) {
      setOtherName("");
      setSupplierInn(s.inn || "");
      setPurpose(fillSupplierPurpose(s.paymentPurposeTemplate, trip?.orderNumber || ""));
      return;
    }
    setSupplierInn("");
    setPurpose(fillSupplierPurpose(s.paymentPurposeTemplate, trip?.orderNumber || ""));
  }

  async function send(submit: boolean) {
    if (!trip) return;
    setError("");
    if (!canCreate) {
      setError("Недостаточно прав для создания заявок");
      return;
    }
    if (!trip.availableForService && !editing) {
      setError(trip.unavailableReason || "Сервис по рейсу недоступен");
      return;
    }
    if (!supplierId) {
      setError("Выберите поставщика");
      return;
    }
    if (!resolvedName || !purpose.trim() || !amountNum) {
      setError("Заполните сумму, поставщика и назначение платежа");
      return;
    }
    if (submit && !file && !basisUrl.trim() && !editing?.hasBasisFile && !editing?.basisUrl) {
      setError("Приложите документ-основание: файл или ссылку");
      return;
    }
    if (submit && overSubmit && !allowOverLimit) {
      setError(`Сумма выше доступного к отправке остатка ${money(spendable)}`);
      return;
    }
    if (!submit && overDraft) {
      setError(`Черновик не может превышать остаток после оплат ${money(remaining)}`);
      return;
    }
    setSaving(true);
    const form = new FormData();
    form.set("category", category);
    form.set("amount", String(amountNum));
    form.set("supplierName", resolvedName);
    form.set("supplierInn", supplierInn);
    form.set("paymentPurpose", purpose);
    form.set("comment", comment);
    form.set("relatedWorks", relatedWorks);
    form.set("basisUrl", basisUrl);
    if (file) form.set("file", file);

    let res: Response;
    if (editing) {
      form.set("action", submit || isNeedsData ? "submit" : "update_draft");
      res = await fetch(`/api/trip-money/requests/${editing.id}`, { method: "PATCH", body: form });
    } else {
      form.set("tripId", trip.tripId);
      form.set("submit", submit ? "true" : "false");
      res = await fetch("/api/trip-money/requests", { method: "POST", body: form });
    }
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Не удалось сохранить заявку");
      return;
    }
    await onSaved(trip.tripId);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[4px]" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-lg flex-col bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold">
              {editing ? `Заявка ${editing.number}` : "Оплатить расход"}
            </h2>
            <p className="text-xs text-muted-foreground">Рейс {trip.orderNumber} · {trip.vehicleLabel}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface-hover">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
            <p>
              Можно отправить сейчас: <span className="font-semibold">{money(spendable)}</span>
            </p>
            <p className="mt-0.5 text-xs">
              Остаток после оплат {money(remaining)}
              {trip.reserved > 0 ? ` · в резерве ${money(trip.reserved)}` : ""}
            </p>
          </div>
          {editing?.needsDataComment && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {editing.needsDataComment}
            </p>
          )}
          <Select
            label="Категория расхода"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setSupplierId("");
              setOtherName("");
              setSupplierInn("");
              setPurpose("");
            }}
            options={TRIP_MONEY_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
          />
          <Select
            label="Поставщик *"
            value={supplierId}
            onChange={(e) => applySupplier(e.target.value)}
            options={[
              { value: "", label: "Выберите поставщика" },
              ...suppliers.map((s) => ({ value: s.id, label: s.name })),
            ]}
          />
          {partnerLocked && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30">
              <Check size={12} /> Проверенный поставщик РУСИНВЕСТ
            </div>
          )}
          {selectedSupplier && !partnerLocked && (
            <>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200 dark:bg-white/10 dark:text-slate-300 dark:ring-white/15">
                Поставщик не из списка партнёров РУСИНВЕСТ
              </div>
              <Input
                label="Наименование поставщика *"
                value={otherName}
                onChange={(e) => setOtherName(e.target.value)}
              />
            </>
          )}
          <Input label="Сумма, ₽ *" type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          {overSubmit && (
            <p className="text-xs text-red-600">
              {allowOverLimit
                ? "Сумма выше остатка к отправке — заявка уйдёт на индивидуальное согласование."
                : `Нельзя превысить доступный к отправке остаток ${money(spendable)}. Черновик можно сохранить в пределах ${money(remaining)}.`}
            </p>
          )}
          <Input
            label="ИНН поставщика"
            value={supplierInn}
            onChange={(e) => setSupplierInn(e.target.value)}
            readOnly={partnerLocked}
            className={partnerLocked ? "bg-surface-elevated text-muted-foreground" : undefined}
          />
          <Input
            label="Назначение платежа *"
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            readOnly={partnerLocked}
            className={partnerLocked ? "bg-surface-elevated text-muted-foreground" : undefined}
          />
          {REPAIR_LIKE_CATEGORIES.has(category) && (
            <Input
              label="Связанные запчасти / работы"
              value={relatedWorks}
              onChange={(e) => setRelatedWorks(e.target.value)}
            />
          )}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground/80">Документ-основание (файл)</label>
            {editing?.hasBasisFile && !file && (
              <p className="text-xs text-muted-foreground">Уже приложен: {editing.basisFileName}. Можно заменить новым файлом.</p>
            )}
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="block w-full cursor-pointer rounded-xl border border-border bg-surface px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand/15 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand"
            />
          </div>
          <Input label="Или ссылка на документ" value={basisUrl} onChange={(e) => setBasisUrl(e.target.value)} />
          <Input label="Комментарий" value={comment} onChange={(e) => setComment(e.target.value)} />
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
          {!isNeedsData && (
            <Button variant="secondary" onClick={() => void send(false)} disabled={saving}>
              Сохранить черновик
            </Button>
          )}
          <Button onClick={() => void send(true)} disabled={saving}>
            {saving ? "Отправка…" : isNeedsData ? "Отправить повторно" : "Отправить на согласование"}
          </Button>
        </div>
      </aside>
    </div>
  );
}
