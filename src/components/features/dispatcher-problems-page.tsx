"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Badge, Button, Card, EmptyState, Input, LoadingSpinner, Select, Textarea } from "@/components/ui";
import { TRIP_PROBLEM_SEVERITIES, TRIP_PROBLEM_STATUSES, OPEN_TRIP_PROBLEM_STATUSES, labelOf } from "@/lib/dispatcher-constants";
import { formatDateTime } from "@/lib/utils";

type Problem = {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  severity: string;
  origin: string;
  createdAt: string;
  owner?: { fullName: string } | null;
  trip: {
    id: string;
    order: { orderNumber: string };
    carrierCompany?: { companyName: string } | null;
  };
  _count?: { comments: number; files: number };
};

export function DispatcherProblemsPage() {
  const search = useSearchParams();
  const [rows, setRows] = useState<Problem[] | null>(null);
  const [status, setStatus] = useState(search.get("status") || "open_queue");
  const [tripId, setTripId] = useState(search.get("tripId") || "");
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (status) sp.set("status", status);
    if (tripId) sp.set("tripId", tripId);
    const res = await fetch(`/api/trip-problems?${sp}`);
    const data = await res.json();
    setRows(data.problems || []);
  }, [status, tripId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!tripId || !title.trim()) {
      setError("Укажите рейс и формулировку");
      return;
    }
    setSaving(true);
    setError("");
    const res = await fetch("/api/trip-problems", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tripId, title, severity: "medium" }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(data.error || "Не удалось создать");
      return;
    }
    setTitle("");
    void load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Проблемы</h1>
        <p className="text-sm text-muted-foreground">
          Операционные отклонения рейса. Не заменяют этап исполнения. Закрытие — только с результатом. Повтор того же события не создаёт дубль.
        </p>
      </div>

      <Card>
        <form onSubmit={create} className="flex flex-wrap items-end gap-3">
          <div className="w-64">
            <Input label="ID рейса" value={tripId} onChange={(e) => setTripId(e.target.value)} placeholder="из карточки рейса" />
          </div>
          <div className="min-w-[220px] flex-1">
            <Input label="Формулировка" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <Button type="submit" disabled={saving}>
            Создать
          </Button>
        </form>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </Card>

      <div className="flex flex-wrap gap-2">
        {[
          { value: "open_queue", label: "Открытые" },
          ...TRIP_PROBLEM_STATUSES.map((s) => ({ value: s.value, label: s.label })),
          { value: "all", label: "Все" },
        ].map((s) => (
          <Button key={s.value} size="sm" variant={status === s.value ? "primary" : "secondary"} onClick={() => setStatus(s.value)}>
            {s.label}
          </Button>
        ))}
      </div>

      {rows == null ? (
        <LoadingSpinner />
      ) : rows.length === 0 ? (
        <EmptyState title="Нет проблем в этой выборке" description="Инциденты появятся из рейса, водителя или вручную" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-surface-elevated text-left text-muted-foreground">
              <tr>
                {["Заявка", "Проблема", "Критичность", "Статус", "Ответственный", "Создана"].map((h) => (
                  <th key={h} className="px-4 py-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-border/50">
                  <td className="px-4 py-3">
                    <Link href={`/dispatcher/problems/${row.id}`} className="font-medium text-brand hover:underline">
                      {row.trip.order.orderNumber}
                    </Link>
                    <div className="text-xs text-muted-foreground">{row.trip.carrierCompany?.companyName || "—"}</div>
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/dispatcher/problems/${row.id}`} className="hover:underline">
                      {row.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{labelOf(TRIP_PROBLEM_SEVERITIES, row.severity)}</td>
                  <td className="px-4 py-3">
                    <Badge
                      status={OPEN_TRIP_PROBLEM_STATUSES.includes(row.status as (typeof OPEN_TRIP_PROBLEM_STATUSES)[number]) ? "issue" : "completed"}
                      label={labelOf(TRIP_PROBLEM_STATUSES, row.status)}
                    />
                  </td>
                  <td className="px-4 py-3">{row.owner?.fullName || "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">{formatDateTime(row.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
