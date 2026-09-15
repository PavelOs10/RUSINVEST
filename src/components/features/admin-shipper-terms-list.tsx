"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, Input, StatCard } from "@/components/ui";
import { formatCurrency, formatDate } from "@/lib/utils";

type CreditRow = {
  id: string;
  companyName: string;
  inn: string | null;
  postpay: boolean;
  limitAmount: number | null;
  usedAmount: number | null;
  freeAmount: number | null;
  defermentDays: number | null;
  overdueAmount: number;
  pendingRequests: number;
  awaitingOrders: number;
};

function rub(value: number | null | undefined) {
  if (value == null) return "—";
  return formatCurrency(value);
}

export function AdminShipperTermsList({ role }: { role: string }) {
  const [rows, setRows] = useState<CreditRow[]>([]);
  const [threshold, setThreshold] = useState("");
  const [savedThreshold, setSavedThreshold] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const canEditPolicy = role === "admin";

  async function load() {
    const res = await fetch("/api/shipper-credit/list");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Не удалось загрузить условия заказчиков");
      return;
    }
    setRows(data.rows || []);
    const amount = data.policy?.dispatcherMaxApproveAmount;
    setSavedThreshold(amount == null ? null : Number(amount));
    setThreshold(amount == null ? "" : String(amount));
    setError("");
  }

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.companyName.toLowerCase().includes(q) ||
        (r.inn || "").includes(q)
    );
  }, [rows, query]);

  async function savePolicy() {
    setSaving(true);
    setError("");
    const res = await fetch("/api/shipper-credit/policy", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dispatcherMaxApproveAmount: threshold.trim() === "" ? null : Number(threshold.replace(",", ".")),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setError(data.error || "Не удалось сохранить порог полномочий");
    else await load();
    setSaving(false);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Условия заказчиков</h1>
        <p className="text-muted-foreground">
          Лимит постоплаты, отсрочка и запросы на согласование. Пока условий нет, заявки заказчика допускаются без резерва.
        </p>
      </div>

      <Card title="Порог полномочий диспетчера">
        <p className="mb-3 text-sm text-muted-foreground">
          Пустое значение — диспетчер не может одобрить финансовое исключение, решение принимает администратор.
          Сумму порога задаёт администратор, в коде она не зашита.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <Input
            label="Максимальная сумма одобрения, ₽"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            placeholder="не задан"
            disabled={!canEditPolicy}
          />
          {canEditPolicy && (
            <Button onClick={savePolicy} disabled={saving} size="sm">
              {saving ? "Сохранение…" : "Сохранить порог"}
            </Button>
          )}
          <p className="text-sm text-muted-foreground">
            Сейчас: {savedThreshold == null ? "диспетчер не одобряет" : `${formatCurrency(savedThreshold)}`}
          </p>
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Заказчиков" value={rows.length} />
        <StatCard title="На рассмотрении" value={rows.reduce((s, r) => s + r.pendingRequests, 0)} />
        <StatCard title="Ждут решения по заявкам" value={rows.reduce((s, r) => s + r.awaitingOrders, 0)} />
      </div>

      <Input label="Поиск" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Название или ИНН" />

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-surface-hover text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Заказчик</th>
              <th className="px-4 py-3">Лимит</th>
              <th className="px-4 py-3">Использовано</th>
              <th className="px-4 py-3">Свободно</th>
              <th className="px-4 py-3">Отсрочка</th>
              <th className="px-4 py-3">Просрочка</th>
              <th className="px-4 py-3">Запросы</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id} className="border-t border-border">
                <td className="px-4 py-3">
                  <Link href={`/admin/shipper-terms/${row.id}`} className="font-medium text-brand hover:underline">
                    {row.companyName}
                  </Link>
                  <div className="text-xs text-muted-foreground">{row.inn || "без ИНН"}</div>
                </td>
                <td className="px-4 py-3">
                  {row.postpay ? rub(row.limitAmount) : <Badge status="draft" label="не постоплата" />}
                </td>
                <td className="px-4 py-3">{rub(row.usedAmount)}</td>
                <td className="px-4 py-3">{rub(row.freeAmount)}</td>
                <td className="px-4 py-3">{row.defermentDays == null ? "—" : `${row.defermentDays} дн.`}</td>
                <td className="px-4 py-3">
                  {row.overdueAmount > 0 ? (
                    <span className="font-medium text-red-600">{formatCurrency(row.overdueAmount)}</span>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-4 py-3">
                  {row.pendingRequests > 0 ? (
                    <Badge status="pending_review" label={`${row.pendingRequests} запрос.`} />
                  ) : row.awaitingOrders > 0 ? (
                    <Badge status="awaiting_financial_decision" label={`${row.awaitingOrders} заявок`} />
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                  Заказчики не найдены
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Обновлено {formatDate(new Date())}</p>
    </div>
  );
}
