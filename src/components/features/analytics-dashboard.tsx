"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Card, StatCard, LoadingSpinner } from "@/components/ui";
import { AdaptiveSeriesChart, CompactDonut } from "@/components/ui/adaptive-chart";
import { formatCurrency, formatLastUpdated } from "@/lib/utils";
import { formatExpenseShare, marginDisplay } from "@/lib/margin-display";
import { ORDER_STATUS_LABELS } from "@/lib/constants";
import { Info } from "lucide-react";

const COLORS = ["#8b1a1a", "#a82828", "#c44040", "#6366f1", "#f59e0b", "#10b981", "#06b6d4", "#8b5cf6"];

type AnalyticsData = {
  scope: "platform" | "carrier";
  generatedAt?: string;
  period?: string;
  commissionRate: number | null;
  kpis: {
    totalOrders: number;
    activeTrips: number;
    completedTrips: number;
    issueTrips: number;
    totalRevenue: number;
    totalCosts: number;
    totalMargin: number;
    platformCommission: number;
    emptyMileRatio: number;
    backhaulRate: number;
  };
  ordersByStatus: Array<{ status: string; _count: number }>;
  monthlyData: Array<{ month: string; count: number; revenue: number }>;
  marginBreakdown: Array<{
    name: string;
    orderId?: string;
    tripId?: string;
    revenue: number;
    costs: number;
    margin: number;
    commission: number | null;
    costsEntered?: boolean;
  }>;
};

