"use client";

import { useCallback, useEffect, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Badge, Button, Card, EmptyState, LoadingSpinner, Textarea } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import {
  formatReconciliationActNumber,
  formatReconciliationMoney,
  getDiscrepancyStatusLabel,
  getReconciliationEventLabel,
  getReconciliationStatusBadge,
  getReconciliationStatusLabel,
} from "@/lib/reconciliation-options";

type ActListItem = {
  id: string;
  number: string | null;
  version?: number;
  status: string;
  periodFrom: string;
  periodTo: string;
  companyName: string;
  closingBalance: number;
  createdAt: string;
  hasOpenDiscrepancy?: boolean;
};

type ActDetail = {
  id: string;
  number: string | null;
  version?: number;
  status: string;
  companyName: string;
  periodFrom: string;
  periodTo: string;
  summary: { closingBalance: number; openingBalance: number; accruedAmount: number; paidAmount: number };
  discrepancies: Array<{
    id: string;
    status: string;
    amount: number;
    comment: string;
    fileName: string | null;
    hasFile: boolean;
    reportedByName: string;
    takenByName: string | null;
    createdAt: string;
    resolutionNote: string | null;
  }>;
  events: Array<{ id: string; type: string; actorName: string; createdAt: string }>;
};

export function DispatcherReconciliationPage() {
  const [acts, setActs] = useState<ActListItem[] | null>(null);
  const [selected, setSelected] = useState<ActDetail | null>(null);
  const [note, setNote] = useState("");
  const [resolveId, setResolveId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/reconciliation");
      const json = await res.json();
      setActs(res.ok ? json.acts || [] : []);
      if (!res.ok) setError(json.error || "Не удалось загрузить акты");
    } catch {
      setActs([]);
      setError("Не удалось загрузить акты");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function openAct(id: string) {
    const res = await fetch(`/api/reconciliation/${id}`);
    const json = await res.json();
    if (res.ok) setSelected(json.act);
  }

  async function agreeSelected() {
    if (!selected) return;
    const res = await fetch(`/api/reconciliation/${selected.id}/agree`, { method: "POST" });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Не удалось согласовать");
      return;
    }
    setSelected(json.act);
    load();
  }

  async function patchDiscrepancy(discrepancyId: string, action: "take" | "resolve" | "reject") {
    if (!selected) return;
    const res = await fetch(`/api/reconciliation/${selected.id}/discrepancy/${discrepancyId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, note }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Ошибка");
      return;
    }
    setSelected(json.act);
    setResolveId(null);
    setNote("");
    load();
  }

  if (acts === null) return <LoadingSpinner />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Акты сверки</h1>
        <p className="mt-1 text-sm text-muted-foreground">Согласование взаиморасчётов и обработка расхождений перевозчиков</p>
      </div>
      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card noPadding>
          {acts.length === 0 ? (
            <EmptyState title="Актов пока нет" icon={<FileSpreadsheet className="h-10 w-10 text-brand/50" />} />
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="px-4 py-2">№</th>
                  <th className="px-4 py-2">Перевозчик</th>
                  <th className="px-4 py-2">Период</th>
                  <th className="px-4 py-2">Сальдо</th>
                  <th className="px-4 py-2">Статус</th>
                </tr>
              </thead>
              <tbody>
                {acts.map((act) => (
                  <tr
                    key={act.id}
                    className={cn(
                      "cursor-pointer border-b border-border/50 hover:bg-surface-hover",
                      selected?.id === act.id && "bg-brand/5"
                    )}
                    onClick={() => openAct(act.id)}
                  >
                    <td className="px-4 py-3 font-mono text-xs">
                      {formatReconciliationActNumber(act.number, act.version)}
                      {act.hasOpenDiscrepancy && <span className="ml-2 text-[10px] font-sans text-orange-600">расхождение</span>}
                    </td>
                    <td className="px-4 py-3">{act.companyName}</td>
                    <td className="px-4 py-3">{formatDate(act.periodFrom)} — {formatDate(act.periodTo)}</td>
                    <td className="px-4 py-3">{formatReconciliationMoney(act.closingBalance)}</td>
                    <td className="px-4 py-3">
                      <Badge status={getReconciliationStatusBadge(act.status)} label={getReconciliationStatusLabel(act.status)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title={selected ? formatReconciliationActNumber(selected.number, selected.version) : "Карточка акта"}>
          {!selected ? (
            <p className="text-sm text-muted-foreground">Выберите акт в таблице.</p>
          ) : (
            <div className="space-y-4 text-sm">
              <div>
                <div className="font-semibold">{selected.companyName}</div>
                <div className="text-muted-foreground">{formatDate(selected.periodFrom)} — {formatDate(selected.periodTo)}</div>
                <div className="mt-2 text-xs text-muted-foreground">
                  Нач. {formatReconciliationMoney(selected.summary.openingBalance)} · Кон. {formatReconciliationMoney(selected.summary.closingBalance)}
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <a href={`/api/reconciliation/${selected.id}/pdf`} className="text-brand underline">Скачать PDF</a>
                <Badge status={getReconciliationStatusBadge(selected.status)} label={getReconciliationStatusLabel(selected.status)} />
                {selected.status === "pending_approval" && (
                  <Button size="sm" onClick={agreeSelected}>Согласовать (РУСИНВЕСТ)</Button>
                )}
              </div>
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase text-muted-foreground">Расхождения</div>
                {selected.discrepancies.length === 0 && <p className="text-muted-foreground">Нет расхождений</p>}
                {selected.discrepancies.map((d) => (
                  <div key={d.id} className="rounded-xl border border-border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <Badge status="needs_data" label={getDiscrepancyStatusLabel(d.status)} />
                      <span className="font-medium">{formatReconciliationMoney(d.amount)}</span>
                    </div>
                    <p className="mt-2">{d.comment}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{d.reportedByName} · {formatDateTime(d.createdAt)}</p>
                    {d.hasFile && (
                      <a className="mt-1 inline-block text-xs text-brand underline" href={`/api/reconciliation/${selected.id}/discrepancy/${d.id}/file`}>
                        {d.fileName || "Вложение"}
                      </a>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {d.status === "reported" && (
                        <Button size="sm" onClick={() => patchDiscrepancy(d.id, "take")}>Взять в работу</Button>
                      )}
                      {d.status !== "resolved" && d.status !== "rejected" && (
                        <Button size="sm" variant="outline" onClick={() => setResolveId(d.id)}>Закрыть</Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {selected.events.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase text-muted-foreground">Ход обработки</div>
                  <ol className="space-y-1.5">
                    {selected.events.map((event) => (
                      <li key={event.id} className="text-xs text-muted-foreground">
                        {formatDateTime(event.createdAt)} · {event.actorName} · {getReconciliationEventLabel(event.type)}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
      <DialogModal
        open={Boolean(resolveId)}
        onClose={() => setResolveId(null)}
        title="Закрыть расхождение"
        footer={
          <>
            <Button variant="secondary" onClick={() => resolveId && patchDiscrepancy(resolveId, "reject")}>Отклонить</Button>
            <Button onClick={() => resolveId && patchDiscrepancy(resolveId, "resolve")}>Исправлено</Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-muted-foreground">После исправления данных перевозчик сформирует новую версию акта. Старая сохранится.</p>
        <Textarea label="Комментарий" value={note} onChange={(e) => setNote(e.target.value)} />
      </DialogModal>
    </div>
  );
}
