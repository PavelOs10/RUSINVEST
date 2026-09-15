"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Card, LoadingSpinner, Button } from "@/components/ui";
import { AdaptiveSeriesChart, CompactDonut } from "@/components/ui/adaptive-chart";
import { formatCurrency, formatDateTime, formatLastUpdated } from "@/lib/utils";
import { formatExpenseShare, marginDisplay } from "@/lib/margin-display";
import {
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  Search,
  Car,
  Users,
  ArrowRight,
  Package,
  Wallet,
  Percent,
  Truck,
  Landmark,
  Banknote,
} from "lucide-react";
import { FleetPeriodChips, rangeForFleetPeriod } from "@/components/features/fleet-period-chips";
import { type FleetSummaryPeriodKey } from "@/lib/fleet-summary-period";

const CHART_COLORS = {
  revenue: "#1e40af",
  margin: "#a02121",
  costs: "#b45309",
} as const;

const STATUS_COLORS: Record<string, string> = {
  "Завершён": "#2d6a4f",
  "В пути": "#1e40af",
  "На погрузке": "#b45309",
  "На выгрузке": "#7c3aed",
  "Назначен": "#0e7490",
  "Принят": "#0369a1",
  "Погрузилась": "#ca8a04",
  "Разгрузилась": "#4f46e5",
  "Тара сдана": "#059669",
  "Ждёт документы": "#b45309",
  "Проблема": "#dc2626",
};

const PIE_FALLBACK = ["#1e40af", "#a02121", "#2d6a4f", "#b45309", "#7c3aed", "#0e7490", "#6b7280"];

type RecentTrip = {
  id: string;
  orderNumber: string;
  status: string;
  revenue: number;
  margin: number;
  costsEntered?: boolean;
};

type ActionItem = {
  objectId: string;
  objectType: string;
  objectLabel: string;
  href: string;
  priority: "critical" | "action" | "info";
  problem: string;
  nextAction: string;
  due: string | null;
  owner: string | null;
  extra: number;
  items?: ActionItem[];
};

type DashboardData = {
  generatedAt?: string;
  error?: string;
  stats: {
    activeTrips: number;
    completedTrips: number;
    totalRevenue: number;
    totalMargin: number;
    totalCosts: number;
    pendingPayment: number;
    pendingCosts?: number;
    profitability: number;
    revenueChange: number;
    marginChange: number;
  };
  labels?: {
    period: string;
    now: string;
    asOf: string;
    available: string;
    balance: string;
  };
  now?: {
    tripsInWork: number;
    assignedTotal: number;
    availableToReceive: number | null;
    availableTripCount: number | null;
    rusinvestBalance: number | null;
    periodBalance: number | null;
    fastPayout: boolean;
  };
  actionCenter?: ActionItem[];
  inTransit?: Array<{
    id: string;
    orderNumber: string;
    vehicle: string | null;
    driver: string | null;
    route: string;
    container: string | null;
    status: string;
    statusLabel: string;
    nextAction: string;
    eta: string | null;
    etaStale: boolean;
    delayMinutes: number;
    telematicsAgeMin: number | null;
    href: string;
  }>;
  recentCompleted?: Array<{
    id: string;
    orderNumber: string;
    container: string | null;
    route: string;
    revenue: number;
    margin: number;
    costsEntered?: boolean;
    documentsLabel: string;
    payment: string | null;
    href: string;
    attention: boolean;
  }>;
  fleetNow?: { onLine: number; free: number; repair: number; critical: number; total: number };
  documentIssues?: Array<{ id: string; label: string; href: string }>;
  financing?: Array<{ name: string; received: number; repaid: number; leftover: number; href: string }>;
  matchingCargo?: Array<{
    id: string;
    orderNumber: string;
    pickupCity: string | null;
    dropoffCity: string | null;
    ratePrice: number | null;
    container: string;
    vehiclePlate: string | null;
    emptyKm: number | null;
    why: string;
    estimatedMargin: number | null;
    href: string;
  }>;
  expenseStructure?: {
    gsm: number | null;
    platon: number | null;
    avtodor: number | null;
    repair: number | null;
    other: number | null;
    total: number | null;
    noData: boolean;
  };
  forecast?: { total: number | null; buckets: Array<{ label: string; amount: number }> };
  revenueByMonth: Array<{ month: string; amount: number }>;
  marginByMonth?: Array<{ month: string; amount: number }>;
  costsByMonth?: Array<{ month: string; amount: number }>;
  tripsByStatus: Array<{ name: string; value: number }>;
  marginByTrip: Array<{ name: string; margin: number; revenue: number; costs?: number; costsEntered?: boolean }>;
  recentTrips?: RecentTrip[];
  sourceWarnings?: string[];
  isNewCarrier?: boolean;
  hasFleet?: boolean;
  motivation?: { href: string; label: string };
};

