"use client";

import { Bar, BarChart, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const DONUT_COLORS = ["#8b1a1a", "#1e40af", "#2d6a4f", "#b45309", "#7c3aed", "#0e7490", "#6b7280", "#c44040"];

const MONTH_TICKS = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

function formatCategoryLabel(value: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return value;
  const month = MONTH_TICKS[Number(match[2]) - 1];
  return month ? `${month} ${match[1]}` : value;
}

function xKey(row: Record<string, unknown> | undefined) {
  if (!row) return "name";
  if ("month" in row) return "month";
  if ("day" in row) return "day";
  if ("name" in row) return "name";
  return "label";
}

/**
 * ТЗ 21.2.1: при малом числе точек не рисовать бессмысленный линейный график.
 * 0 точек — пустое состояние, 1 точка — карточка значения, 2–6 — столбцы, больше — линия.
 */
export function AdaptiveSeriesChart({
  data,
  dataKey,
  name,
  color,
  formatValue,
  emptyText = "Недостаточно данных за период",
  height = 180,
}: {
  data: Array<Record<string, unknown>>;
  dataKey: string;
  name: string;
  color: string;
  formatValue?: (n: number) => string;
  emptyText?: string;
  height?: number;
}) {
  const count = data.length;
  const fmt = formatValue || ((n: number) => n.toLocaleString("ru-RU"));
  const category = xKey(data[0]);

  if (!count) {
    return <p className="py-8 text-center text-sm text-muted-foreground">{emptyText}</p>;
  }

  if (count === 1) {
    const value = Number(data[0][dataKey] ?? 0);
    const label = String(data[0][category] ?? name);
    return (
      <div className="flex min-h-[140px] flex-col items-center justify-center rounded-xl border border-border/70 bg-surface-hover/40 px-4 py-6 text-center">
        <p className="text-xs text-muted-foreground">{formatCategoryLabel(label)}</p>
        <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{fmt(value)}</p>
        <p className="mt-1 text-xs text-muted-foreground">{name}</p>
      </div>
    );
  }

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        {count <= 6 ? (
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <XAxis dataKey={category} tick={{ fontSize: 11 }} tickFormatter={formatCategoryLabel} />
            <YAxis tick={{ fontSize: 11 }} width={48} />
            <Tooltip formatter={(v) => fmt(Number(v))} />
            <Bar dataKey={dataKey} name={name} fill={color} maxBarSize={28} radius={[4, 4, 0, 0]} />
          </BarChart>
        ) : (
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <XAxis dataKey={category} tick={{ fontSize: 11 }} tickFormatter={formatCategoryLabel} />
            <YAxis tick={{ fontSize: 11 }} width={48} />
            <Tooltip formatter={(v) => fmt(Number(v))} />
            <Line type="monotone" dataKey={dataKey} name={name} stroke={color} strokeWidth={2} dot={{ r: 3 }} />
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

export function SparseSeriesGuard({
  points,
  emptyText = "Недостаточно данных за период",
  single,
  children,
}: {
  points: number;
  emptyText?: string;
  single?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!points) {
    return <p className="flex min-h-[140px] items-center justify-center px-3 text-center text-sm text-muted-foreground">{emptyText}</p>;
  }
  if (points === 1 && single) return <>{single}</>;
  return <>{children}</>;
}

export function SinglePointCard({ items }: { items: Array<{ label: string; value: string }> }) {
  return (
    <div className="flex min-h-[140px] flex-wrap items-center justify-center gap-6 rounded-xl border border-border/70 bg-surface-hover/40 px-4 py-6">
      {items.map((item) => (
        <div key={item.label} className="text-center">
          <p className="text-xs text-muted-foreground">{item.label}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{item.value}</p>
        </div>
      ))}
    </div>
  );
}

/** Круговая диаграмма без лишней пустоты: кольцо занимает почти всю карточку, подписи — легендой. */
export function CompactDonut({
  data,
  height = 200,
  formatValue,
}: {
  data: Array<{ name: string; value: number; color?: string }>;
  height?: number;
  formatValue?: (n: number) => string;
}) {
  const fmt = formatValue || ((n: number) => n.toLocaleString("ru-RU"));
  if (!data.length) {
    return <p className="flex min-h-[160px] items-center justify-center text-sm text-muted-foreground">Нет данных за период</p>;
  }
  return (
    <div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius="54%"
              outerRadius="88%"
              paddingAngle={data.length > 1 ? 2 : 0}
              strokeWidth={0}
            >
              {data.map((item, i) => (
                <Cell key={item.name} fill={item.color || DONUT_COLORS[i % DONUT_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip formatter={(v) => fmt(Number(v))} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1">
        {data.map((item, i) => (
          <div key={item.name} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span
              className="h-2 w-2 shrink-0 rounded-sm"
              style={{ backgroundColor: item.color || DONUT_COLORS[i % DONUT_COLORS.length] }}
            />
            <span>
              {item.name} ({fmt(item.value)})
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
