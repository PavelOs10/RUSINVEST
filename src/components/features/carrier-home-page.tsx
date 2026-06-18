"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, StatCard, LoadingSpinner } from "@/components/ui";
import { formatCurrency } from "@/lib/utils";
import { TRIP_STATUS_LABELS } from "@/lib/constants";
import { TrendingUp, Truck, Wallet, PiggyBank, ArrowUpRight, ArrowDownRight } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  CartesianGrid,
} from "recharts";

const PERIODS = [
  { id: "month", label: "Этот месяц" },
  { id: "quarter", label: "Квартал" },
  { id: "year", label: "Год" },
] as const;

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
  "Загружен": "#ca8a04",
  "Выгружен": "#4f46e5",
  "Тара сдана": "#059669",
  "Проблема": "#dc2626",
};

const PIE_FALLBACK_COLORS = ["#1e40af", "#a02121", "#2d6a4f", "#b45309", "#7c3aed", "#0e7490", "#6b7280"];

function statusColor(name: string, index: number) {
  return STATUS_COLORS[name] || PIE_FALLBACK_COLORS[index % PIE_FALLBACK_COLORS.length];
}

function ChartLegend({ items }: { items: Array<{ label: string; color: string }> }) {
  if (!items.length) return null;
  return (
    <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-2">
      {items.map((item) => (
        <div key={item.label} className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: item.color }} />
          <span>{item.label}</span>
        </div>
      ))}
    </div>
  );
}

type DashboardData = {
  stats: {
    activeTrips: number;
    completedTrips: number;
    totalRevenue: number;
    totalMargin: number;
    totalCosts: number;
    pendingPayment: number;
    profitability: number;
    revenueChange: number;
    marginChange: number;
  };
  revenueByMonth: Array<{ month: string; amount: number }>;
  tripsByStatus: Array<{ name: string; value: number }>;
  marginByTrip: Array<{ name: string; margin: number; revenue: number }>;
};

type RecentTrip = {
  id: string;
  orderNumber: string;
  status: string;
  revenue: number;
  margin: number;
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

export function CarrierHomePage({ recentTrips }: { recentTrips: RecentTrip[] }) {
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("month");
  const [data, setData] = useState<DashboardData | null>(null);

  useEffect(() => {
    fetch(`/api/carrier/dashboard?period=${period}`)
      .then((r) => r.json())
      .then(setData);
  }, [period]);

  if (!data) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  const { stats } = data;
  const pieData = data.tripsByStatus.filter((item) => item.value > 0);
  const pieLegend = pieData.map((item, i) => ({
    label: `${item.name} (${item.value})`,
    color: statusColor(item.name, i),
  }));
  const hasRevenueChart = data.revenueByMonth.length > 0;
  const hasMarginChart = data.marginByTrip.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Главная</h1>
          <p className="text-muted-foreground">Сводка по рентабельности и текущим перевозкам</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`rounded-xl px-3 py-1.5 text-sm font-medium ${
                period === p.id ? "bg-brand text-white" : "bg-surface-elevated border border-border text-muted-foreground"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Рентабельность" value={`${stats.profitability}%`} icon={<TrendingUp size={22} />} />
        <div className="rounded-2xl border border-border bg-surface-elevated p-4">
          <p className="text-sm text-muted-foreground">Выручка</p>
          <p className="text-2xl font-bold mt-1">{formatCurrency(stats.totalRevenue)}</p>
          <ChangeBadge value={stats.revenueChange} />
        </div>
        <div className="rounded-2xl border border-border bg-surface-elevated p-4">
          <p className="text-sm text-muted-foreground">Маржа</p>
          <p className="text-2xl font-bold mt-1">{formatCurrency(stats.totalMargin)}</p>
          <ChangeBadge value={stats.marginChange} />
        </div>
        <StatCard title="Рейсы в работе" value={stats.activeTrips} icon={<Truck size={22} />} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h3 className="font-semibold mb-4">Выручка по месяцам</h3>
          <div className="h-56">
            {hasRevenueChart ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.revenueByMonth}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                  <Line
                    type="monotone"
                    dataKey="amount"
                    name="Выручка"
                    stroke={CHART_COLORS.revenue}
                    strokeWidth={2}
                    dot={{ r: 3, fill: CHART_COLORS.revenue }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="flex h-full items-center justify-center text-sm text-muted-foreground">Нет данных за период</p>
            )}
          </div>
          {hasRevenueChart && (
            <ChartLegend items={[{ label: "Выручка", color: CHART_COLORS.revenue }]} />
          )}
        </Card>
        <Card>
          <h3 className="font-semibold mb-4">Рейсы по статусам</h3>
          <div className="h-56">
            {pieData.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="45%"
                    outerRadius={72}
                    innerRadius={0}
                  >
                    {pieData.map((item, i) => (
                      <Cell key={item.name} fill={statusColor(item.name, i)} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="flex h-full items-center justify-center text-sm text-muted-foreground">Нет рейсов за период</p>
            )}
          </div>
          <ChartLegend items={pieLegend} />
        </Card>
      </div>

      <Card>
        <h3 className="font-semibold mb-4">Маржа и выручка по рейсам</h3>
        <div className="h-52">
          {hasMarginChart ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.marginByTrip}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                <Bar dataKey="margin" name="Маржа" fill={CHART_COLORS.margin} radius={[4, 4, 0, 0]} />
                <Bar dataKey="revenue" name="Выручка" fill={CHART_COLORS.revenue} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="flex h-full items-center justify-center text-sm text-muted-foreground">Нет завершённых рейсов за период</p>
          )}
        </div>
        {hasMarginChart && (
          <ChartLegend
            items={[
              { label: "Маржа", color: CHART_COLORS.margin },
              { label: "Выручка", color: CHART_COLORS.revenue },
            ]}
          />
        )}
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-sm text-muted-foreground">Затраты</p>
          <p className="text-2xl font-bold mt-1">{formatCurrency(stats.totalCosts)}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted-foreground">Ожидает оплаты</p>
          <p className="text-2xl font-bold text-amber-500 mt-1">{formatCurrency(stats.pendingPayment)}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted-foreground">Завершённых рейсов</p>
          <p className="text-2xl font-bold mt-1">{stats.completedTrips}</p>
        </Card>
      </div>

      <Card>
        <h3 className="font-semibold mb-4">Последние рейсы</h3>
        <div className="overflow-x-auto">
          <table data-table-id="carrier-home-recent" className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="pb-2 pr-3">№ заявки</th>
                <th className="pb-2 pr-3">Статус</th>
                <th className="pb-2 pr-3">Выручка</th>
                <th className="pb-2 pr-3">Маржа</th>
              </tr>
            </thead>
            <tbody>
              {recentTrips.map((trip) => (
                <tr key={trip.id} className="border-b border-border/50">
                  <td className="py-2 pr-3">
                    <Link href={`/carrier/trips/${trip.id}`} className="font-medium text-brand hover:underline">
                      {trip.orderNumber}
                    </Link>
                  </td>
                  <td className="py-2 pr-3">{TRIP_STATUS_LABELS[trip.status] || trip.status}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatCurrency(trip.revenue)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatCurrency(trip.margin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!recentTrips.length && <p className="text-muted-foreground text-sm py-4">Нет рейсов</p>}
        </div>
      </Card>
    </div>
  );
}