function ChangeBadge({ value }: { value: number }) {
  if (!value) return null;
  const up = value > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${up ? "text-emerald-600" : "text-red-500"}`}>
      {up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
      {up ? "+" : ""}
      {value}% к прошлому периоду
    </span>
  );
}

function MoneyOrEmpty({ value, loading }: { value: number | null | undefined; loading?: boolean }) {
  if (loading) return <span className="inline-block h-7 w-28 animate-pulse rounded bg-surface-hover" />;
  if (value == null) return <span className="text-muted-foreground">Нет данных</span>;
  return <>{formatCurrency(value)}</>;
}

function priorityClass(priority: ActionItem["priority"]) {
  if (priority === "critical") return "border-red-200 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-100";
  if (priority === "action") return "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100";
  return "border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-100";
}

function priorityLabel(priority: ActionItem["priority"]) {
  if (priority === "critical") return "Критично";
  if (priority === "action") return "Требует действия";
  return "Информация";
}

function withPeriod(href: string, period: string, from: string, to: string) {
  const url = new URL(href, "https://local.rusinvest");
  const apiPeriod = period === "30d" || period === "90d" ? "custom" : period;
  url.searchParams.set("period", apiPeriod);
  if (from) url.searchParams.set("from", from);
  if (to) url.searchParams.set("to", to);
  return `${url.pathname}${url.search}`;
}

export function CarrierHomePage({ recentTrips }: { recentTrips: RecentTrip[] }) {
  const [period, setPeriod] = useState<FleetSummaryPeriodKey>("month");
  const initialRange = rangeForFleetPeriod("month");
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [chart, setChart] = useState<"revenue" | "margin" | "costs">("revenue");
  const [recentMode, setRecentMode] = useState<"last" | "attention">("last");
  const [openSignal, setOpenSignal] = useState<string | null>(null);

  useEffect(() => {
    const apiPeriod = period === "30d" || period === "90d" ? "custom" : period;
    const sp = new URLSearchParams({ period: apiPeriod });
    if (from) sp.set("from", from);
    if (to) sp.set("to", to);
    if (apiPeriod === "custom" && (!from || !to)) return;
    setLoading(true);
    fetch(`/api/carrier/dashboard?${sp.toString()}`)
      .then((r) => r.json())
      .then((json) => setData(json))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [period, from, to]);

  const pieData = useMemo(() => (data?.tripsByStatus || []).filter((item) => item.value > 0), [data]);
  const chartSeries =
    chart === "margin" ? data?.marginByMonth || [] : chart === "costs" ? data?.costsByMonth || [] : data?.revenueByMonth || [];
  const labels = data?.labels;
  const live = data?.now;
  const completedRecent = data?.recentCompleted || [];
  const attentionRecent = completedRecent.filter((t) => t.attention);
  const shownRecent = recentMode === "attention" ? attentionRecent : completedRecent;

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-64 animate-pulse rounded-xl bg-surface-hover" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl border border-border bg-surface-hover/60" />
          ))}
        </div>
        <div className="flex justify-center py-10">
          <LoadingSpinner />
        </div>
      </div>
    );
  }

  if (!data || data.error) {
    return (
      <Card>
        <p className="text-sm text-muted-foreground">Не удалось получить данные Главной. Остальные разделы кабинета доступны.</p>
        <Button className="mt-3" variant="secondary" onClick={() => window.location.reload()}>
          Повторить
        </Button>
      </Card>
    );
  }

  const stats = data.stats;
  const periodQs = withPeriod("/carrier/analytics", period, from, to);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Главная</h1>
          <p className="text-muted-foreground">Что происходит сейчас, что требует внимания и что сделать дальше</p>
          {data.generatedAt && <p className="mt-1 text-xs text-muted-foreground">{formatLastUpdated(data.generatedAt)}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <FleetPeriodChips
            period={period}
            from={from}
            to={to}
            onChange={(next) => {
              setPeriod(next.period);
              setFrom(next.from);
              setTo(next.to);
            }}
          />
        </div>
      </div>

      {(data.sourceWarnings || []).length > 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
          {(data.sourceWarnings || []).join(" · ")}
        </p>
      )}

      {data.isNewCarrier ? (
        <Card>
          <h2 className="font-semibold">Начните работу</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Link href="/carrier" className="rounded-xl border border-border p-3 hover:border-brand/40">Найдите первый груз</Link>
            <Link href="/carrier/fleet?tab=fleet" className="rounded-xl border border-border p-3 hover:border-brand/40">Добавьте ТС</Link>
            <Link href="/carrier/company" className="rounded-xl border border-border p-3 hover:border-brand/40">Заполните профиль</Link>
            <Link href="/carrier/financing/business" className="rounded-xl border border-border p-3 hover:border-brand/40">Узнайте о финансировании</Link>
          </div>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Link href={withPeriod("/carrier/analytics", period, from, to)} className="rounded-2xl border border-border bg-surface-elevated p-3.5 hover:border-brand/40">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs text-muted-foreground">Выручка</p>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><Wallet size={18} /></span>
            </div>
            <p className="mt-0.5 text-xl font-bold">{formatCurrency(stats.totalRevenue)}</p>
            <p className="text-xs text-muted-foreground">{labels?.period || "за период"}</p>
            <ChangeBadge value={stats.revenueChange} />
          </Link>
          <Link href={periodQs} className="rounded-2xl border border-border bg-surface-elevated p-3.5 hover:border-brand/40">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs text-muted-foreground">Маржа</p>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-700"><Percent size={18} /></span>
            </div>
            {(() => {
              const m = marginDisplay({
                revenue: stats.totalRevenue,
                profit: stats.totalMargin,
                costsEntered: !stats.pendingCosts,
              });
              return (
                <>
                  <p className={`mt-0.5 text-xl font-bold ${m.className}`}>
                    {m.band === "pending" ? "—" : formatCurrency(stats.totalMargin)}
                  </p>
                  <p className={`text-xs ${m.className}`} title="Маржа / Выручка × 100%">
                    {m.band === "pending" ? m.text : `Маржинальность ${stats.profitability}% · ${labels?.period}`}
                  </p>
                </>
              );
            })()}
            <ChangeBadge value={stats.marginChange} />
          </Link>
          <Link href="/carrier/trips" className="rounded-2xl border border-border bg-surface-elevated p-3.5 hover:border-brand/40">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs text-muted-foreground">Рейсы в работе</p>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Truck size={18} /></span>
            </div>
            <p className="mt-0.5 text-xl font-bold">{live?.tripsInWork ?? stats.activeTrips}</p>
            <p className="text-xs text-muted-foreground">
              {labels?.now || "сейчас"}
              {live?.assignedTotal != null ? ` · из ${live.assignedTotal} активных` : ""}
            </p>
          </Link>
          <Link href="/carrier/finance?filter=available" className="rounded-2xl border border-border bg-surface-elevated p-3.5 hover:border-brand/40">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs text-muted-foreground">Доступно получить</p>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700"><Banknote size={18} /></span>
            </div>
            <p className="mt-0.5 text-xl font-bold">
              <MoneyOrEmpty value={live?.availableToReceive} />
            </p>
            <p className="text-xs text-muted-foreground">
              {labels?.available}
              {live?.availableTripCount ? ` · по ${live.availableTripCount} рейсам` : ""}
            </p>
            {live?.fastPayout && (
              <span className="mt-1 inline-block text-xs font-medium text-brand">Получить деньги</span>
            )}
          </Link>
          <Link
            href={withPeriod("/carrier/finance", period, from, to)}
            className="rounded-2xl border border-brand/30 bg-brand p-3.5 text-white hover:bg-brand-light"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs text-white/80">Баланс с РУСИНВЕСТ</p>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-white"><Landmark size={18} /></span>
            </div>
            <p className="mt-0.5 text-xl font-bold">
              {live?.rusinvestBalance == null ? "Нет данных" : formatCurrency(Math.abs(live.rusinvestBalance))}
            </p>
            <p className="text-xs text-white/80">
              {live?.rusinvestBalance == null
                ? labels?.balance
                : live.rusinvestBalance >= 0
                  ? `в вашу пользу · ${labels?.balance}`
                  : `в пользу РУСИНВЕСТ · ${labels?.balance}`}
            </p>
          </Link>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Требуют внимания">
          {!(data.actionCenter || []).length ? (
            <p className="text-sm text-muted-foreground">Сейчас нет задач, требующих вмешательства.</p>
          ) : (
            <ul className="space-y-2">
              {(data.actionCenter || []).map((item) => {
                const key = `${item.objectType}:${item.objectId}`;
                const open = openSignal === key;
                return (
                  <li key={key} className={`rounded-xl border px-3 py-2 ${priorityClass(item.priority)}`}>
                    <button type="button" className="flex w-full items-start justify-between gap-2 text-left" onClick={() => setOpenSignal(open ? null : key)}>
                      <div>
                        <p className="text-sm font-semibold">{item.objectLabel}</p>
                        <p className="text-sm">{item.problem}</p>
                        <p className="text-xs opacity-80">
                          Следующее действие: {item.nextAction}
                          {item.due ? ` · срок ${formatDateTime(item.due)}` : ""}
                          {item.owner ? ` · ${item.owner}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full border border-current/20 px-2 py-0.5 text-[11px] font-medium">
                        {priorityLabel(item.priority)}
                        {item.extra > 0 ? ` · +${item.extra}` : ""}
                      </span>
                    </button>
                    {open && (
                      <div className="mt-2 space-y-1 border-t border-current/10 pt-2 text-xs">
                        {(item.items || [item]).map((sub, idx) => (
                          <p key={idx}>{sub.problem}</p>
                        ))}
                        <Link href={item.href} className="inline-flex items-center gap-1 font-medium underline">
                          Перейти <ArrowRight size={12} />
                        </Link>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="Сейчас в рейсе">
          {!(data.inTransit || []).length ? (
            <p className="text-sm text-muted-foreground">Нет активных рейсов в работе.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="pb-2 pr-2">Рейс / ТС</th>
                    <th className="pb-2 pr-2">Маршрут</th>
                    <th className="pb-2 pr-2">Этап</th>
                    <th className="pb-2 pr-2">ETA</th>
                    <th className="pb-2">Статус</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.inTransit || []).map((t) => (
                    <tr key={t.id} className="border-t border-border/60">
                      <td className="py-2 pr-2">
                        <Link href={t.href} className="font-medium text-brand hover:underline">
                          {t.orderNumber}
                        </Link>
                        <p className="text-xs text-muted-foreground">{[t.vehicle, t.driver].filter(Boolean).join(" · ") || "—"}</p>
                      </td>
                      <td className="py-2 pr-2">{t.route}</td>
                      <td className="py-2 pr-2">{t.nextAction}</td>
                      <td className="py-2 pr-2">
                        {t.etaStale || !t.eta ? (
                          <span className="text-xs text-muted-foreground">
                            {t.telematicsAgeMin != null
                              ? `Последние данные ${t.telematicsAgeMin} мин назад. ETA может быть неточным`
                              : "Нет данных ГЛОНАСС · ETA не показываем как достоверный"}
                          </span>
                        ) : (
                          <>
                            {formatDateTime(t.eta)}
                            {t.delayMinutes > 0 ? <span className="block text-xs text-amber-700">+{Math.round(t.delayMinutes)} мин</span> : null}
                          </>
                        )}
                      </td>
                      <td className="py-2">{t.statusLabel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1" title="Рейсы по статусам">
          <CompactDonut
            data={pieData.map((item, i) => ({
              name: item.name,
              value: item.value,
              color: STATUS_COLORS[item.name] || PIE_FALLBACK[i % PIE_FALLBACK.length],
            }))}
            height={188}
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {pieData.map((item) => (
              <Link key={item.name} href="/carrier/trips" className="text-xs text-brand hover:underline">
                {item.name}: {item.value}
              </Link>
            ))}
          </div>
        </Card>
        <Card
          className="lg:col-span-2"
          title="Последние рейсы"
          action={
            <div className="flex gap-2 text-sm">
              <button type="button" className={recentMode === "last" ? "font-semibold text-brand" : "text-muted-foreground"} onClick={() => setRecentMode("last")}>
                Последние
              </button>
              <button type="button" className={recentMode === "attention" ? "font-semibold text-brand" : "text-muted-foreground"} onClick={() => setRecentMode("attention")}>
                Требуют внимания
              </button>
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-2 pr-2">Рейс</th>
                  <th className="pb-2 pr-2">Контейнер</th>
                  <th className="pb-2 pr-2">Маршрут</th>
                  <th className="pb-2 pr-2">Сумма</th>
                  <th className="pb-2 pr-2">Маржа</th>
                  <th className="pb-2 pr-2">Документы</th>
                  <th className="pb-2">Оплата</th>
                </tr>
              </thead>
              <tbody>
                {(shownRecent.length ? shownRecent : (data.recentTrips || recentTrips).map((t) => ({
                  id: t.id,
                  orderNumber: t.orderNumber,
                  container: null as string | null,
                  route: "—",
                  revenue: t.revenue,
                  margin: t.margin,
                  costsEntered: t.costsEntered,
                  documentsLabel: "—",
                  payment: null,
                  href: `/carrier/trips/${t.id}`,
                  attention: false,
                }))).map((trip) => (
                  <tr key={trip.id} className="border-t border-border/60">
                    <td className="py-2 pr-2">
                      <Link href={trip.href} className="font-medium text-brand hover:underline">{trip.orderNumber}</Link>
                    </td>
                    <td className="py-2 pr-2">{trip.container || "—"}</td>
                    <td className="py-2 pr-2">{trip.route}</td>
                    <td className="py-2 pr-2">{formatCurrency(trip.revenue)}</td>
                    <td className="py-2 pr-2">
                      {(() => {
                        const m = marginDisplay({ revenue: trip.revenue, profit: trip.margin, costsEntered: trip.costsEntered });
                        return m.band === "pending" ? m.text : formatCurrency(trip.margin);
                      })()}
                    </td>
                    <td className="py-2 pr-2">{trip.documentsLabel}</td>
                    <td className="py-2">{trip.payment ? ({ unpaid: "Не оплачен", partial: "Частично", overdue: "Просрочен", paid: "Оплачен" } as Record<string, string>)[trip.payment] || trip.payment : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!shownRecent.length && !(data.recentTrips || recentTrips).length && (
              <p className="py-4 text-sm text-muted-foreground">Нет завершённых рейсов за период</p>
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card
          className="lg:col-span-2"
          title="Финансовая динамика"
          action={
            <div className="flex gap-2 text-sm">
              {(["revenue", "margin", "costs"] as const).map((id) => (
                <button key={id} type="button" className={chart === id ? "font-semibold text-brand" : "text-muted-foreground"} onClick={() => setChart(id)}>
                  {id === "revenue" ? "Выручка" : id === "margin" ? "Маржа" : "Расходы"}
                </button>
              ))}
            </div>
          }
        >
          <AdaptiveSeriesChart
            data={chartSeries}
            dataKey="amount"
            name={chart === "revenue" ? "Выручка" : chart === "margin" ? "Маржа" : "Расходы"}
            color={CHART_COLORS[chart]}
            formatValue={(n) => formatCurrency(n)}
            emptyText="Недостаточно данных за период"
            height={220}
          />
        </Card>
        <Card title="Структура расходов">
          {data.expenseStructure?.noData ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Нет данных по структуре расходов</p>
          ) : (
            <CompactDonut
              data={[
                { name: "ГСМ", value: data.expenseStructure?.gsm || 0, color: CHART_COLORS.costs },
                { name: "Платон", value: data.expenseStructure?.platon || 0, color: "#1e40af" },
                { name: "Автодор", value: data.expenseStructure?.avtodor || 0, color: "#7c3aed" },
                { name: "Ремонт", value: data.expenseStructure?.repair || 0, color: "#a02121" },
                { name: "Прочее", value: data.expenseStructure?.other || 0, color: "#6b7280" },
              ].filter((x) => x.value > 0)}
              formatValue={(n) => formatCurrency(n)}
              height={180}
            />
          )}
          <p className="mt-2 text-center text-sm text-muted-foreground">
            Всего: {data.expenseStructure?.noData ? "Нет данных" : formatExpenseShare(stats.totalCosts, stats.totalRevenue)}
          </p>
        </Card>
      </div>

      {data.forecast && (
        <Card title="Прогноз поступлений">
          <p className="text-2xl font-bold">
            {data.forecast.total == null ? "Нет данных" : formatCurrency(data.forecast.total)}
          </p>
          <p className="text-xs text-muted-foreground">на ближайшие 30 дней · из взаиморасчётов</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {(data.forecast.buckets || []).map((b) => (
              <div key={b.label} className="rounded-xl border border-border p-3">
                <p className="text-xs text-muted-foreground">{b.label}</p>
                <p className="font-semibold">{formatCurrency(b.amount)}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="font-semibold">Подходящие грузы</h3>
            <p className="text-xs text-muted-foreground">Почему груз подходит свободному ТС · маржа ориентировочная</p>
          </div>
          <Link href="/carrier" className="inline-flex items-center gap-1 text-sm font-medium text-brand">
            Весь поиск <ArrowRight size={16} />
          </Link>
        </div>
        {(data.matchingCargo || []).length ? (
          <div className="divide-y divide-border">
            {(data.matchingCargo || []).map((order) => (
              <Link key={order.id} href={order.href} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-surface-hover/50">
                <div className="flex min-w-0 items-center gap-3">
                  <Package size={18} className="text-muted-foreground" />
                  <div>
                    <p className="font-medium text-brand">{order.orderNumber}</p>
                    <p className="text-sm text-muted-foreground">
                      {[order.pickupCity, order.dropoffCity].filter(Boolean).join(" → ")}
                      {order.container ? ` · ${order.container}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">{order.why}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold">{order.ratePrice != null ? formatCurrency(order.ratePrice) : "—"}</p>
                  <p className="text-xs text-muted-foreground">
                    Ориентировочно {order.estimatedMargin != null ? formatCurrency(order.estimatedMargin) : "—"}
                  </p>
                  <span className="text-xs font-medium text-brand">Подробнее</span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <p className="py-4 text-sm text-muted-foreground">
            Сейчас нет подходящих грузов. <Link href="/carrier" className="text-brand hover:underline">Открыть поиск</Link>
          </p>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-4">
        {data.hasFleet !== false && (
          <Card title="Состояние автопарка">
            <div className="space-y-2 text-sm">
              <Link href="/carrier/fleet/analytics" className="flex justify-between hover:text-brand">
                <span>На линии</span>
                <span className="font-semibold">{data.fleetNow?.onLine ?? 0} из {data.fleetNow?.total ?? 0}</span>
              </Link>
              <Link href="/carrier/fleet?tab=fleet" className="flex justify-between hover:text-brand">
                <span>Свободно</span>
                <span className="font-semibold">{data.fleetNow?.free ?? 0}</span>
              </Link>
              <Link href="/carrier/fleet/maintenance" className="flex justify-between hover:text-brand">
                <span>На ремонте</span>
                <span className="font-semibold">{data.fleetNow?.repair ?? 0}</span>
              </Link>
              <Link href="/carrier/fleet/analytics" className="flex justify-between text-red-700 hover:underline">
                <span>Критические проблемы</span>
                <span className="font-semibold">{data.fleetNow?.critical ?? 0}</span>
              </Link>
            </div>
          </Card>
        )}
        <Card title="Документы">
          {(data.documentIssues || []).length ? (
            <ul className="space-y-2 text-sm">
              {(data.documentIssues || []).map((d) => (
                <li key={d.id}>
                  <Link href={d.href} className="text-brand hover:underline">{d.label}</Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Нет проблемных комплектов</p>
          )}
        </Card>
        <Card title="Финансирование">
          {(data.financing || []).length ? (
            <ul className="space-y-2 text-sm">
              {(data.financing || []).map((f) => (
                <li key={f.name}>
                  <Link href={f.href} className="block hover:text-brand">
                    <p className="font-medium">{f.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Получено {formatCurrency(f.received)} · Погашено {formatCurrency(f.repaid)} · Осталось {formatCurrency(f.leftover)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Нет данных по финансированию</p>
          )}
        </Card>
        <Card title="Быстрые действия">
          <div className="grid gap-2 text-sm">
            <Link href="/carrier/trips" className="rounded-lg border border-border px-3 py-2 hover:border-brand/40">Добавить рейс</Link>
            <Link href="/carrier" className="rounded-lg border border-border px-3 py-2 hover:border-brand/40">Найти груз</Link>
            <Link href="/carrier/financing/express" className="rounded-lg border border-border px-3 py-2 hover:border-brand/40">Запросить финансирование</Link>
            <Link href="/carrier/finance" className="rounded-lg border border-border px-3 py-2 hover:border-brand/40">Взаиморасчёты</Link>
            <Link href="/carrier/help/support" className="rounded-lg border border-border px-3 py-2 hover:border-brand/40">Сообщить о проблеме</Link>
            <Link href={data.motivation?.href || "/carrier/goals"} className="rounded-lg border border-border px-3 py-2 hover:border-brand/40">
              {data.motivation?.label || "Все цели"}
            </Link>
          </div>
        </Card>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/carrier" className="flex items-center gap-3 rounded-2xl border border-border bg-surface-elevated p-4 hover:border-brand/40">
          <Search size={20} className="text-brand" />
          <div>
            <p className="font-medium">Поиск груза</p>
            <p className="text-xs text-muted-foreground">Биржа доступных перевозок</p>
          </div>
        </Link>
        <Link href="/carrier/fleet?tab=fleet" className="flex items-center gap-3 rounded-2xl border border-border bg-surface-elevated p-4 hover:border-brand/40">
          <Car size={20} className="text-brand" />
          <div>
            <p className="font-medium">Техника</p>
            <p className="text-xs text-muted-foreground">Тягачи и прицепы</p>
          </div>
        </Link>
        <Link href="/carrier/fleet?tab=drivers" className="flex items-center gap-3 rounded-2xl border border-border bg-surface-elevated p-4 hover:border-brand/40">
          <Users size={20} className="text-brand" />
          <div>
            <p className="font-medium">Водители</p>
            <div className="text-xs text-muted-foreground">Состав и назначения</div>
          </div>
        </Link>
        <Link href="/carrier/goals" className="flex items-center gap-3 rounded-2xl border border-border bg-surface-elevated p-4 hover:border-brand/40">
          <TrendingUp size={20} className="text-brand" />
          <div>
            <p className="font-medium">Цели</p>
            <p className="text-xs text-muted-foreground">Программа мотивации</p>
          </div>
        </Link>
      </div>
    </div>
  );
}
