"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui";
import { formatCurrency } from "@/lib/utils";

type Fact = { id: string; label: string; href: string; status?: string };

type Goals = {
  period: { key: string };
  volume: { created: number; closed: number; inWork: number; awaitingFinance: number; facts: Fact[] };
  turnover: { invoiced: number; paid: number; invoiceCount: number; facts: Fact[] };
  discipline: { label: string; overdueCount: number; onTimePaid: number; facts: Fact[] };
  cooperation: {
    label: string;
    credit: { limit: number | null; free: number | null; defermentDays: number | null } | null;
  };
  obstacles: Array<{ title: string; href: string; detail: string }>;
  recommendations: Array<{ title: string; href: string; detail: string }>;
};

const PERIODS = [
  { id: "month", label: "Этот месяц" },
  { id: "quarter", label: "Квартал" },
  { id: "year", label: "Год" },
] as const;

function FactList({ facts }: { facts: Fact[] }) {
  if (!facts.length) return null;
  return (
    <ul className="mt-3 space-y-1 text-sm">
      {facts.map((f) => (
        <li key={f.id}>
          <Link href={f.href} className="text-brand hover:underline">
            {f.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ShipperGoalsPage() {
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("month");
  const [data, setData] = useState<Goals | null>(null);
  const [open, setOpen] = useState<string | null>("volume");

  useEffect(() => {
    setData(null);
    fetch(`/api/shipper-goals?period=${period}`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData(null));
  }, [period]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Цели</h1>
        <p className="text-sm text-muted-foreground">
          Показатели считаются по подтверждённым заявкам, счетам и оплатам. Ручной ввод результата не используется.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPeriod(p.id)}
            className={`rounded-lg px-3 py-1.5 text-sm ${period === p.id ? "bg-brand/15 text-brand" : "text-muted-foreground hover:bg-surface-hover"}`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {!data ? (
        <p className="text-sm text-muted-foreground">Загрузка…</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Объём перевозок">
            <p className="text-sm">
              Закрыто {data.volume.closed} · в работе {data.volume.inWork} · создано {data.volume.created}
            </p>
            <button type="button" className="mt-2 text-xs text-brand" onClick={() => setOpen(open === "volume" ? null : "volume")}>
              {open === "volume" ? "Скрыть факты" : "Показать факты"}
            </button>
            {open === "volume" && <FactList facts={data.volume.facts} />}
          </Card>
          <Card title="Оборот">
            <p className="text-sm">
              Счета {formatCurrency(data.turnover.invoiced)} · оплачено {formatCurrency(data.turnover.paid)}
            </p>
            <button type="button" className="mt-2 text-xs text-brand" onClick={() => setOpen(open === "turn" ? null : "turn")}>
              {open === "turn" ? "Скрыть факты" : "Показать факты"}
            </button>
            {open === "turn" && <FactList facts={data.turnover.facts} />}
          </Card>
          <Card title="Платёжная дисциплина">
            <p className="text-sm">{data.discipline.label}</p>
            {open === "disc" && <FactList facts={data.discipline.facts} />}
            <button type="button" className="mt-2 text-xs text-brand" onClick={() => setOpen(open === "disc" ? null : "disc")}>
              Раскрыть до счетов
            </button>
          </Card>
          <Card title="Сотрудничество и лимит">
            <p className="text-sm">{data.cooperation.label}</p>
            {data.cooperation.credit && (
              <p className="mt-2 text-sm text-muted-foreground">
                Лимит {data.cooperation.credit.limit != null ? formatCurrency(data.cooperation.credit.limit) : "не задан"}
                {data.cooperation.credit.free != null ? ` · свободно ${formatCurrency(data.cooperation.credit.free)}` : ""}
                {data.cooperation.credit.defermentDays != null ? ` · отсрочка ${data.cooperation.credit.defermentDays} дн.` : ""}
              </p>
            )}
            <Link href="/shipper/credit" className="mt-2 inline-block text-sm text-brand hover:underline">
              Запросить пересмотр лимита
            </Link>
          </Card>
        </div>
      )}

      {data && (data.obstacles.length > 0 || data.recommendations.length > 0) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.obstacles.length > 0 && (
            <Card title="Препятствия">
              <ul className="space-y-2 text-sm">
                {data.obstacles.map((o) => (
                  <li key={o.title}>
                    <Link href={o.href} className="font-medium text-brand hover:underline">
                      {o.title}
                    </Link>
                    <p className="text-muted-foreground">{o.detail}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {data.recommendations.length > 0 && (
            <Card title="Рекомендации">
              <ul className="space-y-2 text-sm">
                {data.recommendations.map((o) => (
                  <li key={o.title}>
                    <Link href={o.href} className="font-medium text-brand hover:underline">
                      {o.title}
                    </Link>
                    <p className="text-muted-foreground">{o.detail}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
