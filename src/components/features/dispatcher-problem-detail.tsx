"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, Input, LoadingSpinner, Select, Textarea } from "@/components/ui";
import { TRIP_PROBLEM_SEVERITIES, TRIP_PROBLEM_STATUSES, labelOf } from "@/lib/dispatcher-constants";
import { formatDateTime } from "@/lib/utils";

type Problem = {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  severity: string;
  origin: string;
  closeResult?: string | null;
  financialImpactAmount?: number | null;
  financialImpactNote?: string | null;
  financialImpactConfirmed: boolean;
  owner?: { id: string; fullName: string } | null;
  createdBy?: { fullName: string; role: string } | null;
  comments: Array<{ id: string; body: string; internal: boolean; createdAt: string; author?: { fullName: string } | null; authorRole: string }>;
  files: Array<{ id: string; fileName: string; fileSize: number }>;
  trip: {
    id: string;
    status: string;
    startCity: string;
    endCity: string;
    order: { orderNumber: string };
    carrierCompany?: { companyName: string } | null;
  };
};

export function DispatcherProblemDetail({ id, variant = "dispatcher" }: { id: string; variant?: "dispatcher" | "carrier" }) {
  const router = useRouter();
  const [row, setRow] = useState<Problem | null>(null);
  const [comment, setComment] = useState("");
  const [internal, setInternal] = useState(false);
  const [closeResult, setCloseResult] = useState("");
  const [impact, setImpact] = useState("");
  const [impactNote, setImpactNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [team, setTeam] = useState<Array<{ id: string; fullName: string }>>([]);

  const load = useCallback(async () => {
    const res = await fetch(`/api/trip-problems/${id}`);
    const data = await res.json();
    if (!res.ok) {
      setRow(null);
      return;
    }
    setRow(data.problem);
    setCloseResult(data.problem.closeResult || "");
    setImpact(data.problem.financialImpactAmount != null ? String(data.problem.financialImpactAmount) : "");
    setImpactNote(data.problem.financialImpactNote || "");
  }, [id]);

  useEffect(() => {
    void load();
    if (variant === "dispatcher") {
      fetch("/api/ops-team")
        .then((r) => r.json())
        .then((d) => setTeam((d.team || []).map((u: { id: string; fullName: string }) => ({ id: u.id, fullName: u.fullName }))))
        .catch(() => undefined);
    }
  }, [load, variant]);

  async function patch(body: Record<string, unknown>) {
    setSaving(true);
    const res = await fetch(`/api/trip-problems/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setSaving(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Не удалось сохранить");
      return;
    }
    void load();
    router.refresh();
  }

  async function sendComment() {
    if (comment.trim().length < 2) return;
    setSaving(true);
    const res = await fetch(`/api/trip-problems/${id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: comment, internal }),
    });
    setSaving(false);
    if (!res.ok) {
      alert((await res.json()).error || "Ошибка");
      return;
    }
    setComment("");
    void load();
  }

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files?.length) return;
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append("files", f));
    const res = await fetch(`/api/trip-problems/${id}/files`, { method: "POST", body: fd });
    if (!res.ok) alert((await res.json()).error || "Не удалось загрузить");
    e.target.value = "";
    void load();
  }

  if (!row) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={variant === "carrier" ? `/carrier/trips/${row.trip.id}` : "/dispatcher/problems"} className="text-sm text-brand hover:underline">
            {variant === "carrier" ? "← К рейсу" : "← К реестру"}
          </Link>
          <h1 className="mt-2 text-2xl font-bold">{row.title}</h1>
          <p className="text-sm text-muted-foreground">
            {row.trip.order.orderNumber} · {row.trip.startCity} → {row.trip.endCity}
          </p>
        </div>
        <Badge status={row.status} label={labelOf(TRIP_PROBLEM_STATUSES, row.status)} />
      </div>

      {row.description && <p className="text-sm">{row.description}</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Карточка">
          <div className="space-y-3">
            {variant === "dispatcher" ? (
              <>
            <Select
              label="Критичность"
              options={TRIP_PROBLEM_SEVERITIES.map((s) => ({ value: s.value, label: s.label }))}
              value={row.severity}
              onChange={(e) => void patch({ severity: e.target.value })}
            />
            <Select
              label="Статус"
              options={TRIP_PROBLEM_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
              value={row.status}
              onChange={(e) => {
                if (e.target.value === "closed" || e.target.value === "resolved") {
                  void patch({ status: e.target.value, closeResult });
                } else {
                  void patch({ status: e.target.value });
                }
              }}
            />
            <Select
              label="Ответственный"
              options={[{ value: "", label: "—" }, ...team.map((u) => ({ value: u.id, label: u.fullName }))]}
              value={row.owner?.id || ""}
              onChange={(e) => void patch({ ownerUserId: e.target.value || null })}
            />
            <Textarea label="Результат закрытия" value={closeResult} onChange={(e) => setCloseResult(e.target.value)} />
            <Button
              disabled={saving}
              onClick={() => void patch({ status: "closed", closeResult })}
            >
              Закрыть с результатом
            </Button>
              </>
            ) : (
              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-muted-foreground">Критичность</dt>
                  <dd>{labelOf(TRIP_PROBLEM_SEVERITIES, row.severity)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Статус</dt>
                  <dd>{labelOf(TRIP_PROBLEM_STATUSES, row.status)}</dd>
                </div>
                <p className="text-xs text-muted-foreground">
                  Закрытие и назначение ответственного делает диспетчер РУСИНВЕСТ.
                </p>
              </dl>
            )}
            <p className="text-xs text-muted-foreground">
              Источник: {row.origin} · создал {row.createdBy?.fullName || "—"} · рейс не меняет этап
            </p>
            <Link
              href={variant === "carrier" ? `/carrier/trips/${row.trip.id}` : `/dispatcher/trips/${row.trip.id}`}
              className="text-sm text-brand hover:underline"
            >
              Открыть рейс
            </Link>
          </div>
        </Card>

        {variant === "dispatcher" && (
        <Card title="Финансовое влияние (подтверждённый факт)">
          <p className="mb-3 text-xs text-muted-foreground">
            Сумма не рассчитывается из ставки. Вносится только как подтверждённое основание.
          </p>
          <div className="space-y-3">
            <Input label="Сумма, ₽" value={impact} onChange={(e) => setImpact(e.target.value)} />
            <Textarea label="Основание" value={impactNote} onChange={(e) => setImpactNote(e.target.value)} />
            <Button
              variant="secondary"
              disabled={saving}
              onClick={() =>
                void patch({
                  financialImpactAmount: impact === "" ? null : Number(impact.replace(",", ".")),
                  financialImpactNote: impactNote,
                  financialImpactConfirmed: true,
                })
              }
            >
              Подтвердить факт
            </Button>
            {row.financialImpactConfirmed && (
              <p className="text-sm text-emerald-700">Факт подтверждён</p>
            )}
          </div>
        </Card>
        )}
      </div>

      <Card title="Хронология">
        <div className="space-y-3">
          {row.comments.map((c) => (
            <div key={c.id} className="rounded-xl bg-surface px-3 py-2 text-sm">
              <p className="text-xs text-muted-foreground">
                {c.author?.fullName || c.authorRole} · {formatDateTime(c.createdAt)}
                {c.internal ? " · внутренний" : ""}
              </p>
              <p>{c.body}</p>
            </div>
          ))}
          <Textarea label="Комментарий" value={comment} onChange={(e) => setComment(e.target.value)} />
          {variant === "dispatcher" && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
            Внутренний (перевозчику не виден)
          </label>
          )}
          <Button onClick={() => void sendComment()} disabled={saving}>
            Добавить
          </Button>
        </div>
      </Card>

      <Card title="Вложения">
        <input type="file" multiple onChange={(e) => void upload(e)} />
        <ul className="mt-3 space-y-1 text-sm">
          {row.files.map((f) => (
            <li key={f.id}>
              <a className="text-brand hover:underline" href={`/api/trip-problems/${id}/files/${f.id}`}>
                {f.fileName}
              </a>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
