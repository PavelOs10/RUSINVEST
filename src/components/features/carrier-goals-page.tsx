"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Button, LoadingSpinner, EmptyState } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { formatDate } from "@/lib/utils";
import { GOAL_CATEGORIES, GOAL_STATUS_FILTERS } from "@/lib/motivation-catalog";
import { Gift, Target, ArrowRight, CheckCircle2, Circle, Medal, Award, Shield, Trophy } from "lucide-react";
import { periodChipCaption } from "@/components/features/fleet-period-chips";
import { type FleetSummaryPeriodKey } from "@/lib/fleet-summary-period";

type GoalStatus = "not_started" | "in_progress" | "review" | "done" | "expired" | "unavailable" | "no_data" | "error";

type GoalCard = {
  id: string;
  code: string;
  title: string;
  action: string;
  category: string;
  status: GoalStatus;
  statusLabel: string;
  fact: number | null;
  threshold: number;
  unit: string;
  remaining: number | null;
  percent: number | null;
  href: string;
  hrefLabel: string;
  rewardTitle: string;
  rewardNote: string;
  source: string;
  events: Array<{ id: string; label: string; href: string; accepted: boolean; reason?: string }>;
  draft: true;
  unavailableReason?: string;
  updatedAt: string;
};

type MotivationPayload = {
  error?: string;
  program: { version: string; draft: true; title: string; subtitle: string; notice: string };
  period: { key: string; label: string; from: string; to: string; intervalLabel: string };
  generatedAt: string;
  level: {
    current: string;
    title: string;
    benefit?: string;
    intervalLabel: string;
    levels: Array<{ id: string; title: string; order: number; benefit: string; current: boolean; locked: boolean }>;
    mandatory: Array<{ id: string; title: string; href: string; done: boolean; detail: string; pending?: boolean }>;
    paths: Array<{
      id: string;
      title: string;
      hint: string;
      done: boolean;
      unavailable: boolean;
      goals: Array<{ id: string; title: string; status: string; remaining: number | null; unit: string; fact: number | null; threshold: number }>;
    }>;
    missing: Array<{ title: string; href: string; detail: string }>;
  };
  goals: GoalCard[];
  rewards: Array<{ goalId: string; title: string; note: string; status: string; claimedAt: string | null }>;
  history: Array<{ at: string; user: string; summary: string; goalId: string }>;
  nearest: { id: string; title: string; remaining: number | null; unit: string; href: string } | null;
};

const PERIODS = [
  { id: "month", label: "Этот месяц" },
  { id: "quarter", label: "Квартал" },
  { id: "year", label: "Год" },
] as const;

const LEVEL_ICONS = [
  <Shield key="base" size={18} />,
  <Medal key="bronze" size={18} />,
  <Award key="silver" size={18} />,
  <Trophy key="gold" size={18} />,
];

function statusClass(status: GoalStatus) {
  if (status === "done") return "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200";
  if (status === "in_progress" || status === "review") return "bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-500/15 dark:text-amber-100";
  if (status === "unavailable" || status === "expired") return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-500/20 dark:text-slate-300";
  if (status === "error") return "bg-red-50 text-red-800 border-red-200";
  return "bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-500/15 dark:text-blue-200";
}

function MetricValue({ goal }: { goal: GoalCard }) {
  if (goal.status === "no_data" || goal.fact == null) {
    return <p className="text-2xl font-bold">Нет данных</p>;
  }
  if (goal.status === "unavailable") {
    return <p className="text-sm font-medium text-muted-foreground">Недоступна</p>;
  }
  return (
    <p className="text-2xl font-bold tabular-nums">
      {goal.fact}
      <span className="ml-1 text-sm font-medium text-muted-foreground">
        / {goal.threshold} {goal.unit}
      </span>
    </p>
  );
}