export function AnalyticsDashboard({ title }: { title: string }) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [period, setPeriod] = useState("month");
  const pathname = usePathname();

  useEffect(() => {
    fetch(`/api/analytics?period=${period}`).then((r) => r.json()).then(setData);
  }, [period]);

  if (!data) return <LoadingSpinner />;

  const { kpis, scope } = data;
  const isPlatform = scope === "platform";

  // Куда ведёт клик по строке рейса: для платформы (диспетчер/админ) — карточка
  // заявки диспетчера (доступна и админу), для перевозчика — его рейс.
  const rowHref = (row: AnalyticsData["marginBreakdown"][number]): string | null => {
    if (pathname.startsWith("/carrier")) {
      return row.tripId ? `/carrier/trips/${row.tripId}` : null;
    }
    return row.orderId ? `/dispatcher/orders/${row.orderId}` : null;
  };

  const pieData = data.ordersByStatus.map((s) => ({
    name: ORDER_STATUS_LABELS[s.status] || s.status,
    value: s._count,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          {data.generatedAt && (
            <p className="mt-1 text-xs text-muted-foreground">{formatLastUpdated(data.generatedAt)}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(["month", "quarter", "year"] as const).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setPeriod(id)}
              className={`rounded-xl px-3 py-1.5 text-sm font-medium ${
                period === id ? "bg-brand text-white" : "border border-border bg-surface-elevated text-muted-foreground"
              }`}
            >
              {id === "month" ? "Этот месяц" : id === "quarter" ? "Квартал" : "Год"}
            </button>
          ))}
          <span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
            {isPlatform ? "Данные по всей платформе" : "Данные по вашим рейсам"}
          </span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title={isPlatform ? "Всего заявок" : "Мои заявки"} value={kpis.totalOrders} />
        <StatCard title="Активных рейсов" value={kpis.activeTrips} />
        <StatCard title={isPlatform ? "Оборот (GMV)" : "Выручка"} value={formatCurrency(kpis.totalRevenue)} />
        {isPlatform ? (
          data.commissionRate != null ? (
            <StatCard
              title="Комиссия платформы"
              value={formatCurrency(kpis.platformCommission)}
              subtitle={`${Math.round(data.commissionRate * 100)}% от оборота`}
            />
          ) : (
            <StatCard
              title="Оборот платформы"
              value={formatCurrency(kpis.totalRevenue)}
              subtitle="Ставка комиссии не задана в политике платформы"
            />
          )
        ) : (
          <StatCard
            title="Маржа"
            value={formatCurrency(kpis.totalMargin)}
            subtitle={`${marginDisplay({ revenue: kpis.totalRevenue, profit: kpis.totalMargin }).text} · Выручка − расходы`}
          />
        )}
        <StatCard title="Завершённых рейсов" value={kpis.completedTrips} />
        <StatCard title="Проблемных рейсов" value={kpis.issueTrips} subtitle="Требуют внимания" trend="down" />
        <StatCard title="Пустой пробег" value={`${kpis.emptyMileRatio}%`} subtitle="Доля холостого пробега" />
        {isPlatform ? (
          <StatCard title="Конверсия обратки" value={`${kpis.backhaulRate}%`} subtitle="Принятые предложения" trend="up" />
        ) : (
          <StatCard title="Затраты" value={formatExpenseShare(kpis.totalCosts, kpis.totalRevenue)} />
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Заявки по статусам">
          <CompactDonut
            data={pieData.map((s, i) => ({ name: s.name, value: s.value, color: COLORS[i % COLORS.length] }))}
            height={220}
          />
        </Card>

        <Card title="Завершённые рейсы по месяцам">
          <AdaptiveSeriesChart
            data={data.monthlyData}
            dataKey="count"
            name="Рейсы"
            color="#8b1a1a"
            emptyText="Недостаточно данных за период"
            height={220}
          />
        </Card>
      </div>

      {isPlatform && data.commissionRate != null ? (
        <Card title="Как формируется комиссия платформы">
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-border bg-surface-elevated/50 p-3 text-sm text-muted-foreground">
            <Info size={16} className="mt-0.5 shrink-0 text-brand" />
            <div>
              <p>
                <span className="font-medium text-foreground">Комиссия платформы = {Math.round(data.commissionRate * 100)}% от оборота</span>{" "}
                (ставок по завершённым рейсам). Платформа не несёт расходов перевозчика (топливо, оплата водителю,
                платные дороги и т.д.) — это его собственная маржа, она считается и отображается отдельно в
                аналитике перевозчика, а не здесь.
              </p>
              <p className="mt-1">
                Итого за период: оборот (GMV) {formatCurrency(kpis.totalRevenue)} × {Math.round(data.commissionRate * 100)}% ={" "}
                <span className="font-medium text-foreground">комиссия платформы {formatCurrency(kpis.platformCommission)}</span>.
              </p>
            </div>
          </div>

          {data.marginBreakdown.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="pb-2 pr-3">Рейс</th>
                    <th className="pb-2 pr-3 text-right">Оборот (ставка)</th>
                    <th className="pb-2 pr-3 text-right">Комиссия платформы</th>
                  </tr>
                </thead>
                <tbody>
                  {data.marginBreakdown.map((t) => {
                    const href = rowHref(t);
                    return (
                      <tr key={t.name} className="border-b border-border/50">
                        <td className="py-2 pr-3 font-medium">
                          {href ? (
                            <Link href={href} className="text-brand hover:underline">
                              {t.name}
                            </Link>
                          ) : (
                            t.name
                          )}
                        </td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">{formatCurrency(t.revenue)}</td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap font-medium text-brand">
                          {t.commission == null ? "—" : formatCurrency(t.commission)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-4 text-sm text-muted-foreground">Нет завершённых рейсов для детализации комиссии.</p>
          )}
        </Card>
      ) : null}
      {!isPlatform ? (
        <Card title="Как формируется маржа">
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-border bg-surface-elevated/50 p-3 text-sm text-muted-foreground">
            <Info size={16} className="mt-0.5 shrink-0 text-brand" />
            <div>
              <p>
                <span className="font-medium text-foreground">Маржа = Выручка − Расходы.</span> Расходы по рейсу — это
                топливо, оплата водителю, платные дороги, простой и прочие затраты из финансовой карточки рейса.
              </p>
              <p className="mt-1">
                Итого за период: выручка {formatCurrency(kpis.totalRevenue)} − расходы {formatCurrency(kpis.totalCosts)} ={" "}
                <span className="font-medium text-foreground">маржа {formatCurrency(kpis.totalMargin)}</span>.
              </p>
            </div>
          </div>

          {data.marginBreakdown.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="pb-2 pr-3">Рейс</th>
                    <th className="pb-2 pr-3 text-right">Выручка</th>
                    <th className="pb-2 pr-3 text-right">Расходы</th>
                    <th className="pb-2 pr-3 text-right">Маржа</th>
                  </tr>
                </thead>
                <tbody>
                  {data.marginBreakdown.map((t) => {
                    const href = rowHref(t);
                    return (
                      <tr key={t.name} className="border-b border-border/50">
                        <td className="py-2 pr-3 font-medium">
                          {href ? (
                            <Link href={href} className="text-brand hover:underline">
                              {t.name}
                            </Link>
                          ) : (
                            t.name
                          )}
                        </td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">{formatCurrency(t.revenue)}</td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap text-amber-600">
                          {t.costsEntered === false ? "Расчёт затрат" : formatCurrency(t.costs)}
                        </td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap font-medium">
                          {(() => {
                            const m = marginDisplay({
                              revenue: t.revenue,
                              profit: t.margin,
                              costsEntered: t.costsEntered,
                            });
                            return (
                              <span className={m.className}>
                                {m.band === "pending" ? m.text : `${formatCurrency(t.margin)} · ${m.text}`}
                              </span>
                            );
                          })()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-4 text-sm text-muted-foreground">Нет завершённых рейсов для детализации маржи.</p>
          )}
        </Card>
      ) : null}
    </div>
  );
}
