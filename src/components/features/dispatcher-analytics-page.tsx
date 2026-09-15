"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card, LoadingSpinner, StatCard } from "@/components/ui";
import { formatCurrency, formatLastUpdated } from "@/lib/utils";
import { DISPATCHER_OPS_STATUSES, labelOf } from "@/lib/dispatcher-constants";

type Kpi = {
  id: string;
  label: string;
  value: number | null;
  href: string;
  formula: string;
  source: string;
  sample?: number;
  suffix?: string;
  money?: boolean;
};

type Data = {
  generatedAt: string;
  period: string;
  from: string;
  to: string;
  sample: { orders: number; trips: number; problemsClosed: number };
  kpis: Kpi[];
  slices: {
    shippers: Array<{ name: string; count: number }>;
    carriers: Array<{ name: string; count: number }>;
    team: Array<{ name: string; zone: string | null; status: string | null; load: number; href: string }>;
  };
};

function formatKpi(kpi: Kpi) {
  if (kpi.value == null) return "н/д";
  if (kpi.money) return formatCurrency(kpi.value);
  return `${kpi.value}${kpi.suffix || ""}`;
}

export function DispatcherAnalyticsPage() {
  const [period, setPeriod] = useState("month");
  const [data, setData] = useState<Data | null>(null);

  useEffect(() => {
    fetch(`/api/dispatcher/analytics?period=${period}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.kpis) setData(d);
      })
      .catch(() => undefined);
  }, [period]);

  if (!data) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Аналитика диспетчера</h1>
          <p className="text-sm text-muted-foreground">
            Операционные факты смены. Формула, источник, период и размер выборки указаны у каждого KPI. Субъективный рейтинг сотрудников и перевозчиков не строится.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{formatLastUpdated(data.generatedAt)}</p>
        </div>
        <div className="flex gap-2">
          {[
            { id: "day", label: "Сутки" },
            { id: "week", label: "Неделя" },
            { id: "month", label: "Месяц" },
            { id: "quarter", label: "Квартал" },
          ].map((p) => (
            <Button key={p.id} size="sm" variant={period === p.id ? "primary" : "secondary"} onClick={() => setPeriod(p.id)}>
              {p.label}
            </Button>
          ))}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Выборка: заявок {data.sample.orders}, рейсов {data.sample.trips}, закрытых проблем {data.sample.problemsClosed}. Период{" "}
        {new Date(data.from).toLocaleDateString("ru-RU")} — {new Date(data.to).toLocaleDateString("ru-RU")}.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {data.kpis.map((kpi) => (
          <Link key={kpi.id} href={kpi.href} className="block">
            <StatCard title={kpi.label} value={formatKpi(kpi)} subtitle={kpi.sample != null ? `n=${kpi.sample}` : kpi.source} />
          </Link>
        ))}
      </div>

      <Card title="Формулы">
        <ul className="space-y-2 text-xs text-muted-foreground">
          {data.kpis.map((kpi) => (
            <li key={kpi.id}>
              <span className="font-medium text-foreground">{kpi.label}:</span> {kpi.formula} · источник {kpi.source}
            </li>
          ))}
        </ul>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Срез по заказчикам (объём, не рейтинг)">
          <SliceList rows={data.slices.shippers} />
        </Card>
        <Card title="Срез по перевозчикам (объём, не рейтинг)">
          <SliceList rows={data.slices.carriers} />
        </Card>
        <Card title="Нагрузка команды">
          {data.slices.team.length === 0 ? (
            <p className="text-sm text-muted-foreground">Нет данных</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.slices.team.map((u) => (
                <li key={u.name} className="flex justify-between gap-2">
                  <span>
                    {u.name}
                    <span className="block text-xs text-muted-foreground">
                      {labelOf(DISPATCHER_OPS_STATUSES, u.status)} {u.zone || ""}
                    </span>
                  </span>
                  <Link href={u.href} className="text-brand">
                    {u.load}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function SliceList({ rows }: { rows: Array<{ name: string; count: number }> }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">Нет наблюдений в периоде</p>;
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.name} className="flex justify-between gap-2">
          <span>{r.name}</span>
          <span className="text-muted-foreground">{r.count}</span>
        </li>
      ))}
    </ul>
  );
}
