"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card, Input, LoadingSpinner } from "@/components/ui";

type LinkRow = {
  id: string;
  kind: string;
  kindLabel: string;
  sourceType: string;
  sourceId: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
  sourceHref: string | null;
  targetHref: string | null;
};

type Scenario = {
  id: string;
  title: string;
  expected: string;
  status: "pass" | "fail" | "partial";
  evidence: string[];
};

const STATUS_LABEL: Record<Scenario["status"], string> = {
  pass: "Пройдено",
  partial: "Частично",
  fail: "Не пройдено",
};

const STATUS_CLASS: Record<Scenario["status"], string> = {
  pass: "text-emerald-700 dark:text-emerald-300",
  partial: "text-amber-700 dark:text-amber-300",
  fail: "text-red-600 dark:text-red-400",
};

export function AdminAutomationsPage() {
  const [tab, setTab] = useState<"links" | "acceptance">("acceptance");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [kinds, setKinds] = useState<Record<string, string>>({});
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [links, setLinks] = useState<LinkRow[] | null>(null);
  const [scenarios, setScenarios] = useState<Scenario[] | null>(null);
  const [summary, setSummary] = useState<{ passed: number; partial: number; failed: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadLinks = useCallback(async () => {
    const params = new URLSearchParams();
    if (kind) params.set("kind", kind);
    if (q) params.set("q", q);
    const res = await fetch(`/api/admin/automations?${params.toString()}`);
    const data = await res.json();
    setKinds(data.kinds || {});
    setCounts(data.counts || {});
    setLinks(data.links || []);
  }, [kind, q]);

  const loadAcceptance = useCallback(async () => {
    const res = await fetch("/api/admin/acceptance");
    const data = await res.json();
    setScenarios(data.scenarios || []);
    setSummary(data.summary || null);
    setCounts(data.automations || {});
  }, []);

  useEffect(() => {
    if (tab === "links") {
      const t = setTimeout(() => void loadLinks(), 200);
      return () => clearTimeout(t);
    }
    void loadAcceptance();
    return undefined;
  }, [tab, loadLinks, loadAcceptance]);

  async function backfill() {
    setBusy(true);
    await fetch("/api/admin/automations", { method: "POST" });
    await loadLinks();
    setBusy(false);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Автоматизации и приёмка</h1>
        <p className="text-sm text-muted-foreground">
          Каждая сквозная автоматизация идемпотентна и хранит связь исходного и целевого объекта. Приёмка раздела V
          сверяет живые данные, не подменяя журнал интеграций.
        </p>
      </div>

      <div className="flex gap-2">
        <Button type="button" size="sm" variant={tab === "acceptance" ? "primary" : "secondary"} onClick={() => setTab("acceptance")}>
          Приёмка V
        </Button>
        <Button type="button" size="sm" variant={tab === "links" ? "primary" : "secondary"} onClick={() => setTab("links")}>
          Связи
        </Button>
      </div>

      {tab === "acceptance" ? (
        !scenarios ? (
          <LoadingSpinner />
        ) : (
          <div className="space-y-4">
            {summary && (
              <p className="text-sm text-muted-foreground">
                {summary.passed} пройдено · {summary.partial} частично · {summary.failed} не пройдено из {summary.total}
              </p>
            )}
            {scenarios.map((row) => (
              <Card key={row.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="font-semibold">{row.title}</h2>
                  <span className={`text-sm font-medium ${STATUS_CLASS[row.status]}`}>{STATUS_LABEL[row.status]}</span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{row.expected}</p>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                  {row.evidence.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1">
              <Input label="Поиск" value={q} onChange={(e) => setQ(e.target.value)} placeholder="заявка, рейс, текст" />
            </div>
            <label className="text-sm">
              <span className="mb-1 block text-muted-foreground">Поток</span>
              <select
                className="rounded-xl border border-border bg-surface px-3 py-2"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="">Все</option>
                {Object.entries(kinds).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label} ({counts[id] || 0})
                  </option>
                ))}
              </select>
            </label>
            <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void backfill()}>
              {busy ? "Запись…" : "Дозаписать историю"}
            </Button>
          </div>
          {links == null ? (
            <LoadingSpinner />
          ) : links.length === 0 ? (
            <p className="text-sm text-muted-foreground">Связей пока нет. Дозапишите историю или выполните операцию в контуре.</p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-border">
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-surface-elevated text-left text-muted-foreground">
                  <tr>
                    {["Время", "Поток", "Сводка", "Источник", "Цель"].map((h) => (
                      <th key={h} className="px-4 py-3 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {links.map((row) => (
                    <tr key={row.id} className="border-b border-border/50">
                      <td className="whitespace-nowrap px-4 py-3">{new Date(row.createdAt).toLocaleString("ru-RU")}</td>
                      <td className="px-4 py-3">{row.kindLabel}</td>
                      <td className="px-4 py-3">{row.summary}</td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {row.sourceHref ? (
                          <Link href={row.sourceHref} className="text-brand hover:underline">
                            {row.sourceType}
                          </Link>
                        ) : (
                          row.sourceType
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {row.targetHref ? (
                          <Link href={row.targetHref} className="text-brand hover:underline">
                            {row.targetType}
                          </Link>
                        ) : (
                          row.targetType
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
