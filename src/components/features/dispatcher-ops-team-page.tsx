"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, EmptyState, Input, LoadingSpinner, Select, Textarea } from "@/components/ui";
import { DISPATCHER_OPS_STATUSES, labelOf } from "@/lib/dispatcher-constants";
import { formatDateTime } from "@/lib/utils";

type Member = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  opsStatus: string | null;
  opsZone: string | null;
  autoAssignNewOrders: boolean;
  substituteUserId: string | null;
  substitute?: { fullName: string } | null;
  load: { orders: number; trips: number; problems: number; total: number };
};

type Transfer = {
  id: string;
  reason: string;
  createdAt: string;
  orderIds: string[];
  tripIds: string[];
  problemIds: string[];
  from: { fullName: string };
  to: { fullName: string };
  actor: { fullName: string };
};

export function DispatcherOpsTeamPage() {
  const [team, setTeam] = useState<Member[] | null>(null);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [fromUserId, setFromUserId] = useState("");
  const [toUserId, setToUserId] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/ops-team");
    const data = await res.json();
    setTeam(data.team || []);
    setTransfers(data.transfers || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function patch(userId: string, body: Record<string, unknown>) {
    const res = await fetch("/api/ops-team", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, ...body }),
    });
    if (!res.ok) {
      alert((await res.json()).error || "Ошибка");
      return;
    }
    void load();
  }

  async function transfer(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await fetch("/api/ops-team/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fromUserId, toUserId, reason }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {
      alert(data.error || "Не удалось передать");
      return;
    }
    setReason("");
    void load();
    alert(`Передано: заявок ${data.orders}, рейсов ${data.trips}, проблем ${data.problems}`);
  }

  if (!team) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Команда</h1>
        <p className="text-sm text-muted-foreground">
          Смена, зона, нагрузка и передача незавершённой работы. Сессии, 2FA, роли и блокировка — у администратора.
        </p>
      </div>

      {team.length === 0 ? (
        <EmptyState title="Нет сотрудников" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-surface-elevated text-left text-muted-foreground">
              <tr>
                {["Сотрудник", "Статус", "Зона", "Автоназначение", "Замещение", "Нагрузка"].map((h) => (
                  <th key={h} className="px-4 py-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {team.map((u) => (
                <tr key={u.id} className="border-b border-border/50 align-top">
                  <td className="px-4 py-3">
                    <div className="font-medium">{u.fullName}</div>
                    <div className="text-xs text-muted-foreground">{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <Select
                      options={DISPATCHER_OPS_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
                      value={u.opsStatus || "available"}
                      onChange={(e) => void patch(u.id, { opsStatus: e.target.value })}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <Input
                      defaultValue={u.opsZone || ""}
                      placeholder="Юг / СЗ…"
                      onBlur={(e) => {
                        if (e.target.value !== (u.opsZone || "")) void patch(u.id, { opsZone: e.target.value });
                      }}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={u.autoAssignNewOrders}
                        onChange={(e) => void patch(u.id, { autoAssignNewOrders: e.target.checked })}
                      />
                      новые заявки
                    </label>
                  </td>
                  <td className="px-4 py-3">
                    <Select
                      options={[{ value: "", label: "—" }, ...team.filter((x) => x.id !== u.id).map((x) => ({ value: x.id, label: x.fullName }))]}
                      value={u.substituteUserId || ""}
                      onChange={(e) => void patch(u.id, { substituteUserId: e.target.value || null })}
                    />
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {u.load.total} · заявки {u.load.orders} · рейсы {u.load.trips} · проблемы {u.load.problems}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Card title="Передача работы">
        <form onSubmit={transfer} className="grid gap-3 sm:grid-cols-2">
          <Select
            label="От кого"
            options={[{ value: "", label: "—" }, ...team.map((u) => ({ value: u.id, label: u.fullName }))]}
            value={fromUserId}
            onChange={(e) => setFromUserId(e.target.value)}
            required
          />
          <Select
            label="Кому"
            options={[{ value: "", label: "—" }, ...team.map((u) => ({ value: u.id, label: u.fullName }))]}
            value={toUserId}
            onChange={(e) => setToUserId(e.target.value)}
            required
          />
          <div className="sm:col-span-2">
            <Textarea label="Причина" value={reason} onChange={(e) => setReason(e.target.value)} required />
          </div>
          <Button type="submit" disabled={saving}>
            Передать незавершённые заявки, рейсы и проблемы
          </Button>
        </form>
      </Card>

      <Card title="История передачи">
        {transfers.length === 0 ? (
          <p className="text-sm text-muted-foreground">Пока нет записей</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {transfers.map((t) => (
              <li key={t.id} className="rounded-xl bg-surface px-3 py-2">
                <p className="font-medium">
                  {t.from.fullName} → {t.to.fullName}
                </p>
                <p className="text-muted-foreground">{t.reason}</p>
                <p className="text-xs text-muted-foreground">
                  {t.actor.fullName} · {formatDateTime(t.createdAt)} · заявок {t.orderIds.length}, рейсов {t.tripIds.length},
                  проблем {t.problemIds.length}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