export function CarrierGoalsPage() {
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("month");
  const [category, setCategory] = useState("all");
  const [state, setState] = useState("active");
  const [sort, setSort] = useState<"near" | "deadline">("near");
  const [data, setData] = useState<MotivationPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<GoalCard | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [claiming, setClaiming] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/motivation?period=${period}`, { cache: "no-store" });
      const json = (await res.json()) as MotivationPayload;
      if (!res.ok) {
        setError(json.error || "Не удалось загрузить программу");
        setData(null);
        return;
      }
      setData(json);
    } catch {
      setError("Не удалось загрузить программу");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!data) return [];
    let list = data.goals;
    if (category !== "all") list = list.filter((g) => g.category === category);
    if (state === "active") list = list.filter((g) => g.status === "in_progress" || g.status === "not_started");
    if (state === "review") list = list.filter((g) => g.status === "review");
    if (state === "done") list = list.filter((g) => g.status === "done");
    if (state === "expired") list = list.filter((g) => g.status === "expired" || g.status === "unavailable");
    if (sort === "near") list = [...list].sort((a, b) => (b.percent || 0) - (a.percent || 0));
    return list;
  }, [data, category, state, sort]);

  async function claim(goalId: string) {
    setClaiming(goalId);
    try {
      await fetch("/api/motivation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "claim", goalId, period }),
      });
      await load();
    } finally {
      setClaiming(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  if (error && !data) {
    return (
      <EmptyState
        title="Не удалось обновить цели"
        description={error}
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Повторить
          </Button>
        }
      />
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{data.program.title}</h1>
          <p className="text-muted-foreground">{data.program.subtitle}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {data.period.intervalLabel}: {formatDate(data.period.from)} — {formatDate(data.period.to)} · данные на {formatDate(data.generatedAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setRulesOpen(true)}>
            Условия программы
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setHistoryOpen(true)}>
            История
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
        {data.program.notice}
      </div>

      <div className="flex flex-wrap gap-2">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPeriod(p.id)}
            className={`rounded-xl px-3 py-1.5 text-sm font-medium ${
              period === p.id ? "bg-brand text-white" : "border border-border bg-surface-elevated text-muted-foreground"
            }`}
          >
            {p.id === "month" && period === "month" && data?.period.from
              ? periodChipCaption("month" as FleetSummaryPeriodKey, data.period.from, data.period.to)
              : p.id === "quarter" && period === "quarter" && data?.period.from
                ? periodChipCaption("quarter" as FleetSummaryPeriodKey, data.period.from, data.period.to)
                : p.label}
          </button>
        ))}
      </div>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs text-muted-foreground">Текущий уровень · {data.level.intervalLabel}</p>
            <h2 className="text-xl font-bold">{data.level.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{data.level.benefit}</p>
          </div>
          {data.nearest && (
            <Link href="#catalog" className="text-sm font-medium text-brand hover:underline">
              Ближайшая цель: {data.nearest.title}
              {data.nearest.remaining != null ? ` · осталось ${data.nearest.remaining} ${data.nearest.unit}` : ""}
            </Link>
          )}
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-4">
          {data.level.levels.map((level, idx) => (
            <button
              key={level.id}
              type="button"
              onClick={() => setRulesOpen(true)}
              className={`rounded-xl border px-3 py-3 text-left ${
                level.current ? "border-brand bg-brand/5" : "border-border bg-surface-elevated"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold">{level.title}</p>
                <span className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${level.current ? "bg-brand/10 text-brand" : "bg-surface-hover text-muted-foreground"}`}>
                  {LEVEL_ICONS[idx] || LEVEL_ICONS[0]}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{level.current ? "Сейчас" : level.locked ? "Закрыт" : "Доступен"}</p>
            </button>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Обязательные условия">
          <ul className="space-y-2">
            {data.level.mandatory.map((item) => (
              <li key={item.id}>
                <Link href={item.href} className="flex items-start gap-2 rounded-lg p-2 hover:bg-surface-hover">
                  {item.done ? (
                    <CheckCircle2 size={18} className="mt-0.5 text-emerald-600" />
                  ) : (
                    <Circle size={18} className="mt-0.5 text-amber-600" />
                  )}
                  <div>
                    <p className="text-sm font-medium">{item.title}</p>
                    <p className="text-xs text-muted-foreground">{item.pending ? "На проверке" : item.detail}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Пути повышения">
          <div className="space-y-3">
            {data.level.paths.map((path) => (
              <div key={path.id} className="rounded-xl border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium">{path.title}</p>
                  <span className="text-xs text-muted-foreground">
                    {path.unavailable ? "Недоступен" : path.done ? "Выполнен" : "Не выполнен"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{path.hint}</p>
                <ul className="mt-2 space-y-1 text-sm">
                  {path.goals.map((g) => (
                    <li key={g.id}>
                      {g.title}: {g.fact ?? "—"} / {g.threshold} {g.unit}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {data.level.missing.length > 0 && (
        <Card title="Недостающие условия">
          <div className="grid gap-2 md:grid-cols-2">
            {data.level.missing.slice(0, 6).map((item) => (
              <Link key={item.title} href={item.href} className="rounded-xl border border-border p-3 hover:border-brand/40">
                <p className="text-sm font-medium">{item.title}</p>
                <p className="text-xs text-muted-foreground">{item.detail}</p>
              </Link>
            ))}
          </div>
        </Card>
      )}

      <div id="catalog" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Цели и награды</h2>
          <button type="button" className="text-sm text-muted-foreground hover:text-foreground" onClick={() => setSort(sort === "near" ? "deadline" : "near")}>
            Сортировка: {sort === "near" ? "ближе к выполнению" : "по сроку периода"}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {GOAL_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`rounded-full border px-3 py-1 text-sm ${category === c.id ? "border-brand bg-brand text-white" : "border-border"}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {GOAL_STATUS_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setState(f.id)}
              className={`rounded-full px-3 py-1 text-sm ${state === f.id ? "bg-surface-hover font-medium" : "text-muted-foreground"}`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {!filtered.length ? (
          <EmptyState
            icon={<Target className="h-10 w-10 text-brand/40" />}
            title={data.goals.length ? "По выбранным фильтрам ничего не найдено" : "Пока нет доступных целей"}
            description={data.goals.length ? "Сбросьте фильтры, чтобы увидеть каталог." : "Заполните профиль и возьмите первый рейс через площадку."}
            action={
              data.goals.length ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setCategory("all");
                    setState("active");
                  }}
                >
                  Сбросить фильтры
                </Button>
              ) : (
                <Link href="/carrier">
                  <Button>Найти груз</Button>
                </Link>
              )
            }
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((goal) => (
              <button
                key={goal.id}
                type="button"
                onClick={() => setOpen(goal)}
                className="rounded-2xl border border-border bg-surface p-4 text-left hover:border-brand/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold">{goal.title}</p>
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] ${statusClass(goal.status)}`}>{goal.statusLabel}</span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{goal.action}</p>
                <div className="mt-3">
                  <MetricValue goal={goal} />
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-hover">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, goal.percent || 0)}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {goal.remaining != null && goal.status !== "done" ? `Осталось ${goal.remaining} ${goal.unit}` : goal.rewardTitle}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Деморежим</span>
                  <Link
                    href={goal.href}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 text-sm font-medium text-brand"
                  >
                    {goal.hrefLabel} <ArrowRight size={14} />
                  </Link>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Доступные награды">
          {!data.rewards.length ? (
            <p className="text-sm text-muted-foreground">Пока нет подтверждённых наград за выбранный период.</p>
          ) : (
            <ul className="space-y-3">
              {data.rewards.map((r) => (
                <li key={r.goalId} className="flex items-start justify-between gap-3 rounded-xl border border-border p-3">
                  <div>
                    <p className="font-medium">{r.title}</p>
                    <p className="text-xs text-muted-foreground">{r.note}</p>
                  </div>
                  <Button size="sm" disabled={claiming === r.goalId} onClick={() => void claim(r.goalId)}>
                    <Gift size={14} /> {r.claimedAt ? "В журнале" : "Применить"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Полученная выгода" action={<span className="text-xs text-muted-foreground">за выбранный период</span>}>
          <p className="text-sm text-muted-foreground">
            Рублёвая экономия появится после публикации тарифа и фактического применения скидки к завершённым операциям. Начисленные неиспользованные бонусы в сумму не входят.
          </p>
        </Card>
      </div>

      <DialogModal
        open={Boolean(open)}
        onClose={() => setOpen(null)}
        title={open?.title || "Цель"}
        width={640}
        footer={
          open ? (
            <>
              <Button variant="secondary" onClick={() => setOpen(null)}>
                Закрыть
              </Button>
              <Link href={open.href}>
                <Button>
                  {open.hrefLabel} <ArrowRight size={16} />
                </Button>
              </Link>
            </>
          ) : undefined
        }
      >
        {open && (
          <div className="space-y-3 text-sm">
            <p>{open.action}</p>
            <MetricValue goal={open} />
            {open.unavailableReason && <p className="text-amber-800">{open.unavailableReason}</p>}
            <p className="text-muted-foreground">Источник: {open.source}</p>
            <p className="text-muted-foreground">Награда: {open.rewardTitle}. {open.rewardNote}</p>
            <p className="text-xs text-muted-foreground">Версия правил {data.program.version} · обновлено {formatDate(open.updatedAt)}</p>
            {open.events.length > 0 && (
              <div>
                <p className="font-medium">Зачтённые события</p>
                <ul className="mt-1 space-y-1">
                  {open.events.map((ev) => (
                    <li key={ev.id}>
                      <Link href={ev.href} className="text-brand hover:underline">
                        {ev.label}
                      </Link>
                      {ev.reason ? ` · ${ev.reason}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </DialogModal>

      <DialogModal open={rulesOpen} onClose={() => setRulesOpen(false)} title="Условия программы" width={640}>
        <div className="space-y-3 text-sm">
          <p>Уровень присваивается компании. Нужны все обязательные условия и хотя бы один полный путь: перевозки, сервисы или развитие сети.</p>
          <p>Цели назначает РУСИНВЕСТ. Произвольные финансовые цели в этом разделе больше не создаются — выручка и маржа остаются в аналитике.</p>
          <p>Версия {data.program.version}. Правила начатого периода задним числом не меняются.</p>
        </div>
      </DialogModal>

      <DialogModal open={historyOpen} onClose={() => setHistoryOpen(false)} title="История наград" width={640}>
        {!data.history.length ? (
          <p className="text-sm text-muted-foreground">История пуста — награды ещё не применялись.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {data.history.map((h) => (
              <li key={h.at + h.summary} className="rounded-lg border border-border p-3">
                <p className="font-medium">{h.summary}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDate(h.at)} · {h.user}
                </p>
              </li>
            ))}
          </ul>
        )}
      </DialogModal>
    </div>
  );
}
