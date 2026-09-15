"use client";

import { useEffect, useState } from "react";
import { Button, Card, Textarea } from "@/components/ui";
import { ROUTE_CHANGE_STATUSES, labelOf } from "@/lib/dispatcher-constants";
import { formatDateTime } from "@/lib/utils";

type Proposal = {
  id: string;
  status: string;
  reason: string;
  createdAt: string;
  reviewComment?: string | null;
  proposedBy?: { fullName: string } | null;
  proposedPoints?: unknown;
};

export function RouteChangePanel({
  tripId,
  canPropose,
  canReview,
  currentPoints,
}: {
  tripId: string;
  canPropose: boolean;
  canReview: boolean;
  currentPoints: unknown[];
}) {
  const [rows, setRows] = useState<Proposal[]>([]);
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");

  async function load() {
    const res = await fetch(`/api/trips/${tripId}/route-change`);
    const data = await res.json();
    setRows(data.proposals || []);
  }

  useEffect(() => {
    void load();
  }, [tripId]);

  async function propose() {
    const res = await fetch(`/api/trips/${tripId}/route-change`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason, points: currentPoints }),
    });
    if (!res.ok) {
      alert((await res.json()).error || "Не удалось предложить");
      return;
    }
    setReason("");
    void load();
  }

  async function review(id: string, decision: "approved" | "rejected") {
    const res = await fetch(`/api/route-changes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, comment }),
    });
    if (!res.ok) {
      alert((await res.json()).error || "Не удалось рассмотреть");
      return;
    }
    setComment("");
    void load();
  }

  return (
    <Card title="Смена маршрута">
      <p className="mb-3 text-xs text-muted-foreground">
        На платформенном рейсе перевозчик предлагает изменение, диспетчер РУСИНВЕСТ применяет. Собственные заявки перевозчика меняются напрямую.
      </p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Предложений нет</p>
      ) : (
        <ul className="space-y-3 text-sm">
          {rows.map((row) => (
            <li key={row.id} className="rounded-xl border border-border px-3 py-2">
              <p className="font-medium">
                {labelOf(ROUTE_CHANGE_STATUSES, row.status)} · {row.proposedBy?.fullName || "—"}
              </p>
              <p>{row.reason}</p>
              <p className="text-xs text-muted-foreground">{formatDateTime(row.createdAt)}</p>
              {row.status === "proposed" && canReview && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => void review(row.id, "approved")}>
                    Применить
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => void review(row.id, "rejected")}>
                    Отклонить
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {canPropose && (
        <div className="mt-4 space-y-2">
          <Textarea label="Причина предложения" value={reason} onChange={(e) => setReason(e.target.value)} />
          {canReview && (
            <Textarea label="Комментарий при рассмотрении" value={comment} onChange={(e) => setComment(e.target.value)} />
          )}
          <Button size="sm" onClick={() => void propose()}>
            Предложить текущие точки маршрута
          </Button>
        </div>
      )}
    </Card>
  );
}
