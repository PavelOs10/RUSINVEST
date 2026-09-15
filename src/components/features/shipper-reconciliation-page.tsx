"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button, Card, Input } from "@/components/ui";
import { formatCurrency, formatDate } from "@/lib/utils";

type Act = {
  id: string;
  number: string | null;
  status: string;
  periodFrom: string;
  periodTo: string;
  closingBalance: number;
};

type Line = {
  sortOrder: number;
  lineKind: string;
  date: string | null;
  documentNumber: string | null;
  description: string;
  debit: number;
  credit: number;
  balance: number;
  tripId?: string | null;
};

function monthBounds() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { from: iso(from), to: iso(to) };
}

export function ShipperReconciliationPage() {
  const bounds = useMemo(() => monthBounds(), []);
  const [from, setFrom] = useState(bounds.from);
  const [to, setTo] = useState(bounds.to);
  const [acts, setActs] = useState<Act[]>([]);
  const [preview, setPreview] = useState<{
    summary: { openingBalance: number; accruedAmount: number; paidAmount: number; closingBalance: number };
    lines: Line[];
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/reconciliation");
    const json = await res.json();
    setActs(res.ok ? json.acts || [] : []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function loadPreview() {
    setError("");
    const res = await fetch(`/api/reconciliation/preview?periodFrom=${from}&periodTo=${to}`);
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Не удалось построить сверку");
      setPreview(null);
      return;
    }
    setPreview(json.preview);
  }

  async function createAct() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/reconciliation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodFrom: from, periodTo: to }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Не удалось сформировать акт");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Акт сверки</h1>
        <p className="text-sm text-muted-foreground">
          Те же счета и оплаты, что в «Счетах и УПД» и «РУСИНВЕСТ Финансах». Расшифровка до перевозки.
        </p>
      </div>

      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <Input label="С" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="По" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <Button type="button" variant="secondary" onClick={() => void loadPreview()}>
            Предпросмотр
          </Button>
          <Button type="button" onClick={() => void createAct()} disabled={busy}>
            Сформировать акт
          </Button>
        </div>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </Card>

      {preview && (
        <Card title="Итог за период">
          <dl className="grid gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">Начальное сальдо</dt>
              <dd className="font-medium">{formatCurrency(preview.summary.openingBalance)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Начисления</dt>
              <dd className="font-medium">{formatCurrency(preview.summary.accruedAmount)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Оплаты</dt>
              <dd className="font-medium">{formatCurrency(preview.summary.paidAmount)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Конечное сальдо</dt>
              <dd className="font-medium">{formatCurrency(preview.summary.closingBalance)}</dd>
            </div>
          </dl>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1 pr-3">Дата</th>
                  <th className="py-1 pr-3">Документ</th>
                  <th className="py-1 pr-3">Описание</th>
                  <th className="py-1 pr-3">Дебет</th>
                  <th className="py-1 pr-3">Кредит</th>
                  <th className="py-1">Сальдо</th>
                </tr>
              </thead>
              <tbody>
                {preview.lines.map((line) => (
                  <tr key={line.sortOrder} className="border-t border-border/60">
                    <td className="py-1.5 pr-3">{line.date || "—"}</td>
                    <td className="py-1.5 pr-3">{line.documentNumber || "—"}</td>
                    <td className="py-1.5 pr-3">{line.description}</td>
                    <td className="py-1.5 pr-3">{line.debit ? formatCurrency(line.debit) : ""}</td>
                    <td className="py-1.5 pr-3">{line.credit ? formatCurrency(line.credit) : ""}</td>
                    <td className="py-1.5">{formatCurrency(line.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card title="Сформированные акты">
        {acts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Пока нет актов за выбранное юрлицо</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {acts.map((act) => (
              <li key={act.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
                <div>
                  <p className="font-medium">{act.number || "Акт"}</p>
                  <p className="text-muted-foreground">
                    {formatDate(act.periodFrom)} — {formatDate(act.periodTo)} · {act.status} · {formatCurrency(act.closingBalance)}
                  </p>
                </div>
                <a className="text-brand hover:underline" href={`/api/reconciliation/${act.id}/pdf`}>
                  Скачать PDF
                </a>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Счета: <Link href="/shipper/invoices" className="text-brand">реестр</Link>
          {" · "}
          Лимит: <Link href="/shipper/credit" className="text-brand">РУСИНВЕСТ Финансы</Link>
        </p>
      </Card>
    </div>
  );
}
