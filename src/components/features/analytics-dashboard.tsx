"use client";

import { useEffect, useState } from "react";
import { Card, StatCard, LoadingSpinner } from "@/components/ui";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { formatCurrency } from "@/lib/utils";
import { ORDER_STATUS_LABELS } from "@/lib/constants";

const COLORS = ["#8b1a1a", "#a82828", "#c44040", "#6366f1", "#f59e0b", "#10b981", "#06b6d4", "#8b5cf6"];

export function AnalyticsDashboard({ title }: { title: string }) {
  const [data, setData] = useState<{
    kpis: Record<string, number>;
    ordersByStatus: Array<{ status: string; _count: number }>;
    monthlyData: Array<{ month: string; count: number; revenue: number }>;
  } | null>(null);

  useEffect(() => {
    fetch("/api/analytics").then((r) => r.json()).then(setData);
  }, []);

  if (!data) return <LoadingSpinner />;

  const pieData = data.ordersByStatus.map((s) => ({
    name: ORDER_STATUS_LABELS[s.status] || s.status,
    value: s._count,
  }));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{title}</h1>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Всего заявок" value={data.kpis.totalOrders} />
        <StatCard title="Активных рейсов" value={data.kpis.activeTrips} />
        <StatCard title="Выручка" value={formatCurrency(data.kpis.totalRevenue)} />
        <StatCard title="Маржа" value={formatCurrency(data.kpis.totalMargin)} />
        <StatCard title="Завершённых рейсов" value={data.kpis.completedTrips} />
        <StatCard title="Проблемных рейсов" value={data.kpis.issueTrips} subtitle="Требуют внимания" trend="down" />
        <StatCard title="Пустой пробег" value={`${data.kpis.emptyMileRatio}%`} subtitle="Доля холостого пробега" />
        <StatCard title="Конверсия обратки" value={`${data.kpis.backhaulRate}%`} subtitle="Принятые предложения" trend="up" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Заявки по статусам">
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100} label>
                {pieData.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ background: "#1a1414", border: "1px solid #2a2020", borderRadius: 8 }} />
            </PieChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Завершённые рейсы по месяцам">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={data.monthlyData}>
              <XAxis dataKey="month" stroke="#9a8585" fontSize={12} />
              <YAxis stroke="#9a8585" fontSize={12} />
              <Tooltip
                contentStyle={{ background: "#1a1414", border: "1px solid #2a2020", borderRadius: 8 }}
                formatter={(value, name) => [name === "revenue" ? formatCurrency(Number(value)) : value, name === "revenue" ? "Выручка" : "Рейсы"]}
              />
              <Bar dataKey="count" fill="#8b1a1a" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </div>
  );
}
